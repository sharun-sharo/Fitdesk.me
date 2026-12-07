import { prisma } from "@/lib/prisma";
import { isPackagePlan } from "@/lib/plan-selection";

const planSelect = {
  id: true,
  name: true,
  period: true,
  price: true,
  type: true,
} as const;

export type ResolvedPlan = {
  id: string;
  name: string;
  period: "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
  price: number;
  type: "SUBSCRIPTION_PLAN" | "GROUP_SESSION";
};

export function offeringIdsFromBody(body: {
  offeringIds?: unknown;
  offeringId?: unknown;
}): string[] | undefined {
  if (Array.isArray(body.offeringIds)) {
    return body.offeringIds.filter((id): id is string => typeof id === "string").map((id) => id.trim()).filter(Boolean);
  }
  if (body.offeringId !== undefined) {
    if (body.offeringId === null || body.offeringId === "") return [];
    if (typeof body.offeringId === "string" && body.offeringId.trim()) return [body.offeringId.trim()];
    return [];
  }
  return undefined;
}

/** Ordered package plans for this gym, or null when an id is missing or the wrong type. */
export async function resolvePackagePlans(gymId: string, ids: string[]): Promise<ResolvedPlan[] | null> {
  const unique: string[] = [];
  for (const id of ids) {
    if (!unique.includes(id)) unique.push(id);
  }
  if (unique.length === 0) return [];
  const rows = await prisma.gymOffering.findMany({
    where: {
      gymId,
      id: { in: unique },
      type: { in: ["SUBSCRIPTION_PLAN", "GROUP_SESSION"] },
    },
    select: planSelect,
  });
  if (rows.length !== unique.length) return null;
  const byId = new Map(rows.map((row) => [row.id, row]));
  return unique.map((id) => {
    const row = byId.get(id)!;
    return {
      id: row.id,
      name: row.name,
      period: row.period,
      price: Number(row.price),
      type: row.type as ResolvedPlan["type"],
    };
  });
}

export async function replaceClientPlans(clientId: string, plans: { id: string }[]): Promise<string | null> {
  await prisma.clientOffering.deleteMany({ where: { clientId } });
  if (plans.length > 0) {
    await prisma.clientOffering.createMany({
      data: plans.map((plan, index) => ({
        clientId,
        offeringId: plan.id,
        sortOrder: index,
      })),
    });
  }
  return plans[0]?.id ?? null;
}

export function legacyPlanIds(offeringId: string | null, offeringType: string | null, joined: string[]): string[] {
  if (joined.length > 0) return joined;
  if (offeringId && offeringType && isPackagePlan(offeringType)) return [offeringId];
  return [];
}
