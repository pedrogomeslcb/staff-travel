import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {operationsForPeriod} from '../lib/admin-dashboard.mjs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('operations period includes distinct people and relevant dated movements',()=>{
 const input={today:'2026-12-01',people:[{id:'p',name:'Member'}],schedule:{'p|2026-12-01':{status:'onsite'},'p|2026-12-02':{status:'onsite'}},presence:[],trips:[{id:'t',person:'Member',outDate:'2026-12-02',returnDate:'2026-12-07',checkin:'2026-12-02',checkout:'2026-12-07'}],transferTrips:[],allocations:{},drivers:[]};
 assert.equal(operationsForPeriod(input,'today').movements.length,0);
 assert.equal(operationsForPeriod(input,'tomorrow').movements.length,1);
 const week=operationsForPeriod(input,'week');assert.equal(week.movements.length,2);assert.equal(week.onsite.length,1);
});
test('quick schedule editing reuses original mutation and mobile agenda, focused trip and transfer paths are present',()=>{
 const s=source('app/Schedule.jsx'),p=source('app/StaffPlanner.jsx'),o=source('app/Overview.jsx');
 assert.ok(s.includes('onChange(selectedDates.map(date=>({date,status})),editUserId)'));
 assert.ok(s.includes('aria-label="Weekly agenda"'));
 assert.ok(p.includes('aria-label="Mobile workspace sections"'));
 assert.ok(p.includes("t.id===hotelFocusId&&(user?.role==='admin'||t.userId===user?.id)"));
 assert.ok(o.includes('onTransfer(group.key)'));
 assert.ok(source('app/ExternalCalendar.jsx').includes("country!=='ALL'&&r.country==='ALL'"));
 assert.ok(source('app/ScheduleCategorySelect.jsx').includes('Restore default'));
});

test('Schedule uses a contextual category menu instead of double click',()=>{
 const s=source('app/Schedule.jsx');
 assert.ok(!s.includes('onDoubleClick'));assert.ok(!s.includes('Double-click'));
 assert.ok(s.includes('Set category'));assert.ok(s.includes('selectedDates.length===0&&<div'));
});

test('overview presents daily and annual summaries before the featured trip and retains itinerary actions',()=>{
 const s=source('app/Overview.jsx');
 assert.ok(s.indexOf('aria-label="Overview summary"')<s.indexOf('upcoming.length>0&&tripCard(upcoming[0],true)'));
 assert.ok(s.includes('aria-label="Days in country"')&&s.includes('aria-label="Today"'));
 assert.ok(s.includes("transferStep(t,'arrival',2)")&&s.includes("transferStep(t,'return',4)"));
 assert.ok(s.indexOf("transferStep(t,'arrival',2)")<s.indexOf('label="Hotel stay"'));
 assert.ok(s.includes('onHotel(t.id)')&&s.includes('onTransfer(group.key)')&&s.includes('onEdit(t)'));
 assert.ok(s.includes('<details key={t.id}')&&s.includes('past.map(t=>tripCard(t))'));
});

test('hotel progress replaces duplicate Requested checkbox and keeps automatic states and permission checks',()=>{
 const s=source('app/StaffPlanner.jsx'),o=source('app/Overview.jsx');
 assert.ok(!s.includes('checked={t.hotelRequested===true}'));
 assert.ok(s.includes("onRequested={user.role==='admin'?value=>markRequested(t,value):undefined}"));
 assert.ok(o.includes('aria-pressed={requested}')&&o.includes('onRequested(!requested)'));
 assert.ok(o.includes('stepIcon(true)')&&o.includes('Boolean(trip.confirmationNumber&&!trip.needsReview)'));
 assert.ok(o.includes('Boolean(trip.hotelRequested||trip.confirmationNumber)'));
 assert.ok(s.includes("onConfirmation={canManageRequest(user,t)?")&&s.includes("id={'hotel-confirmation-'+t.id}"));
});
