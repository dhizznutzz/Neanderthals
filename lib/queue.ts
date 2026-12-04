import { createServerClient } from "@/lib/supabase/server";
import { klToday } from "@/lib/clinic";

export interface QueueEntry {
  id: string;
  queue_date: string;
  number: number;
  name: string;
  phone: string | null;
  status: string;
}

export type JoinResult =
  | { ok: true; number: number; ahead: number }
  | { ok: false; reason: "already_waiting" | "error"; number?: number; ahead?: number };

/** Allocate the next queue number for today and insert a waiting entry.
 *  The unique (queue_date, number) constraint is the lock: on a 23505 collision
 *  we simply retry with a freshly read maximum. */
export async function joinQueue(name: string, phone: string | null): Promise<JoinResult> {
  const supabase = createServerClient();
  const date = klToday();

  if (phone) {
    const { data: existing } = await supabase
      .from("queue_entries")
      .select("number")
      .eq("queue_date", date)
      .eq("phone", phone)
      .eq("status", "waiting")
      .maybeSingle();
    if (existing) {
      const number = (existing as { number: number }).number;
      return { ok: false, reason: "already_waiting", number, ahead: await aheadOf(date, number) };
    }
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data: last } = await supabase
      .from("queue_entries")
      .select("number")
      .eq("queue_date", date)
      .order("number", { ascending: false })
      .limit(1);

    const next = ((last?.[0] as { number: number } | undefined)?.number ?? 0) + 1;

    const { error } = await supabase
      .from("queue_entries")
      .insert({ queue_date: date, number: next, name, phone, status: "waiting" });

    if (!error) return { ok: true, number: next, ahead: await aheadOf(date, next) };
    if (error.code !== "23505") {
      console.error("[queue] insert failed", error.message);
      return { ok: false, reason: "error" };
    }
    // 23505 means another entry claimed this number first; loop and retry.
  }

  return { ok: false, reason: "error" };
}

async function aheadOf(date: string, number: number): Promise<number> {
  const supabase = createServerClient();
  const { count } = await supabase
    .from("queue_entries")
    .select("id", { count: "exact", head: true })
    .eq("queue_date", date)
    .eq("status", "waiting")
    .lt("number", number);
  return count ?? 0;
}

export async function positionFor(
  phone: string
): Promise<{ number: number; ahead: number } | null> {
  const supabase = createServerClient();
  const date = klToday();
  const { data } = await supabase
    .from("queue_entries")
    .select("number")
    .eq("queue_date", date)
    .eq("phone", phone)
    .eq("status", "waiting")
    .maybeSingle();
  if (!data) return null;

  const number = (data as { number: number }).number;
  return { number, ahead: await aheadOf(date, number) };
}

export interface CallNextResult {
  called: QueueEntry | null;
  /** Patient now two places from the front, worth a heads-up message. */
  nearAlert: QueueEntry | null;
}

export async function callNext(): Promise<CallNextResult> {
  const supabase = createServerClient();
  const date = klToday();

  const { data: waiting } = await supabase
    .from("queue_entries")
    .select("id, queue_date, number, name, phone, status")
    .eq("queue_date", date)
    .eq("status", "waiting")
    .order("number", { ascending: true })
    .limit(3);

  const queue = (waiting ?? []) as QueueEntry[];
  if (queue.length === 0) return { called: null, nearAlert: null };

  const next = queue[0];
  const { error } = await supabase
    .from("queue_entries")
    .update({ status: "called" })
    .eq("id", next.id)
    .eq("status", "waiting");
  if (error) {
    console.error("[queue] call next failed", error.message);
    return { called: null, nearAlert: null };
  }

  // queue[2] is now two away from the front.
  const upcoming = queue[2] ?? null;
  if (upcoming?.phone) {
    await supabase
      .from("queue_entries")
      .update({ near_alert_at: new Date().toISOString() })
      .eq("id", upcoming.id)
      .is("near_alert_at", null);
  }

  return { called: next, nearAlert: upcoming?.phone ? upcoming : null };
}

export async function setQueueStatus(id: string, status: string): Promise<boolean> {
  const supabase = createServerClient();
  const { error } = await supabase.from("queue_entries").update({ status }).eq("id", id);
  if (error) {
    console.error("[queue] status update failed", error.message);
    return false;
  }
  return true;
}
