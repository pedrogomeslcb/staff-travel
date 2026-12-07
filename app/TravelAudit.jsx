'use client';
import {formatDate} from './view-preferences';

import {useEffect,useState} from 'react';
import {SCHEDULE_CATEGORIES,OFF_PROJECT_LABEL} from '../lib/planner.mjs';

export const activityLabels={
  driver_created:'Driver added',driver_updated:'Driver details updated',
  hotel_deleted:'Canceled hotel request deleted',hotel_created:'Hotel request created',hotel_edited:'Hotel request edited',
  hotel_requested:'Booking requested',hotel_unrequested:'Requested flag cleared',
  hotel_confirmed:'Hotel confirmation saved',hotel_canceled:'Hotel cancellation requested',
  hotel_notified:'Hotel notification recorded',onsite_removed:'Onsite days removed',schedule_changed:'Schedule updated',
  transfer_updated:'Transfer updated',user_created:'User account created',user_updated:'User account updated',
  user_deleted:'User account removed',membership_updated:'IHG membership updated',hotel_updated:'Hotel request updated',
};
const statusLabels=new Map(SCHEDULE_CATEGORIES.map(([id,label])=>[id,label]));
const status=value=>statusLabels.get(value)||OFF_PROJECT_LABEL;
const dateTime=new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'medium',hourCycle:'h23'});
const stamp=value=>dateTime.format(new Date(value));
const fieldValue=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?formatDate(value):value||'Empty';
const dayFormat=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'short',year:'numeric'});
const timeFormat=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const meaningful=value=>typeof value==='string'&&value.trim()&&!/^(not specified|unspecified|n\/a|unknown|—|-)$/i.test(value.trim());
const dateRange=(first,last)=>[first,last].filter((date,index,dates)=>date&&dates.indexOf(date)===index).map(date=>formatDate(date)).join(' – ');
const activityTone=kind=>kind==='hotel_canceled'||kind==='onsite_removed'?'bg-amber-50 text-amber-900':kind==='hotel_deleted'||kind==='user_deleted'?'bg-red-50 text-red-800':kind==='hotel_confirmed'||kind==='hotel_notified'?'bg-emerald-50 text-emerald-800':'bg-slate-100 text-slate-700';
function groupByDay(events){
  const groups=new Map();
  for(const event of events){
    const date=new Date(event.at);
    const day=Number.isNaN(date.getTime())?'Date unavailable':dayFormat.format(date);
    if(!groups.has(day))groups.set(day,[]);
    groups.get(day).push(event);
  }
  return [...groups];
}
function AuditRow({event,bookings}){
  const trip=event.trip;
  const context=trip?[dateRange(trip.checkin,trip.checkout),trip.hotel,trip.project].filter(meaningful):[];
  const days=event.days||[],changes=event.changes||[],hotels=event.hotels||[];
  const hasDetails=days.length>0||changes.length>0||hotels.length>0;
  const subject=event.personName&&(event.personId!==event.actorId||event.personName!==event.actorName);
  const date=new Date(event.at);
  const time=Number.isNaN(date.getTime())?'—':timeFormat.format(date);
  return <li className="grid gap-1 px-3 py-3 text-sm sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-3 sm:px-4">
    <time className="pt-0.5 text-xs tabular-nums text-slate-500" dateTime={event.at}>{time}</time>
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className={'rounded px-2 py-0.5 text-xs font-semibold '+activityTone(event.kind)}>{activityLabels[event.kind]||event.kind}</h3>
        <p className="min-w-0 break-words text-xs text-slate-600">By <span className="font-medium text-slate-800">{event.actorName}</span>{subject&&<> · For <span className="font-medium text-slate-800">{event.personName}</span></>}</p>
      </div>
      {(context.length>0||event.kind==='hotel_canceled'||days.length>0||hotels.length>0)&&<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-slate-600">
        {context.length>0&&<span className="break-words">{context.join(' · ')}</span>}
        {days.length>0&&<span>{days.length} {days.length===1?'day':'days'} changed</span>}
        {hotels.length>0&&<span className="font-medium text-amber-800">{hotels.length} linked hotel {hotels.length===1?'request':'requests'}</span>}
        {event.kind==='hotel_canceled'&&<span className={event.hotelNotificationRequired?'font-medium text-amber-800':''}>{event.hotelNotificationRequired?'Hotel notification required':'No hotel notification required'}</span>}
      </div>}
      {hasDetails&&<details className="text-xs">
        <summary className="w-fit cursor-pointer font-medium text-blue-700">Details{changes.length>0?' · '+changes.length+' '+(changes.length===1?'change':'changes'):''}</summary>
        <div className="mt-2 space-y-2 rounded-md border bg-slate-50 p-3 text-slate-700">
          {(days.length>0||changes.length>0)&&<ul className="space-y-1">
            {days.map(day=><li key={day.date}>{formatDate(day.date)} · {status(day.before)} → {status(day.after)}
              {day.before===day.after&&<span> · Manual entry {day.manualBefore||'default'} → {day.manualAfter||'default'}</span>}</li>)}
            {changes.map((change,index)=><li key={change.label+'-'+index}>{change.label}{change.before===undefined?' updated':' · '+fieldValue(change.before)+' → '+fieldValue(change.after)}</li>)}
          </ul>}
          {hotels.map(hotel=>{
            const booking=bookings.get(hotel.id);
            return <p key={hotel.id} className="rounded-md bg-amber-50 px-2.5 py-1.5 text-amber-900">
              {meaningful(hotel.hotel)?hotel.hotel+' · ':''}{hotel.status} at schedule change · {booking?.canceledAt?'Cancellation recorded '+stamp(booking.canceledAt):'Hotel request still active'}
              {booking?.hotelCancellationNotifiedAt&&' · Hotel notified '+stamp(booking.hotelCancellationNotifiedAt)}
            </p>;
          })}
        </div>
      </details>}
    </div>
  </li>;
}


export default function TravelAudit({repo,user,trips,shared,connected=false}) {
  const [events,setEvents]=useState([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const [personId,setPersonId]=useState(''),[eventType,setEventType]=useState('all'),[limit,setLimit]=useState(30),[reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError('');
    Promise.resolve().then(()=>repo.audit(user)).then(
      records=>{if(active)setEvents(records);},
      failure=>{if(active)setError(failure.message);},
    ).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[repo,user.id,user.authVersion,reload]);
  const people=new Map(),bookings=new Map(trips.map(trip=>[trip.id,trip]));
  for(const event of events) {
    if(!people.has(event.personId))people.set(event.personId,event.personName);
    if(!people.has(event.actorId))people.set(event.actorId,event.actorName);
  }
  const filtered=events.filter(event=>(!personId||event.personId===personId||event.actorId===personId)&&(eventType==='all'||event.kind===eventType));
  const groups=groupByDay(filtered.slice(0,limit));
  return <section className="space-y-4 rounded-xl border bg-white p-5">
    <div className="flex flex-wrap justify-between gap-3">
      <div><h2 className="font-semibold text-slate-900">{connected?'Activity logs':'Travel audit log'}</h2>
        <p className="mt-1 text-xs text-slate-600">{connected?'Latest 1,000 events':'Schedule and hotel activity'} · Browser time zone{shared?'':' · This browser only'}</p>
      </div>
      <button type="button" disabled={loading} className="self-start rounded-lg border px-3 py-2 text-sm text-blue-700" onClick={()=>setReload(value=>value+1)}>Refresh</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs text-slate-600">Person involved
      <select className="mt-1 w-full rounded-lg border bg-white px-2.5 py-2 text-sm text-slate-800" value={personId}
        onChange={event=>{setPersonId(event.target.value);setLimit(30);}}>
        <option value="">Everyone</option>
        {[...people].sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
    </label><label className="block text-xs text-slate-600">Activity type<select className="mt-1 w-full rounded-lg border bg-white px-2.5 py-2 text-sm text-slate-800" value={eventType} onChange={e=>{setEventType(e.target.value);setLimit(30);}}><option value="all">All activity</option>{[...new Set(events.map(e=>e.kind))].sort((a,b)=>(activityLabels[a]||a).localeCompare(activityLabels[b]||b)).map(kind=><option key={kind} value={kind}>{activityLabels[kind]||kind}</option>)}</select></label></div>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    {loading&&<p role="status" className="text-sm text-slate-600">Loading activity…</p>}
    {!loading&&!error&&!filtered.length&&<p className="text-sm text-slate-600">No activity matches this view.</p>}
    {!loading&&!error&&filtered.length>0&&<p className="text-xs text-slate-500">Showing {Math.min(limit,filtered.length)} of {filtered.length} events · Newest first</p>}
    <div className="space-y-3">
      {groups.map(([day,records])=><section key={day} className="overflow-hidden rounded-lg border border-slate-200">
        <h3 className="border-b bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 sm:px-4">{day}</h3>
        <ol className="divide-y divide-slate-100">{records.map(event=><AuditRow key={event.id} event={event} bookings={bookings}/>)}</ol>
      </section>)}
    </div>
    {filtered.length>limit&&<button type="button" className="rounded-lg border px-3 py-2 text-sm text-blue-700" onClick={()=>setLimit(value=>value+30)}>Show more</button>}
  </section>;
}
