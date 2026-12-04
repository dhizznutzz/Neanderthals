"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";

interface Doctor {
  id: string;
  name: string;
  specialty: string | null;
  is_active: boolean;
}

/**
 * Admin list of doctors. Inactive doctors stay on past appointments but are no
 * longer offered when assigning a doctor. Doctors are deactivated rather than
 * deleted so appointment history keeps its doctor names.
 */
export function DoctorsPanel() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [name, setName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createBrowserClient();
    const { data, error: queryError } = await supabase
      .from("doctors")
      .select("id, name, specialty, is_active")
      .order("is_active", { ascending: false })
      .order("name");
    if (queryError) setError(queryError.message);
    setDoctors((data ?? []) as Doctor[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function addDoctor(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const supabase = createBrowserClient();
    const { error: insertError } = await supabase.from("doctors").insert({
      name: name.trim(),
      specialty: specialty.trim() || null,
    });
    if (insertError) setError(insertError.message);
    else {
      setName("");
      setSpecialty("");
    }
    setBusy(false);
    void load();
  }

  async function updateDoctor(id: string, patch: Partial<Omit<Doctor, "id">>) {
    setBusy(true);
    setError(null);
    const supabase = createBrowserClient();
    const { error: updateError } = await supabase.from("doctors").update(patch).eq("id", id);
    if (updateError) setError(updateError.message);
    setBusy(false);
    void load();
  }

  return (
    <Panel
      title="Doctors"
      description="Doctors staff can assign to appointments. Deactivate a doctor who has left; their past appointments keep their name."
    >
      {error ? (
        <p className="mb-3 rounded-md border border-[var(--chart-no-show)] bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
          {error}
        </p>
      ) : null}

      <form
        onSubmit={addDoctor}
        className="mb-4 flex flex-wrap items-end gap-2 rounded-lg bg-[var(--panacea-tint)] p-3"
      >
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm text-[var(--panacea-navy)]">
          Name
          <Input
            placeholder="e.g. Dr. Aisyah Rahman"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm text-[var(--panacea-navy)]">
          Specialty (optional)
          <Input
            placeholder="e.g. General practice"
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy}>
          <Plus size={16} /> Add doctor
        </Button>
      </form>

      {doctors.length === 0 ? (
        <p className="text-sm text-[var(--panacea-ink-muted)]">No doctors yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {doctors.map((doctor) => (
            <li
              key={doctor.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--panacea-line)] p-2.5"
            >
              <input
                aria-label="Doctor name"
                defaultValue={doctor.name}
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value && value !== doctor.name) void updateDoctor(doctor.id, { name: value });
                  else e.target.value = doctor.name;
                }}
                className="h-8 min-w-40 flex-1 rounded-md border border-transparent px-2 text-sm font-medium text-[var(--panacea-navy)] hover:border-[var(--panacea-line)] focus:border-[var(--panacea-line)]"
              />
              <input
                aria-label="Specialty"
                placeholder="Specialty"
                defaultValue={doctor.specialty ?? ""}
                onBlur={(e) => {
                  const value = e.target.value.trim();
                  if (value !== (doctor.specialty ?? "")) {
                    void updateDoctor(doctor.id, { specialty: value || null });
                  }
                }}
                className="h-8 min-w-36 flex-1 rounded-md border border-transparent px-2 text-sm text-[var(--panacea-ink-muted)] hover:border-[var(--panacea-line)] focus:border-[var(--panacea-line)]"
              />
              <span
                className={
                  doctor.is_active
                    ? "rounded-full bg-[var(--panacea-cyan-deep)] px-2 py-0.5 text-[11px] font-medium text-white"
                    : "rounded-full bg-[var(--panacea-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--panacea-ink-muted)]"
                }
              >
                {doctor.is_active ? "active" : "inactive"}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void updateDoctor(doctor.id, { is_active: !doctor.is_active })}
              >
                {doctor.is_active ? "Deactivate" : "Reactivate"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
