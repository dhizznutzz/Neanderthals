import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 font-sans dark:bg-black">
      <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
        Klinik Panacea
      </h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Klinik Panacea system is running
      </p>
      <Link href="/login">
        <Button variant="outline">Staff sign in</Button>
      </Link>
    </main>
  );
}
