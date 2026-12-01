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

test('only admins see the transfer plan summary; filters and transfer details remain available',()=>{
 const jsx=readFileSync(new URL('../app/Transfers.jsx',import.meta.url),'utf8');
 const summary=jsx.match(/\{isAdmin&&<>\s*<div><h2[\s\S]*?<\/div><\/>\}/)?.[0];
 assert.ok(summary);
 for(const label of ['Transfer plan','Transfer days','Active groups','People to transport','Groups needing attention'])assert.ok(summary.includes(label));
 assert.ok(!summary.includes('Expand all'));
 assert.ok(jsx.includes("const isAdmin=user.role==='admin'"));
 assert.ok(jsx.includes('aria-label="Transfers by day"'));
});
