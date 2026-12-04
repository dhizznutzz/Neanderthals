"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Single shared instance. Creating a new client per call would give each one its
// own auth state, so a session established by the login page would be invisible
// to every other component.
let cached: SupabaseClient | null = null;

// Browser client: anon/publishable key only. Safe to use in client components.
export function createBrowserClient(): SupabaseClient {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }

  cached = createClient(url, anonKey);
  return cached;
}
