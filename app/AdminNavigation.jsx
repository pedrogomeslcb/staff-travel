import EmailNotificationsToggle from './EmailNotificationsToggle';
import {LayoutDashboard,Database,Plane,Car,Users,History,Archive,Download,CreditCard,CalendarDays} from 'lucide-react';

const icons={flights:Plane,memberships:CreditCard,drivers:Car,access:Users,calendar:CalendarDays};
const base='flex w-full min-w-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-700';
const active='bg-blue-50 text-blue-900';
const inactive='text-slate-600 hover:bg-slate-50';
export default function AdminNavigation({section,databaseSection,databaseSections,connected,onSection,onDatabaseSection,onExport,exportDisabled,client}){
  function item(key,label,Icon){
    return <button type="button" className={base+' '+(section===key?active:inactive)}
      aria-current={section===key?'page':undefined} onClick={()=>onSection(key)}>
      <Icon size={16} aria-hidden="true" className="shrink-0"/><span>{label}</span>
    </button>;
  }
  return <nav aria-label="Admin sections" className="min-w-0 space-y-1 rounded-xl border bg-white p-2 md:sticky md:top-4">
    {item('dashboard','Dashboard',LayoutDashboard)}
    {databaseSections?<div>
      <button type="button" className={base+' '+(section==='database'?'text-blue-900':inactive)} onClick={()=>onSection('database')}>
        <Database size={16} aria-hidden="true" className="shrink-0"/><span>Database</span>
      </button>
      <ul className="ml-5 space-y-0.5 border-l border-slate-200 pl-2" aria-label="Database sections">
        {databaseSections.map(([key,label])=>{const Icon=icons[key];const selected=section==='database'&&databaseSection===key;return <li key={key}>
          <button type="button" aria-current={selected?'page':undefined} onClick={()=>onDatabaseSection(key)}
            className={'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-blue-700 '+(selected?active+' font-medium':inactive)}>
            <Icon size={14} aria-hidden="true" className="shrink-0"/><span>{label}</span>
          </button>
        </li>;})}
      </ul>
    </div>:item('database','Users & access',Users)}
    {item('logs','Logs',History)}
    {connected&&item('archive','Trip archive',Archive)}
    {connected&&client&&<EmailNotificationsToggle client={client}/>}
    <div className="mt-2 border-t border-slate-200 pt-2">
      <button type="button" disabled={exportDisabled} onClick={onExport} className={base+' text-blue-700 hover:bg-blue-50 disabled:opacity-50'}>
        <Download size={16} aria-hidden="true" className="shrink-0"/><span>Export to Excel</span>
      </button>
    </div>
  </nav>;
}
