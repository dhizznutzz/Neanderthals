"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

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
  { href: "/dashboard", label: "Appointments" },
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
      <main className="flex min-h-screen items-center justify-center text-zinc-500">
        Loading…
      </main>
    );
  }

  if (status === "not_staff") {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-xl font-semibold">No staff access</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          You are signed in, but this account has no row in the staff table, so every
          record is hidden by row level security. An admin needs to add you.
        </p>
        <Button variant="outline" onClick={signOut}>
          Sign out
        </Button>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      <header className="border-b bg-white dark:bg-zinc-950">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 p-4">
          <span className="font-semibold">Klinik Panacea</span>
          <nav className="flex flex-wrap gap-1">
            {NAV.filter((item) => item.href !== "/dashboard/admin" || staff?.role === "admin").map(
              (item) => (
                <Link key={item.href} href={item.href}>
                  <Button variant={pathname === item.href ? "default" : "ghost"} size="sm">
                    {item.label}
                  </Button>
                </Link>
              )
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-sm text-zinc-600 dark:text-zinc-400">{staff?.name}</span>
            <Badge variant={staff?.role === "admin" ? "default" : "secondary"}>
              {staff?.role}
            </Badge>
            <Button variant="outline" size="sm" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">{children}</main>
    </div>
  );
}
