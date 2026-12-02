import React,{useCallback,useEffect,useState} from 'react';
import {accountLabel} from '../lib/account-types.mjs';
const requestedType=person=>person.admin_requested?'admin':person.requested_account_type;
const typeLabel=value=>({user:'User',freelancer:'Freelancer',admin:'Admin'})[value]||'Account type';

export default function AdminApprovalNotice({client,onResolved,currentUserId}){
  const [pending,setPending]=useState([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const refresh=useCallback(async()=>{
    const {data,error}=await client.from('staff_profiles')
      .select('user_id,display_name,username,role,is_freelancer,admin_requested,requested_account_type,account_request_status').or('admin_requested.eq.true,account_request_status.eq.pending')
      .order('display_name');
    if(error){setError(error.message||'Could not check pending admin requests.');return;}
    setPending(data||[]);
  },[client]);
  useEffect(()=>{
    void refresh();
    const timer=window.setInterval(()=>{void refresh();},30000);
    const focus=()=>{void refresh();};
    window.addEventListener('focus',focus);
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',focus);};
  },[refresh]);
  async function resolve(person,approve){
    if(busy)return;
    const name=person.display_name||person.username||'User';
    if(!window.confirm((approve?'Approve':'Reject')+' '+name+'’s request for '+typeLabel(requestedType(person))+'?'))return;
    setBusy(true);setError('');
    try{
      const {data,error}=await client.functions.invoke('staff-admin-users',{
        body:{action:person.admin_requested?(approve?'approve_admin':'reject_admin'):(approve?'approve_account_type':'reject_account_type'),userId:person.user_id,accountType:requestedType(person)}
      });
      if(error||data?.error){
        let detail;
        try{detail=await error?.context?.json();}catch{}
        throw new Error(detail?.error||data?.error||error?.message||'Could not resolve request.');
      }
      await refresh();
      if(onResolved)await onResolved();
    }catch(err){setError(err.message);await refresh();}
    finally{setBusy(false);}
  }
  if(!pending.length&&!error)return null;
  return <section className="mx-auto mt-4 max-w-6xl px-4 sm:px-6" aria-label="Account type approval requests">
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-slate-800">
      <h2 className="font-semibold text-amber-900">Pending account type requests ({pending.length})</h2>
      {error&&<p role="alert" className="mt-2 text-red-700">{error}</p>}
      {pending.map(person=><div key={person.user_id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-amber-200 pt-3">
        <div><p className="font-medium">{person.display_name||person.username||'User'}{person.username?' · '+person.username:''}</p><p className="mt-0.5 text-xs text-slate-600">{accountLabel(person)} → {typeLabel(requestedType(person))}</p></div>
        <div className="flex gap-2">
          <button type="button" disabled={busy||person.user_id===currentUserId} onClick={()=>resolve(person,true)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-blue-900 disabled:opacity-50">Approve</button>
          <button type="button" disabled={busy||person.user_id===currentUserId} onClick={()=>resolve(person,false)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 disabled:opacity-50">Reject</button>
        </div>
      </div>)}
    </div>
  </section>;
}
