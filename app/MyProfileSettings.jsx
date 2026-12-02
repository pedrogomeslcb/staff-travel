import React,{useCallback,useEffect,useState} from 'react';
import {accountTypeOf,accountLabel} from '../lib/account-types.mjs';
import DepartmentSelect from './DepartmentSelect';

const types=[['user','User'],['freelancer','Freelancer'],['admin','Admin']];
const typeLabel=type=>types.find(([value])=>value===type)?.[1]||'';
const button='rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-40';

export default function MyProfileSettings({client,user,onChange}){
  const [profile,setProfile]=useState(null),[departmentDraft,setDepartmentDraft]=useState(null),[typeDraft,setTypeDraft]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const refresh=useCallback(async()=>{
    const {data,error}=await client.from('staff_profiles').select('role,is_freelancer,is_primary_admin,department,admin_requested,requested_account_type,account_request_status').eq('user_id',user.id).single();
    if(error){setError(error.message);return;}
    setProfile(data);
  },[client,user.id]);
  useEffect(()=>{
    void refresh();
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000);
    const focus=()=>{void refresh();};
    window.addEventListener('focus',focus);
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',focus);};
  },[refresh]);
  async function save(action,body,success){
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      const {data,error}=await client.functions.invoke('staff-admin-users',{body:{action,...body}});
      if(error||data?.error){let detail;try{detail=await error?.context?.json();}catch{}throw new Error(detail?.error||data?.error||error?.message||'Could not save changes.');}
      setMessage(success);setDepartmentDraft(null);setTypeDraft('');await refresh();if(onChange)await onChange();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  const current=accountTypeOf(profile||user),pending=profile?.admin_requested||profile?.account_request_status==='pending';
  const requested=profile?.admin_requested?'admin':profile?.requested_account_type;
  const department=departmentDraft??profile?.department??'';
  return <div className="space-y-4">
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <DepartmentSelect value={department} onChange={setDepartmentDraft} disabled={busy||!profile}/>
      <div className="mt-3 flex justify-end"><button type="button" className={button} disabled={busy||!profile||department===(profile.department||'')} onClick={()=>save('set_own_department',{department},'Department updated.')}>Save department</button></div>
    </div>
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900">Account type</h3><span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-800">Current: {accountLabel(profile||user)}</span></div>
      {pending?<p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Awaiting approval: {typeLabel(requested)}. Your current account type remains active.</p>:profile?.is_primary_admin?<p className="text-xs text-slate-500">The primary administrator account is protected.</p>:<>
        {profile?.account_request_status==='rejected'&&<p role="status" className="rounded-lg bg-slate-100 p-2 text-xs text-slate-700">Previous request for {typeLabel(requested)} was rejected.</p>}
        {profile?.account_request_status==='approved'&&<p role="status" className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">Your request for {typeLabel(requested)} was approved.</p>}
        <label className="block text-xs text-slate-600">Request a different account type<select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm" value={typeDraft} disabled={busy||!profile} onChange={e=>setTypeDraft(e.target.value)}><option value="">Choose account type</option>{types.filter(([value])=>value!==current).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <p className="text-xs text-slate-500">Changes require administrator approval.</p>
        <div className="flex justify-end"><button type="button" className={button} disabled={busy||!profile||!typeDraft||typeDraft===current} onClick={()=>save('request_account_type',{accountType:typeDraft},'Request submitted for approval.')}>Request change</button></div>
      </>}
    </div>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    {message&&<p role="status" className="text-sm text-emerald-800">{message}</p>}
  </div>;
}
