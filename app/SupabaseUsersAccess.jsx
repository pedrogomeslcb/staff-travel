import React,{useCallback,useEffect,useState} from 'react';
import Dialog from './Dialog';
import {Eye,EyeOff} from 'lucide-react';
import {useViewPreference} from './view-preferences';
import {accountTypeOf,accountLabel} from '../lib/account-types.mjs';
import {departments as departmentOptions,departmentNames as departments,departmentLabel} from '../lib/departments.mjs';

const input='mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm';
const button='rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-blue-800 hover:bg-slate-50 disabled:opacity-40';
const personName=person=>person.display_name||person.username||'Staff';
const departmentColor=Object.fromEntries(departmentOptions.map(d=>[d.name,d.tone+' ring-1 ring-inset']));

export default function SupabaseUsersAccess({client,currentUser,onChange}){
  const [users,setUsers]=useState([]);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [editor,setEditor]=useState(null);
  const isPrimary=currentUser?.isPrimaryAdmin===true;
  const [query,setQuery]=useState('');
  const [roleFilter,setRoleFilter]=useViewPreference(currentUser?.id,'users-role','all');
  const [departmentFilter,setDepartmentFilter]=useViewPreference(currentUser?.id,'users-department','all');
  const [visibility,setVisibility]=useViewPreference(currentUser?.id,'users-visibility','all');
  const filtered=users.filter(p=>{const hidden=p.schedule_hidden||p.is_primary_admin;return (personName(p)+' '+(p.username||'')).toLowerCase().includes(query.trim().toLowerCase())&&(roleFilter==='all'||accountTypeOf(p)===roleFilter)&&(departmentFilter==='all'||(p.department||'unassigned')===departmentFilter)&&(visibility==='all'||(visibility==='hidden'?hidden:!hidden));});

  const refresh=useCallback(async()=>{
    setLoading(true);
    try {
      const [profiles,memberships]=await Promise.all([
        client.from('staff_profiles')
          .select('user_id,username,display_name,role,is_primary_admin,department,is_freelancer,admin_requested,requested_account_type,account_request_status,schedule_hidden,holiday_country')
          .order('display_name',{ascending:true}),
        client.from('staff_ihg_memberships').select('user_id,membership'),
      ]);
      if(profiles.error)throw profiles.error;
      if(memberships.error)throw memberships.error;
      const byUser=new Map((memberships.data||[]).map(row=>[row.user_id,row.membership]));
      setUsers((profiles.data||[]).map(person=>({
        ...person,ihgMembership:byUser.get(person.user_id)||'',
      })));
    }catch(err){setError(err.message||'Could not load users.');}
    finally{setLoading(false);}
  },[client]);
  useEffect(()=>{void refresh();},[refresh]);

  const protectedAccount=person=>person.is_primary_admin||person.user_id===currentUser?.id;
  const mayDelete=person=>!protectedAccount(person)&&(person.role==='user'||isPrimary);
  const mayEditRole=person=>!protectedAccount(person);
  const mayResetPassword=person=>isPrimary&&!person.is_primary_admin;

  function open(person){
    setEditor({
      person,
      ihgMembership:person.ihgMembership||'',
      department:person.department||'',
      holidayCountry:person.holiday_country||'DE',
      role:accountTypeOf(person),
      newPassword:'',
    });
    setError('');
    setNotice('');
  }
  function updateEditor(field,value){
    setEditor(previous=>({...previous,[field]:value}));
  }
  function close(){
    if(!busy){setEditor(null);setError('');}
  }

  async function adminAction(action,userId,payload={}){
    const {data,error:fnError}=await client.functions.invoke('staff-admin-users',{
      body:{action,userId,...payload},
    });
    if(fnError){
      let detail;
      try {
        if(typeof fnError.context?.json==='function')
          detail=await fnError.context.json();
      }catch{}
      throw new Error(detail?.error||fnError.message||'Could not update the account.');
    }
    if(data?.error)throw new Error(data.error);
  }

  async function finish(message){
    setEditor(null);
    setError('');
    setNotice(message);
    await refresh();
    if(onChange)await onChange();
  }

  async function toggleVisibility(person){
    if(busy||person.is_primary_admin)return;
    setBusy(true);setError('');setNotice('');
    const hidden=!person.schedule_hidden;
    try{
      await adminAction('set_schedule_visibility',person.user_id,{hidden});
      await finish(personName(person)+(hidden?' hidden from Schedule.':' shown in Schedule.'));
    }catch(err){setError(err.message||'Could not update visibility.');}
    finally{setBusy(false);}
  }

  async function save(event){
    event.preventDefault();
    if(busy||!editor)return;
    const person=editor.person;
    const ihgMembership=editor.ihgMembership.trim();
    const newPassword=editor.newPassword;
    const ihgChanged=ihgMembership!==(person.ihgMembership||'');
    const countryChanged=editor.holidayCountry!==(person.holiday_country||'DE');
    const departmentChanged=editor.department!==(person.department||'');
    const roleChanged=mayEditRole(person)&&editor.role!==accountTypeOf(person);
    const passwordChanged=mayResetPassword(person)&&newPassword.length>0;

    if(ihgMembership.length>64){
      setError('IHG membership may have at most 64 characters.');
      return;
    }
    if(passwordChanged&&(newPassword.length<6||newPassword.length>128)){
      setError('A new password must contain between 6 and 128 characters.');
      return;
    }
    if(!ihgChanged&&!departmentChanged&&!roleChanged&&!passwordChanged&&!countryChanged){
      setNotice('No changes to save.');
      setEditor(null);
      return;
    }

    setBusy(true);setError('');
    let completed=0;
    try {
      if(countryChanged){await adminAction('set_holiday_country',person.user_id,{country:editor.holidayCountry});completed++;}
      if(departmentChanged){
        await adminAction('set_department',person.user_id,{department:editor.department});
        completed++;
      }
      if(ihgChanged){
        const {error:membershipError}=ihgMembership
          ?await client.from('staff_ihg_memberships').upsert({
            user_id:person.user_id,
            membership:ihgMembership,
            updated_at:new Date().toISOString(),
          })
          :await client.from('staff_ihg_memberships')
            .delete().eq('user_id',person.user_id);
        if(membershipError)throw membershipError;
        completed++;
      }
      if(roleChanged){
        await adminAction('set_role',person.user_id,{role:editor.role});
        completed++;
      }
      if(passwordChanged){
        await adminAction('reset_password',person.user_id,{password:newPassword});
        completed++;
      }
      await finish('User updated.');
    }catch(err){
      // Multiple settings use separate requests and cannot be committed atomically.
      // Show an explicit partial-save warning instead of implying a full success.
      if(completed){
        try{await refresh();if(onChange)await onChange();}catch{}
      }
      setError((completed?'Some changes were saved, but not all. ':'')+
        (err.message||'Could not save user.')+
        (completed?' Close and reopen this user to review the saved values.':''));
    }finally{setBusy(false);}
  }

  async function deleteUser(){
    if(!editor||busy||!mayDelete(editor.person))return;
    const person=editor.person;
    if(!window.confirm('Permanently delete '+personName(person)+'? This cannot be undone.'))return;
    setBusy(true);setError('');
    try {
      await adminAction('delete_user',person.user_id);
      await finish('User deleted. Existing hotel requests have been retained.');
    }catch(err){
      setError(err.message||'Could not delete user.');
    }finally{setBusy(false);}
  }

  return <section className="overflow-hidden rounded-xl border bg-white">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
      <div>
        <h2 className="font-semibold">Users &amp; access</h2>
        <p className="text-xs text-slate-500">
          Admins manage users and roles. Only the primary admin can reset passwords or delete other admins.
        </p>
      </div>
      <button className={button} type="button" disabled={loading||busy} onClick={()=>{setError('');void refresh();}}>Refresh</button>
    </header>
    <div className="grid gap-2 border-b p-4 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs text-slate-600">Search<input className={input} placeholder="Name or username" value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="text-xs text-slate-600">Role<select className={input} value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}><option value="all">All roles</option><option value="user">User</option><option value="freelancer">Freelancer</option><option value="admin">Admin</option></select></label><label className="text-xs text-slate-600">Department<select className={input} value={departmentFilter} onChange={e=>setDepartmentFilter(e.target.value)}><option value="all">All departments</option><option value="unassigned">Unassigned</option>{departments.map(d=><option key={d} value={d}>{departmentLabel(d)}</option>)}</select></label><label className="text-xs text-slate-600">Visibility<select className={input} value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="all">All users</option><option value="visible">Visible</option><option value="hidden">Hidden</option></select></label><div className="flex items-center gap-3 text-xs text-slate-500 sm:col-span-2 lg:col-span-4"><span>{filtered.length} of {users.length} users</span><button type="button" className="text-blue-700" onClick={()=>{setQuery('');setRoleFilter('all');setDepartmentFilter('all');setVisibility('all');}}>Reset filters</button></div></div>
    {loading&&<p className="p-4 text-sm text-slate-600">Loading users…</p>}
    {error&&!editor&&<p role="alert" className="p-4 text-sm text-red-700">{error}</p>}
    {notice&&<p role="status" className="p-4 text-sm text-green-800">{notice}</p>}
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-600"><tr>
          {['Full name','Username','Department','Holiday calendar','Role','IHG membership','Actions'].map(label=>
            <th key={label} className="whitespace-nowrap border-b px-4 py-3">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y">{filtered.map(person=><tr key={person.user_id} className={person.schedule_hidden||person.is_primary_admin?'bg-slate-100 text-slate-500 [&>th]:opacity-60 [&>td:not(:last-child)]:opacity-60':''}>
          <th className="whitespace-nowrap px-4 py-3 font-medium">
            {personName(person)}
            {person.user_id===currentUser?.id&&<span className="ml-2 text-xs text-slate-400">(You)</span>}
          </th>
          <td className="px-4 py-3">{person.username?.toUpperCase()||'—'}</td>
          <td className="whitespace-nowrap px-4 py-3">
            {person.department
              ?<span className={'inline-flex rounded-md px-2.5 py-1 text-xs font-medium '+(departmentColor[person.department]||'bg-slate-100 text-slate-700')}>
                {departmentLabel(person.department)}
              </span>
              :<span className="text-slate-400">Unassigned</span>}
          </td>
          <td className="whitespace-nowrap px-4 py-3">{person.holiday_country==='BR'?'Brazil':'Germany'}</td>
          <td className="px-4 py-3">
            {accountLabel(person)}
            {(person.admin_requested||person.account_request_status==='pending')&&<span className="ml-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">Approval pending</span>}
            {person.is_primary_admin&&<span className="ml-1 text-xs text-slate-500">(Primary)</span>}
          </td>
          <td className="px-4 py-3">{person.ihgMembership||'Not linked'}</td>
          <td className="px-4 py-3">
            <div className="flex items-center gap-2">
              <button type="button" className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-800 enabled:hover:bg-slate-50 disabled:cursor-not-allowed" disabled={busy||person.is_primary_admin}
                aria-label={person.is_primary_admin?'Primary admin is always hidden':(person.schedule_hidden?'Show ':'Hide ')+personName(person)+' in Schedule'}
                title={person.is_primary_admin?'Primary admin is always hidden':person.schedule_hidden?'Show in Schedule':'Hide from Schedule'}
                onClick={()=>toggleVisibility(person)}>
                {person.schedule_hidden||person.is_primary_admin?<EyeOff size={17} aria-hidden="true"/>:<Eye size={17} aria-hidden="true"/>}
              </button>
              <button type="button" className={button} disabled={busy}
                onClick={()=>open(person)}>Edit user</button>
            </div>
          </td>
        </tr>)}</tbody>
      </table>
      {!filtered.length&&!loading&&<p className="p-4 text-sm text-slate-500">No accounts found.</p>}
    </div>
    <p className="px-4 py-3 text-xs text-slate-500">
      IHG membership is linked to each user's account. Passwords cannot be viewed.
      Deleting a user preserves their historical hotel requests.
    </p>

    {editor&&<Dialog wide title={'Edit user · '+personName(editor.person)} onClose={close}>
      <form onSubmit={save} className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs text-slate-600">Full name
            <input className={input+' bg-slate-50'} readOnly value={personName(editor.person)}/>
          </label>
          <label className="block text-xs text-slate-600">Username
            <input className={input+' bg-slate-50'} readOnly value={editor.person.username?.toUpperCase()||''}/>
          </label>
          <label className="block text-xs text-slate-600">IHG membership number
            <input className={input} maxLength={64} placeholder="Hotel loyalty number"
              value={editor.ihgMembership}
              onChange={e=>updateEditor('ihgMembership',e.target.value)}/>
          </label>
          <label className="block text-xs text-slate-600">Department
            <select className={input} value={editor.department}
              onChange={e=>updateEditor('department',e.target.value)}>
              <option value="">Unassigned</option>
              {departments.map(item=><option key={item} value={item}>{departmentLabel(item)}</option>)}
            </select>
          </label>
          <label className="block text-xs text-slate-600">Holiday calendar
            <select className={input} disabled={editor.person.is_primary_admin} value={editor.holidayCountry} onChange={e=>updateEditor('holidayCountry',e.target.value)}><option value="DE">Germany</option><option value="BR">Brazil</option></select>
          </label>
          <label className="block text-xs text-slate-600">Role
            <select className={input+(!mayEditRole(editor.person)?' bg-slate-50':'')}
              disabled={!mayEditRole(editor.person)} value={editor.role}
              onChange={e=>updateEditor('role',e.target.value)}>
              <option value="user">User</option>
              <option value="freelancer">Freelancer</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          {mayResetPassword(editor.person)&&<label className="block text-xs text-slate-600">New password (optional)
            <input className={input} type="password" autoComplete="new-password"
              minLength={6} maxLength={128} placeholder="Leave blank to keep current password"
              value={editor.newPassword}
              onChange={e=>updateEditor('newPassword',e.target.value)}/>
          </label>}
        </div>
        {editor.person.is_primary_admin&&<p className="text-xs text-slate-500">
          Primary admin role and access are protected.
        </p>}
        {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <button type="submit" disabled={busy}
            className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm text-white disabled:opacity-40">
            {busy?'Saving…':'Save changes'}
          </button>
          <button type="button" disabled={busy} onClick={close}
            className="rounded-lg border px-4 py-2.5 text-sm">Cancel</button>
          {mayDelete(editor.person)&&<button type="button" disabled={busy}
            onClick={deleteUser}
            className="ml-auto rounded-lg border border-red-200 px-4 py-2.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40">
            Delete user
          </button>}
        </div>
      </form>
    </Dialog>}
  </section>;
}
