import { BILLING_PERIOD_LABELS, isBillingPeriod } from "@/lib/billing-period";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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
