import React,{useMemo,useState} from 'react';
import {display,iso,resolveScheduleDay,SCHEDULE_CATEGORIES,OFF_PROJECT_LABEL,isWeekend} from '../lib/planner.mjs';
import {annualLimit,countryYearBreakdown} from '../lib/country-days.mjs';
import {buildTransferPlan} from '../lib/transfer-plan.mjs';
import {Plane,BedDouble,Car,CheckCircle2,Circle,CalendarDays,MapPin,Users,ChevronDown,Pencil,ArrowRight} from 'lucide-react';
import {formatDate} from './view-preferences';

export function hotelStatus(t){
  if(t.canceledAt)return ['Canceled','bg-slate-100 text-slate-700'];
  if(t.archivedAt)return ['Archived','bg-slate-100 text-slate-700'];
  if(t.needsReview)return ['Reconfirmation required','bg-amber-50 text-amber-900'];
  if(t.confirmationNumber)return ['Confirmed','bg-emerald-50 text-emerald-800'];
  if(t.hotelRequested)return ['Booking requested','bg-blue-50 text-blue-800'];
  return ['Submitted · awaiting hotel request','bg-amber-50 text-amber-900'];
}
export function HotelProgress({trip,onRequested,onConfirmation,busy=false}){
  const confirmed=Boolean(trip.confirmationNumber&&!trip.needsReview),requested=Boolean(trip.hotelRequested||trip.confirmationNumber);
  const stepIcon=checked=><span className={checked?'text-emerald-700':'text-slate-400'} aria-hidden="true">{checked?<CheckCircle2 size={19}/>:<Circle size={19}/>}</span>;
  const stepClass='flex min-h-9 items-center gap-1.5 rounded-md px-1.5 text-left text-xs font-medium sm:text-sm';
  return <div className="mt-3 rounded-lg border bg-slate-50 p-3" aria-label="Hotel booking progress">
    <div className="grid grid-cols-3 gap-1">
      <div className={stepClass} aria-label="Submitted, completed">{stepIcon(true)}<span>Submitted</span></div>
      {onRequested?<button type="button" aria-pressed={requested} aria-label={'Requested: '+trip.person} disabled={busy||Boolean(trip.confirmationNumber)} title={trip.confirmationNumber?'A confirmation number is already recorded.':requested?'Mark as not requested':'Mark as requested'} onClick={()=>onRequested(!requested)} className={stepClass+' hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed'}>{stepIcon(requested)}<span>Requested</span></button>:<div className={stepClass} aria-label={'Requested, '+(requested?'completed':'pending')}>{stepIcon(requested)}<span>Requested</span></div>}
      {onConfirmation?<button type="button" disabled={busy} onClick={onConfirmation} aria-label={'Confirmed, '+(confirmed?'completed':'pending')+'. Edit confirmation number'} title="Edit confirmation number" className={stepClass+' hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed'}>{stepIcon(confirmed)}<span>Confirmed</span></button>:<div className={stepClass} aria-label={'Confirmed, '+(confirmed?'completed':'pending')}>{stepIcon(confirmed)}<span>Confirmed</span></div>}
    </div>
    <p className="mt-1 text-xs text-slate-600">{trip.needsReview?'Changes require reconfirmation.':confirmed?'Hotel confirmation recorded.':requested?'Awaiting hotel confirmation.':'Awaiting request to hotel.'}</p>
  </div>;
}
export function Status({value}){return <span className={'inline-block rounded-md px-2 py-1 text-xs font-medium '+value[1]}>{value[0]}</span>;}
const secondary='rounded-lg border px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50';
function legStatus(entry){
  if(!entry)return ['Details unavailable','bg-slate-100 text-slate-700'];
  if(entry.transfer.needsReview)return ['Review required','bg-amber-50 text-amber-900'];
  if(entry.transfer.status==='canceled')return ['Canceled','bg-slate-100 text-slate-700'];
  if(entry.transfer.status==='completed')return ['Completed','bg-slate-100 text-slate-700'];
  if(!entry.seated)return ['Awaiting driver','bg-amber-50 text-amber-900'];
  return [entry.transfer.status==='confirmed'?'Confirmed':'Driver assigned','bg-emerald-50 text-emerald-800'];
}
function JourneyStep({number,icon:Icon,label,children,action}){
  return <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col gap-2">
    <div className="flex items-center justify-between gap-2"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-800"><Icon size={18} aria-hidden="true"/></span><span className="text-[11px] font-semibold tabular-nums text-slate-500">{String(number).padStart(2,'0')}</span></div>
    <h4 className="text-xs font-medium text-slate-500">{label}</h4>
    <div className="flex-1 space-y-1 text-sm text-slate-900">{children}</div>
    {action&&<div className="mt-auto pt-1">{action}</div>}
  </div>;
}
const detailAction='inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-50';
const destination=t=>t.outDestination==='NBJ'?'Luanda':t.outDestination||'Trip';
const travelWindow=t=>formatDate(t.outDate||t.checkin)+' – '+formatDate(t.returnDate||t.checkout);
const timeLabel=(date,time)=>[formatDate(date),time].filter(Boolean).join(' · ');
export default function Overview({user,people,trips,countryTrips,countryLimited,schedule,presence,transferTrips,allocations,drivers,passengersReady,ready,busy,onPlan,onEdit,onNavigate,onHotel,onTransfer}){
  const today=iso(new Date()),year=Number(today.slice(0,4));
  const [history,setHistory]=useState(false);
  const [copied,setCopied]=useState('');
  const mine=trips.filter(t=>t.userId===user.id).sort((a,b)=>(a.outDate||a.checkin||'').localeCompare(b.outDate||b.checkin||''));
  const upcoming=mine.filter(t=>!t.canceledAt&&!t.archivedAt&&(t.returnDate||t.checkout||'')>=today);
  const past=mine.filter(t=>!upcoming.includes(t)).reverse();
  const total=countryYearBreakdown(mine,user.id,year,today);
  const scheduleCategory=SCHEDULE_CATEGORIES.find(c=>c[0]===resolveScheduleDay(schedule,presence,user.id,today)?.status);
  const scheduleLabel=scheduleCategory?.[1]||(isWeekend(today)?'Weekend':OFF_PROJECT_LABEL);
  const onsite=people.filter(p=>!p.deletedAt&&!p.isPrimaryAdmin&&!p.scheduleHidden&&['onsite','onsite-half'].includes(resolveScheduleDay(schedule,presence,p.id,today)?.status));
  const groups=useMemo(()=>buildTransferPlan(transferTrips,{period:'all',allocations,drivers:drivers??[]}).days.flatMap(d=>d.groups),[transferTrips,allocations,drivers]);
  const copy=async value=>{try{await navigator.clipboard.writeText(value);setCopied('Confirmation number copied.');}catch{setCopied('Could not copy. Select the confirmation number to copy manually.');}};
  const transferStep=(t,leg,number)=>{
    const arrival=leg==='arrival';
    const group=groups.find(g=>g.entries.some(e=>e.trip.id===t.id&&e.leg===leg));
    const entry=group?.entries.find(e=>e.trip.id===t.id&&e.leg===leg);
    return <JourneyStep number={number} icon={Car} label={arrival?'Airport to hotel':'Hotel to airport'} action={group&&<button type="button" className={detailAction} onClick={()=>onTransfer(group.key)}>Details <ArrowRight size={12} aria-hidden="true"/></button>}>
      <p className="font-semibold">{group?.time||(arrival?t.outTime:t.pickupTime)||'Time pending'}</p>
      <p className="text-xs text-slate-600">{formatDate(group?.date||(arrival?t.outDate:t.pickupDate))}</p>
      {group&&<p className="break-words text-xs text-slate-600">{group.drivers.filter(d=>d.passengers.includes(t.person)).map(d=>d.name).join(', ')||'Driver not assigned'}</p>}
      <Status value={passengersReady&&drivers?legStatus(entry):['Check Transfers','bg-slate-100 text-slate-700']}/>
    </JourneyStep>;
  };
  const itinerary=t=><div className="space-y-3">
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5" aria-label="Trip itinerary">
      <JourneyStep number={1} icon={Plane} label="Arrival flight">
        <p className="font-semibold break-words">{t.outFlight||'Flight pending'}</p>
        <p className="font-medium text-blue-900">{[t.outOrigin,t.outDestination].filter(Boolean).join(' → ')||'Route pending'}</p>
        <p className="text-xs text-slate-600">{timeLabel(t.outDate,t.outTime)}</p>
      </JourneyStep>
      {transferStep(t,'arrival',2)}
      <JourneyStep number={3} icon={BedDouble} label="Hotel stay" action={<button type="button" className={detailAction} onClick={()=>onHotel(t.id)}>Details <ArrowRight size={12} aria-hidden="true"/></button>}>
        <p className="font-semibold">{formatDate(t.checkin)}</p>
        <p className="text-xs text-slate-600">to {formatDate(t.checkout)}</p>
        <Status value={hotelStatus(t)}/>
        {t.confirmationNumber&&<div className="pt-1"><p className="text-xs text-slate-500">Confirmation</p><p className="break-all font-medium">{t.confirmationNumber}</p><button type="button" className="mt-1 text-xs font-medium text-blue-800 hover:underline" onClick={()=>copy(t.confirmationNumber)}>Copy</button></div>}
      </JourneyStep>
      {transferStep(t,'return',4)}
      <JourneyStep number={5} icon={Plane} label="Departure flight">
        <p className="font-semibold break-words">{t.returnFlight||'Flight pending'}</p>
        <p className="font-medium text-blue-900">{[t.returnOrigin,t.returnDestination].filter(Boolean).join(' → ')||'Route pending'}</p>
        <p className="text-xs text-slate-600">{timeLabel(t.returnDate,t.returnTime)}</p>
      </JourneyStep>
    </div>
    <div className="flex justify-end"><button type="button" className={secondary+' inline-flex items-center gap-2'} disabled={busy} onClick={()=>onEdit(t)}><Pencil size={14} aria-hidden="true"/>Edit trip</button></div>
  </div>;
  const tripCard=(t,featured=false)=>{
    const active=!t.archivedAt&&!t.canceledAt;
    if(featured)return <article key={t.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Featured trip">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-blue-50/70 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white"><MapPin size={22} aria-hidden="true"/></span><div><p className="text-xs font-semibold text-blue-800">{(t.outDate||t.checkin)<=today?'Current trip':'Next trip'}</p><h3 className="text-xl font-semibold text-slate-900">{destination(t)}</h3><p className="mt-0.5 text-sm text-slate-700">{travelWindow(t)}</p></div></div>
        <Status value={hotelStatus(t)}/>
      </header>
      <div className="bg-slate-50/60 p-3 sm:p-4">{active&&itinerary(t)}</div>
    </article>;
    const summary=<><div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><MapPin size={17} aria-hidden="true"/></span><div className="min-w-0"><h3 className="font-semibold text-slate-900">{destination(t)}</h3><p className="text-xs text-slate-600">{travelWindow(t)}</p></div></div><div className="flex items-center gap-2"><Status value={hotelStatus(t)}/>{active&&<ChevronDown size={16} className="shrink-0 text-slate-500 group-open:rotate-180" aria-hidden="true"/>}</div></>;
    return active?<details key={t.id} className="group rounded-xl border border-slate-200 bg-white"><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-3.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">{summary}</summary><div className="border-t bg-slate-50/60 p-3">{itinerary(t)}</div></details>:<article key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3.5">{summary}</article>;
  };
  return <div className="space-y-4">
    <section className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold text-slate-900">My overview</h2><button type="button" disabled={busy||!ready} className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50" onClick={onPlan}>Plan a trip</button></section>
    {ready&&<>
      <div className="grid gap-3 md:grid-cols-3" aria-label="Overview summary">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:col-span-2" aria-label="Days in country"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><CalendarDays size={17} className="text-blue-700" aria-hidden="true"/>Days in country · {year}</h3><span className="text-xs text-slate-500">{total.total} / {annualLimit} days</span></div>
          <div className="mt-3 grid grid-cols-3 divide-x divide-slate-200 rounded-lg bg-slate-50 py-2.5">{[['Completed',total.completed,'text-emerald-800'],['Planned',total.planned,'text-blue-800'],['Remaining',Math.max(0,total.remaining),total.remaining<0?'text-red-700':'text-slate-900']].map(([name,value,color])=><div key={name} className="px-2.5 sm:px-4"><p className="text-xs text-slate-600">{name}</p><p className={'mt-0.5 text-2xl font-semibold tabular-nums '+color}>{value}</p></div>)}</div>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={total.total+' of '+annualLimit+' days used or planned'}><div className="bg-emerald-700" style={{width:Math.min(100,total.completed/annualLimit*100)+'%'}}/><div className="bg-blue-600" style={{width:Math.max(0,Math.min(annualLimit-total.completed,total.planned)/annualLimit*100)+'%'}}/></div>
          <p className="mt-1.5 text-xs text-slate-500">Calendar days · Annual allowance</p>
          {total.total>=75&&<p role="status" className="mt-2 text-sm font-medium text-amber-900">{total.remaining<0?Math.abs(total.remaining)+' days over the allowance.':total.total>=90?'Annual allowance reached.':total.total>=85?'Near the annual allowance.':'Monitor your remaining allowance.'}</p>}
          {countryLimited&&<p className="mt-2 text-xs text-slate-600">Only your flight dates are available.</p>}
        </section>
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Today"><h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><CalendarDays size={17} className="text-blue-700" aria-hidden="true"/>Today <span className="ml-auto text-xs font-normal text-slate-500">{formatDate(today)}</span></h3>
          <p className="mt-3 flex items-center gap-2 text-lg font-semibold text-slate-900"><span className="size-3 shrink-0 rounded-full border border-slate-300" style={{backgroundColor:scheduleCategory?.[2]||'#e2e8f0'}} aria-hidden="true"/>{scheduleLabel}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-slate-600"><Users size={15} aria-hidden="true"/>{onsite.length} team {onsite.length===1?'member':'members'} onsite</p>
          {onsite.length>0&&<details className="mt-2 text-xs"><summary className="cursor-pointer text-blue-800">View names</summary><ul className="mt-2 space-y-1">{onsite.map(p=><li key={p.id}>{p.name}</li>)}</ul></details>}
          <div className="mt-auto pt-3"><button type="button" className={detailAction} onClick={()=>onNavigate('planner')}>Open schedule <ArrowRight size={12} aria-hidden="true"/></button></div>
        </section>
      </div>
      {upcoming.length>0&&tripCard(upcoming[0],true)}
      <section className="space-y-2.5">
        {(upcoming.length>1||!upcoming.length)&&<h2 className="text-base font-semibold text-slate-900">{upcoming.length>1?'Other upcoming trips':'My trips'}</h2>}
        {upcoming.length?upcoming.slice(1).map(t=>tripCard(t)):<div className="rounded-xl border bg-white p-6 text-center"><h3 className="font-medium">No upcoming trips</h3><p className="mt-1 text-sm text-slate-600">Plan a trip to get started.</p></div>}
        <button type="button" className={secondary} aria-expanded={history} onClick={()=>setHistory(v=>!v)}>{history?'Hide':'Show'} past and canceled trips ({past.length})</button>
        {history&&past.map(t=>tripCard(t))}<p role="status" className="text-sm text-slate-600">{copied}</p>
      </section>
    </>}
  </div>;
}
