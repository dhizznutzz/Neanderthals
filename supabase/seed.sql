-- Panacea Family Clinic — WhatsApp Bot + Clinic Web System
-- Phase 2: seed data (mock trial data only)
-- Safe to re-run: every insert uses on conflict do nothing.
-- No sensitive fields anywhere: patients are name + phone + appointment time only.

insert into public.clinic_settings (id, clinic_name, open_hours, slot_minutes, max_per_slot)
values (
  1,
  'Panacea Family Clinic',
  '{
    "monday":    {"open": "08:00", "close": "22:00"},
    "tuesday":   {"open": "08:00", "close": "22:00"},
    "wednesday": {"open": "08:00", "close": "22:00"},
    "thursday":  {"open": "08:00", "close": "22:00"},
    "friday":    {"open": "08:00", "close": "22:00"},
    "saturday":  {"open": "08:00", "close": "22:00"},
    "sunday":    {"open": "08:00", "close": "22:00"}
  }'::jsonb,
  15,
  1
)
on conflict (id) do nothing;

-- Mock patients: obviously fake names and +6011 test numbers (E.164).
insert into public.patients (name, phone) values
  ('Aisyah Binti Contoh', '+60111000001'),
  ('Balachandran Muthu Sample', '+60111000002'),
  ('Chong Wei Mock', '+60111000003'),
  ('Devika A/P Periasamy Demo', '+60111000004'),
  ('Farid Bin Anuar Test', '+60111000005'),
  ('Grace Lim Placeholder', '+60111000006')
on conflict (phone) do nothing;

-- Placeholder FAQs: the clinic will replace these answers with real wording later.
-- Matched on question text rather than "on conflict do nothing": faqs.id is a fresh
-- uuid on every run and faqs.question has no unique constraint, so a conflict can
-- never fire and a bare "on conflict" would duplicate all five rows on re-run.
insert into public.faqs (question, answer, is_active)
select v.question, v.answer, true
from (values
  ('What are your opening hours?', 'We are open every day, Monday to Sunday, 8:00am to 10:00pm. (Placeholder answer to be replaced by the clinic.)'),
  ('How much is a consultation fee?', 'A standard consultation is RM30, subject to change. (Placeholder answer to be replaced by the clinic.)'),
  ('Which insurance panels do you accept?', 'We accept major panels; please contact us to confirm your provider. (Placeholder answer to be replaced by the clinic.)'),
  ('Do you accept walk-ins?', 'Yes, walk-ins are welcome. You can also join the queue via WhatsApp and we will alert you when your turn is near. (Placeholder answer to be replaced by the clinic.)'),
  ('Where are you located?', 'We are located in Kuala Lumpur; exact address to be added. (Placeholder answer to be replaced by the clinic.)')
) as v(question, answer)
where not exists (
  select 1 from public.faqs f where f.question = v.question
);

-- No appointments, queue entries, conversations or message_log rows are seeded.
