-- One waiting queue ticket per phone per day.
--
-- lib/queue.ts checks for an existing waiting ticket before joining, but two
-- messages arriving together can both pass that check and both insert. This
-- index makes the second insert fail with 23505; joinQueue then re-reads and
-- answers with the ticket the first one took.
--
-- Only 'waiting' is covered: a patient whose ticket was closed (done, skipped)
-- may join again the same day, and staff-added walk-ins without a phone are
-- not limited.

create unique index if not exists queue_entries_one_waiting_per_phone
  on public.queue_entries (queue_date, phone)
  where status = 'waiting' and phone is not null;
