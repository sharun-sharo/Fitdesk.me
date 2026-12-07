import { BILLING_PERIOD_LABELS, isBillingPeriod } from "@/lib/billing-period";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Thrown when neither Meta nor Twilio can send a WhatsApp message. */
export class WhatsAppNotConfiguredError extends Error {
  constructor() {
    super("WhatsApp is not configured");
    this.name = "WhatsAppNotConfiguredError";
  }
}

/** Twilio account exists, but no WhatsApp-enabled From channel is configured. */
export class WhatsAppSenderNotEnabledError extends Error {
  constructor() {
    super("WhatsApp sender is not enabled on the Twilio account.");
    this.name = "WhatsAppSenderNotEnabledError";
  }
}

type WhatsAppTransport = "meta" | "twilio";

function metaReady(): boolean {
  return !!(process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
}

/**
 * WhatsApp From address. Only TWILIO_WHATSAPP_FROM is used.
 * TWILIO_SMS_FROM is an SMS number and Twilio rejects it as a WhatsApp channel.
 */
function twilioWhatsAppFrom(): string | null {
  const raw = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (!raw) return null;
  if (raw.startsWith("whatsapp:")) return raw.replace(/\s/g, "");
  const e164 = raw.startsWith("+") ? `+${raw.replace(/\D/g, "")}` : toE164(raw);
  return `whatsapp:${e164}`;
}

function twilioAccountReady(): boolean {
  return !!(process.env.TWILIO_ACCOUNT_SID?.trim() && process.env.TWILIO_AUTH_TOKEN?.trim());
}

function twilioReady(): boolean {
  return !!(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    twilioWhatsAppFrom()
  );
}

/** Meta Cloud API when both Meta vars are set; otherwise Twilio when a WhatsApp From channel is set. */
export function whatsappTransport(): WhatsAppTransport | null {
  if (metaReady()) return "meta";
  if (twilioReady()) return "twilio";
  return null;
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

/** E.164 for a gym WhatsApp number, or null when it is not a phone number. */
export function normalizeWhatsAppNumber(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const e164 = toE164(trimmed);
  const digits = e164.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return e164;
}

/** Cloud API `to` is digits with country code, no leading plus. */
export function toWhatsAppRecipient(phone: string): string {
  return toE164(phone).replace(/^\+/, "");
}

/** Opens WhatsApp on the owner's device with the message filled in. */
export function whatsappMeUrl(phone: string, body: string): string {
  return `https://wa.me/${toWhatsAppRecipient(phone)}?text=${encodeURIComponent(body)}`;
}

export type SendWhatsAppOptions = {
  to: string;
  body: string;
};

function friendlyWhatsAppError(message: string): Error {
  if (/could not find a channel/i.test(message) && /from address/i.test(message)) {
    return new WhatsAppSenderNotEnabledError();
  }
  return new Error(message);
}

export async function sendWhatsApp({ to, body }: SendWhatsAppOptions): Promise<{ id: string }> {
  if (metaReady()) return sendViaMeta({ to, body });
  if (twilioAccountReady()) {
    if (!twilioWhatsAppFrom()) throw new WhatsAppSenderNotEnabledError();
    return sendViaTwilio({ to, body });
  }
  throw new WhatsAppNotConfiguredError();
}

async function sendViaMeta({ to, body }: SendWhatsAppOptions): Promise<{ id: string }> {

  const token = process.env.WHATSAPP_TOKEN!.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v21.0";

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
    console.error("WhatsApp Cloud API error:", res.status);
    throw new Error(msg);
  }

  return { id: data.messages?.[0]?.id ?? "" };
}

async function sendViaTwilio({ to, body }: SendWhatsAppOptions): Promise<{ id: string }> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN!.trim();
  const from = twilioWhatsAppFrom();
  if (!from) throw new WhatsAppSenderNotEnabledError();

  const toNumber = toE164(to);
  if (toNumber.replace(/\D/g, "").length < 8) {
    throw new Error("Client phone number is not valid for WhatsApp");
  }

  const params = new URLSearchParams();
  params.set("To", `whatsapp:${toNumber}`);
  params.set("From", from);
  params.set("Body", body);

  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  const text = await res.text();
  let data: { sid?: string; message?: string; error_message?: string } = {};
  try {
    data = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const msg = data.message || data.error_message || "WhatsApp request failed";
    console.error("Twilio WhatsApp error:", res.status);
    throw friendlyWhatsAppError(msg);
  }
  return { id: data.sid ?? "" };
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
  plans?: { name: string; period?: string | null }[] | null;
  trainingName?: string | null;
  trainingPeriod?: string | null;
  totalAmount?: number | null;
  startDate?: Date | null;
  endDate?: Date | null;
};

/**
 * "Hey Neha, you joined FitDesk Gym. Your Gym Subscription is Gold Monthly, from 7 Dec 2026 to 7 Jan 2027. Welcome. You can reply on WhatsApp anytime."
 * Gym Subscription, Personal Trainer, and dates are included only when they were set.
 */
export function buildClientWelcomeMessage(input: WelcomeMessageInput): string {
  const gym = input.gymName.trim() || "the gym";
  const lines = [`Hey ${firstName(input.fullName)}, you joined ${gym}.`];
  const start = input.startDate ? formatWhatsAppDate(input.startDate) : null;
  const end = input.endDate ? formatWhatsAppDate(input.endDate) : null;
  const namedPlans = (input.plans ?? [])
    .map((plan) => planPhrase(plan.name, plan.period))
    .filter(Boolean);
  const plan =
    namedPlans.length > 0
      ? namedPlans.join(", ")
      : input.planName?.trim()
        ? planPhrase(input.planName, input.planPeriod)
        : null;
  const training = input.trainingName?.trim()
    ? planPhrase(input.trainingName, input.trainingPeriod)
    : null;
  const dates =
    start && end ? `, from ${start} to ${end}` : start ? `, from ${start}` : end ? `, until ${end}` : "";

  if (plan) {
    const label = namedPlans.length > 1 ? "Your plans are" : "Your subscription is";
    lines.push(`${label} ${plan}${dates}.`);
  }
  if (training) lines.push(`Personal Trainer is ${training}${plan ? "" : dates}.`);
  if (!plan && !training && dates) {
    lines.push(`Your membership is${dates.replace(/^, /, " ")}.`);
  }
  if ((plan || training) && input.totalAmount != null && input.totalAmount > 0) {
    const formatted = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(input.totalAmount);
    lines.push(`Total ${formatted}.`);
  }

  lines.push("Welcome. You can reply on WhatsApp anytime.");
  return lines.join(" ");
}

export function buildRenewalReminderMessage(fullName: string, gymName: string): string {
  const gym = gymName.trim() || "the gym";
  return `Hi ${firstName(fullName)}, your membership at ${gym} is due for renewal. Reply here on WhatsApp or visit the gym to renew.`;
}
