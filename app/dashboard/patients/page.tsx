"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createBrowserClient } from "@/lib/supabase/client";
import { staffAction } from "@/lib/staff-api";
import { formatKLDate, formatKLTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { visitTypeLabel } from "@/components/appointment-status";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** One row per patient: their most recent completed visit. */
interface PastPatient {
  key: string;
  patientId: string | null;
  name: string;
  phone: string | null;
  lastVisit: string;
  /** Label for the last visit: the appointment's visit type, or "Walk-in". */
  visitType: string;
  /** Doctor seen on the last visit, if recorded (walk-ins have none). */
  doctor: string | null;
  visits: number;
}

interface CompletedAppointment {
  slot_start: string;
  patient_id: string;
  visit_type: string | null;
  patients: { name: string; phone: string } | null;
  doctors: { name: string } | null;
}

interface DoneWalkIn {
  id: string;
  name: string;
  phone: string | null;
  created_at: string;
}

const RANGES = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
  { value: "all", label: "All time" },
];

const inputClass =
  "h-9 rounded-md border border-[var(--panacea-line)] bg-white px-2 text-sm text-[var(--panacea-navy)]";

export default function PastPatientsPage() {
  const [rows, setRows] = useState<PastPatient[]>([]);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [range, setRange] = useState("90");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createBrowserClient();
    const now = new Date();
    const since =
      range === "all" ? null : new Date(now.getTime() - Number(range) * 86_400_000);

    let apptQuery = supabase
      .from("appointments")
      .select("slot_start, patient_id, visit_type, patients ( name, phone ), doctors ( name )")
      .eq("status", "completed")
      .lte("slot_start", now.toISOString())
      .order("slot_start", { ascending: false })
      .limit(2000);
    let walkInQuery = supabase
      .from("queue_entries")
      .select("id, name, phone, created_at")
      .eq("status", "done")
      .order("created_at", { ascending: false })
      .limit(2000);
    if (since) {
      apptQuery = apptQuery.gte("slot_start", since.toISOString());
      walkInQuery = walkInQuery.gte("created_at", since.toISOString());
    }

    const [appts, walkIns, feedbackResult] = await Promise.all([
      apptQuery,
      walkInQuery,
      staffAction({ action: "list_feedback" }),
    ]);

    const queryError = appts.error ?? walkIns.error;
    setError(queryError ? queryError.message : null);

    const byKey = new Map<string, PastPatient>();
    const record = (visit: Omit<PastPatient, "visits">) => {
      const existing = byKey.get(visit.key);
      if (!existing) {
        byKey.set(visit.key, { ...visit, visits: 1 });
        return;
      }
      existing.visits += 1;
      existing.patientId ??= visit.patientId;
      if (visit.lastVisit > existing.lastVisit) {
        existing.lastVisit = visit.lastVisit;
        existing.visitType = visit.visitType;
        existing.doctor = visit.doctor;
      }
    };

    for (const a of (appts.data ?? []) as unknown as CompletedAppointment[]) {
      record({
        key: a.patients?.phone ?? `patient:${a.patient_id}`,
        patientId: a.patient_id,
        name: a.patients?.name ?? "Unknown patient",
        phone: a.patients?.phone ?? null,
        lastVisit: new Date(a.slot_start).toISOString(),
        visitType: visitTypeLabel(a.visit_type) ?? "Appointment",
        doctor: a.doctors?.name ?? null,
      });
    }

    const walkInRows = (walkIns.data ?? []) as DoneWalkIn[];
    // Walk-ins store a phone number, not a patient id: look the ids up so the
    // "View record" link works for walk-ins who are also registered patients.
    const walkInPhones = [...new Set(walkInRows.map((w) => w.phone).filter(Boolean))] as string[];
    const idByPhone = new Map<string, string>();
    if (walkInPhones.length > 0) {
      const { data: matched } = await supabase
        .from("patients")
        .select("id, phone")
        .in("phone", walkInPhones);
      for (const p of (matched ?? []) as { id: string; phone: string }[]) {
        idByPhone.set(p.phone, p.id);
      }
    }
    for (const w of walkInRows) {
      record({
        key: w.phone ?? `walkin:${w.id}`,
        patientId: w.phone ? idByPhone.get(w.phone) ?? null : null,
        name: w.name,
        phone: w.phone,
        lastVisit: new Date(w.created_at).toISOString(),
        visitType: "Walk-in",
        doctor: null,
      });
    }

    setRows([...byKey.values()].sort((a, b) => b.lastVisit.localeCompare(a.lastVisit)));
    setFeedback(feedbackResult.ok ? feedbackResult.feedback ?? {} : {});
    if (!feedbackResult.ok && !queryError) {
      setError(`Feedback history unavailable: ${feedbackResult.error}`);
    }
    setLoading(false);
  }, [range]);

  useEffect(() => {
    // Load on mount and whenever the date range changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function sendFeedback(row: PastPatient) {
    if (!row.phone) return;
    const already = feedback[row.phone];
    const question = already
      ? `${row.name} was already sent a feedback message on ${formatKLDate(already)}. Send another?`
      : `Send a WhatsApp feedback message to ${row.name} (${row.phone})?`;
    if (!window.confirm(question)) return;

    setBusyKey(row.key);
    setNotice(null);
    const result = await staffAction({
      action: "send_feedback",
      phone: row.phone,
      name: row.name,
      visited_at: row.lastVisit,
    });
    setBusyKey(null);
    if (!result.ok) {
      setError(result.error ?? "Could not send the feedback message");
      return;
    }
    setError(null);
    setNotice(`Feedback message sent to ${row.name}.`);
    setFeedback((prev) => ({ ...prev, [row.phone as string]: new Date().toISOString() }));
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || (r.phone ?? "").includes(q)
    );
  }, [rows, search]);

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-[var(--panacea-ink-muted)]">
        Everyone who has completed a visit, by appointment or walk-in, with their most recent
        visit first.
      </p>

      {error ? (
        <p className="rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-md border border-[var(--chart-completed)] bg-green-50 px-3 py-2 text-sm text-[var(--panacea-navy)]">
          {notice}
        </p>
      ) : null}

      <Panel
        title="Visited patients"
        description={`${visible.length} patient${visible.length === 1 ? "" : "s"}. A visit counts once the appointment is marked Done or the walk-in is finished.`}
        action={
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-[var(--panacea-ink-muted)]">
              Search
              <input
                type="search"
                placeholder="Name or phone"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${inputClass} w-44`}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--panacea-ink-muted)]">
              Visited in
              <select value={range} onChange={(e) => setRange(e.target.value)} className={inputClass}>
                {RANGES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              {loading ? "Loading…" : "Refresh"}
            </Button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Doctor</TableHead>
                <TableHead>Last visited</TableHead>
                <TableHead>Visit type</TableHead>
                <TableHead className="text-right">Actions (Send feedback message)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 && !loading ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-[var(--panacea-ink-muted)]">
                    No completed visits in this period.
                  </TableCell>
                </TableRow>
              ) : null}
              {visible.map((row) => {
                const sentAt = row.phone ? feedback[row.phone] : undefined;
                return (
                  <TableRow key={row.key}>
                    <TableCell>
                      <div className="font-medium text-[var(--panacea-navy)]">{row.name}</div>
                      <div className="text-xs whitespace-nowrap text-[var(--panacea-ink-muted)]">
                        {row.phone ?? "No phone number"}
                        {row.visits > 1 ? ` · ${row.visits} visits` : ""}
                      </div>
                    </TableCell>
                    <TableCell
                      className={
                        row.doctor ? "text-[var(--panacea-navy)]" : "text-[var(--panacea-ink-muted)]"
                      }
                    >
                      {row.doctor ?? "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[var(--panacea-navy)]">
                      {formatKLDate(row.lastVisit)}
                      <span className="text-[var(--panacea-ink-muted)]">
                        {" "}
                        · {formatKLTime(row.lastVisit)}
                      </span>
                    </TableCell>
                    <TableCell>{row.visitType}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        {row.patientId ? (
                          <Link
                            href={`/dashboard/patients/${row.patientId}`}
                            className="inline-flex h-8 items-center rounded-md border border-[var(--panacea-line)] bg-white px-3 text-sm font-medium text-[var(--panacea-navy)] hover:bg-[var(--panacea-tint)]"
                          >
                            View record
                          </Link>
                        ) : null}
                        <Button
                          size="sm"
                          disabled={!row.phone || busyKey === row.key}
                          title={row.phone ? undefined : "No phone number on file"}
                          onClick={() => void sendFeedback(row)}
                        >
                          {busyKey === row.key ? "Sending…" : "Send feedback"}
                        </Button>
                      </div>
                      {sentAt ? (
                        <p className="mt-1 text-xs text-[var(--panacea-ink-muted)]">
                          Feedback sent {formatKLDate(sentAt)}
                        </p>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Panel>
    </div>
  );
}
