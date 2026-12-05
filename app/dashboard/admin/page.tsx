"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { DoctorsPanel } from "./doctors-panel";
import { MessagesPanel } from "./messages-panel";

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

const timeInput =
  "h-9 rounded-md border border-[var(--panacea-line)] bg-white px-2 text-sm text-[var(--panacea-navy)]";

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
    <div className="flex flex-col gap-5">
      <p className="text-sm text-[var(--panacea-ink-muted)]">
        Opening hours drive the slots the bot offers. FAQ answers are what patients receive.
      </p>

      {status ? (
        <p className="rounded-md border border-[var(--chart-completed)] bg-green-50 px-3 py-2 text-sm text-[var(--chart-completed)]">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}

      <Panel title="Clinic settings" description="Changes take effect on the next booking request.">
        {!settings ? (
          <p className="text-sm text-[var(--panacea-ink-muted)]">Loading…</p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1 text-sm text-[var(--panacea-navy)]">
                Clinic name
                <Input
                  value={settings.clinic_name}
                  onChange={(e) => setSettings({ ...settings, clinic_name: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-[var(--panacea-navy)]">
                Slot length (minutes)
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
              <label className="flex flex-col gap-1 text-sm text-[var(--panacea-navy)]">
                Patients per slot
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
              <span className="text-sm font-medium text-[var(--panacea-navy)]">Opening hours</span>
              {DAYS.map((day) => {
                const window = settings.open_hours[day] ?? null;
                return (
                  <div
                    key={day}
                    className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--panacea-tint)] px-3 py-2"
                  >
                    <span className="w-24 text-sm capitalize text-[var(--panacea-navy)]">{day}</span>
                    {window ? (
                      <>
                        <input
                          type="time"
                          value={window.open}
                          onChange={(e) => setDay(day, "open", e.target.value)}
                          className={timeInput}
                        />
                        <span className="text-sm text-[var(--panacea-ink-muted)]">to</span>
                        <input
                          type="time"
                          value={window.close}
                          onChange={(e) => setDay(day, "close", e.target.value)}
                          className={timeInput}
                        />
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-sm text-[var(--panacea-navy)]">
                        <span
                          aria-hidden
                          className="inline-block size-2.5 rounded-sm"
                          style={{ backgroundColor: "var(--chart-cancelled)" }}
                        />
                        Closed
                      </span>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() => toggleClosed(day)}
                    >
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
          </div>
        )}
      </Panel>

      <DoctorsPanel />

      <MessagesPanel />

      <Panel
        title="FAQs"
        description="The bot answers from this list. Edit an answer and click away to save it."
      >
        <form onSubmit={addFaq} className="mb-5 flex flex-col gap-2 rounded-lg bg-[var(--panacea-tint)] p-3">
          <Input
            placeholder="Question, e.g. Do you do blood tests?"
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            required
          />
          <textarea
            placeholder="Answer the patient will receive"
            value={newAnswer}
            onChange={(e) => setNewAnswer(e.target.value)}
            required
            rows={3}
            className="rounded-md border border-[var(--panacea-line)] bg-white p-2 text-sm text-[var(--panacea-navy)]"
          />
          <div>
            <Button type="submit" disabled={busy}>
              <Plus size={16} /> Add FAQ
            </Button>
          </div>
        </form>

        <div className="flex flex-col gap-3">
          {faqs.map((faq) => (
            <div
              key={faq.id}
              className="rounded-lg border border-[var(--panacea-line)] p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[var(--panacea-navy)]">{faq.question}</span>
                <span
                  className={
                    faq.is_active
                      ? "rounded-full bg-[var(--panacea-cyan-deep)] px-2 py-0.5 text-[11px] font-medium text-white"
                      : "rounded-full bg-[var(--panacea-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--panacea-ink-muted)]"
                  }
                >
                  {faq.is_active ? "live" : "hidden"}
                </span>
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
                    <Trash2 size={14} />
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
                className="mt-2 w-full rounded-md border border-[var(--panacea-line)] bg-white p-2 text-sm text-[var(--panacea-navy)]"
              />
            </div>
          ))}
          {faqs.length === 0 ? (
            <p className="text-sm text-[var(--panacea-ink-muted)]">No FAQs yet.</p>
          ) : null}
        </div>
      </Panel>

      <p className="text-xs text-[var(--panacea-ink-muted)]">
        Only admins can write to settings and FAQs. A staff-role account can see this page&apos;s
        data, but row level security silently rejects its saves.
      </p>
    </div>
  );
}
