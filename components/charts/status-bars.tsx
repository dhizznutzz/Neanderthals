"use client";

export interface StatusDatum {
  label: string;
  value: number;
  color: string;
}

/**
 * Horizontal bars for the status breakdown.
 *
 * Deliberately not a pie: comparing five slice angles is harder than comparing
 * five bar lengths, and a pie cannot show a zero category. Every row is directly
 * labelled with its name and count, so identity never rests on colour alone —
 * which is what makes the status hues safe to use here.
 */
export function StatusBars({ data }: { data: StatusDatum[] }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  const max = Math.max(1, ...data.map((d) => d.value));

  if (total === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--panacea-ink-muted)]">
        No appointments in this range yet.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {data.map((d) => {
        const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
        return (
          <div key={d.label} className="group grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-3">
            <span className="flex items-center gap-2 text-sm text-[var(--panacea-navy)]">
              <span
                aria-hidden
                className="inline-block size-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: d.color }}
              />
              {d.label}
            </span>

            <span className="relative block h-5 rounded-md bg-[var(--panacea-tint)]">
              <span
                className="absolute inset-y-0 left-0 rounded-md transition-[width] duration-300"
                style={{
                  width: `${Math.max(d.value > 0 ? 2 : 0, (d.value / max) * 100)}%`,
                  backgroundColor: d.color,
                }}
                title={`${d.label}: ${d.value} (${pct}%)`}
              />
            </span>

            <span className="text-right text-sm tabular-nums text-[var(--panacea-navy)]">
              <strong className="font-semibold">{d.value}</strong>
              <span className="ml-1 text-xs text-[var(--panacea-ink-muted)]">{pct}%</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
