-- Staff Planner: canonical departments and approval request fields. Safe to rerun.
begin;
alter table public.staff_profiles add column if not exists department text;
alter table public.staff_profiles drop constraint if exists staff_profiles_department_allowed;
alter table public.staff_profiles add constraint staff_profiles_department_allowed check (department is null or department in ('TMO','Cost Excellence','Safety First','Revenue Enhancement','Operational & Organizational Efficiency'));
alter table public.staff_profiles add column if not exists requested_account_type text, add column if not exists account_request_status text;
alter table public.staff_profiles drop constraint if exists staff_profiles_account_request_check;
alter table public.staff_profiles add constraint staff_profiles_account_request_check check (
  (requested_account_type is null and account_request_status is null) or
  (requested_account_type is not null and account_request_status is not null and requested_account_type in ('user','freelancer','admin') and account_request_status in ('pending','approved','rejected'))
);
commit;
-- Run account-types.sql to update the signup trigger. Existing profiles are preserved.
