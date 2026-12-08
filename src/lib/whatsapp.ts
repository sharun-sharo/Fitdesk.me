import { BILLING_PERIOD_LABELS, isBillingPeriod } from "@/lib/billing-period";
import { planTypeLabel } from "@/lib/plan-selection";
import { formatCurrency } from "@/lib/utils";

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

export type WelcomePlan = {
  name: string;
  type?: string | null;
  period?: string | null;
  price?: number | null;
};

export type WelcomeMessageInput = {
  fullName: string;
  gymName: string;
  planName?: string | null;
  planPeriod?: string | null;
  plans?: WelcomePlan[] | null;
  trainingName?: string | null;
  trainingPeriod?: string | null;
  trainingPrice?: number | null;
  groupSlot?: string | null;
  totalAmount?: number | null;
  startDate?: Date | null;
  endDate?: Date | null;
};

function detailLine(parts: Array<string | null | undefined>): string {
  return parts.map((part) => part?.trim()).filter(Boolean).join(" · ");
}

/**
 * Welcome text for the gym owner to send on WhatsApp.
 * Each subscription includes name, type, period, and price when those were set.
 */
export function buildClientWelcomeMessage(input: WelcomeMessageInput): string {
  const gym = input.gymName.trim() || "the gym";
  const name = input.fullName.trim() || "there";
  const lines = [`Hey ${name}, you joined ${gym}.`];
  const namedPlans = (input.plans ?? []).filter((plan) => plan.name?.trim());

  if (namedPlans.length > 0) {
    lines.push("Your subscriptions:");
    for (const plan of namedPlans) {
      lines.push(
        detailLine([
          plan.name,
          plan.type ? planTypeLabel(plan.type) : null,
          plan.period && isBillingPeriod(plan.period) ? BILLING_PERIOD_LABELS[plan.period] : plan.period,
          plan.price != null && Number.isFinite(plan.price) ? formatCurrency(plan.price) : null,
        ])
      );
    }
  } else if (input.planName?.trim()) {
    lines.push(`Your subscription is ${planPhrase(input.planName, input.planPeriod)}.`);
  }

  if (input.groupSlot?.trim()) {
    lines.push(`Group Slot: ${input.groupSlot.trim()}`);
  }

  if (input.trainingName?.trim()) {
    lines.push(
      `Personal Trainer: ${detailLine([
        input.trainingName,
        input.trainingPeriod && isBillingPeriod(input.trainingPeriod)
          ? BILLING_PERIOD_LABELS[input.trainingPeriod]
          : input.trainingPeriod,
        input.trainingPrice != null && Number.isFinite(input.trainingPrice)
          ? formatCurrency(input.trainingPrice)
          : null,
      ])}`
    );
  }

  const start = input.startDate ? formatWhatsAppDate(input.startDate) : null;
  const end = input.endDate ? formatWhatsAppDate(input.endDate) : null;
  if (start && end) lines.push(`From ${start} to ${end}.`);
  else if (start) lines.push(`From ${start}.`);
  else if (end) lines.push(`Until ${end}.`);

  if (input.totalAmount != null && input.totalAmount > 0) {
    lines.push(`Total ${formatCurrency(input.totalAmount)}.`);
  }

  lines.push("Welcome. You can reply on WhatsApp anytime.");
  return lines.join("\n");
}

export function buildRenewalReminderMessage(fullName: string, gymName: string): string {
  const gym = gymName.trim() || "the gym";
  return `Hi ${firstName(fullName)}, your membership at ${gym} is due for renewal. Reply here on WhatsApp or visit the gym to renew.`;
}
