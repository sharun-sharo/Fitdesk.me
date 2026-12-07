import { addMonths, format, parse } from "date-fns";

export const BILLING_PERIODS = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

export const OFFERING_TYPES = ["SUBSCRIPTION_PLAN", "PERSONAL_TRAINING", "GYM_SESSION", "GROUP_SESSION"] as const;
export type OfferingType = (typeof OFFERING_TYPES)[number];

/** Months added to a start date for each billing period. */
export const BILLING_PERIOD_MONTHS: Record<BillingPeriod, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  HALF_YEARLY: 6,
  YEARLY: 12,
};

export const BILLING_PERIOD_LABELS: Record<BillingPeriod, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  HALF_YEARLY: "Half yearly",
  YEARLY: "Yearly",
};

export function isBillingPeriod(value: unknown): value is BillingPeriod {
  return typeof value === "string" && (BILLING_PERIODS as readonly string[]).includes(value);
}

export function isOfferingType(value: unknown): value is OfferingType {
  return typeof value === "string" && (OFFERING_TYPES as readonly string[]).includes(value);
}

export function todayYmd(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** End date is the start date plus the period length (1, 3, 6, or 12 months). */
export function endDateForPeriod(startYmd: string, period: BillingPeriod): string {
  const start = parse(startYmd, "yyyy-MM-dd", new Date());
  if (Number.isNaN(start.getTime())) return "";
  return format(addMonths(start, BILLING_PERIOD_MONTHS[period]), "yyyy-MM-dd");
}
