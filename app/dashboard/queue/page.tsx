"use client";

import { useCallback, useEffect, useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import { staffAction } from "@/lib/staff-api";
import { formatKLTime, klToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, StatusChip } from "@/components/ui/panel";
import { StatTile } from "@/components/charts/stat-tile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface QueueRow {
  id: string;
  number: number;
  name: string;
  phone: string | null;
  status: string;
  created_at: string;
}

export default function QueuePage() {
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = klToday();

  const load = useCallback(async () => {
    const supabase = createBrowserClient();
    const { data, error: queryError } = await supabase
      .from("queue_entries")
      .select("id, number, name, phone, status, created_at")
      .eq("queue_date", today)
      .order("number", { ascending: true });

    if (queryError) setError(queryError.message);
    setRows((data ?? []) as QueueRow[]);
  }, [today]);

  useEffect(() => {
    // Load today's queue once on mount; Realtime keeps it fresh after that.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    const supabase = createBrowserClient();
    const channel = supabase
      .channel("queue-dashboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_entries" }, () =>
        void load()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [load]);

  async function addWalkIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);

    const result = await staffAction({
      action: "add_walk_in",
      name,
      phone: phone.trim() || null,
    });

    if (!result.ok) {
      setError(result.error ?? "Could not add walk-in");
    } else {
      setMessage(
        result.number !== undefined
          ? `Added as number ${result.number}, ${result.ahead ?? 0} ahead.`
          : "Added to the queue."
      );
      setName("");
      setPhone("");
    }
    setBusy(false);
    void load();
  }

  async function doCallNext() {
    setBusy(true);
    setError(null);
    setMessage(null);
    const result = await staffAction({ action: "call_next" });
    if (!result.ok) setError(result.error ?? "Could not call next");
    else setMessage("Next patient called and notified on WhatsApp.");
    setBusy(false);
    void load();
  }

  async function setStatus(id: string, status: string) {
    setBusy(true);
    const result = await staffAction({ action: "queue_status", id, status });
    if (!result.ok) setError(result.error ?? "Update failed");
    setBusy(false);
    void load();
  }

  const waiting = rows.filter((r) => r.status === "waiting");
  const called = rows.filter((r) => r.status === "called");
  const done = rows.filter((r) => r.status === "done");
  const next = waiting[0];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold text-[var(--panacea-navy)]">Walk-in queue</h1>
        <p className="text-sm text-[var(--panacea-ink-muted)]">
          {today} · updates live as patients join from WhatsApp.
        </p>
      </div>

      {message ? (
        <p className="rounded-md border border-[var(--chart-completed)] bg-green-50 px-3 py-2 text-sm text-[var(--chart-completed)]">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile
          label="Waiting"
          value={waiting.length}
          note={next ? `Next up: #${next.number} ${next.name}` : "Queue is clear"}
          accent="cyan"
          icon={<Users size={20} />}
        />
        <StatTile label="Currently called" value={called.length} note="In with the doctor" accent="navy" />
        <StatTile label="Done today" value={done.length} note="Seen and closed" accent="green" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Call the next patient"
          description="Notifies them on WhatsApp, and warns the person two places back."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={() => void doCallNext()} disabled={busy || waiting.length === 0}>
              Call next patient
            </Button>
            {next ? (
              <span className="text-sm text-[var(--panacea-ink-muted)]">
                #{next.number} · {next.name}
              </span>
            ) : (
              <span className="text-sm text-[var(--panacea-ink-muted)]">Nobody waiting</span>
            )}
          </div>
        </Panel>

        <Panel
          title="Add a walk-in"
          description="With a phone number in E.164 form the patient gets their queue number on WhatsApp."
        >
          <form onSubmit={addWalkIn} className="flex flex-col gap-2 sm:flex-row">
            <Input
              placeholder="Patient name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              placeholder="+60111000001 (optional)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              <UserPlus size={16} /> Add
            </Button>
          </form>
        </Panel>
      </div>

      <Panel title="Today's queue" description={`${rows.length} entries.`}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">#</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-[var(--panacea-ink-muted)]">
                    Nobody in today&apos;s queue yet.
                  </TableCell>
                </TableRow>
              ) : null}
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-semibold tabular-nums text-[var(--panacea-navy)]">
                    {row.number}
                  </TableCell>
                  <TableCell>{row.name}</TableCell>
                  <TableCell className="whitespace-nowrap">{row.phone ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatKLTime(row.created_at)}</TableCell>
                  <TableCell>
                    <StatusChip status={row.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || row.status === "done"}
                        onClick={() => void setStatus(row.id, "done")}
                      >
                        Done
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || row.status === "skipped"}
                        onClick={() => void setStatus(row.id, "skipped")}
                      >
                        Skip
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
    </div>
  );
}
