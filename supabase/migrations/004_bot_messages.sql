-- Editable bot messages.
--
-- Lets admins reword what patients receive on WhatsApp without a redeploy.
-- The table holds OVERRIDES only: lib/message-defaults.ts is the source of
-- truth for the wording, and lib/messages.ts falls back to it whenever a row is
-- missing or blank. That is deliberate — a patient must never get an empty
-- reply because of a database edit.
--
-- Rows are seeded by the app the first time an admin opens the editor, so this
-- migration creates an empty table. Nothing breaks while it is empty.

create table if not exists public.bot_messages (
  key        text primary key,
  template   text not null,
  updated_at timestamptz not null default now()
);

-- Same access pattern as faqs and clinic_settings: every staff member can read
-- (the bot reads via the service role, which bypasses RLS anyway), but only an
-- admin can change what patients are told.
alter table public.bot_messages enable row level security;

drop policy if exists bot_messages_select on public.bot_messages;
create policy bot_messages_select on public.bot_messages
  for select
  to authenticated
  using (public.is_staff());

drop policy if exists bot_messages_insert on public.bot_messages;
create policy bot_messages_insert on public.bot_messages
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists bot_messages_update on public.bot_messages;
create policy bot_messages_update on public.bot_messages
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists bot_messages_delete on public.bot_messages;
create policy bot_messages_delete on public.bot_messages
  for delete
  to authenticated
  using (public.is_admin());
