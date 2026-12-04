-- Phase: dashboard doctor + visit type.
-- Adds a doctors list and lets each appointment record which doctor it is with
-- and what kind of visit it is. Both appointment columns are nullable: bookings
-- made by the WhatsApp bot have neither until staff fill them in.

-- ============ Doctors ============

create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  specialty text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ Appointments: doctor + visit type ============

alter table public.appointments
  add column if not exists doctor_id uuid references public.doctors(id) on delete set null;

-- Keep in sync with VISIT_TYPES in components/appointment-status.tsx.
alter table public.appointments
  add column if not exists visit_type text
    check (visit_type in ('consultation', 'follow_up', 'vaccination', 'health_screening', 'procedure'));

create index if not exists appointments_doctor_id_idx on public.appointments (doctor_id);

-- ============ RLS ============
-- Same pattern as faqs / clinic_settings: any staff member can read,
-- only admins can change the list. Setting an appointment's doctor or visit
-- type is an appointments update, already allowed for all staff.

alter table public.doctors enable row level security;

drop policy if exists doctors_select on public.doctors;
create policy doctors_select on public.doctors
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists doctors_insert on public.doctors;
create policy doctors_insert on public.doctors
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists doctors_update on public.doctors;
create policy doctors_update on public.doctors
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists doctors_delete on public.doctors;
create policy doctors_delete on public.doctors
  for delete
  to authenticated
  using (public.is_admin());
