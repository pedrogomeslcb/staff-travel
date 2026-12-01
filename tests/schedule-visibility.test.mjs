import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {schedulePeople} from '../lib/timeline.mjs';
import {summarizeSchedule} from '../lib/schedule-totals.mjs';
import {buildAdminDashboard} from '../lib/admin-dashboard.mjs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('hidden accounts are excluded from Schedule and man-days; restoring restores history',()=>{
 const people=[{id:'a',name:'Visible'},{id:'b',name:'Hidden',scheduleHidden:true},{id:'c',name:'Primary',isPrimaryAdmin:true}];
 const schedule={'a|2026-12-01':{status:'onsite'},'b|2026-12-01':{status:'onsite'}};
 const total=members=>summarizeSchedule(schedulePeople(members),schedule,[],{year:2026,month:12}).reduce((sum,r)=>sum+r.monthlyTotal,0);
 assert.deepEqual(schedulePeople(people).map(p=>p.id),['a']);
 assert.equal(total(people),1);
 assert.equal(total(people.map(p=>({...p,scheduleHidden:false}))),2);
 const d=buildAdminDashboard({trips:[],transferTrips:[],allocations:{},people,schedule,presence:[],today:'2026-12-01'});
 assert.deepEqual(d.onsite.map(p=>p.id),['a']);
});
test('visibility is admin-only and reused by Schedule export',()=>{
 const edge=source('supabase/functions/staff-admin-users/index.ts');
 assert.ok(edge.indexOf("actor?.role!=='admin'")<edge.indexOf("if(action==='set_schedule_visibility')"));
 assert.ok(edge.includes("typeof body.hidden!=='boolean'"));
 assert.ok(source('supabase/schedule-visibility.sql').includes('and not p.schedule_hidden'));
 assert.ok(source('lib/export-workbook.mjs').includes('schedulePeople(snapshot.people,snapshot.tags)'));
});

test('hidden accounts have a muted row and a consistent eye icon without redundant labels',()=>{
 const users=source('app/SupabaseUsersAccess.jsx');
 const dashboard=source('app/AdminDashboard.jsx');
 assert.ok(!dashboard.includes('Hidden from Schedule'));
 assert.ok(!users.includes('>(Hidden)</span>'));
 assert.ok(users.includes('person.schedule_hidden||person.is_primary_admin?<EyeOff size={17}'));
 assert.ok(users.includes('disabled={busy||person.is_primary_admin}'));
 assert.ok(users.includes('disabled:cursor-not-allowed'));
});
