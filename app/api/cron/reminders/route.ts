import { createServerClient } from "@/lib/supabase/server";
import { formatKL, getSettings } from "@/lib/clinic";
import { sendWhatsApp } from "@/lib/whatsapp";
import { contactSentence } from "@/lib/handoff";
import { getMessages, render } from "@/lib/messages";

/**
 * Called by cron-job.org every 15 minutes.
 *
 * Idempotency without an extra column: `reminder_24h_at` / `reminder_1h_at` hold
 * the time a reminder is *due*. Once sent, the column is set to null, so a row is
 * claimed exactly once no matter how often this runs or how many runs overlap.
 */

interface DueRow {
  id: string;
  slot_start: string;
  reminder_24h_at: string | null;
  reminder_1h_at: string | null;
  patients: { name: string; phone: string } | null;
}

/**
 * How late a reminder may still go out. Runs are every 15 minutes, so an on-time
 * reminder is at most ~15 min past due; 30 leaves room for one missed run.
 * Anything later is stale — the backlog from before the cron was switched on, or
 * a cron outage — and is claimed without sending: "in about an hour" sent after
 * the appointment is worse than no reminder.
 */
const MAX_LATE_MS = 30 * 60 * 1000;

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const header = req.headers.get("authorization");
  if (header === `Bearer ${secret}`) return true;

  // cron-job.org is easier to configure with a query parameter than a header.
  return new URL(req.url).searchParams.get("secret") === secret;
}

async function runReminders(
  column: "reminder_24h_at" | "reminder_1h_at",
  messageKey: "reminder_24h" | "reminder_1h"
): Promise<{ sent: number; skipped: number }> {
  const supabase = createServerClient();
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  // One fetch per run, not per reminder.
  const [messages, settings] = await Promise.all([
    getMessages(),
    getSettings().catch(() => null),
  ]);
  const clinicName = settings?.clinic_name ?? "Panacea Family Clinic";

  const { data, error } = await supabase
    .from("appointments")
    .select("id, slot_start, reminder_24h_at, reminder_1h_at, patients ( name, phone )")
    .lte(column, now)
    .not(column, "is", null)
    .in("status", ["booked", "confirmed"])
    .limit(100);

  if (error) {
    console.error(`[cron] query failed for ${column}`, error.message);
    return { sent: 0, skipped: 0 };
  }

  let sent = 0;
  let skipped = 0;
  for (const row of (data ?? []) as unknown as DueRow[]) {
    // Claim first, send second. If the send fails the reminder is skipped rather
    // than retried forever; a duplicate reminder is worse than a missed one.
    const { error: claimError } = await supabase
      .from("appointments")
      .update({ [column]: null })
      .eq("id", row.id)
      .not(column, "is", null);

    if (claimError) {
      console.error("[cron] claim failed", claimError.message);
      continue;
    }

    // Claimed either way, so a stale reminder is cleared once, not re-read every run.
    const dueMs = new Date(row[column] as string).getTime();
    const stale = nowMs - dueMs > MAX_LATE_MS || new Date(row.slot_start).getTime() <= nowMs;
    if (stale) {
      skipped += 1;
      continue;
    }

    const patient = row.patients;
    if (!patient?.phone) continue;

    await sendWhatsApp(
      patient.phone,
      render(messages[messageKey], {
        name: patient.name,
        clinic_name: clinicName,
        datetime: formatKL(row.slot_start),
        contact: contactSentence(),
      })
    );
    sent += 1;
  }

  return { sent, skipped };
}

export async function GET(req: Request): Promise<Response> {
  if (!authorised(req)) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }

  const day = await runReminders("reminder_24h_at", "reminder_24h");
  const hour = await runReminders("reminder_1h_at", "reminder_1h");

  return Response.json({
    ok: true,
    sent24h: day.sent,
    sent1h: hour.sent,
    skipped24h: day.skipped,
    skipped1h: hour.skipped,
    ranAt: new Date().toISOString(),
  });
}

// cron-job.org can be configured to POST; accept both.
export const POST = GET;
