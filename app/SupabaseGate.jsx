import React,{useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/supabase-client.mjs';
import StaffPlanner from './StaffPlanner';
import {formatLoginName} from '../lib/login-name.mjs';
import {workspaceHeader} from '../lib/account-types.mjs';
import DepartmentSelect from './DepartmentSelect';

const input='w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm';
const button='rounded-lg bg-blue-700 px-4 py-2.5 text-white disabled:opacity-50';
const usernameDomain='users.staff-travel.example.com';

// Supabase Auth natively signs in with an email or phone number, not a username.
// Usernames are mapped to reserved-domain identifiers; colleagues never need an email inbox.
function signInIdentifier(value) {
  const identifier=value.trim().toLowerCase();
  if(identifier.includes('@')) {
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier))throw new Error('Enter a valid administrator email.');
    return identifier;
  }
  if(!/^[a-z0-9][a-z0-9._/-]{1,31}$/.test(identifier))
    throw new Error('Enter a valid username (e.g. P/GOM).');
  return identifier+'@'+usernameDomain;
}

function usernameFromName(name) {
  const words=name.trim().split(/\s+/).filter(Boolean);
  if(words.length<2)return '';
  const letters=word=>word.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/gi,'');
  const first=letters(words[0]),last=letters(words[words.length-1]);
  return first&&last?(first[0]+'/'+last.slice(0,3)).toUpperCase():'';
}

export default function SupabaseGate() {
  const [identity,setIdentity]=useState(undefined);
  const [loginName,setLoginName]=useState('');
  const [view,setView]=useState('login');
  const [accountType,setAccountType]=useState('user');
  const [department,setDepartment]=useState('');
  const [fullName,setFullName]=useState('');
  const generatedUsername=usernameFromName(fullName);
  const [teamCode,setTeamCode]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [notice,setNotice]=useState('');
  const [password,setPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const [remember,setRemember]=useState(()=>{try{return sessionStorage.getItem('staff-session-only')!=='1';}catch{return false;}});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const loadIdentity=useCallback(async()=>{
    if(!supabase)return;
    const {data:{user},error:authError}=await supabase.auth.getUser();
    if(authError||!user){setIdentity(null);return;}
    const {data:profile,error:profileError}=await supabase.from('staff_profiles')
      .select('role,display_name,is_primary_admin,username,is_freelancer,admin_requested,schedule_hidden').eq('user_id',user.id).maybeSingle();
    if(profileError){setIdentity(null);setError('Could not check account permissions: '+profileError.message);return;}
    if(!profile||!['admin','user'].includes(profile.role)){
      setIdentity(null);
      setError('This account is not registered in staff_profiles. Ask an administrator to grant access.');
      return;
    }
    setError('');
    setIdentity({
      id:user.id,
      name:profile.display_name||profile.username||user.email?.split('@')[0]||'Staff',
      role:profile.role,
      isFreelancer:profile.is_freelancer===true,
      adminRequested:profile.admin_requested===true,
      scheduleHidden:profile.schedule_hidden===true,
      isPrimaryAdmin:profile.is_primary_admin===true,
      username:profile.username?.toUpperCase()||null,
    });
  },[]);
  useEffect(()=>{
    if(!supabase)return;
    let active=true;
    const refresh=()=>{if(active)void loadIdentity().catch(err=>{if(active){setIdentity(null);setError(err.message);}});};
    refresh();
    const {data:{subscription}}=supabase.auth.onAuthStateChange(()=>{setTimeout(refresh,0);});
    window.addEventListener('focus',refresh);
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},30000);
    return ()=>{active=false;subscription.unsubscribe();window.removeEventListener('focus',refresh);window.clearInterval(timer);};
  },[loadIdentity]);
  async function login(event){
    event.preventDefault();
    setBusy(true);setError('');
    try {
      const email=signInIdentifier(loginName);
      sessionStorage.setItem('staff-session-only',remember?'0':'1');
      const {error:loginError}=await supabase.auth.signInWithPassword({email,password});
      if(loginError)setError(loginError.message);
      else await loadIdentity();
    }catch(err){setError(err.message);}
    finally {setPassword('');setBusy(false);}
  }
  async function register(event) {
    event.preventDefault();
    setError('');setNotice('');
    const username=generatedUsername;
    if(!username){setError('Enter your first and last name to generate a username.');return;}
    if(password.length<6){setError('Choose a password with at least 6 characters.');return;}
    if(password!==confirmPassword){setError('Passwords do not match.');return;}
    if(!teamCode.trim()){setError('Enter the team access code.');return;}
    setBusy(true);
    try {
      sessionStorage.setItem('staff-session-only','0');
      const {data,error:signupError}=await supabase.auth.signUp({
        email:signInIdentifier(username),
        password,
        options:{data:{full_name:fullName.trim(),team_access_code:teamCode.trim(),requested_role:accountType,department:department||null}},
      });
      if(signupError)throw signupError;
      setLoginName(generatedUsername);
      setPassword('');setConfirmPassword('');setTeamCode('');setAccountType('user');setDepartment('');
      if(!data.session){
        setNotice('Your account was created, but sign-in is not available yet. Contact a Staff Planner administrator.');
        setView('login');
      }else {
        await loadIdentity();
      }
    } catch(err) {
      setError(err.message||'Could not create account. Check your username and team access code.');
    } finally {setBusy(false);}
  }
  async function signOut(){
    setBusy(true);
    const {error:logoutError}=await supabase.auth.signOut();
    if(logoutError)setError(logoutError.message);
    else {setIdentity(null);setPassword('');setShowPassword(false);}
    setBusy(false);
  }
  if(!supabase)return <div className="mx-auto mt-20 max-w-xl rounded-xl border bg-white p-8 text-sm text-red-800">
    The Supabase connection is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
    as GitHub Actions repository variables, then rerun the publish workflow.
  </div>;
  if(identity===undefined)return <div className="p-8 text-center text-sm">Checking account permissions…</div>;
  if(identity)return <StaffPlanner key={identity.id+'-'+identity.role+'-'+identity.isPrimaryAdmin+'-'+identity.isFreelancer+'-'+identity.adminRequested+'-'+identity.scheduleHidden+'-'+identity.name} mode="supabase"
    initialUser={identity} loginName={identity.name} supabaseClient={supabase} onSupabaseSignOut={signOut}/>;
  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5">
    <div className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-7 shadow-sm">
      <h1 className="text-2xl font-semibold text-blue-900">Staff Planner</h1>
      <div className="grid grid-cols-2 rounded-lg border bg-slate-50 p-1 text-sm">
        <button type="button" className={view==='login'?'rounded-md bg-white p-2 font-semibold shadow-sm':'p-2 text-slate-600'}
          onClick={()=>{setView('login');setError('');setNotice('');setPassword('');setConfirmPassword('');setShowPassword(false);}}>Sign in</button>
        <button type="button" className={view==='register'?'rounded-md bg-white p-2 font-semibold shadow-sm':'p-2 text-slate-600'}
          onClick={()=>{setView('register');setAccountType('user');setDepartment('');setError('');setNotice('');setPassword('');setConfirmPassword('');setShowPassword(false);}}>Create account</button>
      </div>
      <form onSubmit={view==='register'?register:login} className="space-y-4">
        {view==='register'&&<>
          <label className="block text-sm">Name and last name<input type="text" required maxLength={120}
            autoComplete="name" className={input+' mt-1'} value={fullName}
            onChange={e=>setFullName(e.target.value)}/></label>
          {generatedUsername&&<p className="text-xs text-slate-600" aria-live="polite">Your username: <strong>{generatedUsername}</strong></p>}
          <fieldset className="min-w-0">
            <legend className="text-sm">Account type</legend>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {[['user','User'],['freelancer','Freelancer'],['admin','Admin']].map(([value,label])=><label key={value} className="relative min-w-0 cursor-pointer">
                <input type="radio" name="accountType" value={value} checked={accountType===value} onChange={()=>setAccountType(value)} className="peer sr-only"/>
                <span className={'flex min-h-11 items-center justify-center rounded-lg border px-1 py-2 text-center text-sm font-medium transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700 '+(accountType===value?workspaceHeader[value]+' ring-1 ring-current':'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}>{label}</span>
              </label>)}
            </div>
          </fieldset>
          <DepartmentSelect value={department} onChange={setDepartment} disabled={busy}/>
          {accountType==='admin'&&<p role="status" className="text-xs text-slate-600">Your account will start as User until an existing administrator approves your request.</p>}
        </>}
        {view==='login'&&<label className="block text-sm">Username
          <input type="text" required autoComplete="username"
            placeholder="e.g. P/GOM" className={input+' mt-1'} value={loginName}
            autoCapitalize="characters" spellCheck={false}
            onChange={e=>setLoginName(formatLoginName(e.target.value,loginName))}/></label>}
        <label className="block text-sm">Password<input type={showPassword?'text':'password'} required
          autoComplete={view==='register'?'new-password':'current-password'}
          minLength={view==='register'?6:undefined}
          className={input+' mt-1'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
        {view==='register'&&<>
          <label className="block text-sm">Confirm password<input type={showPassword?'text':'password'} required minLength={6}
            autoComplete="new-password" className={input+' mt-1'} value={confirmPassword}
            onChange={e=>setConfirmPassword(e.target.value)}/></label>
          <label className="block text-sm">Team access code<input type="password" required
            autoComplete="off" className={input+' mt-1'} value={teamCode}
            onChange={e=>setTeamCode(e.target.value)}/></label>
        </>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showPassword} onChange={e=>setShowPassword(e.target.checked)}/>Show password</label>
        {view==='register'&&confirmPassword&&password!==confirmPassword&&<p role="status" className="text-sm text-red-700">Passwords do not match.</p>}
        {view==='login'&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Keep me signed in on this device</label>}
        <button className={button+' w-full'} disabled={busy}>{busy?'Processing…':view==='register'?'Create account':'Sign in'}</button>
      </form>
      {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice&&<p role="status" className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">{notice}</p>}
      {view==='login'&&<details className="text-sm text-slate-600"><summary className="cursor-pointer font-medium text-blue-700">Forgot your password?</summary><p className="mt-2">Ask an administrator to reset your password. Share your username, never your password.</p></details>}
    </div>
  </main>;
}
