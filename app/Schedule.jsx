'use client';

import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {MAX_SCHEDULE_CHANGES,PlannerError,SCHEDULE_BLANK,SCHEDULE_CATEGORIES,OFF_PROJECT_LABEL,iso,display,isWeekend,resolveScheduleDay,calendarWeekends} from '../lib/planner.mjs';
import {schedulePaste} from '../lib/schedule-edit.mjs';
import {WEEKEND_COLOR,dampMonthScroll,schedulePeople,timelineLayout,timelineMonthOffset,timelineMonths} from '../lib/timeline.mjs';
import {ChevronLeft,ChevronRight,SlidersHorizontal,Undo2,X} from 'lucide-react';
import {summarizeSchedule} from '../lib/schedule-totals.mjs';
import {Popover,PopoverTrigger,PopoverContent} from '@/components/ui/popover';
import CountryDays from './CountryDays';
import ScheduleTotals from './ScheduleTotals';
import {reportScope,reportYearDate} from '../lib/schedule-report-scope.mjs';
import ScheduleDay from './ScheduleDay';
import {useViewPreference,formatDate} from './view-preferences';

const todayColumnEdge='inset 1px 0 #BFDBFE, inset -1px 0 #BFDBFE';
const initialRange=anchor=>({start:new Date(anchor.getFullYear(),anchor.getMonth()-1,1),count:6,anchor:iso(anchor)});

export default function Schedule({countryTrips,countryLimited,month,setMonth,people,trips,tags=[],presence=trips||[],schedule,user,ready,busy,onEdit,onChange,onUndo,sectorLabel='Sector',allowTeamEdit=false}) {
  const today=iso(new Date());
  const [range,setRange]=useState(()=>initialRange(month));
  const [viewportWidth,setViewportWidth]=useState(0);
  const [period,setPeriod]=useState(()=>({year:month.getFullYear(),month:month.getMonth()+1}));
  const [reportView,setReportView]=useState('my'),[reportDetail,setReportDetail]=useState(null);
  const [sector,setSector]=useViewPreference(user.id,'schedule-sector','all'),[personId,setPersonId]=useViewPreference(user.id,'schedule-person','all');
  const [categories,setCategories]=useViewPreference(user.id,'schedule-categories-v2',SCHEDULE_CATEGORIES.map(c=>c[0]));
  const [showCodes,setShowCodes]=useViewPreference(user.id,'schedule-codes',false);
  const [agenda,setAgenda]=useViewPreference(user.id,'schedule-agenda',typeof window!=='undefined'&&window.innerWidth<640);
  const [weekOffset,setWeekOffset]=useState(0);
  const [selectedDay,setSelectedDay]=useState(null);
  const [editUserId,setEditUserId]=useState(user.id);
  const [focusedDay,setFocusedDay]=useState(null);
  const [selection,setSelection]=useState(null),[selectionMessage,setSelectionMessage]=useState('');
  const dragAnchor=useRef(null),dragPerson=useRef(null);
  const selectionBeforeClick=useRef(null);
  const viewport=useRef(null),prepend=useRef(null),edgeLocked=useRef(false);
  const visibleMonth=useRef(iso(month).slice(0,7)),resizeAnchor=useRef(null),positionedRange=useRef(null);
  const months=useMemo(()=>timelineMonths(range.start,range.count),[range.start,range.count]);
  const dates=useMemo(()=>months.flatMap(m=>m.dates),[months]);
  const {nameWidth,visibleDayWidth,monthWidth,dayWidths}=useMemo(()=>timelineLayout(months,viewportWidth||1100),[months,viewportWidth]);
  const columnWidths=useMemo(()=>dayWidths.flat(),[dayWidths]);
  const monthBoundaries=useMemo(()=>months.slice(1).map((_,index)=>(index+1)*monthWidth),[months,monthWidth]);
  const boundaryBuffer=monthWidth/31;
  const team=useMemo(()=>schedulePeople(people,tags),[people,tags]);
  const available=useMemo(()=>team.filter(p=>sector==='all'||(sector==='unassigned'?!p.tagId:p.tagId===sector)),[team,sector]);
  const members=useMemo(()=>available.filter(p=>personId==='all'||p.id===personId),[available,personId]);
  useEffect(()=>{if(personId!=='all'&&!available.some(p=>p.id===personId))setPersonId('all');},[available,personId,setPersonId]);
  const canEdit=ready&&!busy&&(allowTeamEdit&&user.role==='admin'?team.length>0:team.some(p=>p.id===user.id));
  useEffect(()=>{
    if(allowTeamEdit&&user.role==='admin'&&team.length&&!team.some(person=>person.id===editUserId)){
      setEditUserId(team[0].id);
      setSelection(null);
    }
  },[allowTeamEdit,editUserId,team,user.role]);
  const [start,end]=selection&&members.some(p=>p.id===editUserId)?[selection.anchor,selection.end].sort():[];
  const weekendsByPerson=useMemo(()=>new Map(team.map(p=>[p.id,calendarWeekends(presence,schedule,p.id)])),[team,presence,schedule]);
  const weekendDates=weekendsByPerson.get(editUserId)||new Set();
  const selectedDates=useMemo(()=>start?dates.filter(date=>date>=start&&date<=end&&(!isWeekend(date)||weekendDates.has(date))):[],[dates,start,end,weekendDates]);
  const allTotals=useMemo(()=>summarizeSchedule(team,schedule,presence,period),[team,schedule,presence,period]);
  const totals=useMemo(()=>{const ids=new Set(members.map(p=>p.id));return allTotals.filter(row=>ids.has(row.person.id));},[allTotals,members]);
  const scope=reportScope(user,reportView);
  const ownTotals=allTotals.find(row=>row.person.id===user.id)??null;
  const ownCountryTrips=useMemo(()=>(people.find(p=>p.id===user.id)?.scheduleHidden??user.scheduleHidden)?[]:(trips||[]).filter(t=>t.userId===user.id),[trips,people,user.id,user.scheduleHidden]);
  const years=[...new Set([...Array.from({length:11},(_,i)=>period.year-5+i),...Object.keys(schedule).map(k=>Number(k.slice(-10,-6))),...presence.flatMap(t=>[Number(String(t.checkin??'').slice(0,4)),Number(String(t.checkout??'').slice(0,4))]),...(countryTrips||[]).flatMap(t=>[Number(String(t.outDate??'').slice(0,4)),Number(String(t.returnDate??'').slice(0,4))])])].filter(y=>Number.isInteger(y)&&y>=1900&&y<=9999).sort((a,b)=>a-b);
  const monthStarts=new Set(months.map(m=>m.dates[0]));
  const currentMonth=iso(new Date(period.year,period.month-1,1)).slice(0,7);
  const dayTabStop=focusedDay?.startsWith(currentMonth)?focusedDay:currentMonth+'-01';
  const filterCount=Number(sector!=='all')+Number(personId!=='all'&&personId!==user.id)+Number(categories.length!==SCHEDULE_CATEGORIES.length);
  const weekDays=useMemo(()=>{const anchor=new Date(month);anchor.setDate(anchor.getDate()-((anchor.getDay()+6)%7)+weekOffset*7);return Array.from({length:7},(_,i)=>{const d=new Date(anchor);d.setDate(d.getDate()+i);return iso(d);});},[month,weekOffset]);
  const monthLabel=new Date(period.year,period.month-1,1).toLocaleDateString('en-US',{month:'long',year:'numeric'});
  const editPerson=team.find(p=>p.id===editUserId);
  const isAdminEditor=allowTeamEdit&&user.role==='admin';
  const showMySchedule=team.some(p=>p.id===user.id);
  useLayoutEffect(()=>{
    const element=viewport.current;
    let lastWidth=0;
    function measure() {
      const width=element.clientWidth;
      if (!width||width===lastWidth) return;
      lastWidth=width;
      edgeLocked.current=true;
      resizeAnchor.current=visibleMonth.current+'-01';
      setViewportWidth(width);
    }
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>setWeekOffset(0),[month]);
  useLayoutEffect(()=>{
    setPeriod({year:month.getFullYear(),month:month.getMonth()+1});
    visibleMonth.current=iso(month).slice(0,7);
    edgeLocked.current=true;
    setRange(initialRange(month));
  },[month]);
  useLayoutEffect(()=>{
    const element=viewport.current;
    if(!element||!viewportWidth) return;
    const target=range.anchor&&positionedRange.current!==range?range.anchor:resizeAnchor.current;
    if(target) {
      const index=months.findIndex(month=>month.key===target.slice(0,7));
      if(index>=0) {
        element.scrollLeft=timelineMonthOffset(index,dayWidths[index],Number(target.slice(-2))-1,visibleDayWidth);
      }
    }else if(prepend.current) {
      element.scrollLeft=prepend.current.left+(element.scrollWidth-prepend.current.width);
    }
    positionedRange.current=range;
    resizeAnchor.current=null;
    prepend.current=null;
    edgeLocked.current=false;
  },[range,months,dayWidths,visibleDayWidth,viewportWidth]);
  useEffect(()=>{
    const element=viewport.current;
    let remainder=0,lastPosition,lastDirection;
    function onWheel(event) {
      if (!event.cancelable||event.ctrlKey||event.metaKey) return;
      const mode=event.deltaMode,{deltaX,deltaY}=event;
      if (!event.shiftKey&&Math.abs(deltaX)<=Math.abs(deltaY)) return;
      const unit=mode===1?16:mode===2?element.clientWidth:1;
      const delta=(deltaX||(event.shiftKey?deltaY:0))*unit;
      if (!delta) return;
      const left=element.scrollLeft,direction=Math.sign(delta);
      const adjusted=dampMonthScroll(left,delta,monthBoundaries,boundaryBuffer);
      if (lastPosition!==left||lastDirection!==direction) remainder=0;
      // Handle the whole horizontal gesture so its momentum also slows at the divider.
      event.preventDefault();
      const target=Math.max(0,Math.min(left+adjusted+remainder,element.scrollWidth-element.clientWidth));
      element.scrollLeft=target;
      lastPosition=element.scrollLeft;
      lastDirection=direction;
      remainder=target-lastPosition;
    }
    element.addEventListener('wheel',onWheel,{passive:false});
    return ()=>element.removeEventListener('wheel',onWheel);
  },[monthBoundaries,boundaryBuffer]);
  function extendTimeline(event) {
    const element=event.currentTarget;
    if(edgeLocked.current||element.scrollWidth<=element.clientWidth) return;
    const index=Math.min(months.length-1,Math.max(0,Math.floor((element.scrollLeft+0.5)/monthWidth)));
    const key=months[index].key;
    if(key!==visibleMonth.current) {
      visibleMonth.current=key;
      setPeriod({year:Number(key.slice(0,4)),month:Number(key.slice(5,7))});
    }
    if(element.scrollLeft<120) {
      edgeLocked.current=true;prepend.current={left:element.scrollLeft,width:element.scrollWidth};
      setRange(previous=>({start:new Date(previous.start.getFullYear(),previous.start.getMonth()-3,1),count:previous.count+3}));
    }else if(element.scrollWidth-element.clientWidth-element.scrollLeft<240) {
      edgeLocked.current=true;
      setRange(previous=>({...previous,count:previous.count+3,anchor:null}));
    }
  }
  function jump(date) {
    setSelection(null);
    setSelectionMessage('');
    setMonth(date);
  }
  function fitVisibleMonth() {
    const index=months.findIndex(month=>month.key===visibleMonth.current);
    if(index>=0) viewport.current.scrollLeft=index*monthWidth;
  }
  function selectDate(date,extend=false,from=date,personId=editUserId) {
    setSelection(previous=>({anchor:extend&&personId===editUserId?(start?previous?.anchor:from):date,end:date}));
    setEditUserId(personId);
    setSelectionMessage('');
  }
  async function quickApply(status){if(!canEdit||!selectedDates.length)return;const count=await onChange(selectedDates.map(date=>({date,status})),editUserId);if(count)setSelectionMessage('Category applied to '+count+' '+(count===1?'day':'days')+'.');}
  function openDateRange(from,to,personId=editUserId) {
    if (!canEdit) return;
    const defaultDate=period.year===Number(today.slice(0,4))&&period.month===Number(today.slice(5,7))
      ?today:iso(new Date(period.year,period.month-1,1));
    const first=from||defaultDate,last=to||first;
    const entry=first===last?resolveScheduleDay(schedule,presence,personId,first):null;
    onEdit(first,last,entry?.status||'',personId);
  }
  function clipboardText() {
    if (selectedDates.length>MAX_SCHEDULE_CHANGES) throw new Error(`Copy up to ${MAX_SCHEDULE_CHANGES} weekdays at a time.`);
    return selectedDates.map(date=>{
      const status=resolveScheduleDay(schedule,presence,editUserId,date)?.status;
      return SCHEDULE_CATEGORIES.find(category=>category[0]===status)?.[1]||'Clear';
    }).join('\t');
  }
  function copySelection(event) {
    if (!canEdit||!selectedDates.length||event.target.closest?.('thead')) return;
    event.preventDefault();
    try {
      event.clipboardData.setData('text/plain',clipboardText());
      setSelectionMessage(`Copied ${selectedDates.length} ${selectedDates.length===1?'weekday':'weekdays'}.`);
    } catch (error) {
      setSelectionMessage(error.message);
    }
  }
  async function pasteSelection(event) {
    if (!canEdit||!selectedDates.length||event.target.closest?.('thead')) return;
    event.preventDefault();
    setSelectionMessage('');
    try {
      const text=event.clipboardData.getData('text/plain');
      const changes=schedulePaste(text,start,selectedDates,weekendDates);
      const count=await onChange(changes,editUserId);
      if (count) setSelectionMessage(`Pasted ${count} ${count===1?'weekday':'weekdays'}.`);
    } catch (error) {
      setSelectionMessage(error instanceof PlannerError?error.message:'Select the first destination day and press Ctrl+V to paste.');
    }
  }
  async function clearSelectedDays() {
    if (!canEdit||!selectedDates.length) return;
    setSelectionMessage('');
    const changes=selectedDates.map(date=>({date,status:resolveScheduleDay({},presence,editUserId,date)?SCHEDULE_BLANK:'clear'}));
    const count=await onChange(changes,editUserId);
    if(count)setSelectionMessage('Selected weekdays cleared.');
  }
  async function handleCalendarKey(event) {
    if (event.key!=='Delete'&&event.key!=='Backspace') return;
    if (event.target.closest?.('thead')) return;
    if (!selectedDates.length||event.ctrlKey||event.metaKey||event.altKey) return;
    event.preventDefault();
    if (!canEdit||event.repeat) return;
    await clearSelectedDays();
  }
  useEffect(()=>{
    if (!onUndo||selectedDay) return;
    function handleUndoKey(event) {
      if (event.defaultPrevented||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='z') return;
      if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
      event.preventDefault();
      if (!canEdit||event.repeat) return;
      setSelectionMessage('');
      onUndo();
    }
    window.addEventListener('keydown',handleUndoKey);
    return ()=>window.removeEventListener('keydown',handleUndoKey);
  },[canEdit,onUndo,selectedDay]);
  function moveDayFocus(event,index) {
    if (event.key!=='ArrowLeft'&&event.key!=='ArrowRight') return;
    const next=dates[index+(event.key==='ArrowLeft'?-1:1)];
    if (!next) return;
    event.preventDefault();
    viewport.current.querySelector(`button[data-day-view="${next}"]`)?.focus();
  }
  function moveSelection(event,date,personId) {
    if (!canEdit) return;
    if (event.key==='Enter') {
      event.preventDefault();
      if (personId===editUserId&&start&&date>=start&&date<=end) openDateRange(start,end,personId);
      else {selectDate(date,false,date,personId);openDateRange(date,date,personId);}
    }
    if (event.key==='ArrowLeft'||event.key==='ArrowRight') {
      const step=event.key==='ArrowLeft'?-1:1;
      let index=dates.indexOf(date)+step;
      while (dates[index]&&isWeekend(dates[index])&&!weekendsByPerson.get(personId)?.has(dates[index])) index+=step;
      if (!dates[index]) return;
      event.preventDefault();
      selectDate(dates[index],event.shiftKey,date,personId);
      viewport.current.querySelector(`button[data-editable-date="${dates[index]}"]`)?.focus();
    }
    if (event.key==='Escape') {setSelection(null);setSelectionMessage('');}
  }
  return <div className="space-y-4"><section className="bg-white border rounded-xl overflow-hidden isolate">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
      <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-slate-900">Schedule</h2>
          <Popover>
            <PopoverTrigger aria-label="Schedule help" className="inline-grid size-5 place-items-center rounded-full border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-blue-50 hover:text-blue-700">?</PopoverTrigger>
            <PopoverContent align="start" aria-label="Schedule help" className="max-w-[calc(100vw_-_2rem)] space-y-2 bg-white text-xs text-slate-700">
              <p className="font-semibold text-slate-900">Schedule shortcuts</p>
              <p>Navigate with the arrows, Today, Filters or horizontal scrolling.</p>
              <p>Select a date to view the team. Use arrow keys to move between dates.</p>
              <p>Drag or Shift-click to select weekdays. Double-click to edit. Admins can edit other rows.</p>
              <p><kbd>Ctrl+C</kbd> copies the selection. Select the first destination day and press <kbd>Ctrl+V</kbd> to paste.</p>
              <p><kbd>Delete</kbd> or <kbd>Backspace</kbd> clears the selected weekdays. Choose Restore default to restore holidays, events or hotel-based entries.</p>
              <p><kbd>Ctrl+Z</kbd> undoes the last schedule edit in this session.</p>
            </PopoverContent>
          </Popover>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 p-1" aria-label="Calendar layout">{[[false,'Calendar'],[true,'Week agenda']].map(([v,label])=><button key={label} type="button" aria-pressed={agenda===v} onClick={()=>{setAgenda(v);setSelection(null);}} className={'rounded-md px-3 py-2 text-xs '+(agenda===v?'bg-white font-medium text-blue-800 shadow-sm':'text-slate-600')}>{label}</button>)}</div>
        <div className="flex items-center rounded-lg border bg-white" aria-label="Month navigation">
          <button type="button" aria-label="Previous month" className="grid size-9 place-items-center rounded-l-lg text-slate-600 hover:bg-slate-100" onClick={()=>jump(new Date(period.year,period.month-2,1))}><ChevronLeft size={17} aria-hidden="true"/></button>
          <span className="min-w-[8.5rem] px-2 text-center text-sm font-semibold tabular-nums">{monthLabel}</span>
          <button type="button" aria-label="Next month" className="grid size-9 place-items-center rounded-r-lg text-slate-600 hover:bg-slate-100" onClick={()=>jump(new Date(period.year,period.month,1))}><ChevronRight size={17} aria-hidden="true"/></button>
        </div>
        <button type="button" className="rounded-lg border px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" onClick={()=>{setWeekOffset(0);jump(new Date());}}>Today</button>
        <Popover>
          <PopoverTrigger className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><SlidersHorizontal size={15} aria-hidden="true"/>Filters{filterCount>0&&<span className="rounded bg-slate-200 px-1.5 text-xs">{filterCount}</span>}</PopoverTrigger>
          <PopoverContent align="end" aria-label="Schedule filters" className="w-[32rem] max-w-[calc(100vw_-_2rem)] space-y-4 bg-white text-slate-800">
            <h3 className="text-sm font-semibold">Schedule filters</h3>
            <div className="grid grid-cols-2 gap-3" aria-label="Schedule filters">
              <label className="text-xs text-slate-500">Month<select className="w-full border rounded-lg bg-white p-2 mt-1 text-sm text-slate-800" value={period.month} onChange={e=>jump(new Date(period.year,Number(e.target.value)-1,1))}>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Date(2000,i,1).toLocaleDateString('en-US',{month:'long'})}</option>)}</select></label>
              <label className="text-xs text-slate-500">Year<select className="w-full border rounded-lg bg-white p-2 mt-1 text-sm text-slate-800" value={period.year} onChange={e=>jump(reportYearDate(period,Number(e.target.value)))}>{years.map(year=><option key={year}>{year}</option>)}</select></label>
              <label className="text-xs text-slate-500">{sectorLabel}<select className="w-full border rounded-lg bg-white p-2 mt-1 text-sm text-slate-800" value={sector} onChange={e=>{setSector(e.target.value);setPersonId('all');}}><option value="all">{sectorLabel==='Department'?'All departments':'All sectors'}</option>{[...tags].sort((a,b)=>a.name.localeCompare(b.name)).map(t=><option value={t.id} key={t.id}>{t.name}</option>)}<option value="unassigned">Unassigned</option></select></label>
              <label className="text-xs text-slate-500">Team member<select className="w-full border rounded-lg bg-white p-2 mt-1 text-sm text-slate-800" value={personId} onChange={e=>setPersonId(e.target.value)}><option value="all">All team members</option>{available.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
            </div>
            <div className="flex flex-wrap gap-2 text-xs" aria-label="Schedule categories and legend"><button className="rounded border px-2.5 py-1.5 text-slate-600" aria-pressed={categories.length===SCHEDULE_CATEGORIES.length} onClick={()=>setCategories(SCHEDULE_CATEGORIES.map(c=>c[0]))}>All categories</button><button className="rounded border px-2.5 py-1.5 text-slate-600" onClick={()=>setCategories([])}>Clear categories</button>{SCHEDULE_CATEGORIES.map(([status,label,color,code])=><button key={status} aria-pressed={categories.includes(status)} onClick={()=>setCategories(previous=>previous.includes(status)?previous.filter(s=>s!==status):[...previous,status])} className="rounded px-2.5 py-1.5 font-semibold" style={{backgroundColor:categories.includes(status)?color:'#F1F5F9',color:categories.includes(status)?'#FFFFFF':'#64748B'}} title={'Calendar code: '+code}>{categories.includes(status)?'✓ ':''}{label}</button>)}<span className="rounded px-2.5 py-1.5 text-slate-600" style={{backgroundColor:WEEKEND_COLOR}}>Weekend</span></div>
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <button type="button" role="switch" aria-checked={showCodes} onClick={()=>setShowCodes(value=>!value)}
                className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
                <span aria-hidden="true" className={'h-4 w-7 rounded-full p-0.5 '+(showCodes?'bg-blue-700':'bg-slate-300')}>
                  <span className={'block size-3 rounded-full bg-white shadow-sm transition-transform '+(showCodes?'translate-x-3':'')}/>
                </span>
                Show codes
              </button>
              <button type="button" className="text-sm border rounded-lg px-3 py-2 text-blue-700" onClick={fitVisibleMonth}>Fit month</button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1" aria-label="Schedule view">
          <button type="button" aria-pressed={personId==='all'&&sector==='all'} className={'rounded-md px-3 py-1.5 text-xs font-medium '+(personId==='all'&&sector==='all'?'bg-white text-slate-900 shadow-sm':'text-slate-600 hover:text-slate-900')} onClick={()=>{setSector('all');setPersonId('all');setSelection(null);}}>Team schedule</button>
          {showMySchedule&&<button type="button" aria-pressed={personId===user.id&&sector==='all'} className={'rounded-md px-3 py-1.5 text-xs font-medium '+(personId===user.id&&sector==='all'?'bg-white text-slate-900 shadow-sm':'text-slate-600 hover:text-slate-900')} onClick={()=>{setSector('all');setPersonId(user.id);setEditUserId(user.id);setSelection(null);}}>My schedule</button>}
        </div>
        <span className="text-xs text-slate-500">{members.length} {members.length===1?'team member':'team members'}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canEdit&&isAdminEditor&&<label className="flex items-center gap-2 text-xs text-slate-600">Edit <select aria-label="Edit team member" className="max-w-[12rem] rounded-md border bg-white px-2 py-1.5 text-sm text-slate-800" value={editUserId} onChange={event=>{setEditUserId(event.target.value);setSelection(null);setSelectionMessage('');}}>{team.map(person=><option value={person.id} key={person.id}>{person.name}</option>)}</select></label>}
        {canEdit&&onUndo&&<button type="button" className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs text-slate-700 hover:bg-slate-50" onClick={()=>{setSelectionMessage('');onUndo();}}><Undo2 size={14} aria-hidden="true"/>Undo</button>}
        {canEdit&&<button type="button" onClick={()=>openDateRange(start,end)} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800">Set date range</button>}
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-[11px] text-slate-600" aria-label="Schedule legend">
      {SCHEDULE_CATEGORIES.map(([status,label,color,code])=><span key={status} className={'inline-flex items-center gap-1.5 '+(!categories.includes(status)?'opacity-50':'')} title={'Calendar code: '+code}><span aria-hidden="true" className="size-2.5 rounded-sm" style={{backgroundColor:color}}/>{label}</span>)}
      <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm border border-slate-300 bg-white"/>{OFF_PROJECT_LABEL}</span>
      <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm border border-slate-300" style={{backgroundColor:WEEKEND_COLOR}}/>Weekend</span>
    </div>
    {(selectedDates.length>0||selectionMessage)&&<div className="space-y-2 border-t bg-blue-50 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900"><span className="font-medium">{editPerson?.name} · {formatDate(start)}{end!==start&&' – '+formatDate(end)} · {selectedDates.length} selected</span><button type="button" onClick={()=>{setSelection(null);setSelectionMessage('');}}>Deselect</button></div>{selectedDates.length>0&&<div className="flex flex-wrap gap-1.5" aria-label="Quick apply category">{SCHEDULE_CATEGORIES.map(([status,label,color])=><button key={status} type="button" disabled={!canEdit} onClick={()=>quickApply(status)} className="inline-flex items-center gap-1.5 rounded-md border bg-white px-2.5 py-2 text-xs hover:border-blue-500 disabled:opacity-50"><span className="size-3 rounded-sm" style={{backgroundColor:color}}/>{label}</button>)}<button type="button" disabled={!canEdit} className="rounded-md border bg-white px-2.5 py-2 text-xs" onClick={()=>quickApply('clear')}>Restore default</button><button type="button" disabled={!canEdit} className="rounded-md border bg-white px-2.5 py-2 text-xs" onClick={clearSelectedDays}>Clear days</button></div>}{selectionMessage&&<p role="status" className="text-xs text-blue-900">{selectionMessage}</p>}</div>}
    {agenda&&<section className="border-t p-3" aria-label="Weekly agenda"><div className="mb-3 flex items-center justify-between gap-2"><button type="button" aria-label="Previous week" className="rounded-lg border p-2" onClick={()=>setWeekOffset(n=>n-1)}><ChevronLeft size={18}/></button><span className="text-sm font-medium">{formatDate(weekDays[0])} – {formatDate(weekDays[6])}</span><button type="button" aria-label="Next week" className="rounded-lg border p-2" onClick={()=>setWeekOffset(n=>n+1)}><ChevronRight size={18}/></button></div>{weekDays.map(date=><div key={date} className="mb-2 rounded-lg border bg-white p-3"><div className="flex items-center justify-between"><button type="button" className="font-medium text-sm text-blue-800" onClick={()=>setSelectedDay(date)}>{new Date(date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})}</button>{date===today&&<span className="text-xs text-blue-700">Today</span>}</div><div className="mt-2 space-y-1">{members.map(person=>{const entry=resolveScheduleDay(schedule,presence,person.id,date),cat=SCHEDULE_CATEGORIES.find(c=>c[0]===entry?.status),editable=canEdit&&(person.id===user.id||isAdminEditor)&&(!isWeekend(date)||weekendsByPerson.get(person.id)?.has(date));return <button key={person.id} type="button" disabled={!editable} onClick={()=>onEdit(date,date,entry?.status||'',person.id)} className="flex w-full items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-2 text-left text-xs enabled:hover:bg-blue-50"><span className="truncate">{person.name}</span><span className="inline-flex shrink-0 items-center gap-1"><span className="size-2.5 rounded-sm" style={{backgroundColor:cat?.[2]||'#e2e8f0'}}/>{cat?.[1]||(isWeekend(date)?'Weekend':OFF_PROJECT_LABEL)}</span></button>;})}</div></div>)}</section>}
    <div ref={viewport} hidden={agenda} onScroll={extendTimeline} onCopy={copySelection} onPaste={pasteSelection} onKeyDown={handleCalendarKey}
      onPointerUp={()=>{dragAnchor.current=null;dragPerson.current=null;}} onPointerCancel={()=>{dragAnchor.current=null;dragPerson.current=null;}} onPointerLeave={()=>{dragAnchor.current=null;dragPerson.current=null;}}
      className="overflow-auto max-h-[65vh] border-t [scrollbar-gutter:stable]" role="region" aria-label="Continuous schedule timeline" tabIndex={0}>
      <table className="text-xs" aria-label="Continuous team schedule" style={{tableLayout:'fixed',borderCollapse:'separate',borderSpacing:0,width:nameWidth+months.length*monthWidth}}>
        <colgroup><col style={{width:nameWidth}}/>{dates.map((date,index)=><col key={date} style={{width:columnWidths[index]}}/>)}</colgroup>
        <thead className="sticky top-0 z-30"><tr>
          <th scope="col" rowSpan={2} className="p-3 text-left sticky left-0 bg-slate-50 z-40 border-r border-b border-slate-200 font-semibold text-slate-700">Team member</th>
          {months.map(m=><th key={m.key} scope="colgroup" colSpan={m.dates.length} className="bg-slate-50 text-left border-r border-b py-1.5"><span className="sticky block w-fit px-2 font-semibold text-slate-700" style={{left:nameWidth}}>{m.label}</span></th>)}
        </tr><tr>
          {dates.map((date,index)=>{
            const isToday=date===today,weekend=isWeekend(date);
            const weekday=new Date(date+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'});
            const compact=columnWidths[index]<24;
            return <th key={date} scope="col" aria-current={isToday?'date':undefined}
              className={'border-b text-[11px] '+(monthStarts.has(date)?'schedule-month-start ':'')+(isToday?'bg-blue-100 text-blue-900':weekend?'text-slate-500':'bg-white')}
              style={isToday?{boxShadow:todayColumnEdge}:weekend?{backgroundColor:WEEKEND_COLOR}:undefined}>
              <button type="button" aria-haspopup="dialog"
                data-day-view={date} tabIndex={date===dayTabStop?0:-1}
                aria-label={'View team schedule for '+weekday+' '+display(date)}
                title={'View team schedule for '+display(date)}
                onFocus={()=>setFocusedDay(date)} onKeyDown={event=>moveDayFocus(event,index)}
                onClick={()=>setSelectedDay(date)} className="block w-full py-1.5 hover:bg-blue-100 hover:text-blue-900 focus-visible:outline-offset-[-2px]">
                {date.slice(-2)}<span className="block text-[10px] font-normal">{compact?weekday.slice(0,2):weekday}</span>
                {isToday&&<span className={columnWidths[index]<28?'sr-only':'block text-[9px] font-semibold'}>Today</span>}
              </button>
            </th>;
          })}
        </tr></thead>
        <tbody>{members.map((person,rowIndex)=>{const tag=tags.find(t=>t.id===person.tagId),groupStart=rowIndex>0&&members[rowIndex-1].tagId!==person.tagId;const rowColor=person.id===user.id?'#F0F6FF':rowIndex%2?'#FAFBFC':'#FFFFFF';return <tr key={person.id} style={{backgroundColor:rowColor}}>
          <th scope="row" className={'sticky left-0 z-20 truncate whitespace-nowrap border-r border-b border-slate-200 px-2.5 py-1.5 text-left font-normal '+(groupStart?'border-t-2 border-t-slate-300':'')} style={{backgroundColor:rowColor}} title={person.name}><span className={'block truncate '+(person.id===user.id?'font-semibold text-blue-900':'font-medium text-slate-800')}>{person.name}</span><span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500" title={tag?.name||'Unassigned'}>{tag&&<span className="size-2 shrink-0 rounded-sm" style={{backgroundColor:tag.color}} aria-hidden="true"/>}<span className="truncate">{tag?.name||'Unassigned'}</span></span></th>
          {dates.map(date=>{
            const isToday=date===today;
            const entry=resolveScheduleDay(schedule,presence,person.id,date),weekend=isWeekend(date)&&!weekendsByPerson.get(person.id)?.has(date),category=SCHEDULE_CATEGORIES.find(c=>c[0]===entry?.status);
            const editable=!weekend&&ready&&(person.id===user.id||allowTeamEdit&&user.role==='admin'),selected=editable&&person.id===editUserId&&start&&date>=start&&date<=end;
            const description=weekend?'Weekend':category?.[1]||OFF_PROJECT_LABEL;
            const detail=entry?.source==='hotel'?' · From hotel request':entry?.source==='calendar'?' · '+entry.name:'';
            const cellStyle=isToday
              ? {backgroundColor:weekend?WEEKEND_COLOR:'#EFF6FF',boxShadow:todayColumnEdge}
              : weekend?{backgroundColor:WEEKEND_COLOR}:undefined;
            return <td className={'py-1 border-b border-slate-100 '+(groupStart?'border-t-2 border-t-slate-300 ':'')+(monthStarts.has(date)?'schedule-month-start':'')}
              style={selected?{backgroundColor:'#DBEAFE',boxShadow:'inset 0 1px #2563EB, inset 0 -1px #2563EB'}:cellStyle} key={date}
              onPointerEnter={editable?event=>{
                if (canEdit&&event.pointerType==='mouse'&&event.buttons===1&&dragAnchor.current&&dragPerson.current===person.id) {
                  selectionBeforeClick.current=null;
                  setSelection({anchor:dragAnchor.current,end:date});
                }
              }:undefined}><button
              disabled={!editable}
              aria-pressed={editable?Boolean(selected):undefined}
              aria-label={person.name+' · '+display(date)+' · '+description+detail}
              title={display(date)+' · '+description+detail}
              data-schedule-date={date}
              data-schedule-source={entry?.source||''}
              data-schedule-status={entry?.status||''}
              data-editable-date={editable?date:undefined}
              className={'block mx-auto rounded h-9 sm:h-6 w-[calc(100%_-_4px)] max-w-8 text-[10px] font-semibold select-none '+(category?'text-white':selected?'text-blue-700':'text-slate-400')}
              style={{backgroundColor:weekend?WEEKEND_COLOR:category?.[2]||'transparent',opacity:category&&!categories.includes(category[0])?0.2:1,cursor:editable?undefined:'default'}}
              onMouseDown={event=>{
                if (!canEdit||event.button!==0) return;
                // The first click selects one cell. Retain the original range for a double-click.
                if (event.detail===1) selectionBeforeClick.current=selected?{date,selection,start,end,personId:person.id}:null;
                dragPerson.current=person.id;
                dragAnchor.current=event.shiftKey&&person.id===editUserId&&start?selection.anchor:date;
                selectDate(date,event.shiftKey,date,person.id);
              }}
              onClick={event=>{if (canEdit&&event.nativeEvent.pointerType!=='mouse') selectDate(date,event.shiftKey,date,person.id);}}
              onDoubleClick={()=>{
                const previous=selectionBeforeClick.current;
                selectionBeforeClick.current=null;
                if (previous?.date===date&&previous.personId===person.id) {
                  setSelection(previous.selection);
                  openDateRange(previous.start,previous.end,person.id);
                } else openDateRange(date,date,person.id);
              }}
              onKeyDown={event=>moveSelection(event,date,person.id)}
            >{weekend?null:category?(showCodes?category[3]:null):null}</button></td>;
          })}
        </tr>;})}</tbody>
      </table>
      {!members.length&&<p className="p-6 text-sm text-slate-500">No team members to display yet.</p>}
    </div>

  </section>
    <section className="rounded-xl border bg-white overflow-hidden" aria-label="Schedule totals">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div><h2 className="font-semibold text-slate-900">Schedule totals</h2><p className="mt-0.5 text-xs text-slate-500">{monthLabel}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {user.role==='admin'&&<div className="inline-flex rounded-lg bg-slate-100 p-1" aria-label="Summary scope">{[['my','My totals'],['team','Team totals']].map(([value,label])=><button type="button" key={value} aria-pressed={scope===value} onClick={()=>setReportView(value)} className={'rounded-md px-3 py-1.5 text-xs font-medium '+(scope===value?'bg-white shadow-sm text-blue-900':'text-slate-600 hover:text-slate-900')}>{label}</button>)}</div>}
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">Year<select aria-label="Schedule totals year" className="rounded-lg border bg-white px-3 py-2 text-sm text-slate-800" value={period.year} onChange={e=>jump(reportYearDate(period,Number(e.target.value)))}>{years.map(year=><option key={year} value={year}>{year}</option>)}</select></label>
        </div>
      </header>
      <div className="grid grid-cols-1 gap-3 bg-slate-50/60 p-3 sm:grid-cols-2 sm:p-4">
        <ScheduleTotals rows={totals} allRows={allTotals} ownRow={ownTotals} user={user} scope={scope} categories={categories} year={period.year} month={period.month} tags={tags} open={reportDetail==='man-days'} onToggle={()=>setReportDetail(v=>v==='man-days'?null:'man-days')}/>
        <CountryDays people={countryLimited?members.filter(p=>p.id===user.id):members} team={countryLimited?team.filter(p=>p.id===user.id):team} user={user} scope={scope} ownTrips={ownCountryTrips} trips={countryTrips||[]} period={period} limited={countryLimited} open={reportDetail==='country'} onToggle={()=>setReportDetail(v=>v==='country'?null:'country')}/>
      </div>
    </section>
    {selectedDay&&<ScheduleDay key={selectedDay} date={selectedDay} people={team} tags={tags} schedule={schedule} presence={presence} userId={user.id} onClose={()=>setSelectedDay(null)}/>}
  </div>;
}
