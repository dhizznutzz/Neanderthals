"use client";

import { useCallback, useEffect, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { staffAction } from "@/lib/staff-api";
import { formatKLTime, klToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

interface QueueRow {
  id: string;
  number: number;
  name: string;
  phone: string | null;
  status: string;
  created_at: string;
}

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  waiting: "secondary",
  called: "default",
  done: "outline",
  skipped: "destructive",
};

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
      .on("postgres_changes", { event: "*", schema: "public", table: "queue_entries" }, () => {
        void load();
      })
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
    else setMessage("Next patient called and notified.");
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

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Walk-in queue — {today}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void doCallNext()} disabled={busy || waiting.length === 0}>
              Call next patient
            </Button>
            <span className="text-sm text-zinc-600 dark:text-zinc-400">
              {waiting.length} waiting
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Add a walk-in</CardTitle>
          </CardHeader>
          <CardContent>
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
                Add
              </Button>
            </form>
            <p className="mt-2 text-xs text-zinc-500">
              With a phone number in E.164 form, the patient gets their queue number on
              WhatsApp.
            </p>
          </CardContent>
        </Card>
      </div>

      {message ? <p className="text-sm text-green-700 dark:text-green-400">{message}</p> : null}
      {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}

      <div className="overflow-x-auto rounded-md border bg-white dark:bg-zinc-950">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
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
                <TableCell colSpan={6} className="text-center text-zinc-500">
                  Nobody in today&apos;s queue yet.
                </TableCell>
              </TableRow>
            ) : null}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium">{row.number}</TableCell>
                <TableCell>{row.name}</TableCell>
                <TableCell className="whitespace-nowrap">{row.phone ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatKLTime(row.created_at)}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[row.status] ?? "secondary"}>{row.status}</Badge>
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
    </div>
  );
}
