import { createServerClient } from "@/lib/supabase/server";
import {
  availableSlots,
  bookSlot,
  cancelAppointment,
  formatKL,
  formatKLTime,
  getSettings,
  klAddDays,
  klToday,
  patientName,
  upcomingFor,
} from "@/lib/clinic";
import { joinQueue, positionFor } from "@/lib/queue";
import { answerQuestion } from "@/lib/ilmu";
import {
  contactSentence,
  forwardToClerk,
  handOff,
  type HandoffReason,
} from "@/lib/handoff";

/**
 * States are deliberately few and explicit. `context` carries only what the next
 * step needs — never anything sensitive.
 */
type State =
  | "idle"
  | "await_name"
  | "book_date"
  | "book_slot"
  | "faq"
  | "cancel_confirm"
  | "with_staff";

interface Context {
  /** What to resume once a name has been collected. */
  intent?: "book" | "queue";
  name?: string;
  date?: string;
  slots?: string[];
  cancelId?: string;
}

interface ConversationRow {
  state: string;
  context: Context;
}

const MAX_SLOTS_SHOWN = 8;

async function loadConversation(phone: string): Promise<ConversationRow> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("conversations")
    .select("state, context")
    .eq("phone", phone)
    .maybeSingle();

  if (!data) return { state: "idle", context: {} };
  const row = data as { state: string; context: Context | null };
  return { state: row.state, context: row.context ?? {} };
}

async function saveConversation(phone: string, state: State, context: Context): Promise<void> {
  const supabase = createServerClient();
  const { error } = await supabase.from("conversations").upsert(
    {
      phone,
      state,
      context,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "phone" }
  );
  if (error) console.error("[conversation] save failed", error.message);
}

function mainMenu(clinicName: string): string {
  return (
    `Welcome to ${clinicName}.\n\n` +
    "1. Book an appointment\n" +
    "2. Join the walk-in queue\n" +
    "3. My appointments\n" +
    "4. Ask a question\n\n" +
    "Reply with a number, or send *staff* to speak to a person. " +
    `Send *menu* at any time to start over.\n\n${contactSentence()}`
  );
}

function dateOptions(): string {
  return (
    "Which day?\n\n" +
    "1. Today\n" +
    "2. Tomorrow\n" +
    "3. Day after tomorrow\n\n" +
    "Or reply with a date as DD/MM."
  );
}

/** Parse "1"/"2"/"3" or DD/MM into a KL calendar date, or null. */
function parseDate(input: string): string | null {
  const today = klToday();
  if (input === "1") return today;
  if (input === "2") return klAddDays(today, 1);
  if (input === "3") return klAddDays(today, 2);

  const m = input.match(/^(\d{1,2})\s*[/-]\s*(\d{1,2})$/);
  if (!m) return null;

  const day = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;

  const year = Number.parseInt(today.slice(0, 4), 10);
  const candidate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  // A date earlier in the year means they mean next year.
  return candidate < today ? `${year + 1}-${candidate.slice(5)}` : candidate;
}

function slotList(slots: string[]): string {
  const shown = slots.slice(0, MAX_SLOTS_SHOWN);
  const lines = shown.map((iso, i) => `${i + 1}. ${formatKLTime(iso)}`).join("\n");
  const more =
    slots.length > shown.length
      ? `\n\nShowing the first ${shown.length} of ${slots.length} free slots.`
      : "";
  return `Available times:\n\n${lines}${more}\n\nReply with a number.`;
}

/**
 * Handle one inbound message and return the reply text.
 *
 * Booking, queue and reminders never call the AI. Only the explicit "ask a
 * question" branch touches ILMU, and that call has its own non-AI fallback.
 */
export async function handleMessage(phone: string, rawText: string): Promise<string | null> {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  let settingsName = "Klinik Panacea Family Clinic";
  try {
    settingsName = (await getSettings()).clinic_name;
  } catch (err) {
    console.error("[conversation] settings unavailable", err);
  }

  // Global escape hatches, valid from any state.
  if (["menu", "hi", "hello", "start", "0", "hey"].includes(lower)) {
    await saveConversation(phone, "idle", {});
    return mainMenu(settingsName);
  }

  const { state, context } = await loadConversation(phone);

  // Waiting on a human: stay silent and forward to the clerk, so the bot never
  // talks over staff. "menu" above is the patient's way back to self-service.
  if ((state as State) === "with_staff") {
    await forwardToClerk(phone, text);
    return null;
  }

  // Explicit request for a person, valid from any state.
  if (["staff", "human", "agent", "person", "help"].includes(lower)) {
    return handOff(phone, "patient_request", text);
  }

  switch (state as State) {
    case "await_name": {
      if (text.length < 2 || text.length > 60) {
        return "Please reply with your full name as it should appear in our records.";
      }
      const next: Context = { ...context, name: text };
      if (context.intent === "queue") {
        return finishQueueJoin(phone, text);
      }
      await saveConversation(phone, "book_date", next);
      return `Thank you, ${text}.\n\n${dateOptions()}`;
    }

    case "book_date": {
      const date = parseDate(lower);
      if (!date) {
        return `I did not understand that date.\n\n${dateOptions()}`;
      }
      const slots = await availableSlots(date);
      if (slots.length === 0) {
        return (
          `Sorry, there are no free slots on ${date}. The clinic may be closed that day.\n\n` +
          dateOptions()
        );
      }
      await saveConversation(phone, "book_slot", { ...context, date, slots });
      return slotList(slots);
    }

    case "book_slot": {
      const slots = context.slots ?? [];
      const choice = Number.parseInt(lower, 10);
      const shown = Math.min(slots.length, MAX_SLOTS_SHOWN);
      if (!Number.isInteger(choice) || choice < 1 || choice > shown) {
        return `Please reply with a number between 1 and ${shown}.`;
      }

      const slotStart = slots[choice - 1];
      const name = context.name ?? (await patientName(phone));
      if (!name) {
        await saveConversation(phone, "await_name", { ...context, intent: "book" });
        return "What name should the appointment be under?";
      }

      const result = await bookSlot(name, phone, slotStart);
      if (!result.ok) {
        if (result.reason === "taken") {
          const fresh = await availableSlots(context.date ?? klToday());
          if (fresh.length === 0) {
            await saveConversation(phone, "book_date", { ...context, slots: undefined });
            return `Sorry, that slot was just taken and nothing else is free that day.\n\n${dateOptions()}`;
          }
          await saveConversation(phone, "book_slot", { ...context, slots: fresh });
          return `Sorry, that slot was just taken.\n\n${slotList(fresh)}`;
        }
        await saveConversation(phone, "idle", {});
        return "Something went wrong saving your appointment. Please try again, or call the clinic.";
      }

      await saveConversation(phone, "idle", {});
      return (
        `Your appointment is confirmed for ${formatKL(result.slotStart)}.\n\n` +
        "We will remind you a day before and an hour before. Send *menu* for other options."
      );
    }

    case "faq": {
      const answer = await answerQuestion(text);
      if (answer.needsHuman) {
        // Outside the FAQ list, or needing judgement. A person takes over.
        return handOff(phone, "unanswered_question", text);
      }
      await saveConversation(phone, "idle", {});
      return `${answer.text}\n\nSend *menu* for other options, or *staff* to speak to a person.`;
    }

    case "cancel_confirm": {
      if (["yes", "y", "1"].includes(lower)) {
        const id = context.cancelId;
        await saveConversation(phone, "idle", {});
        if (!id) return "I could not find that appointment. Send *menu* to start over.";
        const done = await cancelAppointment(id);
        return done
          ? "Your appointment has been cancelled. Send *menu* to book another."
          : "I could not cancel that appointment. Please call the clinic.";
      }
      await saveConversation(phone, "idle", {});
      return "No change made. Send *menu* for other options.";
    }

    case "idle":
    default: {
      if (lower === "1") {
        const name = await patientName(phone);
        if (!name) {
          await saveConversation(phone, "await_name", { intent: "book" });
          return "What name should the appointment be under?";
        }
        await saveConversation(phone, "book_date", { name });
        return dateOptions();
      }

      if (lower === "2") {
        const existing = await positionFor(phone);
        if (existing) {
          await saveConversation(phone, "idle", {});
          return queuePositionMessage(existing.number, existing.ahead);
        }
        const name = await patientName(phone);
        if (!name) {
          await saveConversation(phone, "await_name", { intent: "queue" });
          return "What name should we put on the queue?";
        }
        return finishQueueJoin(phone, name);
      }

      if (lower === "3") {
        const appts = await upcomingFor(phone);
        if (appts.length === 0) {
          await saveConversation(phone, "idle", {});
          return "You have no upcoming appointments. Reply *1* to book one, or *menu* for options.";
        }
        const lines = appts.map((a) => `- ${formatKL(a.slot_start)} (${a.status})`).join("\n");
        await saveConversation(phone, "cancel_confirm", { cancelId: appts[0].id });
        return (
          `Your upcoming appointments:\n\n${lines}\n\n` +
          `Reply *yes* to cancel the one on ${formatKL(appts[0].slot_start)}, or *menu* to go back.`
        );
      }

      if (lower === "4") {
        await saveConversation(phone, "faq", {});
        return "What would you like to know? For example our opening hours, fees, or location.";
      }

      await saveConversation(phone, "idle", {});
      return mainMenu(settingsName);
    }
  }
}

/**
 * A non-text inbound message: photo, voice note, video, document, sticker.
 * These always go to a human — the bot cannot read them, and a patient sending a
 * photo usually has something specific that needs a person.
 */
export async function handleMedia(phone: string, kind: string): Promise<string | null> {
  const reason: HandoffReason = "media";
  return handOff(phone, reason, `[${kind} message — open WhatsApp to view]`);
}

function queuePositionMessage(number: number, ahead: number): string {
  if (ahead === 0) {
    return `You are queue number ${number} and you are next. Please be ready.`;
  }
  const people = ahead === 1 ? "1 person" : `${ahead} people`;
  return `You are queue number ${number}. There ${ahead === 1 ? "is" : "are"} ${people} ahead of you.`;
}

async function finishQueueJoin(phone: string, name: string): Promise<string> {
  const result = await joinQueue(name, phone);
  await saveConversation(phone, "idle", {});

  if (result.ok) {
    return `${queuePositionMessage(result.number, result.ahead)}\n\nSend *2* any time to check your position.`;
  }
  if (result.reason === "already_waiting" && result.number !== undefined) {
    return queuePositionMessage(result.number, result.ahead ?? 0);
  }
  return "Something went wrong joining the queue. Please speak to our front desk.";
}
