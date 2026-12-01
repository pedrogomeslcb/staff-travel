-- National holiday planning calendars for 2026 and 2027. Regional/company days are administered separately.
alter table public.staff_profiles add column if not exists holiday_country text not null default 'DE' check (holiday_country in ('DE','BR'));
-- The requester identified their own profile as Brazil-based. Other staff can be assigned by an administrator.
update public.staff_profiles set holiday_country='BR' where upper(username)='P/GOM' and lower(display_name)='pedro gomes' and not is_primary_admin;
create table if not exists public.staff_calendar_events (
 id uuid primary key default gen_random_uuid(), day date not null, name text not null check(length(trim(name)) between 1 and 120),
 country text not null check(country in ('DE','BR','ALL')), kind text not null check(kind in ('holiday','event')),
 unique(day,country,name)
);
alter table public.staff_calendar_events enable row level security;
revoke all on public.staff_calendar_events from public,anon,authenticated;
grant select,insert,update,delete on public.staff_calendar_events to authenticated;
create policy staff_calendar_read on public.staff_calendar_events for select to authenticated using(exists(select 1 from public.staff_profiles p where p.user_id=(select auth.uid())));
create policy staff_calendar_admin_write on public.staff_calendar_events for all to authenticated using((select public.is_staff_admin())) with check((select public.is_staff_admin()));
insert into public.staff_calendar_events(day,name,country,kind) values
('2026-01-01','New Year’s Day','DE','holiday'),
('2026-04-03','Good Friday','DE','holiday'),
('2026-04-06','Easter Monday','DE','holiday'),
('2026-05-01','Labour Day','DE','holiday'),
('2026-05-14','Ascension Day','DE','holiday'),
('2026-05-25','Whit Monday','DE','holiday'),
('2026-10-03','German Unity Day','DE','holiday'),
('2026-12-25','Christmas Day','DE','holiday'),
('2026-12-26','Second Christmas Day','DE','holiday'),
('2026-01-01','New Year’s Day','BR','holiday'),
('2026-04-03','Good Friday','BR','holiday'),
('2026-04-21','Tiradentes Day','BR','holiday'),
('2026-05-01','Labour Day','BR','holiday'),
('2026-09-07','Independence Day','BR','holiday'),
('2026-10-12','Our Lady of Aparecida','BR','holiday'),
('2026-11-02','All Souls’ Day','BR','holiday'),
('2026-11-15','Proclamation of the Republic','BR','holiday'),
('2026-11-20','Black Awareness Day','BR','holiday'),
('2026-12-25','Christmas Day','BR','holiday'),
('2027-01-01','New Year’s Day','DE','holiday'),
('2027-03-26','Good Friday','DE','holiday'),
('2027-03-29','Easter Monday','DE','holiday'),
('2027-05-01','Labour Day','DE','holiday'),
('2027-05-06','Ascension Day','DE','holiday'),
('2027-05-17','Whit Monday','DE','holiday'),
('2027-10-03','German Unity Day','DE','holiday'),
('2027-12-25','Christmas Day','DE','holiday'),
('2027-12-26','Second Christmas Day','DE','holiday'),
('2027-01-01','New Year’s Day','BR','holiday'),
('2027-03-26','Good Friday','BR','holiday'),
('2027-04-21','Tiradentes Day','BR','holiday'),
('2027-05-01','Labour Day','BR','holiday'),
('2027-09-07','Independence Day','BR','holiday'),
('2027-10-12','Our Lady of Aparecida','BR','holiday'),
('2027-11-02','All Souls’ Day','BR','holiday'),
('2027-11-15','Proclamation of the Republic','BR','holiday'),
('2027-11-20','Black Awareness Day','BR','holiday'),
('2027-12-25','Christmas Day','BR','holiday')
on conflict(day,country,name) do nothing;
create or replace function public.staff_calendar_directory() returns table(user_id uuid,display_name text,username text,role text,department text,holiday_country text) language sql stable security definer set search_path='' as $$
 select p.user_id,p.display_name,p.username,p.role,p.department,p.holiday_country from public.staff_profiles p
 where not p.is_primary_admin and not p.schedule_hidden and exists(select 1 from public.staff_profiles a where a.user_id=(select auth.uid()))
 order by p.display_name nulls last,p.username;
$$;
revoke all on function public.staff_calendar_directory() from public,anon;
grant execute on function public.staff_calendar_directory() to authenticated;
alter table public.staff_schedule_entries drop constraint staff_schedule_entries_status_check;
alter table public.staff_schedule_entries add constraint staff_schedule_entries_status_check check(status in ('onsite','onsite-half','remote','offsite-half','off','vacation','other','holiday','event','blank'));
-- Weekend exceptions are validated against calendar scope or an existing manual row in the existing authenticated RPC.
alter table public.staff_schedule_entries drop constraint staff_schedule_weekdays_only;
CREATE OR REPLACE FUNCTION public.staff_schedule_apply(changes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  target uuid := auth.uid();
  target_text text;
  actor_role text;
  total integer;
  change jsonb;
  date_string text;
  day_value date;
  requested text;
  previous_status text;
  expected_status text;
  seen date[] := array[]::date[];
  previous_values jsonb := '[]'::jsonb;
begin
  if actor is null or not exists (
    select 1 from public.staff_profiles p
    where p.user_id = actor and p.role in ('admin','user')
  ) then
    raise exception 'A registered staff login is required'
      using errcode='42501';
  end if;

  if changes is null or jsonb_typeof(changes) <> 'array' then
    raise exception 'Changes must be a list';
  end if;

  total := jsonb_array_length(changes);
  if total < 1 or total > 366 then
    raise exception 'Select between 1 and 366 weekdays to update';
  end if;

  -- A targetUserId is optional. Omitted means edit only your own dates.
  -- Admins may target other registered employees, except the primary
  -- administrator (who is intentionally excluded from the team roster).
  target_text := changes->0->>'targetUserId';
  if target_text is not null then
    begin
      target := target_text::uuid;
    exception when others then
      raise exception 'Invalid target team member';
    end;
  end if;
  if target is distinct from actor then
    select role into actor_role from public.staff_profiles where user_id=actor;
    if actor_role is distinct from 'admin' then
      raise exception 'Only admins may edit a colleague''s Schedule'
        using errcode='42501';
    end if;
  end if;
  if not exists (
    select 1 from public.staff_profiles p
    where p.user_id=target and p.role in ('admin','user')
      and (p.is_primary_admin=false or target=actor)
  ) then
    raise exception 'Target team member not found or cannot be edited'
      using errcode='42501';
  end if;

  -- Serialize concurrent edits to the same team member, regardless of editor.
  perform pg_advisory_xact_lock(hashtextextended(target::text, 0));

  -- Validate everything before modifying any row: one atomic save.
  for change in select value from jsonb_array_elements(changes)
  loop
    if jsonb_typeof(change) <> 'object' then
      raise exception 'Invalid schedule change';
    end if;
    date_string := change->>'date';
    requested := change->>'status';
    if (change ? 'targetUserId') and change->>'targetUserId' is distinct from target::text then
      raise exception 'All changes must target the same team member';
    end if;

    if date_string is null
      or date_string !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or requested is null
      or requested not in ('onsite','onsite-half','remote','offsite-half',
                           'off','vacation','other','holiday','event','blank','clear') then
      raise exception 'Invalid date or schedule category';
    end if;

    begin
      day_value := date_string::date;
    exception when others then
      raise exception 'Invalid schedule date';
    end;

    if to_char(day_value, 'YYYY-MM-DD') <> date_string
       or (extract(isodow from day_value)>5 and not exists(select 1 from public.staff_calendar_events e join public.staff_profiles p on p.user_id=target where e.day=day_value and e.country in ('ALL',p.holiday_country)) and not exists(select 1 from public.staff_schedule_entries s where s.user_id=target and s.day=day_value))
       or day_value = any(seen) then
      raise exception 'Each weekday can only be changed once';
    end if;
    seen := array_append(seen, day_value);

    select s.status into previous_status
    from public.staff_schedule_entries s
    where s.user_id=target and s.day=day_value;

    previous_status := coalesce(previous_status, 'clear');
    previous_values := previous_values ||
      jsonb_build_array(jsonb_build_object('date',date_string,'status',previous_status));

    if change ? 'expected' then
      expected_status := change->>'expected';
      if expected_status is distinct from previous_status then
        raise exception 'The schedule changed elsewhere. Reload and try again.'
          using errcode='P0001';
      end if;
    end if;
  end loop;

  for change in select value from jsonb_array_elements(changes)
  loop
    day_value := (change->>'date')::date;
    requested := change->>'status';
    if requested = 'clear' then
      delete from public.staff_schedule_entries
      where user_id=target and day=day_value;
    else
      insert into public.staff_schedule_entries(user_id,day,status,updated_at)
      values (target,day_value,requested,now())
      on conflict (user_id,day)
      do update set status=excluded.status,updated_at=excluded.updated_at;
    end if;
  end loop;

  return jsonb_build_object('previous',previous_values);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.staff_schedule_import(entries jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  entry jsonb;
  date_string text;
  day_value date;
  requested text;
  inserted integer := 0;
  count_row integer;
begin
  if actor is null or not exists (
    select 1 from public.staff_profiles p
    where p.user_id=actor and p.role in ('admin','user')
  ) then
    raise exception 'A registered staff login is required'
      using errcode='42501';
  end if;
  if entries is null or jsonb_typeof(entries)<>'array'
    or jsonb_array_length(entries)>366 then
    raise exception 'Provide up to 366 schedule entries';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));

  for entry in select value from jsonb_array_elements(entries)
  loop
    date_string := entry->>'date';
    requested := entry->>'status';
    if date_string is null or date_string !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or requested not in ('onsite','onsite-half','remote','offsite-half',
                           'off','vacation','other','holiday','event','blank') then
      raise exception 'Invalid local schedule entry';
    end if;
    begin
      day_value := date_string::date;
    exception when others then
      raise exception 'Invalid local schedule date';
    end;
    if to_char(day_value,'YYYY-MM-DD')<>date_string
      or (extract(isodow from day_value)>5 and not exists(select 1 from public.staff_calendar_events e join public.staff_profiles p on p.user_id=actor where e.day=day_value and e.country in ('ALL',p.holiday_country))) then
      raise exception 'Invalid schedule weekday';
    end if;

    insert into public.staff_schedule_entries(user_id,day,status)
    values (actor,day_value,requested)
    on conflict (user_id,day) do nothing;
    get diagnostics count_row = row_count;
    inserted := inserted + count_row;
  end loop;

  return inserted;
end;
$function$
;

