-- Global email switch; existing activity logs are untouched.
-- Initially OFF for testing. Apply after admin-request-email.sql.
select pg_advisory_xact_lock(2364129);
lock table public.staff_activity_logs in share row exclusive mode;

create table if not exists public.staff_email_settings (
  id integer primary key check (id=1),
  enabled boolean not null default false
);
alter table public.staff_email_settings enable row level security;
revoke all on public.staff_email_settings from public,anon,authenticated;
grant select on public.staff_email_settings to authenticated;
grant update(enabled) on public.staff_email_settings to authenticated;
drop policy if exists staff_email_settings_read on public.staff_email_settings;
create policy staff_email_settings_read on public.staff_email_settings for select to authenticated
  using ((select public.is_staff_admin()));
drop policy if exists staff_email_settings_update on public.staff_email_settings;
create policy staff_email_settings_update on public.staff_email_settings for update to authenticated
  using ((select public.is_staff_admin())) with check ((select public.is_staff_admin()));
insert into public.staff_email_settings(id,enabled) values(1,false) on conflict(id) do nothing;

alter table staff_mail.primary_outbox add column if not exists suppressed_at timestamptz;
-- Do not replay unsent events when the switch is restored.
update staff_mail.primary_outbox set suppressed_at=now()
where delivered_at is null and suppressed_at is null
  and not (select enabled from public.staff_email_settings where id=1);

create or replace function staff_mail.suppress_pending() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.enabled and not new.enabled then
    update staff_mail.primary_outbox set suppressed_at=now()
    where delivered_at is null and suppressed_at is null;
  end if;
  return new;
end;
$$;
revoke all on function staff_mail.suppress_pending() from public,anon,authenticated;
drop trigger if exists staff_email_switch on public.staff_email_settings;
create trigger staff_email_switch after update of enabled on public.staff_email_settings
for each row execute function staff_mail.suppress_pending();

create or replace function staff_mail.enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
declare enabled_now boolean;
begin
  select enabled into enabled_now from public.staff_email_settings where id=1 for share;
  if enabled_now is true then
    insert into staff_mail.primary_outbox(event_id) values(new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;

create or replace function staff_mail.deliver() returns void
language plpgsql security definer set search_path='' as $$
declare
  api_key text;
  sender text;
  recipient text;
  item record;
  payload jsonb;
  network_id bigint;
  enabled_now boolean;
begin
  if not pg_try_advisory_xact_lock(2364129) then return; end if;
  select enabled into enabled_now from public.staff_email_settings where id=1 for share;
  update staff_mail.primary_outbox q set request_id=null,last_status=coalesce(r.status_code,0),
    delivered_at=case when r.status_code between 200 and 299 then now() end
  from net._http_response r where q.request_id=r.id;
  if enabled_now is distinct from true then return; end if;
  select decrypted_secret into api_key from vault.decrypted_secrets where name='staff_resend_api_key';
  select decrypted_secret into sender from vault.decrypted_secrets where name='staff_email_from';
  select trim(decrypted_secret) into recipient from vault.decrypted_secrets where name='staff_email_to';
  if api_key is null or sender is null or recipient is null or recipient !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$' then return; end if;
  for item in
    select q.*,e.kind,e.subject_name,e.actor_name,e.created_at,e.details
    from staff_mail.primary_outbox q
    join public.staff_activity_logs e on e.id=q.event_id
    where q.delivered_at is null and q.suppressed_at is null and q.attempts<8
      and (q.attempted_at is null or q.attempted_at<now()-interval '3 minutes')
      and (q.request_id is null or q.attempted_at<now()-interval '15 minutes')
    order by q.event_id limit 20 for update of q skip locked
  loop
    payload=coalesce(item.body,jsonb_build_object(
      'from',sender,'to',jsonb_build_array(recipient),
      'subject','Staff Planner · '||replace(item.kind,'_',' '),
      'text',concat_ws(E'\n',initcap(replace(item.kind,'_',' ')),
        'Team member: '||item.subject_name,'Changed by: '||item.actor_name,
        'Time (UTC): '||to_char(item.created_at at time zone 'UTC','YYYY-MM-DD HH24:MI'),
        'Stay: '||(item.details#>>'{trip,checkin}')||' to '||(item.details#>>'{trip,checkout}'),
        'Changed: '||(select string_agg(c->>'label',', ') from jsonb_array_elements(item.details->'changes') c),
        'Open Staff Planner for details.')));
    -- Never retry an old payload addressed to a superseded mailbox.
    if payload#>>'{to,0}' <> recipient then continue; end if;
    network_id=net.http_post(url:='https://api.resend.com/emails',
      headers:=jsonb_build_object('Authorization','Bearer '||api_key,
        'Content-Type','application/json','Idempotency-Key','staff-primary-'||item.event_id),
      body:=payload,timeout_milliseconds:=10000);
    update staff_mail.primary_outbox set body=payload,request_id=network_id,attempts=attempts+1,
      attempted_at=now() where event_id=item.event_id;
  end loop;
end;
$$;

revoke all on all functions in schema staff_mail from public,anon,authenticated;
