"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import { staffAction } from "@/lib/staff-api";
import { formatKLTime, klAddDays, klToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { APPOINTMENT_STATUS } from "@/components/appointment-status";

interface AppointmentRow {
  id: string;
  slot_start: string;
  status: string;
  patient_id: string;
  reminder_24h_at: string | null;
  reminder_1h_at: string | null;
  patients: { name: string; phone: string } | null;
}

type CalendarItem =
  | {
      kind: "appointment";
      id: string;
      at: string;
      day: string;
      status: string;
      name: string;
      phone: string | null;
      patientId: string;
    }
  | {
      kind: "reminder";
      id: string;
      at: string;
      day: string;
      state: "scheduled" | "sent";
      reminder: "24h" | "1h" | "manual";
      name: string;
      phone: string | null;
      patientId: string | null;
    };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MAX_IN_CELL = 3;

/** KL calendar date (YYYY-MM-DD) for a stored UTC instant. */
function klDayOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** The 42 KL dates (6 weeks, Monday first) shown for a YYYY-MM month. */
function monthGrid(month: string): string[] {
  const first = `${month}-01`;
  const weekday = new Date(`${first}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  const start = klAddDays(first, -((weekday + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => klAddDays(start, i));
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export default function CalendarPage() {
  const today = klToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [showAppointments, setShowAppointments] = useState(true);
  const [showReminders, setShowReminders] = useState(true);
  const [showCancelled, setShowCancelled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const grid = useMemo(() => monthGrid(month), [month]);

  const load = useCallback(async () => {
    setLoading(true);
    const supabase = createBrowserClient();
    const gridStart = grid[0];
    const gridEnd = klAddDays(grid[grid.length - 1], 1); // exclusive

    // Fetch two extra days of appointments so a 24h reminder that falls on the
    // last grid day, for an appointment just after it, still shows.
    const [appts, sent] = await Promise.all([
      supabase
        .from("appointments")
        .select(
          "id, slot_start, status, patient_id, reminder_24h_at, reminder_1h_at, patients ( name, phone )",
        )
        .gte("slot_start", `${gridStart}T00:00:00+08:00`)
        .lt("slot_start", `${klAddDays(gridEnd, 2)}T00:00:00+08:00`)
        .order("slot_start", { ascending: true })
        .limit(3000),
      staffAction({
        action: "list_reminders",
        from: `${gridStart}T00:00:00+08:00`,
        to: `${gridEnd}T00:00:00+08:00`,
      }),
    ]);

    const problems: string[] = [];
    if (appts.error) problems.push(appts.error.message);
    if (!sent.ok) problems.push(`Sent reminders unavailable: ${sent.error}`);
    setError(problems.length > 0 ? problems.join(" ") : null);

    const out: CalendarItem[] = [];
    const patientByPhone = new Map<string, string>();

    for (const a of (appts.data ?? []) as unknown as AppointmentRow[]) {
      const name = a.patients?.name ?? "Unknown patient";
      const phone = a.patients?.phone ?? null;
      if (phone) patientByPhone.set(phone, a.patient_id);

      out.push({
        kind: "appointment",
        id: a.id,
        at: a.slot_start,
        day: klDayOf(a.slot_start),
        status: a.status,
        name,
        phone,
        patientId: a.patient_id,
      });

      // A non-null reminder column means the reminder is still due to be sent.
      for (const [column, reminder] of [
        ["reminder_24h_at", "24h"],
        ["reminder_1h_at", "1h"],
      ] as const) {
        const at = a[column];
        if (!at || (a.status !== "booked" && a.status !== "confirmed"))
          continue;
        out.push({
          kind: "reminder",
          id: `${a.id}:${reminder}`,
          at,
          day: klDayOf(at),
          state: "scheduled",
          reminder,
          name,
          phone,
          patientId: a.patient_id,
        });
      }
    }

    for (const r of sent.reminders ?? []) {
      out.push({
        kind: "reminder",
        id: r.id,
        at: r.sent_at,
        day: klDayOf(r.sent_at),
        state: "sent",
        reminder: r.kind,
        name: r.name ?? r.phone,
        phone: r.phone,
        patientId: patientByPhone.get(r.phone) ?? null,
      });
    }

    out.sort((x, y) => x.at.localeCompare(y.at));
    setItems(out);
    setLoading(false);
  }, [grid]);

  useEffect(() => {
    // Load on mount and whenever the month changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    const supabase = createBrowserClient();
    const channel = supabase
      .channel("calendar")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "appointments" },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load]);

  const visible = useMemo(
    () =>
      items.filter((item) => {
        if (item.kind === "appointment") {
          if (!showAppointments) return false;
          if (
            !showCancelled &&
            (item.status === "cancelled" || item.status === "no_show")
          ) {
            return false;
          }
          return true;
        }
        return showReminders;
      }),
    [items, showAppointments, showReminders, showCancelled],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of visible) {
      const list = map.get(item.day);
      if (list) list.push(item);
      else map.set(item.day, [item]);
    }
    return map;
  }, [visible]);

  const [year, monthNumber] = month.split("-").map(Number);

  function goTo(newMonth: string) {
    setMonth(newMonth);
    setExpandedDay(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-[var(--panacea-ink-muted)]">
        Every appointment and WhatsApp reminder by day. Click an appointment to
        open the patient&apos;s record.
      </p>

      {error ? (
        <p className="rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}

      <Panel
        title={`${MONTHS[monthNumber - 1]} ${year}`}
        action={
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              aria-label="Previous month"
              onClick={() => goTo(shiftMonth(month, -1))}
            >
              <ChevronLeft size={16} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => goTo(today.slice(0, 7))}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label="Next month"
              onClick={() => goTo(shiftMonth(month, 1))}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[var(--panacea-navy)]">
          <Toggle
            label="Appointments"
            checked={showAppointments}
            onChange={setShowAppointments}
          />
          <Toggle
            label="Reminders"
            checked={showReminders}
            onChange={setShowReminders}
          />
          <Toggle
            label="Cancelled & no-shows"
            checked={showCancelled}
            onChange={setShowCancelled}
          />
          {loading ? (
            <span className="text-xs text-[var(--panacea-ink-muted)]">
              Loading…
            </span>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-7 overflow-hidden rounded-lg border border-[var(--panacea-line)] bg-[var(--panacea-line)] gap-px">
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="bg-[var(--panacea-tint)] px-2 py-1.5 text-center text-xs font-medium uppercase tracking-wide text-[var(--panacea-ink-muted)]"
              >
                {d}
              </div>
            ))}

            {grid.map((day) => {
              const dayItems = byDay.get(day) ?? [];
              const inMonth = day.startsWith(month);
              const isToday = day === today;
              const expanded = expandedDay === day;
              const shown = expanded
                ? dayItems
                : dayItems.slice(0, MAX_IN_CELL);
              return (
                <div
                  key={day}
                  className={`flex min-h-24 min-w-0 flex-col gap-1 p-1.5 ${
                    isToday
                      ? "bg-[var(--panacea-tint)]"
                      : inMonth
                        ? "bg-white"
                        : "bg-zinc-50"
                  }`}
                >
                  <span
                    className={`inline-flex size-6 items-center justify-center rounded-full text-xs ${
                      isToday
                        ? "bg-[var(--panacea-cyan-deep)] font-semibold text-white"
                        : inMonth
                          ? "text-[var(--panacea-navy)]"
                          : "text-[var(--panacea-ink-muted)]"
                    }`}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {shown.map((item) => (
                    <CellChip key={item.id} item={item} />
                  ))}
                  {dayItems.length > MAX_IN_CELL ? (
                    <button
                      type="button"
                      onClick={() => setExpandedDay(expanded ? null : day)}
                      className="w-fit px-1 text-left text-[11px] font-medium text-[var(--panacea-cyan-deep)] hover:underline"
                    >
                      {expanded
                        ? "Show less"
                        : `+${dayItems.length - MAX_IN_CELL} more`}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <Legend />
      </Panel>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[var(--panacea-cyan-deep)]"
      />
      {label}
    </label>
  );
}

function reminderLabel(
  item: Extract<CalendarItem, { kind: "reminder" }>,
): string {
  if (item.reminder === "manual") return "Reminder sent by staff";
  const which = item.reminder === "24h" ? "1-day reminder" : "1-hour reminder";
  return item.state === "sent" ? `${which} sent` : `${which} due`;
}

function CellChip({ item }: { item: CalendarItem }) {
  if (item.kind === "appointment") {
    const color =
      APPOINTMENT_STATUS[item.status]?.color ?? "var(--panacea-cyan-deep)";
    return (
      <Link
        href={`/dashboard/patients/${item.patientId}`}
        className="truncate rounded border-l-[3px] bg-[var(--panacea-tint)] px-1.5 py-0.5 text-[11px] text-[var(--panacea-navy)] hover:bg-[var(--panacea-line)]"
        style={{ borderLeftColor: color }}
        title={`${formatKLTime(item.at)} · ${item.name} · ${
          APPOINTMENT_STATUS[item.status]?.label ?? item.status
        } — open patient record`}
      >
        <span className="font-medium">{formatKLTime(item.at)}</span> {item.name}
      </Link>
    );
  }
  const Icon = item.state === "sent" ? BellRing : Bell;
  return (
    <span
      className="flex items-center gap-1 truncate px-1.5 text-[11px] text-[var(--panacea-ink-muted)]"
      title={`${formatKLTime(item.at)} · ${reminderLabel(item)} · ${item.name}`}
    >
      <Icon size={11} className="shrink-0" />
      <span className="truncate">{item.name}</span>
    </span>
  );
}

function Legend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--panacea-ink-muted)]">
      {Object.entries(APPOINTMENT_STATUS).map(([key, s]) => (
        <span key={key} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-3 w-1 rounded-sm"
            style={{ backgroundColor: s.color }}
          />
          {s.label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <Bell size={12} /> Reminder due
      </span>
      <span className="inline-flex items-center gap-1.5">
        <BellRing size={12} /> Reminder sent
      </span>
    </div>
  );
}
