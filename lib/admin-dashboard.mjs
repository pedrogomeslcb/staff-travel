import {resolveScheduleDay,hotelNeedsCancellation} from './planner.mjs';
import {buildTransferPlan} from './transfer-plan.mjs';

const byDate=(a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||String(a.time||'').localeCompare(String(b.time||''))||String(a.name||'').localeCompare(String(b.name||''));
export function buildAdminDashboard({trips,transferTrips,allocations,drivers,people,schedule,presence,today}){
  const active=trips.filter(t=>!t.canceledAt&&!t.archivedAt);
  const tasks={request:[],confirmation:[],reconfirm:[],cancel:[],transfer:[]};
  for(const t of trips){
    if(t.archivedAt)continue;
    let kind;
    if(t.canceledAt){if(t.hotelCancellationRequired&&!t.hotelCancellationNotifiedAt)kind='cancel';}
    else if(t.needsReview)kind='reconfirm';
    else if(!hotelNeedsCancellation(t))kind='request';
    else if(!t.confirmationNumber)kind='confirmation';
    if(!kind)continue;
    tasks[kind].push({id:t.id,name:t.person,date:t.checkin,checkout:t.checkout,overdue:t.checkin<today,trip:t});
  }
  const plan=drivers?buildTransferPlan(transferTrips.filter(t=>!t.archivedAt),{period:'all',today,allocations,drivers}):null;
  const groups=plan?.days.flatMap(d=>d.groups)||[];
  for(const g of groups){
    if(!g.people||!g.attention)continue;
    tasks.transfer.push({id:g.key,name:g.entries.map(e=>e.trip.person).filter((v,i,a)=>a.indexOf(v)===i).join(', '),date:g.date,time:g.time,leg:g.leg,overdue:Boolean(g.date&&g.date<today),unseated:g.unseated,attention:g.attention,people:g.people});
  }
  Object.values(tasks).forEach(items=>items.sort(byDate));
  const onsite=people.filter(p=>!p.deletedAt&&!p.isPrimaryAdmin&&!p.scheduleHidden&&['onsite','onsite-half'].includes(resolveScheduleDay(schedule,presence,p.id,today)?.status));
  const movements=active.flatMap(t=>[
    ...(t.outDate===today?[{id:t.id+':arrival',name:t.person,time:t.outTime,flight:t.outFlight,kind:'Arrival',airport:t.outDestination}]:[]),
    ...(t.returnDate===today?[{id:t.id+':departure',name:t.person,time:t.returnTime,flight:t.returnFlight,kind:'Departure',airport:t.returnOrigin}]:[]),
  ]).sort((a,b)=>(a.time||'99:99').localeCompare(b.time||'99:99'));
  return {tasks,onsite,movements,checkins:active.filter(t=>t.checkin===today),checkouts:active.filter(t=>t.checkout===today),todayTransfers:groups.filter(g=>g.date===today),pending:Object.values(tasks).reduce((n,a)=>n+a.length,0),transferReady:Boolean(drivers)};
}

/** A single work queue, with dates (not invented deadlines) as the priority signal. */
export function dashboardActions(tasks,today,filter='all'){
  const rows=Object.entries(tasks).flatMap(([kind,items])=>items.map(item=>({
    ...item,kind,area:kind==='transfer'?'transfer':'hotel',
    timing:!item.date?'undated':item.date<today?'past':item.date===today?'today':'upcoming',
  })));
  const rank={past:0,today:1,undated:2,upcoming:3};
  return rows.filter(row=>filter==='all'||filter===row.area||
    (filter==='priority'&&['past','today','undated'].includes(row.timing)))
    .sort((a,b)=>rank[a.timing]-rank[b.timing]||byDate(a,b)||a.kind.localeCompare(b.kind)||String(a.id).localeCompare(String(b.id)));
}

export function operationsForPeriod(input,period='today'){
 const offset=period==='tomorrow'?1:0,count=period==='week'?7:1;
 const days=Array.from({length:count},(_,i)=>new Date(Date.parse(input.today+'T00:00:00Z')+(offset+i)*86400000).toISOString().slice(0,10));
 const items=days.map(today=>buildAdminDashboard({...input,today}));
 return {...items[0],onsite:[...new Map(items.flatMap(d=>d.onsite).map(p=>[p.id,p])).values()],movements:items.flatMap((d,i)=>d.movements.map(m=>({...m,date:days[i]}))),checkins:items.flatMap(d=>d.checkins),checkouts:items.flatMap(d=>d.checkouts),todayTransfers:items.flatMap(d=>d.todayTransfers)};
}

/** Calendar weeks (Monday–Sunday), using scheduled local flight dates, not transfer times. */
export function weeklyFlightMovements(trips,today){
 const dayMs=86400000,anchor=Date.parse(today+'T00:00:00Z');
 const monday=anchor-((new Date(anchor).getUTCDay()+6)%7)*dayMs;
 const isoDate=ms=>new Date(ms).toISOString().slice(0,10);
 const movements=trips.filter(t=>!t.canceledAt&&!t.archivedAt).flatMap(t=>[
   {id:t.id+':arrival',tripId:t.id,name:t.person,date:t.outDate,time:t.outTime,flight:t.outFlight,airport:t.outDestination,kind:'Arrival'},
   {id:t.id+':departure',tripId:t.id,name:t.person,date:t.returnDate,time:t.returnTime,flight:t.returnFlight,airport:t.returnOrigin,kind:'Departure'},
 ]).filter(m=>m.date&&/^\d{4}-\d{2}-\d{2}$/.test(m.date)).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'99:99').localeCompare(b.time||'99:99')||String(a.name||'').localeCompare(String(b.name||'')));
 return [0,1].map(index=>{
   const start=isoDate(monday+index*7*dayMs),end=isoDate(monday+(index*7+6)*dayMs);
   const rows=movements.filter(m=>m.date>=start&&m.date<=end);
   return {start,end,arrivals:rows.filter(m=>m.kind==='Arrival'),departures:rows.filter(m=>m.kind==='Departure')};
 });
}
