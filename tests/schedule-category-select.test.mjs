import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('schedule category dropdown uses legend colors and retains existing status IDs',()=>{
 const select=source('app/ScheduleCategorySelect.jsx'),planner=source('app/StaffPlanner.jsx');
 assert.ok(select.includes("...SCHEDULE_CATEGORIES,['clear'"));
 assert.ok(select.includes('value={key}'));
 assert.ok(select.includes('backgroundColor:color'));
 assert.ok(select.includes('selected[2]'));
 assert.ok(select.includes('required value={value'));
 assert.ok(planner.includes('ScheduleCategorySelect value={scheduleEdit.status}'));
 assert.ok(source('app/Dialog.jsx').includes('if(e.defaultPrevented)return;'));
});
