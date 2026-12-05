"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import { DEFAULTS, missingVars, render } from "@/lib/message-defaults";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";

/**
 * Lets an admin reword what patients receive on WhatsApp.
 *
 * Only overrides are stored. Clearing a box and saving removes the override, so
 * the bot falls back to the wording in lib/message-defaults.ts — a patient can
 * never end up with an empty message.
 */
export function MessagesPanel() {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const boxes = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const load = useCallback(async () => {
    const supabase = createBrowserClient();
    const { data, error: queryError } = await supabase
      .from("bot_messages")
      .select("key, template");

    if (queryError) {
      setError(queryError.message);
      return;
    }

    const current: Record<string, string> = {};
    for (const [key, def] of Object.entries(DEFAULTS)) current[key] = def.template;
    for (const row of (data ?? []) as { key: string; template: string }[]) {
      if (row.key in current) current[row.key] = row.template;
    }
    setSaved(current);
    setDrafts(current);
  }, []);

  useEffect(() => {
    // Load once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(key: string) {
    setBusy(key);
    setError(null);
    setNote(null);

    const supabase = createBrowserClient();
    const value = drafts[key] ?? "";
    const isDefault = value.trim() === DEFAULTS[key].template.trim();

    // An empty box, or wording identical to the default, means "no override".
    const { error: writeError } =
      value.trim().length === 0 || isDefault
        ? await supabase.from("bot_messages").delete().eq("key", key)
        : await supabase
            .from("bot_messages")
            .upsert(
              { key, template: value, updated_at: new Date().toISOString() },
              { onConflict: "key" }
            );

    if (writeError) setError(writeError.message);
    else setNote(`Saved “${DEFAULTS[key].label}”. Live on the next message.`);

    setBusy(null);
    void load();
  }

  function reset(key: string) {
    setDrafts((d) => ({ ...d, [key]: DEFAULTS[key].template }));
  }

  /** Insert a placeholder where the cursor is, rather than at the end. */
  function insertVar(key: string, name: string) {
    const box = boxes.current[key];
    const token = `{${name}}`;
    const value = drafts[key] ?? "";
    const at = box ? box.selectionStart : value.length;
    const next = value.slice(0, at) + token + value.slice(box ? box.selectionEnd : at);
    setDrafts((d) => ({ ...d, [key]: next }));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(at + token.length, at + token.length);
    });
  }

  return (
    <Panel
      title="WhatsApp bot messages"
      description="What patients receive. Edits are live on the next message — no redeploy."
    >
      {note ? (
        <p className="mb-3 rounded-md border border-[var(--chart-completed)] bg-green-50 px-3 py-2 text-sm text-[var(--chart-completed)]">
          {note}
        </p>
      ) : null}
      {error ? (
        <p className="mb-3 rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-4">
        {Object.entries(DEFAULTS).map(([key, def]) => {
          const value = drafts[key] ?? "";
          const dirty = value !== (saved[key] ?? def.template);
          const overridden = (saved[key] ?? def.template) !== def.template;
          const missing = missingVars(def, value);
          const lostMarker = def.requires ? !value.includes(def.requires) : false;

          return (
            <div key={key} className="rounded-lg border border-[var(--panacea-line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[var(--panacea-navy)]">{def.label}</span>
                {overridden ? (
                  <span className="rounded-full bg-[var(--panacea-cyan-deep)] px-2 py-0.5 text-[11px] font-medium text-white">
                    edited
                  </span>
                ) : null}
                <span className="text-xs text-[var(--panacea-ink-muted)]">
                  {def.description}
                </span>
              </div>

              {def.vars.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-[var(--panacea-ink-muted)]">Insert:</span>
                  {def.vars.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertVar(key, v)}
                      className="rounded-md bg-[var(--panacea-tint)] px-2 py-0.5 font-mono text-[11px] text-[var(--panacea-navy)] transition-colors hover:bg-[var(--panacea-line)]"
                    >
                      {`{${v}}`}
                    </button>
                  ))}
                </div>
              ) : null}

              <textarea
                ref={(el) => {
                  boxes.current[key] = el;
                }}
                value={value}
                rows={Math.min(10, Math.max(3, value.split("\n").length + 1))}
                onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                className="mt-2 w-full rounded-md border border-[var(--panacea-line)] bg-white p-2 font-mono text-[13px] leading-relaxed text-[var(--panacea-navy)]"
              />

              {missing.length > 0 ? (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--chart-cancelled)]">
                  <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
                  <span>
                    No longer uses {missing.map((m) => `{${m}}`).join(", ")} — patients will
                    not be told that detail. Saving is still allowed.
                  </span>
                </p>
              ) : null}

              {lostMarker ? (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-[var(--chart-no-show)]">
                  <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
                  <span>
                    Must still contain “{def.requires}” — the dashboard looks for that
                    phrase to tell which messages were already sent.
                  </span>
                </p>
              ) : null}

              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-[var(--panacea-ink-muted)]">
                  Preview as the patient sees it
                </summary>
                <pre className="mt-1.5 overflow-x-auto rounded-md bg-[var(--panacea-tint)] p-2.5 font-sans text-[13px] whitespace-pre-wrap text-[var(--panacea-navy)]">
                  {render(value, def.sample)}
                </pre>
              </details>

              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" disabled={!dirty || busy === key} onClick={() => void save(key)}>
                  {busy === key ? "Saving…" : "Save"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={value === def.template}
                  onClick={() => reset(key)}
                >
                  <RotateCcw size={14} /> Reset to default
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
