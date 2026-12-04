"use client";

import { useCallback, useEffect, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface OpenWindow {
  open: string;
  close: string;
}

interface Settings {
  clinic_name: string;
  open_hours: Record<string, OpenWindow | null>;
  slot_minutes: number;
  max_per_slot: number;
}

interface Faq {
  id: string;
  question: string;
  answer: string;
  is_active: boolean;
}

const DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export default function AdminPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const supabase = createBrowserClient();

    const { data: s, error: sErr } = await supabase
      .from("clinic_settings")
      .select("clinic_name, open_hours, slot_minutes, max_per_slot")
      .eq("id", 1)
      .maybeSingle();
    if (sErr) setError(sErr.message);
    if (s) setSettings(s as Settings);

    const { data: f } = await supabase
      .from("faqs")
      .select("id, question, answer, is_active")
      .order("created_at", { ascending: true });
    setFaqs((f ?? []) as Faq[]);
  }, []);

  useEffect(() => {
    // Load settings and FAQs once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function saveSettings() {
    if (!settings) return;
    setBusy(true);
    setError(null);
    setStatus(null);

    const supabase = createBrowserClient();
    const { error: updateError } = await supabase
      .from("clinic_settings")
      .update({
        clinic_name: settings.clinic_name,
        open_hours: settings.open_hours,
        slot_minutes: settings.slot_minutes,
        max_per_slot: settings.max_per_slot,
      })
      .eq("id", 1);

    // RLS returns success with zero rows affected for a non-admin, so an empty
    // result here means "not permitted" rather than "nothing to do".
    if (updateError) setError(updateError.message);
    else setStatus("Settings saved.");
    setBusy(false);
    void load();
  }

  function setDay(day: string, field: "open" | "close", value: string) {
    if (!settings) return;
    const current = settings.open_hours[day] ?? { open: "09:00", close: "21:00" };
    setSettings({
      ...settings,
      open_hours: { ...settings.open_hours, [day]: { ...current, [field]: value } },
    });
  }

  function toggleClosed(day: string) {
    if (!settings) return;
    const isClosed = settings.open_hours[day] === null;
    setSettings({
      ...settings,
      open_hours: {
        ...settings.open_hours,
        [day]: isClosed ? { open: "09:00", close: "21:00" } : null,
      },
    });
  }

  async function addFaq(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const supabase = createBrowserClient();
    const { error: insertError } = await supabase
      .from("faqs")
      .insert({ question: newQuestion, answer: newAnswer, is_active: true });

    if (insertError) setError(insertError.message);
    else {
      setNewQuestion("");
      setNewAnswer("");
      setStatus("FAQ added.");
    }
    setBusy(false);
    void load();
  }

  async function updateFaq(faq: Faq, patch: Partial<Faq>) {
    setBusy(true);
    const supabase = createBrowserClient();
    const { error: updateError } = await supabase.from("faqs").update(patch).eq("id", faq.id);
    if (updateError) setError(updateError.message);
    setBusy(false);
    void load();
  }

  async function deleteFaq(id: string) {
    setBusy(true);
    const supabase = createBrowserClient();
    const { error: deleteError } = await supabase.from("faqs").delete().eq("id", id);
    if (deleteError) setError(deleteError.message);
    setBusy(false);
    void load();
  }

  return (
    <div className="flex flex-col gap-4">
      {status ? <p className="text-sm text-green-700 dark:text-green-400">{status}</p> : null}
      {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}

      <Card>
        <CardHeader>
          <CardTitle>Clinic settings</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!settings ? (
            <p className="text-sm text-zinc-500">Loading…</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-zinc-600 dark:text-zinc-400">Clinic name</span>
                  <Input
                    value={settings.clinic_name}
                    onChange={(e) => setSettings({ ...settings, clinic_name: e.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-zinc-600 dark:text-zinc-400">Slot minutes</span>
                  <Input
                    type="number"
                    min={5}
                    value={settings.slot_minutes}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        slot_minutes: Number.parseInt(e.target.value, 10) || 15,
                      })
                    }
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-zinc-600 dark:text-zinc-400">Max per slot</span>
                  <Input
                    type="number"
                    min={1}
                    value={settings.max_per_slot}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        max_per_slot: Number.parseInt(e.target.value, 10) || 1,
                      })
                    }
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-sm text-zinc-600 dark:text-zinc-400">Opening hours</span>
                {DAYS.map((day) => {
                  const window = settings.open_hours[day] ?? null;
                  return (
                    <div key={day} className="flex flex-wrap items-center gap-2">
                      <span className="w-24 text-sm capitalize">{day}</span>
                      {window ? (
                        <>
                          <input
                            type="time"
                            value={window.open}
                            onChange={(e) => setDay(day, "open", e.target.value)}
                            className="h-9 rounded-md border border-zinc-300 bg-transparent px-2 text-sm dark:border-zinc-700"
                          />
                          <span className="text-sm text-zinc-500">to</span>
                          <input
                            type="time"
                            value={window.close}
                            onChange={(e) => setDay(day, "close", e.target.value)}
                            className="h-9 rounded-md border border-zinc-300 bg-transparent px-2 text-sm dark:border-zinc-700"
                          />
                        </>
                      ) : (
                        <Badge variant="destructive">Closed</Badge>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => toggleClosed(day)}>
                        {window ? "Mark closed" : "Mark open"}
                      </Button>
                    </div>
                  );
                })}
              </div>

              <div>
                <Button onClick={() => void saveSettings()} disabled={busy}>
                  Save settings
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>FAQs</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form onSubmit={addFaq} className="flex flex-col gap-2">
            <Input
              placeholder="Question"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              required
            />
            <textarea
              placeholder="Answer"
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
              required
              rows={3}
              className="rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700"
            />
            <div>
              <Button type="submit" disabled={busy}>
                Add FAQ
              </Button>
            </div>
          </form>

          <div className="flex flex-col gap-3">
            {faqs.map((faq) => (
              <div key={faq.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{faq.question}</span>
                  <Badge variant={faq.is_active ? "default" : "secondary"}>
                    {faq.is_active ? "active" : "hidden"}
                  </Badge>
                  <div className="ml-auto flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void updateFaq(faq, { is_active: !faq.is_active })}
                    >
                      {faq.is_active ? "Hide" : "Show"}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => void deleteFaq(faq.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
                <textarea
                  defaultValue={faq.answer}
                  rows={2}
                  onBlur={(e) => {
                    if (e.target.value !== faq.answer) {
                      void updateFaq(faq, { answer: e.target.value });
                    }
                  }}
                  className="mt-2 w-full rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700"
                />
              </div>
            ))}
            {faqs.length === 0 ? (
              <p className="text-sm text-zinc-500">No FAQs yet.</p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-zinc-500">
        Only admins can write to settings and FAQs. A staff-role account sees this data but
        its saves are silently rejected by row level security.
      </p>
    </div>
  );
}
