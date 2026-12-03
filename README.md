# Klinik Panacea — WhatsApp Bot + Clinic Web System

A WhatsApp bot for patients of Klinik Panacea Family Clinic (Kuala Lumpur) that handles appointment booking, reminders, walk-in queue position and FAQ answers. A web dashboard for clinic staff to manage bookings, view and add walk-ins, call the next patient in the queue, and edit admin settings and FAQs.

## Stack

- Next.js App Router + TypeScript on Vercel
- Tailwind + shadcn/ui
- Supabase (Postgres, Auth, Realtime)
- Meta WhatsApp Cloud API (Graph API v21.0)
- ILMU API for AI
- cron-job.org for reminders

## Getting started

Requires Node 22+.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000.

## Database

The schema lives in `supabase/migrations/001_init.sql` and mock trial data in
`supabase/seed.sql`. Both are idempotent and safe to re-run. Apply them in order
via the Supabase SQL editor on a fresh project.

The first staff account has to be bootstrapped from the SQL editor, because the
`staff` insert policy requires an existing admin:

```sql
insert into public.staff (id, name, role)
select u.id, 'Your Name', 'admin'
from auth.users u
where u.email = 'you@example.com'
on conflict (id) do update set role = 'admin', name = excluded.name;
```

## Security notes

- `.env.local` is gitignored and must never be committed.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only and must never be used in a client component.

## Data notes

The trial uses mock patient data only. The system stores no sensitive fields: no IC number, visit reason, symptoms, diagnosis or medication. A patient record is name + phone + appointment time, nothing more.
