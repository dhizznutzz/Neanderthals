import { createServerClient } from "@/lib/supabase/server";
import { formatKL } from "@/lib/clinic";
import { sendWhatsApp } from "@/lib/whatsapp";
import { contactSentence } from "@/lib/handoff";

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
  patients: { name: string; phone: string } | null;
}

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
  label: string
): Promise<number> {
  const supabase = createServerClient();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("appointments")
    .select("id, slot_start, patients ( name, phone )")
    .lte(column, now)
    .not(column, "is", null)
    .in("status", ["booked", "confirmed"])
    .limit(100);

  if (error) {
    console.error(`[cron] query failed for ${column}`, error.message);
    return 0;
  }

  let sent = 0;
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

    const patient = row.patients;
    if (!patient?.phone) continue;

    await sendWhatsApp(
      patient.phone,
      `Reminder: ${patient.name}, you have an appointment at Klinik Panacea ${label} — ` +
        `${formatKL(row.slot_start)}.\n\nSend *3* to view or cancel it, or *staff* to ` +
        `speak to a person. ${contactSentence()}`
    );
    sent += 1;
  }

  return sent;
}

export async function GET(req: Request): Promise<Response> {
  if (!authorised(req)) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }

  const sent24h = await runReminders("reminder_24h_at", "tomorrow");
  const sent1h = await runReminders("reminder_1h_at", "in about an hour");

  return Response.json({
    ok: true,
    sent24h,
    sent1h,
    ranAt: new Date().toISOString(),
  });
}

// cron-job.org can be configured to POST; accept both.
export const POST = GET;
