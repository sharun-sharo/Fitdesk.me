import { BILLING_PERIOD_LABELS, isBillingPeriod } from "@/lib/billing-period";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Thrown when WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID is missing. */
export class WhatsAppNotConfiguredError extends Error {
  constructor() {
    super("WhatsApp is not configured");
    this.name = "WhatsAppNotConfiguredError";
  }
}

/**
 * Normalize a phone number to E.164.
 * 10-digit numbers are treated as Indian mobiles (+91).
 */
export function toE164(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  if (trimmed.startsWith("+") && digits.length >= 8) return `+${digits}`;
  return digits ? `+${digits}` : trimmed;
}

/** Cloud API `to` is digits with country code, no leading plus. */
export function toWhatsAppRecipient(phone: string): string {
  return toE164(phone).replace(/^\+/, "");
}

export type SendWhatsAppOptions = {
  to: string;
  body: string;
};

export async function sendWhatsApp({ to, body }: SendWhatsAppOptions): Promise<{ id: string }> {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v21.0";

  if (!token || !phoneNumberId) {
    throw new WhatsAppNotConfiguredError();
  }

  const recipient = toWhatsAppRecipient(to);
  if (recipient.length < 8) {
    throw new Error("Client phone number is not valid for WhatsApp");
  }

  const url = `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "text",
      text: { preview_url: false, body },
    }),
  });

  const text = await res.text();
  let data: {
    messages?: { id?: string }[];
    error?: { message?: string; error_user_msg?: string };
  } = {};
  try {
    data = JSON.parse(text);
  } catch {
    // non-JSON response
  }

  if (!res.ok) {
    const msg =
      data.error?.error_user_msg ||
      data.error?.message ||
      text ||
      res.statusText ||
      "WhatsApp request failed";
    console.error("WhatsApp Cloud API error:", res.status, msg);
    throw new Error(msg);
  }

  return { id: data.messages?.[0]?.id ?? "" };
}

function firstName(fullName: string): string {
  const name = fullName.trim().split(/\s+/)[0];
  return name || fullName.trim();
}

/** Calendar date in UTC so date-only values stay on the day that was saved. */
export function formatWhatsAppDate(date: Date): string {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function planPhrase(planName: string, planPeriod?: string | null): string {
  const name = planName.trim();
  if (!planPeriod || !isBillingPeriod(planPeriod)) return name;
  const label = BILLING_PERIOD_LABELS[planPeriod];
  if (name.toLowerCase().includes(label.toLowerCase())) return name;
  return `${name} ${label}`;
}

export type WelcomeMessageInput = {
  fullName: string;
  gymName: string;
  planName?: string | null;
  planPeriod?: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
};

/**
 * "Hey Neha, you joined FitDesk Gym. Your plan is Gold Monthly, from 7 Dec 2026 to 7 Jan 2027. Welcome. You can reply on WhatsApp anytime."
 * Plan and dates are included only when they were set.
 */
export function buildClientWelcomeMessage(input: WelcomeMessageInput): string {
  const gym = input.gymName.trim() || "the gym";
  const lines = [`Hey ${firstName(input.fullName)}, you joined ${gym}.`];
  const start = input.startDate ? formatWhatsAppDate(input.startDate) : null;
  const end = input.endDate ? formatWhatsAppDate(input.endDate) : null;
  const plan = input.planName?.trim() ? planPhrase(input.planName, input.planPeriod) : null;

  if (plan && start && end) {
    lines.push(`Your plan is ${plan}, from ${start} to ${end}.`);
  } else if (plan && start) {
    lines.push(`Your plan is ${plan}, from ${start}.`);
  } else if (plan && end) {
    lines.push(`Your plan is ${plan}, until ${end}.`);
  } else if (plan) {
    lines.push(`Your plan is ${plan}.`);
  } else if (start && end) {
    lines.push(`Your membership is from ${start} to ${end}.`);
  } else if (start) {
    lines.push(`Your membership starts ${start}.`);
  } else if (end) {
    lines.push(`Your membership runs until ${end}.`);
  }

  lines.push("Welcome. You can reply on WhatsApp anytime.");
  return lines.join(" ");
}

export function buildRenewalReminderMessage(fullName: string, gymName: string): string {
  const gym = gymName.trim() || "the gym";
  return `Hi ${firstName(fullName)}, your membership at ${gym} is due for renewal. Reply here on WhatsApp or visit the gym to renew.`;
}
