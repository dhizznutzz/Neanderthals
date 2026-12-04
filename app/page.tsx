import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[var(--panacea-tint)] p-6 text-center">
      {/* The logo carries the wordmark, so the page does not repeat it as text. */}
      <Image
        src="/logo.jpg"
        alt="Klinik Panacea Family Clinic"
        width={190}
        height={190}
        className="rounded-2xl shadow-sm"
        priority
      />

      <p className="text-sm uppercase tracking-[0.2em] text-[var(--panacea-ink-muted)]">
        Kuala Lumpur
      </p>

      <p className="max-w-md text-[var(--panacea-ink-muted)]">
        Book appointments, join the walk-in queue and ask questions on WhatsApp.
        Clinic staff manage everything from the dashboard.
      </p>

      <Link href="/login">
        <Button size="lg">Staff sign in</Button>
      </Link>

      <p className="text-xs text-[var(--panacea-ink-muted)]">
        Klinik Panacea system is running
      </p>
    </main>
  );
}
