#!/usr/bin/env node
// Tells a new developer exactly which environment variables are missing, what
// breaks without each one, and where to get it. Never prints a value.
//
//   npm run check-env
//
// Reads .env.local (then .env) if present, and also respects variables already
// exported in the shell, which is how Vercel and CI supply them.

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = process.cwd();

/** Minimal .env parser: KEY=value, ignores blanks and # comments. */
function parseEnvFile(path) {
  if (!existsSync(path)) return null;
  const out = {};
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

const files = [".env.local", ".env"];
const loaded = {};
const usedFiles = [];
for (const f of files) {
  const parsed = parseEnvFile(resolve(ROOT, f));
  if (parsed) {
    usedFiles.push(f);
    for (const [k, v] of Object.entries(parsed)) if (!(k in loaded)) loaded[k] = v;
  }
}

const GROUPS = [
  {
    title: "Supabase — required for the dashboard and anything touching data",
    required: true,
    vars: [
      {
        key: "NEXT_PUBLIC_SUPABASE_URL",
        breaks: "every page that reads data; sign-in throws immediately",
        where: "Supabase dashboard > Project Settings > API > Project URL",
      },
      {
        key: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        breaks: "same as above",
        where: "Project Settings > API Keys > publishable key (sb_publishable_...)",
      },
      {
        key: "SUPABASE_SERVICE_ROLE_KEY",
        breaks: "the WhatsApp webhook, reminders cron and all staff actions",
        where: "Project Settings > API Keys > Secret keys (sb_secret_...). Server only.",
      },
    ],
  },
  {
    title: "WhatsApp Cloud API — required to run the bot",
    required: false,
    vars: [
      {
        key: "WA_TOKEN",
        breaks: "sending any WhatsApp message (inbound still logs)",
        where: "Meta app > WhatsApp > API Setup, or a System User token",
      },
      {
        key: "WA_PHONE_NUMBER_ID",
        breaks: "sending any WhatsApp message",
        where: "Meta app > WhatsApp > API Setup (the ID under the number)",
      },
      {
        key: "WA_VERIFY_TOKEN",
        breaks: "Meta's webhook handshake; GET returns 403",
        where: "you invent it; must match the Meta dashboard exactly",
      },
      {
        key: "WA_APP_SECRET",
        breaks: "webhook signature check; POST returns 401 for everything",
        where: "Meta app > App Settings > Basic > App Secret",
      },
    ],
  },
  {
    title: "Optional — these degrade gracefully, they do not crash",
    required: false,
    vars: [
      {
        key: "ILMU_API_KEY",
        breaks: "nothing. FAQ answers fall back to keyword matching on the faqs table",
        where: "ILMU console",
      },
      {
        key: "CLERK_WHATSAPP_NUMBER",
        breaks: "staff hand-off notifications are logged but not delivered",
        where: "the clinic clerk's WhatsApp number in E.164, e.g. +60123456789",
      },
      {
        key: "CRON_SECRET",
        breaks: "the reminders endpoint refuses every request with 401",
        where: "you invent it; put the same value in cron-job.org",
      },
    ],
  },
];

const has = (key) => {
  const v = process.env[key] ?? loaded[key];
  return typeof v === "string" && v.trim().length > 0;
};

console.log("");
console.log("Panacea Family Clinic — environment check");
console.log(
  usedFiles.length > 0
    ? `Read: ${usedFiles.join(", ")} (plus any shell variables)`
    : "No .env.local found. Copy .env.example to .env.local and fill it in."
);
console.log("");

let missingRequired = 0;
let missingOptional = 0;

for (const group of GROUPS) {
  console.log(group.title);
  for (const v of group.vars) {
    if (has(v.key)) {
      console.log(`  [ok]      ${v.key}`);
    } else {
      const tag = group.required ? "MISSING " : "not set ";
      if (group.required) missingRequired += 1;
      else missingOptional += 1;
      console.log(`  [${tag}] ${v.key}`);
      console.log(`            without it: ${v.breaks}`);
      console.log(`            get it at:  ${v.where}`);
    }
  }
  console.log("");
}

if (missingRequired === 0 && missingOptional === 0) {
  console.log("All variables present. Run: npm run dev");
  process.exit(0);
}

if (missingRequired > 0) {
  console.log(
    `${missingRequired} required variable(s) missing. The landing page will still run,`
  );
  console.log("but sign-in and the dashboard will not. See docs/IMPLEMENTATION.md section 2.");
  process.exit(1);
}

console.log(
  `${missingOptional} optional variable(s) not set. The app runs; those features degrade.`
);
process.exit(0);
