import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('admin sidebar uses nested database navigation and keeps export and role guard',()=>{
  const planner=source('app/StaffPlanner.jsx'),nav=source('app/AdminNavigation.jsx'),db=source('app/Database.jsx');
  assert.ok(planner.includes("tab==='admin'&&user.role==='admin'"));
  assert.ok(planner.includes('md:grid-cols-[13rem_minmax(0,1fr)]'));
  assert.ok(planner.includes("setDatabaseSection(value);setAdminSection('database')"));
  assert.ok(planner.includes('key={databaseSection} section={databaseSection}'));
  assert.ok(nav.includes('aria-label="Database sections"'));
  assert.ok(nav.includes('onClick={onExport}'));
  assert.ok(!db.includes('<nav aria-label="Database sections"'));
  assert.ok(db.includes("key==='memberships'&&database.linkedMemberships===true&&hasUsersAccess"));
});
