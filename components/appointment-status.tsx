/**
 * Display labels for appointment statuses. "booked" (not yet confirmed) is shown
 * as "Waiting"; the database value stays "booked".
 */
export const APPOINTMENT_STATUS: Record<string, { label: string; color: string }> = {
  booked: { label: "Waiting", color: "var(--chart-booked)" },
  confirmed: { label: "Confirmed", color: "var(--chart-confirmed)" },
  cancelled: { label: "Cancelled", color: "var(--chart-cancelled)" },
  completed: { label: "Completed", color: "var(--chart-completed)" },
  no_show: { label: "No show", color: "var(--chart-no-show)" },
};

/**
 * Allowed appointments.visit_type values and their labels. Keep in sync with the
 * check constraint in supabase/migrations/002_doctors_visit_type.sql.
 */
export const VISIT_TYPES: Record<string, string> = {
  consultation: "Consultation",
  follow_up: "Follow-up",
  vaccination: "Vaccination",
  health_screening: "Health screening",
  procedure: "Procedure",
};

export function visitTypeLabel(value: string | null | undefined): string | null {
  return value ? (VISIT_TYPES[value] ?? value) : null;
}

/** Status chip: a colour swatch beside a text label, never colour alone. */
export function AppointmentStatus({ status }: { status: string }) {
  const style = APPOINTMENT_STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-[var(--panacea-navy)]">
      <span
        aria-hidden
        className="inline-block size-2.5 shrink-0 rounded-sm"
        style={{ backgroundColor: style?.color ?? "var(--panacea-cyan-deep)" }}
      />
      {style?.label ?? status}
    </span>
  );
}
