import React,{useCallback,useEffect,useState} from 'react';

export default function EmailNotificationsToggle({client}){
  const [enabled,setEnabled]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const load=useCallback(async()=>{
    const {data,error}=await client.from('staff_email_settings').select('enabled').eq('id',1).single();
    if(error){setError('Could not load email settings.');setEnabled(null);return;}
    setEnabled(data.enabled);setError('');
  },[client]);
  useEffect(()=>{void load();const focus=()=>{void load();};window.addEventListener('focus',focus);return()=>window.removeEventListener('focus',focus);},[load]);
  async function change(){
    if(busy||enabled===null)return;
    const next=!enabled;
    setBusy(true);setError('');
    try{
      const {data,error}=await client.from('staff_email_settings').update({enabled:next}).eq('id',1).select('enabled').single();
      if(error)throw error;
      setEnabled(data.enabled);window.dispatchEvent(new Event('staff-email-settings-changed'));
    }catch(err){setError(err.message||'Could not update email settings.');}
    finally{setBusy(false);}
  }
  return <div className="mt-2 space-y-1 border-t border-slate-200 px-2 pt-3">
    <div className="flex items-center justify-between gap-2">
      <span id="email-notification-label" className="text-xs font-medium text-slate-700">Email notifications</span>
      <button type="button" role="switch" aria-labelledby="email-notification-label" aria-checked={enabled===true}
        disabled={busy||enabled===null} onClick={change}
        className={'relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50 '+(enabled?'bg-blue-700':'bg-slate-300')}>
        <span className={'absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform '+(enabled?'translate-x-4':'')}/>
      </button>
    </div>
    <p role="status" className="text-[11px] text-slate-500">{enabled===null?'Unavailable':enabled?'On · All events':'Off · Logs only'}</p>
    {error&&<p role="alert" className="text-xs text-red-700">{error} <button type="button" className="underline" onClick={load}>Retry</button></p>}
  </div>;
}
