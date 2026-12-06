import { createServerClient } from "@/lib/supabase/server";
import {
  KL_OFFSET,
  formatKL,
  formatKLTime,
  klAddDays,
  klToday,
  minutesOf,
  weekdayFor,
} from "@/lib/format";

// Instants are always stored as timestamptz (UTC); only display and slot
// generation use Kuala Lumpur local time. Date helpers live in lib/format.ts so
// client components can use them without importing the service role client.
export { formatKL, formatKLTime, klAddDays, klToday, weekdayFor };

export interface OpenWindow {
  open: string;
  close: string;
}

export interface ClinicSettings {
  clinic_name: string;
  open_hours: Record<string, OpenWindow | null>;
  slot_minutes: number;
  max_per_slot: number;
}

export async function getSettings(): Promise<ClinicSettings> {
  const supabase = createServerClient();
  const { data, error } = await supabase
    .from("clinic_settings")
    .select("clinic_name, open_hours, slot_minutes, max_per_slot")
    .eq("id", 1)
    .single();

  if (error || !data) {
    throw new Error(`clinic_settings unavailable: ${error?.message ?? "no row"}`);
  }
  return data as ClinicSettings;
}

/** Slot start instants (ISO) still bookable on the given KL date. */
export async function availableSlots(date: string): Promise<string[]> {
  const settings = await getSettings();
  const window = settings.open_hours[weekdayFor(date)];
  if (!window) return [];

  const open = minutesOf(window.open);
  const close = minutesOf(window.close);
  const candidates: string[] = [];
  for (let m = open; m + settings.slot_minutes <= close; m += settings.slot_minutes) {
    const hh = String(Math.floor(m / 60)).padStart(2, "0");
    const mm = String(m % 60).padStart(2, "0");
    candidates.push(new Date(`${date}T${hh}:${mm}:00${KL_OFFSET}`).toISOString());
  }

  // Never offer a slot in the past, with five minutes of slack.
  const cutoff = Date.now() + 5 * 60 * 1000;
  const future = candidates.filter((iso) => new Date(iso).getTime() > cutoff);
  if (future.length === 0) return [];

  const supabase = createServerClient();
  const { data } = await supabase
    .from("appointments")
    .select("slot_start")
    .gte("slot_start", future[0])
    .lte("slot_start", future[future.length - 1])
    .not("status", "in", "(cancelled,no_show)");

  const taken = new Map<string, number>();
  for (const row of (data ?? []) as { slot_start: string }[]) {
    const key = new Date(row.slot_start).toISOString();
    taken.set(key, (taken.get(key) ?? 0) + 1);
  }

  return future.filter((iso) => (taken.get(iso) ?? 0) < settings.max_per_slot);
}

export type BookResult =
  | { ok: true; slotStart: string }
  | { ok: false; reason: "taken" | "error" };

export async function bookSlot(
  name: string,
  phone: string,
  slotStartIso: string,
  visitType: string | null = null
): Promise<BookResult> {
  const settings = await getSettings();
  const supabase = createServerClient();

  // Re-check capacity at commit time: the patient may have taken minutes to reply.
  const { data: clash } = await supabase
    .from("appointments")
    .select("id")
    .eq("slot_start", slotStartIso)
    .not("status", "in", "(cancelled,no_show)");
  if ((clash?.length ?? 0) >= settings.max_per_slot) return { ok: false, reason: "taken" };

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .upsert({ name, phone }, { onConflict: "phone" })
    .select("id")
    .single();
  if (patientError || !patient) {
    console.error("[clinic] patient upsert failed", patientError?.message);
    return { ok: false, reason: "error" };
  }

  const slotMs = new Date(slotStartIso).getTime();
  // A reminder already due at booking time is never sent: a same-day booking
  // must not be told its appointment is "tomorrow".
  const dueAt = (leadMs: number): string | null =>
    slotMs - leadMs > Date.now() ? new Date(slotMs - leadMs).toISOString() : null;
  const { error } = await supabase.from("appointments").insert({
    patient_id: (patient as { id: string }).id,
    slot_start: slotStartIso,
    status: "booked",
    source: "whatsapp",
    visit_type: visitType,
    reminder_24h_at: dueAt(24 * 60 * 60 * 1000),
    reminder_1h_at: dueAt(60 * 60 * 1000),
  });
  if (error) {
    console.error("[clinic] appointment insert failed", error.message);
    return { ok: false, reason: "error" };
  }

  return { ok: true, slotStart: slotStartIso };
}

export interface UpcomingAppointment {
  id: string;
  slot_start: string;
  status: string;
}

export async function upcomingFor(phone: string): Promise<UpcomingAppointment[]> {
  const supabase = createServerClient();
  const { data: patient } = await supabase
    .from("patients")
    .select("id")
    .eq("phone", phone)
    .maybeSingle();
  if (!patient) return [];

  const { data } = await supabase
    .from("appointments")
    .select("id, slot_start, status")
    .eq("patient_id", (patient as { id: string }).id)
    .gte("slot_start", new Date().toISOString())
    .in("status", ["booked", "confirmed"])
    .order("slot_start", { ascending: true });

  return (data ?? []) as UpcomingAppointment[];
}

export async function cancelAppointment(id: string): Promise<boolean> {
  const supabase = createServerClient();
  const { error } = await supabase
    .from("appointments")
    .update({ status: "cancelled", reminder_24h_at: null, reminder_1h_at: null })
    .eq("id", id);
  if (error) {
    console.error("[clinic] cancel failed", error.message);
    return false;
  }
  return true;
}

export async function patientName(phone: string): Promise<string | null> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("patients")
    .select("name")
    .eq("phone", phone)
    .maybeSingle();
  return data ? (data as { name: string }).name : null;
}
