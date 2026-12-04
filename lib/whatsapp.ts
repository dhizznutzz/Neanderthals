import { createServerClient } from "@/lib/supabase/server";

// Normalise Meta's digit-only `from` (e.g. "60111000001") to E.164 ("+60111000001").
export function normalisePhone(raw: string): string {
  return raw.startsWith("+") ? raw : `+${raw}`;
}

interface GraphSendResponse {
  messages?: { id?: string }[];
}

/** Send a text message. Never throws; resolves true only if Meta accepted it. */
export async function sendWhatsApp(to: string, body: string): Promise<boolean> {
  let accepted = false;
  try {
    const token = process.env.WA_TOKEN;
    const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId) {
      throw new Error("Missing WA_TOKEN or WA_PHONE_NUMBER_ID");
    }

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body },
        }),
      }
    );

    let waMessageId: string | null = null;
    if (res.ok) {
      accepted = true;
      const json = (await res.json()) as GraphSendResponse;
      waMessageId = json.messages?.[0]?.id ?? null;
    } else {
      console.error(
        "[sendWhatsApp] Graph API error",
        res.status,
        await res.text().catch(() => "<unreadable>")
      );
    }

    try {
      const supabase = createServerClient();
      const { error } = await supabase.from("message_log").insert({
        wa_message_id: waMessageId,
        phone: to,
        direction: "out",
        body,
      });
      if (error) {
        console.error("[sendWhatsApp] message_log insert failed", error.message);
      }
    } catch (logError) {
      console.error("[sendWhatsApp] message_log insert threw", logError);
    }
  } catch (err) {
    console.error("[sendWhatsApp] send failed", err);
  }
  return accepted;
}
