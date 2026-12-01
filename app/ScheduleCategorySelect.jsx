import React,{useId} from 'react';
import {Select} from 'radix-ui';
import {Check,ChevronDown} from 'lucide-react';
import {SCHEDULE_CATEGORIES} from '../lib/planner.mjs';

const options=[...SCHEDULE_CATEGORIES,['clear','Use hotel default / clear entry','#FFFFFF']];
function Swatch({color}){
  return <span aria-hidden="true" className={'size-3 shrink-0 rounded-sm '+(color==='#FFFFFF'?'border border-slate-300':'')} style={{backgroundColor:color}}/>;
}
export default function ScheduleCategorySelect({value,onChange}){
  const id=useId();
  const selected=options.find(([key])=>key===value);
  return <div>
    <label id={id+'-label'} htmlFor={id} className="block text-sm">Category</label>
    <Select.Root required value={value||''} onValueChange={onChange}>
      <Select.Trigger id={id} aria-labelledby={id+'-label'} className="mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg border border-slate-300 bg-white p-2.5 text-left text-sm text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-700">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {selected&&<Swatch color={selected[2]}/>}
          <Select.Value placeholder="Choose a category"/>
        </span>
        <Select.Icon asChild><ChevronDown size={16} aria-hidden="true" className="shrink-0 text-slate-500"/></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" sideOffset={4} className="z-[120] w-[var(--radix-select-trigger-width)] max-h-[var(--radix-select-content-available-height)] overflow-hidden rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <Select.Viewport className="max-h-[var(--radix-select-content-available-height)] overflow-y-auto">
            {options.map(([key,label,color])=><Select.Item key={key} value={key} className={'flex cursor-pointer select-none items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-800 outline-none data-[highlighted]:bg-slate-100 '+(key==='clear'?'mt-1 border-t border-slate-100':'')}>
              <Swatch color={color}/>
              <Select.ItemText>{label}</Select.ItemText>
              <Select.ItemIndicator className="ml-auto"><Check size={15} aria-hidden="true"/></Select.ItemIndicator>
            </Select.Item>)}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  </div>;
}
