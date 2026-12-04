"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import { formatKLDate, formatKLTime } from "@/lib/format";
import { Panel, StatusChip } from "@/components/ui/panel";
import { AppointmentStatus, visitTypeLabel } from "@/components/appointment-status";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Patient {
  id: string;
  name: string;
  phone: string;
  created_at: string;
}

interface Appointment {
  id: string;
  slot_start: string;
  status: string;
  source: string;
  visit_type: string | null;
  doctors: { name: string } | null;
}

interface QueueVisit {
  id: string;
  queue_date: string;
  number: number;
  status: string;
}

export default function PatientRecordPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [visits, setVisits] = useState<QueueVisit[]>([]);
  const [upcoming, setUpcoming] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createBrowserClient();

    const { data: p, error: pError } = await supabase
      .from("patients")
      .select("id, name, phone, created_at")
      .eq("id", id)
      .maybeSingle();

    if (pError || !p) {
      setError(pError?.message ?? "Patient not found.");
      setLoading(false);
      return;
    }
    setPatient(p as Patient);

    const [{ data: appts }, { data: queue }] = await Promise.all([
      supabase
        .from("appointments")
        .select("id, slot_start, status, source, visit_type, doctors ( name )")
        .eq("patient_id", id)
        .order("slot_start", { ascending: false }),
      // Walk-ins are stored by phone number, not linked to the patient row.
      supabase
        .from("queue_entries")
        .select("id, queue_date, number, status")
        .eq("phone", (p as Patient).phone)
        .order("queue_date", { ascending: false }),
    ]);

    // Untyped client: PostgREST returns a to-one embed as an object, not an array.
    const list = (appts ?? []) as unknown as Appointment[];
    const now = Date.now();
    setUpcoming(
      list.filter(
        (a) =>
          new Date(a.slot_start).getTime() >= now &&
          (a.status === "booked" || a.status === "confirmed")
      ).length
    );
    setAppointments(list);
    setVisits((queue ?? []) as QueueVisit[]);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const attended =
    appointments.filter((a) => a.status === "completed").length +
    visits.filter((v) => v.status === "done").length;
  const missed = appointments.filter((a) => a.status === "no_show").length;

  return (
    <div className="flex flex-col gap-5">
      {/* Opened from Appointments or Past patients: go back to whichever it was. */}
      <button
        type="button"
        onClick={() => router.back()}
        className="inline-flex w-fit items-center gap-1.5 text-sm text-[var(--panacea-cyan-deep)] hover:underline"
      >
        <ArrowLeft size={16} /> Back
      </button>

      {error ? (
        <p className="rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}

      {loading ? <p className="text-sm text-[var(--panacea-ink-muted)]">Loading…</p> : null}

      {patient ? (
        <>
          <Panel>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-[var(--panacea-ink-muted)]">
                  Patient record
                </p>
                <h2 className="mt-1 text-xl font-semibold text-[var(--panacea-navy)]">
                  {patient.name}
                </h2>
                <p className="mt-1 text-sm text-[var(--panacea-navy)]">{patient.phone}</p>
                <p className="mt-1 text-xs text-[var(--panacea-ink-muted)]">
                  Registered {formatKLDate(patient.created_at)}
                </p>
              </div>
              <dl className="grid grid-cols-3 gap-3 text-center">
                <Stat label="Upcoming" value={upcoming} />
                <Stat label="Visits" value={attended} />
                <Stat label="No shows" value={missed} />
              </dl>
            </div>
          </Panel>

          <Panel title="Appointment history" description="Newest first.">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Visit type</TableHead>
                    <TableHead>Doctor</TableHead>
                    <TableHead>Booked via</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {appointments.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-6 text-center text-[var(--panacea-ink-muted)]"
                      >
                        No appointments on record.
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {appointments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap">{formatKLDate(a.slot_start)}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatKLTime(a.slot_start)}</TableCell>
                      <TableCell>{visitTypeLabel(a.visit_type) ?? "—"}</TableCell>
                      <TableCell>{a.doctors?.name ?? "—"}</TableCell>
                      <TableCell className="capitalize">{a.source}</TableCell>
                      <TableCell>
                        <AppointmentStatus status={a.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel title="Walk-in visits" description="Matched by phone number.">
            {visits.length === 0 ? (
              <p className="text-sm text-[var(--panacea-ink-muted)]">No walk-in visits.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Queue no.</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visits.map((v) => (
                      <TableRow key={v.id}>
                        <TableCell>{v.queue_date}</TableCell>
                        <TableCell>{v.number}</TableCell>
                        <TableCell>
                          <StatusChip status={v.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-[var(--panacea-tint)] px-4 py-2">
      <dd className="text-lg font-semibold text-[var(--panacea-navy)]">{value}</dd>
      <dt className="text-[11px] uppercase tracking-wide text-[var(--panacea-ink-muted)]">
        {label}
      </dt>
    </div>
  );
}
