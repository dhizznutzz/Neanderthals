import type { ReactNode } from "react";

/**
 * The brand surface used across the dashboard: white card, cyan-tinted hairline
 * border, optional action slot on the right.
 *
 * min-w-0 is load-bearing: a grid child defaults to min-width:auto, which refuses
 * to shrink below its content, so anything with an internal scroll container
 * would push the whole page sideways instead of scrolling itself.
 */
export function Panel({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-[var(--panacea-line)] bg-white p-4 shadow-sm sm:p-5 ${className}`}
    >
      {title ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--panacea-navy)]">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-xs text-[var(--panacea-ink-muted)]">{description}</p>
            ) : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const CHIP: Record<string, string> = {
  waiting: "var(--chart-booked)",
  called: "var(--chart-confirmed)",
  done: "var(--chart-completed)",
  skipped: "var(--chart-cancelled)",
  booked: "var(--chart-booked)",
  confirmed: "var(--chart-confirmed)",
  completed: "var(--chart-completed)",
  cancelled: "var(--chart-cancelled)",
  no_show: "var(--chart-no-show)",
};

/** Status chip: a colour swatch beside a text label, never colour alone. */
export function StatusChip({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-[var(--panacea-navy)]">
      <span
        aria-hidden
        className="inline-block size-2.5 shrink-0 rounded-sm"
        style={{ backgroundColor: CHIP[status] ?? "var(--panacea-cyan-deep)" }}
      />
      {status.replace(/_/g, " ")}
    </span>
  );
}
