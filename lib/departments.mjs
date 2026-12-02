export const departments=Object.freeze([
  {name:'TMO',short:'TMO',id:'department-tmo',color:'#F0EBFA',tone:'bg-violet-50 text-violet-800 ring-violet-100'},
  {name:'Cost Excellence',short:'Cost Excellence',id:'department-cost-excellence',color:'#EAF3FF',tone:'bg-sky-50 text-sky-800 ring-sky-100'},
  {name:'Safety First',short:'Safety First',id:'department-safety-first',color:'#FFF2DF',tone:'bg-amber-50 text-amber-900 ring-amber-100'},
  {name:'Revenue Enhancement',short:'Revenue Enhancement',id:'department-revenue-enhancement',color:'#E7F5EE',tone:'bg-emerald-50 text-emerald-800 ring-emerald-100'},
  {name:'Operational & Organizational Efficiency',short:'Ops & Org',id:'department-ops-org',color:'#E8F2F3',tone:'bg-teal-50 text-teal-800 ring-teal-100'},
]);
export const departmentLabel=name=>departments.find(d=>d.name===name)?.short||'Unassigned';
export const departmentNames=departments.map(d=>d.name);
