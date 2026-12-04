"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

/**
 * Client-side auth gate. RLS is the real enforcement: an unauthenticated or
 * non-staff session reads zero rows from every table, so this gate is about
 * showing a sensible screen rather than about security.
 */

export interface StaffProfile {
  id: string;
  name: string;
  role: string;
}

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/queue", label: "Walk-in queue" },
  { href: "/dashboard/admin", label: "Admin" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "not_staff">("loading");

  const load = useCallback(async () => {
    const supabase = createBrowserClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      router.replace("/login");
      return;
    }

    const { data } = await supabase
      .from("staff")
      .select("id, name, role")
      .eq("id", sessionData.session.user.id)
      .maybeSingle();

    if (!data) {
      setStatus("not_staff");
      return;
    }
    setStaff(data as StaffProfile);
    setStatus("ready");
  }, [router]);

  useEffect(() => {
    // Load once on mount. The rule cannot see that every setState here runs in an
    // async continuation after an await, not synchronously in the effect body.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function signOut() {
    const supabase = createBrowserClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (status === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--panacea-tint)]">
        <div className="flex flex-col items-center gap-3">
          <Image src="/logo.jpg" alt="" width={56} height={56} className="rounded-lg" />
          <p className="text-sm text-[var(--panacea-ink-muted)]">Loading…</p>
        </div>
      </main>
    );
  }

  if (status === "not_staff") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--panacea-tint)] p-6">
        <div className="max-w-md rounded-xl border border-[var(--panacea-line)] bg-white p-8 text-center shadow-sm">
          <Image
            src="/logo.jpg"
            alt="Klinik Panacea"
            width={64}
            height={64}
            className="mx-auto rounded-lg"
          />
          <h1 className="mt-4 text-xl font-semibold text-[var(--panacea-navy)]">
            No staff access
          </h1>
          <p className="mt-2 text-sm text-[var(--panacea-ink-muted)]">
            You are signed in, but this account has no row in the staff table, so every
            record is hidden by row level security. An admin needs to add you.
          </p>
          <Button variant="outline" className="mt-5" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </main>
    );
  }

  const nav = NAV.filter(
    (item) => item.href !== "/dashboard/admin" || staff?.role === "admin"
  );

  return (
    <div className="min-h-screen bg-[var(--panacea-tint)]">
      <header className="border-b border-[var(--panacea-line)] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <Image
              src="/logo.jpg"
              alt="Klinik Panacea"
              width={38}
              height={38}
              className="rounded-md"
              priority
            />
            <span className="leading-tight">
              <span className="block text-sm font-semibold tracking-wide text-[var(--panacea-navy)]">
                KLINIK PANACEA
              </span>
              <span className="block text-[11px] uppercase tracking-wider text-[var(--panacea-ink-muted)]">
                Family Clinic
              </span>
            </span>
          </Link>

          <nav className="flex flex-wrap items-center gap-1">
            {nav.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active
                      ? "rounded-md bg-[var(--panacea-cyan-deep)] px-3 py-1.5 text-sm font-medium text-white"
                      : "rounded-md px-3 py-1.5 text-sm font-medium text-[var(--panacea-navy)] transition-colors hover:bg-[var(--panacea-tint)]"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2.5">
            <span className="hidden text-sm text-[var(--panacea-navy)] sm:inline">
              {staff?.name}
            </span>
            <span
              className={
                staff?.role === "admin"
                  ? "rounded-full bg-[var(--panacea-navy)] px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-white"
                  : "rounded-full bg-[var(--panacea-tint)] px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-[var(--panacea-navy)]"
              }
            >
              {staff?.role}
            </span>
            <Button variant="outline" size="sm" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
