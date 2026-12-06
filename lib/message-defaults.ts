/**
 * Every message a patient can receive on WhatsApp, with its default wording.
 *
 * Defaults live here; the bot_messages table only *overrides* them. A missing
 * row, a failed query, or an admin who clears a box all fall back to the value
 * below, so a patient can never be left with no reply — the same reasoning as
 * the non-AI fallback in lib/ilmu.ts.
 *
 * No Supabase import here: the admin editor is a client component and must read
 * these without pulling the service role client into the browser bundle. The
 * server-side loader lives in lib/messages.ts.
 */

export interface MessageDef {
  label: string;
  /** When the patient sees this, in plain language. */
  description: string;
  template: string;
  /** Placeholders the call site supplies. */
  vars: string[];
  /** Phrase other code greps for in message_log; the editor warns if removed. */
  requires?: string;
  /** Sample values for the editor's live preview. */
  sample: Record<string, string>;
}

const CONTACT = "You can also reach our clerk on WhatsApp at +60173131830.";
const CLINIC = "Panacea Family Clinic";

export const DEFAULTS: Record<string, MessageDef> = {
  menu: {
    label: "Welcome menu",
    description: "Sent on 'hi', 'menu', or anything unrecognised.",
    vars: ["clinic_name", "contact"],
    sample: { clinic_name: CLINIC, contact: CONTACT },
    template:
      "Welcome to {clinic_name}.\n\n1. Book an appointment\n2. Join the walk-in queue\n" +
      "3. My appointments\n4. Ask a question\n\nReply with a number, or send *staff* " +
      "to speak to a person. Send *menu* at any time to start over.\n\n{contact}",
  },
  ask_date: {
    label: "Which day?",
    description: "After the patient chooses to book.",
    vars: [],
    sample: {},
    template:
      "Which day?\n\n1. Today\n2. Tomorrow\n3. Day after tomorrow\n\n" +
      "Or reply with a date as DD/MM.",
  },
  slots: {
    label: "Available times",
    description: "The list of free times for the chosen day.",
    vars: ["times", "more"],
    sample: { times: "1. 9:00 am\n2. 9:15 am", more: "\n\nShowing the first 2 of 48 free slots." },
    template: "Available times:\n\n{times}{more}\n\nReply with a number.",
  },
  ask_name_booking: {
    label: "Ask name (booking)",
    description: "When an unknown number books for the first time.",
    vars: [],
    sample: {},
    template: "What name should the appointment be under?",
  },
  ask_name_queue: {
    label: "Ask name (queue)",
    description: "When an unknown number joins the walk-in queue.",
    vars: [],
    sample: {},
    template: "What name should we put on the queue?",
  },
  ask_visit_type: {
    label: "What is the visit for?",
    description: "After the patient chooses to book (and gives their name, if new).",
    vars: ["options"],
    sample: {
      options: "1. Consultation\n2. Follow-up\n3. Vaccination\n4. Health screening\n5. Procedure",
    },
    template: "What is the visit for?\n\n{options}\n\nReply with a number.",
  },
  booking_confirmed: {
    label: "Booking confirmed",
    description: "Immediately after an appointment is booked.",
    vars: ["visit_type", "datetime"],
    sample: { visit_type: "Consultation", datetime: "Sat 6 Dec, 9:00 am" },
    template:
      "Your appointment is confirmed for {datetime}.\nVisit type: {visit_type}.\n\nWe will remind you a day before " +
      "and an hour before. Send *menu* for other options.",
  },
  queue_next: {
    label: "Queue — you are next",
    description: "Position report when nobody is ahead.",
    vars: ["number"],
    sample: { number: "3" },
    template: "You are queue number {number} and you are next. Please be ready.",
  },
  queue_position: {
    label: "Queue — waiting",
    description: "Position report when others are ahead.",
    vars: ["number", "ahead_phrase"],
    sample: { number: "7", ahead_phrase: "are 4 people" },
    template: "You are queue number {number}. There {ahead_phrase} ahead of you.",
  },
  queue_joined: {
    label: "Joined the queue",
    description: "Wraps the position report when first joining.",
    vars: ["position"],
    sample: { position: "You are queue number 7. There are 4 people ahead of you." },
    template: "{position}\n\nSend *2* any time to check your position.",
  },
  queue_called: {
    label: "It is your turn",
    description: "When staff press Call next patient.",
    vars: ["name", "number"],
    sample: { name: "Aisyah", number: "7" },
    template: "{name}, it is your turn now (queue number {number}). Please come to the counter.",
  },
  queue_near: {
    label: "Nearly your turn",
    description: "Sent to the patient two places from the front.",
    vars: ["name"],
    sample: { name: "Aisyah" },
    template: "{name}, you are nearly up — 2 people ahead of you. Please stay close by.",
  },
  faq_prompt: {
    label: "Ask a question",
    description: "After the patient chooses 'Ask a question'.",
    vars: [],
    sample: {},
    template: "What would you like to know? For example our opening hours, fees, or location.",
  },
  faq_answer: {
    label: "FAQ answer wrapper",
    description: "Wraps the answer. {answer} comes from the FAQ list or the AI.",
    vars: ["answer"],
    sample: { answer: "We are open Monday to Saturday, 9:00am to 9:00pm." },
    template: "{answer}\n\nSend *menu* for other options, or *staff* to speak to a person.",
  },
  no_appointments: {
    label: "No upcoming appointments",
    description: "When the patient asks about appointments and has none.",
    vars: [],
    sample: {},
    template: "You have no upcoming appointments. Reply *1* to book one, or *menu* for options.",
  },
  appointments_list: {
    label: "Your appointments",
    description: "Lists upcoming appointments and offers to cancel the first.",
    vars: ["list", "cancel_datetime"],
    sample: { list: "- Sat 6 Dec, 9:00 am (booked)", cancel_datetime: "Sat 6 Dec, 9:00 am" },
    template:
      "Your upcoming appointments:\n\n{list}\n\nReply *yes* to cancel the one on " +
      "{cancel_datetime}, or *menu* to go back.",
  },
  cancelled: {
    label: "Appointment cancelled",
    description: "After the patient confirms a cancellation.",
    vars: [],
    sample: {},
    template: "Your appointment has been cancelled. Send *menu* to book another.",
  },
  handoff_ack: {
    label: "Handed to staff",
    description: "After a photo, voice note, or 'staff'. Sent once per hand-off.",
    vars: [],
    sample: {},
    template:
      "Thanks for your message. One of our clinic staff will look at this and get back " +
      "to you shortly.\n\nIf you would rather use the self-service menu in the meantime, " +
      "send *menu*.",
  },
  handoff_resumed: {
    label: "Returned to the bot",
    description: "When staff press Return to bot on the dashboard.",
    vars: [],
    sample: {},
    template:
      "Thanks for waiting. You can use the self-service menu again — send *menu* to book " +
      "an appointment, join the walk-in queue, or ask a question.",
  },
  reminder_24h: {
    label: "Reminder — day before",
    description: "Sent automatically about 24 hours before the appointment.",
    vars: ["name", "clinic_name", "datetime", "contact"],
    sample: { name: "Aisyah", clinic_name: CLINIC, datetime: "Sat 6 Dec, 9:00 am", contact: CONTACT },
    requires: "Reminder:",
    template:
      "Reminder: {name}, you have an appointment at {clinic_name} tomorrow — {datetime}." +
      "\n\nSend *3* to view or cancel it, or *staff* to speak to a person. {contact}",
  },
  reminder_1h: {
    label: "Reminder — hour before",
    description: "Sent automatically about an hour before the appointment.",
    vars: ["name", "clinic_name", "datetime", "contact"],
    sample: { name: "Aisyah", clinic_name: CLINIC, datetime: "Sat 6 Dec, 9:00 am", contact: CONTACT },
    requires: "Reminder:",
    template:
      "Reminder: {name}, you have an appointment at {clinic_name} in about an hour — " +
      "{datetime}.\n\nSend *3* to view or cancel it, or *staff* to speak to a person. {contact}",
  },
  appointment_cancelled_by_clinic: {
    label: "Cancelled by the clinic",
    description: "When staff cancel an appointment from the dashboard.",
    vars: ["name", "datetime"],
    sample: { name: "Aisyah", datetime: "Sat 6 Dec, 9:00 am" },
    template:
      "{name}, your appointment at Panacea Family Clinic on {datetime} has been cancelled by the " +
      "clinic. Send *1* to book another time.",
  },
};

export type MessageKey = keyof typeof DEFAULTS;

/**
 * Substitute {placeholders}. An unknown or misspelled placeholder is left in
 * place rather than throwing: a typo in the editor should look obviously wrong
 * to whoever typed it, not break the bot for a patient.
 */
export function render(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole
  );
}

/** Placeholders the template still uses, for the editor's warning. */
export function missingVars(def: MessageDef, template: string): string[] {
  return def.vars.filter((v) => !template.includes(`{${v}}`));
}
