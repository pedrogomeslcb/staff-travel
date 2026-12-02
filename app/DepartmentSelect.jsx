import React from 'react';
import {departments} from '../lib/departments.mjs';

export default function DepartmentSelect({value,onChange,disabled=false}){
  return <label className="block min-w-0 text-sm font-medium text-slate-700">Department
    <select className="mt-1 block min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900" value={value||''} onChange={e=>onChange(e.target.value)} disabled={disabled}>
      <option value="">Unassigned</option>
      {departments.map(d=><option key={d.id} value={d.name}>{d.short}</option>)}
    </select>
    {value&&departments.find(d=>d.name===value)?.short!==value&&<span className="mt-1 block text-xs font-normal text-slate-500">{value}</span>}
  </label>;
}
