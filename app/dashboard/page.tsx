"use client";

import { useCallback, useEffect, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { staffAction, type Handoff } from "@/lib/staff-api";
import { formatKL, klToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface AppointmentRow {
  id: string;
  slot_start: string;
  status: string;
  source: string;
  patients: { name: string; phone: string } | null;
}

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  booked: "secondary",
  confirmed: "default",
  completed: "outline",
  cancelled: "destructive",
  no_show: "destructive",
};

export default function AppointmentsPage() {
  const [rows, setRows] = useState<AppointmentRow[]>([]);
  const [from, setFrom] = useState(klToday());
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoffs, setHandoffs] = useState<Handoff[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const supabase = createBrowserClient();
    const { data, error: queryError } = await supabase
      .from("appointments")
      .select("id, slot_start, status, source, patients ( name, phone )")
      .gte("slot_start", `${from}T00:00:00+08:00`)
      .order("slot_start", { ascending: true })
      .limit(200);

    if (queryError) setError(queryError.message);
    else setError(null);
    setRows((data ?? []) as unknown as AppointmentRow[]);

    // conversations is service-role only, so hand-offs come via /api/staff.
    const handoffResult = await staffAction({ action: "list_handoffs" });
    setHandoffs(handoffResult.handoffs ?? []);

    setLoading(false);
  }, [from]);

  async function resume(phone: string) {
    setBusyId(phone);
    const result = await staffAction({ action: "resume_bot", phone });
    if (!result.ok) setError(result.error ?? "Could not resume the bot");
    setBusyId(null);
    void load();
  }

  useEffect(() => {
    // Load once on mount, and again whenever the date filter changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Realtime: appointments is in the supabase_realtime publication.
  useEffect(() => {
    const supabase = createBrowserClient();
    const channel = supabase
      .channel("appointments-dashboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => {
        void load();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load]);

  async function setStatus(id: string, status: string) {
    setBusyId(id);
    const result = await staffAction({ action: "appointment_status", id, status });
    if (!result.ok) setError(result.error ?? "Update failed");
    setBusyId(null);
    void load();
  }

  return (
    <div className="flex flex-col gap-4">
      {handoffs.length > 0 ? (
        <Card className="border-amber-400 dark:border-amber-600">
          <CardHeader>
            <CardTitle>
              Waiting for staff reply
              <Badge variant="destructive" className="ml-2">
                {handoffs.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              The bot is paused for these patients. Reply to them on WhatsApp, then
              return them to self-service.
            </p>
            {handoffs.map((h) => (
              <div
                key={h.phone}
                className="flex flex-wrap items-center gap-2 rounded-md border p-2"
              >
                <span className="font-medium">{h.name ?? "Unknown patient"}</span>
                <span className="text-sm text-zinc-600 dark:text-zinc-400">{h.phone}</span>
                <Badge variant="secondary">{h.reason.replace(/_/g, " ")}</Badge>
                {h.since ? (
                  <span className="text-xs text-zinc-500">since {formatKL(h.since)}</span>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  disabled={busyId === h.phone}
                  onClick={() => void resume(h.phone)}
                >
                  Return to bot
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Appointments</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">Showing from</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 rounded-md border border-zinc-300 bg-transparent px-3 text-sm dark:border-zinc-700"
            />
          </label>
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </Button>
          <span className="text-sm text-zinc-500">{rows.length} shown</span>
        </CardContent>
      </Card>

      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      <div className="overflow-x-auto rounded-md border bg-white dark:bg-zinc-950">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && !loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-zinc-500">
                  No appointments from this date onwards.
                </TableCell>
              </TableRow>
            ) : null}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap">{formatKL(row.slot_start)}</TableCell>
                <TableCell>{row.patients?.name ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">{row.patients?.phone ?? "—"}</TableCell>
                <TableCell>{row.source}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[row.status] ?? "secondary"}>{row.status}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex flex-wrap justify-end gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === row.id || row.status === "confirmed"}
                      onClick={() => void setStatus(row.id, "confirmed")}
                    >
                      Confirm
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === row.id || row.status === "completed"}
                      onClick={() => void setStatus(row.id, "completed")}
                    >
                      Done
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === row.id || row.status === "no_show"}
                      onClick={() => void setStatus(row.id, "no_show")}
                    >
                      No show
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === row.id || row.status === "cancelled"}
                      onClick={() => void setStatus(row.id, "cancelled")}
                    >
                      Cancel
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-zinc-500">
        Cancelling notifies the patient on WhatsApp and clears their pending reminders.
      </p>
    </div>
  );
}
