import { createServerClient } from "@/lib/supabase/server";
import { DEFAULTS } from "@/lib/message-defaults";

export { render } from "@/lib/message-defaults";
export type Messages = Record<string, string>;

/**
 * Current wording for every bot message: the code defaults, with any admin
 * overrides from bot_messages applied on top.
 *
 * This never throws and never returns a blank message. A missing table, a failed
 * query, an unknown key, or a row an admin has emptied all leave the code
 * default in place. The bot must keep talking even if this lookup is broken.
 */
export async function getMessages(): Promise<Messages> {
  const merged: Messages = {};
  for (const [key, def] of Object.entries(DEFAULTS)) merged[key] = def.template;

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase.from("bot_messages").select("key, template");

    if (error) {
      console.error("[messages] load failed, using defaults", error.message);
      return merged;
    }

    for (const row of (data ?? []) as { key: string; template: string | null }[]) {
      // Only override a known key, and only with something non-blank.
      if (row.key in merged && row.template && row.template.trim().length > 0) {
        merged[row.key] = row.template;
      }
    }
  } catch (err) {
    console.error("[messages] load threw, using defaults", err);
  }

  return merged;
}
