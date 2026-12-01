import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('email switch is global, admin-only, and prevents queued test notifications',()=>{
 const sql=source('supabase/email-notifications-toggle.sql');
 assert.ok(sql.includes('enable row level security'));
 assert.ok(sql.includes('using ((select public.is_staff_admin())) with check ((select public.is_staff_admin()))'));
 assert.ok(sql.includes('if enabled_now is true then'));
 assert.ok(sql.includes('if enabled_now is distinct from true then return; end if;'));
 assert.ok(sql.includes('q.suppressed_at is null'));
 assert.ok(sql.includes('if old.enabled and not new.enabled then'));
 assert.ok(source('app/EmailNotificationsToggle.jsx').includes('role="switch"'));
 assert.ok(source('app/AdminNavigation.jsx').includes('connected&&client&&<EmailNotificationsToggle'));
});
