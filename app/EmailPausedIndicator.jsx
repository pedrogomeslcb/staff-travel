import {useEffect,useState} from 'react';
export default function EmailPausedIndicator({client}){
 const [paused,setPaused]=useState(false);
 useEffect(()=>{let active=true;async function load(){const {data,error}=await client.from('staff_email_settings').select('enabled').eq('id',1).single();if(active)setPaused(!error&&data?.enabled===false);}
 void load();const timer=window.setInterval(load,30000);window.addEventListener('focus',load);window.addEventListener('staff-email-settings-changed',load);return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',load);window.removeEventListener('staff-email-settings-changed',load);};},[client]);
 return paused?<span role="status" className="rounded-md border border-white/25 bg-white/10 px-2 py-1 text-xs">Emails paused</span>:null;
}
