"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const supabase = createBrowserClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setBusy(false);
      return;
    }
    router.push("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--panacea-tint)] p-4">
      <div className="w-full max-w-sm">
        <div className="rounded-2xl border border-[var(--panacea-line)] bg-white p-7 shadow-sm">
          {/* The logo file already contains the PANACEA FAMILY CLINIC wordmark,
              so it carries the branding on its own. Repeating it as text would
              say the same thing twice. */}
          <div className="flex flex-col items-center text-center">
            <Image
              src="/logo.jpg"
              alt="Klinik Panacea Family Clinic"
              width={132}
              height={132}
              className="rounded-xl"
              priority
            />
            <p className="mt-3 text-xs uppercase tracking-[0.18em] text-[var(--panacea-ink-muted)]">
              Staff sign in
            </p>
          </div>

          <form onSubmit={signIn} className="mt-6 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-sm text-[var(--panacea-navy)]">
              Email
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@clinic.com"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm text-[var(--panacea-navy)]">
              Password
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
              />
            </label>

            {error ? (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-[var(--chart-no-show)]">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={busy} className="mt-1">
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-[var(--panacea-ink-muted)]">
          Staff accounts are created by an administrator. There is no public sign-up.
        </p>
      </div>
    </main>
  );
}
