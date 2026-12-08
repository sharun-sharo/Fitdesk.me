import { NextResponse } from "next/server";
import { Prisma, SubscriptionStatus } from "@prisma/client";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEffectiveSubscriptionStatus } from "@/lib/utils";
import { legacyPlanIds } from "@/lib/client-plans";
import { isPackagePlan } from "@/lib/plan-selection";
import { isGroupSlot } from "@/lib/group-slots";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));
    const search = searchParams.get("search")?.trim() || "";
    const status = searchParams.get("status") || ""; // ACTIVE | EXPIRED | EXPIRING_SOON | ""
    const planId = searchParams.get("planId")?.trim() || "";
    const groupSlot = searchParams.get("groupSlot")?.trim() || "";
    const trainerId = searchParams.get("trainerId")?.trim() || "";

    const now = new Date();
    const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const where: Prisma.ClientWhereInput = { gymId: session.gymId };
    const andConditions: Prisma.ClientWhereInput[] = [];

    if (search) {
      andConditions.push({
        OR: [
          { fullName: { contains: search, mode: "insensitive" as const } },
          { phone: { contains: search } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      });
    }
    if (status === "ACTIVE") {
      where.subscriptionStatus = SubscriptionStatus.ACTIVE;
      andConditions.push({
        OR: [
          { subscriptionEndDate: null },
          { subscriptionEndDate: { gte: startOfToday } },
        ],
      });
    } else if (status === "EXPIRING_SOON") {
      where.subscriptionStatus = SubscriptionStatus.ACTIVE;
      where.subscriptionEndDate = {
        not: null,
        gte: now,
        lte: sevenDaysFromNow,
      };
    } else if (status === "EXPIRED") {
      andConditions.push({
        OR: [
          { subscriptionStatus: SubscriptionStatus.EXPIRED },
          { subscriptionEndDate: null },
          { subscriptionEndDate: { lt: startOfToday } },
        ],
      });
    }
    if (planId) {
      andConditions.push({
        OR: [{ offeringId: planId }, { clientOfferings: { some: { offeringId: planId } } }],
      });
    }
    if (groupSlot === "__none__") {
      andConditions.push({ OR: [{ groupSlot: null }, { groupSlot: "" }] });
    } else if (isGroupSlot(groupSlot)) {
      andConditions.push({ groupSlot });
    }
    if (trainerId) {
      andConditions.push({ personalTrainerId: trainerId });
    }
    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [clients, total] = await Promise.all([
      prisma.client.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          payments: { select: { amount: true, paymentDate: true }, orderBy: { paymentDate: "desc" } },
          offering: { select: { id: true, name: true, period: true, type: true } },
          personalTrainer: { select: { name: true } },
          clientOfferings: {
            orderBy: { sortOrder: "asc" },
            select: { offeringId: true, offering: { select: { name: true, type: true } } },
          },
        },
      }),
      prisma.client.count({ where }),
    ]);

    const items = clients.map((c) => {
      const amountPaidFromPayments = c.payments.reduce(
        (sum, p) => sum + Number(p.amount),
        0
      );
      const totalAmount = Number(c.totalAmount);
      const pendingAmount = Math.max(0, totalAmount - amountPaidFromPayments);
      const lastPayment = c.payments[0];
      return {
        id: c.id,
        fullName: c.fullName,
        phone: c.phone,
        email: c.email,
        joinDate: c.joinDate.toISOString(),
        subscriptionStartDate: c.subscriptionStartDate?.toISOString() ?? null,
        subscriptionEndDate: c.subscriptionEndDate?.toISOString() ?? null,
        offeringId: c.offeringId,
        offeringIds: legacyPlanIds(
          c.offeringId,
          c.offering?.type ?? null,
          c.clientOfferings.map((row) => row.offeringId)
        ),
        offeringType: c.offering?.type ?? null,
        offeringName: c.offering?.name ?? null,
        planNames: c.clientOfferings
          .map((row) => row.offering)
          .filter((offering) => isPackagePlan(offering.type))
          .map((offering) => offering.name),
        personalTrainerId: c.personalTrainerId,
        trainerName: c.personalTrainer?.name ?? null,
        groupSlot: c.groupSlot,
        offeringPeriod: c.offering?.period ?? null,
        subscriptionStatus: getEffectiveSubscriptionStatus(
          c.subscriptionStatus,
          c.subscriptionEndDate?.toISOString() ?? null
        ),
        totalAmount,
        amountPaid: amountPaidFromPayments,
        pendingAmount,
        lastPaymentDate: lastPayment?.paymentDate?.toISOString() ?? null,
      };
    });

    return NextResponse.json({
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("GET /api/dashboard/clients error:", e);
    const isPrismaError =
      e instanceof Error &&
      (e.message.includes("column") ||
        e.message.includes("Unknown arg") ||
        e.message.includes("Invalid `prisma"));
    const message =
      process.env.NODE_ENV === "development" && e instanceof Error
        ? e.message
        : isPrismaError
          ? "Database schema out of date. Run: npx prisma migrate deploy"
          : "Server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
