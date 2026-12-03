-- Klinik Panacea — WhatsApp Bot + Clinic Web System
-- Phase 2: database schema (migration 001)
-- Target: Postgres 17 on Supabase. All instants are timestamptz stored in UTC;
-- the application formats to Kuala Lumpur local time (UTC+8).

-- ============ Tables ============

create table if not exists public.staff (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);

create table if not exists public.clinic_settings (
  id int primary key default 1 check (id = 1),
  clinic_name text not null,
  open_hours jsonb not null,
  slot_minutes int not null default 15 check (slot_minutes > 0),
  max_per_slot int not null default 1 check (max_per_slot > 0)
);

create table if not exists public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  created_at timestamptz not null default now(),
  constraint patients_phone_e164 check (phone ~ '^\+[1-9][0-9]{7,14}$')
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  slot_start timestamptz not null,
  status text not null default 'booked'
    check (status in ('booked', 'confirmed', 'cancelled', 'completed', 'no_show')),
  source text not null check (source in ('whatsapp', 'admin')),
  reminder_24h_at timestamptz,
  reminder_1h_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  queue_date date not null default current_date,
  number int not null,
  name text not null,
  phone text,
  status text not null default 'waiting'
    check (status in ('waiting', 'called', 'done', 'skipped')),
  near_alert_at timestamptz,
  created_at timestamptz not null default now(),
  unique (queue_date, number)
);

-- No RLS policies are created for conversations and message_log on purpose:
-- these are bot plumbing touched only by server routes with the service role
-- key (which bypasses RLS). RLS with no policies denies all anon and
-- authenticated access, which is exactly what we want. Do not "fix" this.
create table if not exists public.conversations (
  phone text primary key,
  state text not null default 'idle',
  context jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.message_log (
  id uuid primary key default gen_random_uuid(),
  wa_message_id text unique,
  phone text not null,
  direction text not null check (direction in ('in', 'out')),
  body text,
  created_at timestamptz not null default now()
);

-- ============ Indexes ============
-- patients.phone, message_log.wa_message_id and queue_entries (queue_date, number)
-- are already indexed by their unique constraints; not duplicated here.

create index if not exists appointments_slot_start_idx on public.appointments (slot_start);
create index if not exists appointments_status_idx on public.appointments (status);
create index if not exists appointments_patient_id_idx on public.appointments (patient_id);
create index if not exists queue_entries_queue_date_status_idx on public.queue_entries (queue_date, status);
create index if not exists message_log_created_at_idx on public.message_log (created_at desc);

-- ============ Row Level Security ============

alter table public.staff enable row level security;
alter table public.clinic_settings enable row level security;
alter table public.faqs enable row level security;
alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.queue_entries enable row level security;
alter table public.conversations enable row level security;
alter table public.message_log enable row level security;

-- Security definer helpers break the RLS self-reference cycle on public.staff:
-- a policy on staff that queries staff directly would recurse infinitely.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.staff s where s.id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.staff s where s.id = auth.uid() and s.role = 'admin');
$$;

-- public.staff: any staff member can select; admins can insert and update.
drop policy if exists staff_select on public.staff;
create policy staff_select on public.staff
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists staff_insert on public.staff;
create policy staff_insert on public.staff
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists staff_update on public.staff;
create policy staff_update on public.staff
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- public.patients
drop policy if exists patients_select on public.patients;
create policy patients_select on public.patients
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists patients_insert on public.patients;
create policy patients_insert on public.patients
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists patients_update on public.patients;
create policy patients_update on public.patients
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- public.appointments
drop policy if exists appointments_select on public.appointments;
create policy appointments_select on public.appointments
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists appointments_insert on public.appointments;
create policy appointments_insert on public.appointments
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists appointments_update on public.appointments;
create policy appointments_update on public.appointments
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- public.queue_entries
drop policy if exists queue_entries_select on public.queue_entries;
create policy queue_entries_select on public.queue_entries
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists queue_entries_insert on public.queue_entries;
create policy queue_entries_insert on public.queue_entries
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists queue_entries_update on public.queue_entries;
create policy queue_entries_update on public.queue_entries
  for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- public.faqs: staff can read; only admins can insert, update, delete.
drop policy if exists faqs_select on public.faqs;
create policy faqs_select on public.faqs
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists faqs_insert on public.faqs;
create policy faqs_insert on public.faqs
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists faqs_update on public.faqs;
create policy faqs_update on public.faqs
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists faqs_delete on public.faqs;
create policy faqs_delete on public.faqs
  for delete
  to authenticated
  using (public.is_admin());

-- public.clinic_settings: staff can read; only admins can insert, update, delete.
drop policy if exists clinic_settings_select on public.clinic_settings;
create policy clinic_settings_select on public.clinic_settings
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists clinic_settings_insert on public.clinic_settings;
create policy clinic_settings_insert on public.clinic_settings
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists clinic_settings_update on public.clinic_settings;
create policy clinic_settings_update on public.clinic_settings
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists clinic_settings_delete on public.clinic_settings;
create policy clinic_settings_delete on public.clinic_settings
  for delete
  to authenticated
  using (public.is_admin());

-- conversations and message_log: intentionally no policies (see comment above).

-- ============ Realtime ============

do $$
begin
  alter publication supabase_realtime add table public.appointments;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.queue_entries;
exception
  when duplicate_object then null;
end $$;

alter table public.appointments replica identity full;
alter table public.queue_entries replica identity full;

-- ============ Grants ============
-- The RLS helpers are policy internals, not part of the public API surface.
-- Postgres grants EXECUTE to PUBLIC by default, which would expose them as
-- /rest/v1/rpc/is_staff and /rest/v1/rpc/is_admin to anonymous callers.
-- authenticated still needs EXECUTE because policy expressions are evaluated
-- as the querying role; service_role bypasses RLS but is granted for safety.

revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_staff() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
