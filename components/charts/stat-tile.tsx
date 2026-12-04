"use client";

import type { ReactNode } from "react";

/**
 * A hero number. Deliberately not a chart: a single magnitude with no comparison
 * reads faster as text than as any plot. The optional note carries the context a
 * chart would otherwise have to encode.
 */
export function StatTile({
  label,
  value,
  note,
  accent = "cyan",
  icon,
}: {
  label: string;
  value: number | string;
  note?: string;
  accent?: "cyan" | "navy" | "green" | "red";
  icon?: ReactNode;
}) {
  const bar = {
    cyan: "var(--panacea-cyan-deep)",
    navy: "var(--panacea-navy)",
    green: "var(--chart-completed)",
    red: "var(--chart-no-show)",
  }[accent];

  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--panacea-line)] bg-white p-4 shadow-sm">
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: bar }}
      />
      <div className="flex items-start justify-between gap-2 pl-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--panacea-ink-muted)]">
            {label}
          </p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-[var(--panacea-navy)]">
            {value}
          </p>
          {note ? (
            <p className="mt-1 text-xs text-[var(--panacea-ink-muted)]">{note}</p>
          ) : null}
        </div>
        {icon ? (
          <span className="text-[var(--panacea-cyan-deep)]" aria-hidden>
            {icon}
          </span>
        ) : null}
      </div>
    </div>
  );
}
