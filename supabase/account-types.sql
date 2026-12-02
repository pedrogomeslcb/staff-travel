-- Run departments.sql first to ensure the department column exists.
-- Existing accounts keep their role and classification. No access code changes.
alter table public.staff_profiles
  add column if not exists is_freelancer boolean not null default false,
  add column if not exists admin_requested boolean not null default false;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.staff_profiles'::regclass and conname='staff_profiles_account_type_check') then
    alter table public.staff_profiles add constraint staff_profiles_account_type_check
      check ((role='user' or (not is_freelancer and not admin_requested)) and not (is_freelancer and admin_requested));
  end if;
end $$;

create or replace function public.create_staff_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  handle text;
  fullname text;
  requested_role text;
  selected_department text;
begin
  if lower(split_part(coalesce(new.email, ''), '@', 2)) = 'users.staff-travel.example.com' then
    handle := lower(split_part(new.email, '@', 1));
    fullname := left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120);
    if fullname = '' then fullname := handle; end if;
    requested_role := coalesce(new.raw_user_meta_data ->> 'requested_role', 'user');
    selected_department := nullif(new.raw_user_meta_data ->> 'department','');
    if selected_department not in ('TMO','Cost Excellence','Safety First','Revenue Enhancement','Operational & Organizational Efficiency') then selected_department := null; end if;
    insert into public.staff_profiles
      (user_id, role, staff_code, display_name, username, is_primary_admin, is_freelancer, admin_requested, department)
    values (new.id, 'user', null, fullname, upper(handle), false,
      requested_role = 'freelancer', requested_role = 'admin', selected_department)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
create or replace function public.clear_staff_admin_request_on_promotion()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.role = 'admin' then
    new.is_freelancer := false;
    new.admin_requested := false;
  end if;
  return new;
end;
$$;
drop trigger if exists before_staff_role_update on public.staff_profiles;
create trigger before_staff_role_update before update of role on public.staff_profiles
for each row execute function public.clear_staff_admin_request_on_promotion();
