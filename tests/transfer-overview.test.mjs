import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transferGroupState,transferOverview} from '../lib/transfer-plan.mjs';
test('overview counts groups, including undated attention, without counting passengers as groups',()=>{
 const missing={people:3,attention:3,unseated:3},ready={people:2,attention:0,unseated:0},closed={people:0,attention:0,unseated:0},undated={people:1,attention:1,unseated:0};
 assert.equal(transferGroupState(missing),'attention');assert.equal(transferGroupState(ready),'ready');assert.equal(transferGroupState(closed),'closed');
 assert.deepEqual(transferOverview({days:[{date:'2027-01-01',groups:[missing,ready,closed]},{date:'',groups:[undated]}]}),{days:1,active:3,attention:2});
 assert.deepEqual(transferOverview({days:[]}),{days:0,active:0,attention:0});
});

test('only admins see the transfer metrics and attention filter; everyone retains the chronological transfer agenda',()=>{
 const jsx=readFileSync(new URL('../app/Transfers.jsx',import.meta.url),'utf8');
 const summary=jsx.match(/\{isAdmin&&<div[^>]*aria-label="Transfer plan metrics">[\s\S]*?<\/div>\}/)?.[0];
 assert.ok(summary);
 for(const label of ['Active transfers','People to transport','Needs attention'])assert.ok(summary.includes(label));
 assert.ok(jsx.includes("const isAdmin=user.role==='admin'"));
 assert.ok(jsx.includes('aria-label="Transfers by day"'));
 assert.ok(jsx.includes('visibleDays.map(day=>')&&jsx.includes("transferGroupState(group)==='attention'"));
 assert.ok(jsx.includes('aria-expanded={expanded}')&&jsx.includes('onAllocate(group)')&&jsx.includes('onEdit(entry)')&&jsx.includes('onRemove(group,driver.id)'));
 assert.ok(jsx.includes('nearestSlotKey')&&jsx.includes('Expand all')&&jsx.includes('Collapse all'));
 assert.ok(!jsx.includes('isExpandedDay')&&!jsx.includes('Passenger details</span>'));
});
