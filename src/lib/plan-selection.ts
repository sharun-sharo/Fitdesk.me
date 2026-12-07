import { BILLING_PERIOD_LABELS, endDateForPeriod, type BillingPeriod } from "@/lib/billing-period";

export function isPackagePlan(type: string): boolean {
  return type === "SUBSCRIPTION_PLAN" || type === "GROUP_SESSION";
}

export function planTypeLabel(type: string): string {
  if (type === "GROUP_SESSION") return "Group session";
  if (type === "GYM_SESSION") return "Personal Trainer";
  if (type === "SUBSCRIPTION_PLAN") return "Gym Subscription";
  return type;
}

export function planOptionLabel(plan: { name: string; type: string; period: BillingPeriod }): string {
  return `${plan.name} · ${planTypeLabel(plan.type)} · ${BILLING_PERIOD_LABELS[plan.period]}`;
}

/** Latest end date when every plan starts on the same day. */
export function latestEndDate(startYmd: string, periods: BillingPeriod[]): string {
  if (!startYmd || periods.length === 0) return "";
  const ends = periods.map((period) => endDateForPeriod(startYmd, period)).filter(Boolean);
  ends.sort();
  return ends[ends.length - 1] ?? "";
}

export function sumPrices(prices: Array<number | null | undefined>): number {
  return prices.reduce<number>((sum, price) => sum + (typeof price === "number" && Number.isFinite(price) ? price : 0), 0);
}
