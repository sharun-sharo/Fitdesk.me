import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEffectiveSubscriptionStatus } from "@/lib/utils";
import { isPackagePlan } from "@/lib/plan-selection";
import type { OfferingType } from "@/lib/billing-period";
import { ClientProfile } from "./client-profile";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session?.gymId) notFound();
  const { id } = await params;

  const [client, offerings] = await Promise.all([
    prisma.client.findFirst({
      where: { id, gymId: session.gymId },
      include: {
        payments: { orderBy: { paymentDate: "desc" } },
        history: { orderBy: { createdAt: "desc" }, take: 50 },
        offering: true,
        personalTrainer: true,
        clientOfferings: { orderBy: { sortOrder: "asc" }, include: { offering: true } },
      },
    }),
    prisma.gymOffering.findMany({
      where: { gymId: session.gymId },
      orderBy: { name: "asc" },
    }),
  ]);

  if (!client) notFound();

  const amountPaidFromPayments = client.payments.reduce(
    (sum, p) => sum + Number(p.amount),
    0
  );
  const totalAmount = Number(client.totalAmount);
  const storedAmountPaid = Number(client.amountPaid);

  const toPlan = (offering: {
    id: string;
    name: string;
    type: OfferingType;
    period: "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
    price: { toString(): string } | number;
  }) => ({
    id: offering.id,
    name: offering.name,
    type: offering.type,
    period: offering.period,
    price: Number(offering.price),
  });

  const joinedPlans = client.clientOfferings
    .map((row) => row.offering)
    .filter((offering) => isPackagePlan(offering.type))
    .map(toPlan);
  const plans =
    joinedPlans.length > 0
      ? joinedPlans
      : client.offering && isPackagePlan(client.offering.type)
        ? [toPlan(client.offering)]
        : [];
  const trainer =
    client.personalTrainer && client.personalTrainer.type === "GYM_SESSION"
      ? toPlan(client.personalTrainer)
      : null;

  const { offering: _offering, personalTrainer: _personalTrainer, clientOfferings: _clientOfferings, ...clientFields } =
    client;

  const serialized = {
    ...clientFields,
    plans,
    trainer,
    offeringIds: plans.map((plan) => plan.id),
    totalAmount,
    amountPaid: amountPaidFromPayments,
    storedAmountPaid,
    joinDate: client.joinDate.toISOString(),
    dateOfBirth: client.dateOfBirth?.toISOString() ?? null,
    subscriptionStartDate: client.subscriptionStartDate?.toISOString() ?? null,
    subscriptionEndDate: client.subscriptionEndDate?.toISOString() ?? null,
    subscriptionStatus: getEffectiveSubscriptionStatus(
      client.subscriptionStatus,
      client.subscriptionEndDate?.toISOString() ?? null
    ),
    payments: client.payments.map((p) => ({
      ...p,
      amount: Number(p.amount),
      paymentDate: p.paymentDate.toISOString(),
    })),
    history: client.history.map((h) => ({
      id: h.id,
      message: h.message,
      createdAt: h.createdAt.toISOString(),
    })),
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <ClientProfile client={serialized} offerings={offerings.map(toPlan)} />
    </div>
  );
}
