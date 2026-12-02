import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarPresence} from '../lib/external-calendar.mjs';
import {resolveScheduleDay,calendarWeekends,updateScheduleEntries} from '../lib/planner.mjs';
import {summarizeSchedule} from '../lib/schedule-totals.mjs';
test('country defaults, weekend holiday, manual override and man-day calculation',()=>{
 const people=[{id:'de',name:'DE'},{id:'br',name:'BR',holidayCountry:'BR'}];
 const defaults=calendarPresence(people,[{day:'2026-11-15',country:'BR',kind:'holiday',name:'Republic Day'},{day:'2026-11-20',country:'BR',kind:'holiday',name:'Black Awareness Day'},{day:'2026-11-20',country:'ALL',kind:'event',name:'Office Friday'}]);
 assert.equal(resolveScheduleDay({},defaults,'br','2026-11-15').status,'holiday');
 assert.equal(resolveScheduleDay({},defaults,'de','2026-11-15'),null);
 assert.equal(resolveScheduleDay({},defaults,'br','2026-11-20').status,'holiday');
 assert.equal(resolveScheduleDay({},defaults,'de','2026-11-20').status,'other');
 const user={id:'br',calendarWeekends:calendarWeekends(defaults,{},'br')};
 const manual=updateScheduleEntries(user,{},[{date:'2026-11-15',status:'onsite'}]);
 assert.equal(resolveScheduleDay(manual,defaults,'br','2026-11-15').status,'onsite');
 assert.equal(summarizeSchedule(people,manual,defaults,{year:2026,month:11})[1].monthlyTotal,1);
 assert.equal(resolveScheduleDay(manual,[],'br','2026-11-15').status,'onsite');
 assert.equal(resolveScheduleDay({'br|2026-11-15':{status:'onsite'}},[],'br','2026-11-15'),null);
 assert.equal(resolveScheduleDay(updateScheduleEntries(user,manual,[{date:'2026-11-15',status:'clear'}]),defaults,'br','2026-11-15').status,'holiday');
});

test('external events are Other, preserve the name, and can be overridden or restored',()=>{
 const people=[{id:'p',name:'Member'}],day='2026-12-04',key='p|'+day;
 const defaults=calendarPresence(people,[{day,country:'ALL',kind:'event',name:'Office Friday'}]);
 assert.deepEqual(resolveScheduleDay({},defaults,'p',day),{status:'other',source:'calendar',name:'Office Friday'});
 assert.equal(summarizeSchedule(people,{},defaults,{year:2026,month:12})[0].monthly.other,1);
 assert.equal(summarizeSchedule(people,{},defaults,{year:2026,month:12})[0].monthlyTotal,0);
 const user={id:'p'},manual=updateScheduleEntries(user,{},[{date:day,status:'onsite'}]);
 assert.equal(resolveScheduleDay(manual,defaults,'p',day).status,'onsite');
 assert.equal(resolveScheduleDay(updateScheduleEntries(user,manual,[{date:day,status:'clear'}]),defaults,'p',day).status,'other');
 assert.equal(resolveScheduleDay({[key]:{status:'event'}},[],'p',day).status,'other');
 assert.equal(summarizeSchedule(people,{[key]:{status:'event'}},[],{year:2026,month:12})[0].monthly.other,1);
});
