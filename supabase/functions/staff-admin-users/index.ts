// Supabase Edge Function: staff-admin-users
// Deploy using Supabase Dashboard > Edge Functions > Deploy a new function > Via Editor.
// Service credentials are read only from Supabase's server-side environment.
// NEVER add service/secret keys to GitHub or to the browser build.
import {createClient} from 'npm:@supabase/supabase-js@2';

// Permit the previous GitHub Pages host during migration and the new Pages host.
// This is an origin allowlist, not an authentication mechanism; the JWT and
// database admin-role checks below remain mandatory for every privileged action.
const allowedOrigins=new Set([
  'https://pedrogomeslcb.github.io',
  'https://staff-travel-3xn.pages.dev',
  'https://staffplanner.pages.dev',
]);
const corsBase={
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
  'Content-Type':'application/json',
  'Cache-Control':'no-store',
  'Vary':'Origin',
};
const departments=['TMO','Cost Excellence','Safety First','Revenue Enhancement','Operational & Organizational Efficiency'];
const accountTypes=['user','freelancer','admin'];
const accountType=person=>person.role==='admin'?'admin':person.is_freelancer?'freelancer':'user';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async request=>{
  const origin=request.headers.get('origin');
  const cors={...corsBase,...(allowedOrigins.has(origin)?{'Access-Control-Allow-Origin':origin}:{})};
  const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:cors});
  if(origin && !allowedOrigins.has(origin))
    return reply(403,{error:'Origin not allowed.'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(request.method!=='POST')return reply(405,{error:'Method not allowed.'});

  try {
    const url=Deno.env.get('SUPABASE_URL');
    const allKeys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
    const secretKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||
      Object.values(allKeys).find(v=>typeof v==='string' && v.startsWith('sb_secret_'));
    if(!url||!secretKey)return reply(503,{error:'Server-side admin credentials are not configured.'});
    const admin=createClient(url,secretKey,{auth:{autoRefreshToken:false,persistSession:false}});

    const token=request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    if(!token)return reply(401,{error:'Sign in first.'});
    const {data:{user},error:verifyError}=await admin.auth.getUser(token);
    if(verifyError||!user)return reply(401,{error:'Session is invalid or expired.'});

    const {data:actor,error:actorError}=await admin.from('staff_profiles')
      .select('role,is_primary_admin,is_freelancer,admin_requested,requested_account_type,account_request_status').eq('user_id',user.id).maybeSingle();
    if(actorError||!actor||!['user','admin'].includes(actor.role))return reply(403,{error:'Registered staff access is required.'});
    const body=await request.json();
    const action=String(body?.action||'');
    // Self-service actions are bound to the verified JWT identity, never a supplied user ID.
    if(action==='set_own_department'){
      const department=body.department===''||body.department===null?null:body.department;
      if(department!==null&&!departments.includes(department))return reply(400,{error:'Choose a valid department.'});
      const {error}=await admin.from('staff_profiles').update({department}).eq('user_id',user.id);
      if(error)throw error;
      return reply(200,{ok:true});
    }
    if(action==='request_account_type'){
      const requested=body.accountType;
      if(actor.is_primary_admin)return reply(403,{error:'The primary admin account is protected.'});
      if(!accountTypes.includes(requested)||requested===accountType(actor))return reply(400,{error:'Choose a different account type.'});
      if(actor.admin_requested||actor.account_request_status==='pending')return reply(409,{error:'An account type request is already pending.'});
      const {data,error}=await admin.from('staff_profiles')
        .update({requested_account_type:requested,account_request_status:'pending'})
        .eq('user_id',user.id).eq('role',actor.role).eq('is_freelancer',actor.is_freelancer).eq('admin_requested',false)
        .or('account_request_status.is.null,account_request_status.neq.pending').select('user_id').maybeSingle();
      if(error)throw error;
      if(!data)return reply(409,{error:'Your account changed. Reload and try again.'});
      return reply(200,{ok:true});
    }
    if(actor?.role!=='admin')return reply(403,{error:'Admin access is required.'});
    const isPrimary=actor.is_primary_admin===true;
    const targetId=String(body?.userId||'');
    if(!uuid.test(targetId))return reply(400,{error:'Invalid user identifier.'});

    const {data:target,error:targetError}=await admin.from('staff_profiles')
      .select('user_id,role,is_primary_admin,display_name,username,staff_code,admin_requested,is_freelancer,requested_account_type,account_request_status')
      .eq('user_id',targetId).maybeSingle();
    if(targetError||!target)return reply(404,{error:'User account not found.'});
    // Department is a descriptive tag, not a permission. It may also be set
    // for the primary administrator; sensitive account actions remain blocked.
    if(target.is_primary_admin && action!=='set_department')
      return reply(403,{error:'The primary admin account is protected.'});

    if(action==='delete_user'){
      if(targetId===user.id)return reply(403,{error:'You cannot delete your own account.'});
      if(target.role==='admin'&&!isPrimary)
        return reply(403,{error:'Only the primary admin can delete other admins.'});
      const {error}=await admin.auth.admin.deleteUser(targetId);
      if(error)throw error;
      // staff_profiles deletes on CASCADE; hotel history is retained without its FK.
      return reply(200,{ok:true});
    }
    if(action==='reset_password'){
      if(!isPrimary)return reply(403,{error:'Only the primary admin can reset passwords.'});
      const password=body.password;
      if(typeof password!=='string'||password.length<6||password.length>128)
        return reply(400,{error:'Password must contain 6–128 characters.'});
      const {error}=await admin.auth.admin.updateUserById(targetId,{password});
      if(error)throw error;
      return reply(200,{ok:true});
    }
    if(action==='set_holiday_country'){
      if(!['DE','BR'].includes(body.country))return reply(400,{error:'Invalid holiday calendar.'});
      const {error}=await admin.from('staff_profiles').update({holiday_country:body.country}).eq('user_id',targetId);
      if(error)throw error;
      return reply(200,{ok:true});
    }
    if(action==='set_schedule_visibility'){
      if(typeof body.hidden!=='boolean')return reply(400,{error:'Invalid schedule visibility.'});
      const {error}=await admin.from('staff_profiles')
        .update({schedule_hidden:body.hidden}).eq('user_id',targetId);
      if(error)throw error;
      return reply(200,{ok:true});
    }
    if(action==='set_department'){
      const value=body.department;
      const department=value===''||value===null?null:value;
      if(department!==null && !departments.includes(department))
        return reply(400,{error:'Choose a valid department.'});
      const {error}=await admin.from('staff_profiles')
        .update({department}).eq('user_id',targetId);
      if(error)throw error;
      return reply(200,{ok:true});
    }
    if(action==='set_staff_code'){
      const staffCode=String(body.staffCode||'').trim().toUpperCase();
      if(staffCode.length>32)return reply(400,{error:'Staff code is too long.'});
      const {error}=await admin.from('staff_profiles')
        .update({staff_code:staffCode||null}).eq('user_id',targetId);
      if(error)throw error;
      return reply(200,{ok:true});
    }
    if(action==='approve_account_type'||action==='reject_account_type'){
      if(targetId===user.id)return reply(403,{error:'You cannot approve your own account.'});
      const requested=target.requested_account_type;
      if(target.account_request_status!=='pending'||!accountTypes.includes(requested)||body.accountType!==requested)
        return reply(409,{error:'This account type request is no longer pending.'});
      const approve=action==='approve_account_type';
      const changes=approve?{role:requested==='admin'?'admin':'user',is_freelancer:requested==='freelancer',admin_requested:false,account_request_status:'approved'}:{account_request_status:'rejected'};
      const {data,error}=await admin.from('staff_profiles').update(changes)
        .eq('user_id',targetId).eq('requested_account_type',requested).eq('account_request_status','pending')
        .eq('role',target.role).eq('is_freelancer',target.is_freelancer).select('user_id').maybeSingle();
      if(error)throw error;
      if(!data)return reply(409,{error:'This account type request is no longer pending.'});
      return reply(200,{ok:true});
    }
    if(action==='approve_admin'||action==='reject_admin'){
      if(targetId===user.id)return reply(403,{error:'You cannot approve your own account.'});
      if(target.role!=='user'||!target.admin_requested)return reply(409,{error:'This admin request is no longer pending.'});
      const {data,error}=await admin.from('staff_profiles')
        .update({role:action==='approve_admin'?'admin':'user',is_freelancer:false,admin_requested:false,requested_account_type:'admin',account_request_status:action==='approve_admin'?'approved':'rejected'})
        .eq('user_id',targetId).eq('role','user').eq('admin_requested',true)
        .select('user_id').maybeSingle();
      if(error)throw error;
      if(!data)return reply(409,{error:'This admin request is no longer pending.'});
      return reply(200,{ok:true});
    }
    if(action==='set_role'){
      // All admins may promote or demote other accounts; nobody may alter
      // the primary admin or their own role. Access is checked server-side.
      if(targetId===user.id)return reply(403,{error:'You cannot change your own role.'});
      if(!['admin','user','freelancer'].includes(body.role))return reply(400,{error:'Invalid role.'});
      const {error}=await admin.from('staff_profiles')
        .update({role:body.role==='admin'?'admin':'user',is_freelancer:body.role==='freelancer',admin_requested:false,requested_account_type:null,account_request_status:null}).eq('user_id',targetId);
      if(error)throw error;
      return reply(200,{ok:true});
    }
    return reply(400,{error:'Unknown action.'});
  }catch(error){
    // Deliberately do not return secrets or internal stack traces.
    return reply(400,{error: String(error?.message||'Unable to complete operation.').slice(0,300)});
  }
});
