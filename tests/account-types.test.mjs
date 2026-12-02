import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accountTypeOf,accountLabel,workspaceHeader} from '../lib/account-types.mjs';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('existing users, freelancers, pending admins and admins have distinct labels',()=>{
  assert.equal(accountLabel({role:'user'}),'User');
  assert.equal(accountLabel({role:'user',adminRequested:true}),'User');
  assert.equal(accountLabel({role:'user',isFreelancer:true}),'Freelancer');
  assert.equal(accountLabel({role:'user',is_freelancer:true}),'Freelancer');
  assert.equal(accountTypeOf({role:'admin',isFreelancer:true}),'admin');
  assert.equal(new Set(Object.values(workspaceHeader)).size,3);
});
test('signup defaults to User and sends request separately from authorization',()=>{
  const gate=source('app/SupabaseGate.jsx'),sql=source('supabase/account-types.sql');
  assert.ok(gate.includes("useState('user')"));
  assert.ok(gate.includes('requested_role:accountType'));
  assert.ok(sql.includes("values (new.id, 'user'"));
  assert.ok(sql.includes("requested_role = 'freelancer', requested_role = 'admin'"));
});
test('approval is checked server-side and only pending requests can be resolved',()=>{
  const edge=source('supabase/functions/staff-admin-users/index.ts');
  assert.ok(edge.indexOf("actor?.role!=='admin'")<edge.indexOf("if(action==='approve_admin'"));
  assert.ok(edge.includes(".eq('role','user').eq('admin_requested',true)"));
  assert.ok(edge.includes("role:action==='approve_admin'?'admin':'user'"));
  assert.ok(edge.includes('admin_requested:false'));
});

test('signup uses three equal-width radio choices with shared workspace colors',()=>{
  const gate=source('app/SupabaseGate.jsx');
  assert.ok(gate.includes("grid grid-cols-3"));
  assert.ok(gate.includes("[['user','User'],['freelancer','Freelancer'],['admin','Admin']]"));
  assert.ok(gate.includes('type="radio" name="accountType"'));
  assert.ok(gate.includes('checked={accountType===value}'));
  assert.ok(gate.includes('onChange={()=>setAccountType(value)}'));
  assert.ok(gate.includes('accountType===value?workspaceHeader[value]'));
  assert.ok(!gate.includes('select className={input+\' mt-1\'} value={accountType}'));
});

test('department options are shared and account-type requests cannot bypass approval',async()=>{
 const {departments,departmentLabel}=await import('../lib/departments.mjs');
 assert.equal(departments.length,5);assert.equal(departmentLabel(null),'Unassigned');
 assert.equal(departmentLabel('Operational & Organizational Efficiency'),'Ops & Org');
 const gate=source('app/SupabaseGate.jsx'),profile=source('app/MyProfileSettings.jsx'),edge=source('supabase/functions/staff-admin-users/index.ts'),notice=source('app/AdminApprovalNotice.jsx');
 assert.ok(gate.includes('department:department||null')&&gate.includes("const [department,setDepartment]=useState('')"));
 assert.ok(profile.includes("save('set_own_department'")&&profile.includes("save('request_account_type'"));
 const request=edge.slice(edge.indexOf("if(action==='request_account_type')"),edge.indexOf("if(actor?.role!=='admin')"));
 assert.ok(request.includes(".eq('user_id',user.id)")&&request.includes("account_request_status:'pending'"));
 assert.ok(!request.includes(".update({role:"));
 assert.ok(edge.indexOf("if(actor?.role!=='admin')")<edge.indexOf("if(action==='approve_account_type'"));
 assert.ok(edge.includes("if(targetId===user.id)")&&edge.includes(".eq('account_request_status','pending')"));
 assert.ok(notice.includes('account_request_status.eq.pending')&&notice.includes('reject_account_type'));
});
