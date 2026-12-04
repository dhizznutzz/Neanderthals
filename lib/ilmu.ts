import { createServerClient } from "@/lib/supabase/server";

const ILMU_BASE_URL = "https://api.ilmu.ai/v1";
const ILMU_MODEL = "ilmu-glm-5.3-flash";

interface Faq {
  question: string;
  answer: string;
}

interface ChatCompletion {
  choices?: { message?: { content?: string } }[];
}

async function activeFaqs(): Promise<Faq[]> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("faqs")
    .select("question, answer")
    .eq("is_active", true);
  return (data ?? []) as Faq[];
}

/** Keyword overlap fallback. Deliberately dumb and dependency-free: it must work
 *  when ILMU is unreachable, which is the whole point of hard rule 5. */
function bestMatch(question: string, faqs: Faq[]): Faq | null {
  const words = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);
  if (words.length === 0) return null;

  let best: Faq | null = null;
  let bestScore = 0;
  for (const faq of faqs) {
    const haystack = `${faq.question} ${faq.answer}`.toLowerCase();
    const score = words.reduce((n, w) => (haystack.includes(w) ? n + 1 : n), 0);
    if (score > bestScore) {
      bestScore = score;
      best = faq;
    }
  }
  return bestScore > 0 ? best : null;
}

export interface FaqAnswer {
  text: string;
  /** True when the question is outside the FAQ list and a human should take over. */
  needsHuman: boolean;
}

/** Marker the model is told to return when the FAQ list does not cover the question.
 *  Detecting an explicit token is far more reliable than trying to parse hedging. */
const ESCALATE_TOKEN = "ESCALATE";

function fallbackAnswer(question: string, faqs: Faq[]): FaqAnswer {
  const match = bestMatch(question, faqs);
  if (match) return { text: match.answer, needsHuman: false };
  return {
    text: "",
    needsHuman: true,
  };
}

/**
 * Answer a patient question from the clinic's own FAQ list.
 *
 * Hard rule 5: nothing critical may depend on the AI call. This function never
 * throws — if ILMU is missing, slow, or erroring, the caller still gets a usable
 * answer drawn straight from the faqs table, or a clear signal that a human is
 * needed.
 */
export async function answerQuestion(question: string): Promise<FaqAnswer> {
  const faqs = await activeFaqs();
  const apiKey = process.env.ILMU_API_KEY;
  if (!apiKey) return fallbackAnswer(question, faqs);

  const context = faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n");

  try {
    const res = await fetch(`${ILMU_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: ILMU_MODEL,
        temperature: 0.2,
        max_tokens: 300,
        messages: [
          {
            role: "system",
            content:
              "You are the WhatsApp assistant for Klinik Panacea Family Clinic in Kuala Lumpur. " +
              "Answer only from the FAQ list below, in at most three short sentences, in a warm plain tone. " +
              `If the FAQ list does not cover the question, reply with exactly the single word ${ESCALATE_TOKEN} and nothing else. ` +
              "Do the same for anything needing a human judgement, such as a complaint, a medical concern, " +
              "a request to change an existing booking, or a question about a specific person's records. " +
              "Never give medical advice, never diagnose, and never ask for an IC number or any medical detail.\n\n" +
              `FAQ list:\n${context}`,
          },
          { role: "user", content: question },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.error("[ilmu] http error", res.status);
      return fallbackAnswer(question, faqs);
    }

    const json = (await res.json()) as ChatCompletion;
    const reply = json.choices?.[0]?.message?.content?.trim();
    if (!reply || reply.length === 0) return fallbackAnswer(question, faqs);

    // The model was told to return the bare token when it cannot answer.
    if (reply.toUpperCase().replace(/[^A-Z]/g, "") === ESCALATE_TOKEN) {
      return { text: "", needsHuman: true };
    }
    return { text: reply, needsHuman: false };
  } catch (err) {
    console.error("[ilmu] call failed", err);
    return fallbackAnswer(question, faqs);
  }
}
