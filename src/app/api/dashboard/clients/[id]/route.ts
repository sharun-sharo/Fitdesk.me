import { NextResponse } from "next/server";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Decimal } from "@prisma/client/runtime/library";
import { offeringIdsFromBody, replaceClientPlans, resolvePackagePlans } from "@/lib/client-plans";
import { groupSlotFromBody, groupSlotIsInvalid } from "@/lib/group-slots";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;

    const client = await prisma.client.findFirst({
      where: { id, gymId: session.gymId },
      include: {
        payments: { orderBy: { paymentDate: "desc" } },
      },
    });
    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...client,
      totalAmount: Number(client.totalAmount),
      amountPaid: Number(client.amountPaid),
      payments: client.payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
      })),
      joinDate: client.joinDate.toISOString(),
      dateOfBirth: client.dateOfBirth?.toISOString() ?? null,
      subscriptionStartDate: client.subscriptionStartDate?.toISOString() ?? null,
      subscriptionEndDate: client.subscriptionEndDate?.toISOString() ?? null,
    });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const body = await request.json();

    const client = await prisma.client.findFirst({
      where: { id, gymId: session.gymId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};
    if (typeof body.fullName === "string") data.fullName = body.fullName;
    if (body.phone !== undefined) data.phone = body.phone;
    if (body.email !== undefined) data.email = body.email;
    if (body.address !== undefined) data.address = body.address;
    if (body.profilePhoto !== undefined) data.profilePhoto = typeof body.profilePhoto === "string" ? body.profilePhoto.trim() || null : null;
    if (body.dateOfBirth !== undefined)
      data.dateOfBirth = body.dateOfBirth ? new Date(body.dateOfBirth) : null;
    if (body.subscriptionStartDate !== undefined)
      data.subscriptionStartDate = body.subscriptionStartDate
        ? new Date(body.subscriptionStartDate)
        : null;
    if (body.subscriptionEndDate !== undefined)
      data.subscriptionEndDate = body.subscriptionEndDate
        ? new Date(body.subscriptionEndDate)
        : null;
    const validStatuses = ["ACTIVE", "EXPIRED", "CANCELLED"] as const;
    if (body.subscriptionStatus !== undefined) {
      const s = String(body.subscriptionStatus).toUpperCase();
      if (validStatuses.includes(s as (typeof validStatuses)[number]))
        data.subscriptionStatus = s as (typeof validStatuses)[number];
    }
    if (typeof body.totalAmount === "number")
      data.totalAmount = new Decimal(body.totalAmount);
    const requestedPlanIds = offeringIdsFromBody(body);
    let resolvedPlans: { id: string; name: string }[] | null = null;
    if (requestedPlanIds !== undefined) {
      resolvedPlans = await resolvePackagePlans(session.gymId, requestedPlanIds);
      if (!resolvedPlans) {
        return NextResponse.json({ error: "Subscription not found" }, { status: 400 });
      }
      data.offeringId = resolvedPlans[0]?.id ?? null;
    }
    if (body.personalTrainingId !== undefined) {
      if (body.personalTrainingId === null || body.personalTrainingId === "") {
        data.personalTrainingId = null;
      } else if (typeof body.personalTrainingId === "string") {
        const training = await prisma.gymOffering.findFirst({
          where: {
            id: body.personalTrainingId,
            gymId: session.gymId,
            type: "PERSONAL_TRAINING",
          },
        });
        if (!training) {
          return NextResponse.json({ error: "Group Class Subscription not found" }, { status: 400 });
        }
        data.personalTrainingId = training.id;
      }
    }
    if (body.personalTrainerId !== undefined) {
      if (body.personalTrainerId === null || body.personalTrainerId === "") {
        data.personalTrainerId = null;
      } else if (typeof body.personalTrainerId === "string") {
        const trainer = await prisma.gymOffering.findFirst({
          where: {
            id: body.personalTrainerId,
            gymId: session.gymId,
            type: "GYM_SESSION",
          },
        });
        if (!trainer) {
          return NextResponse.json({ error: "Personal Trainer not found" }, { status: 400 });
        }
        data.personalTrainerId = trainer.id;
      }
    }
    if (body.groupSlot !== undefined) {
      if (groupSlotIsInvalid(body.groupSlot)) {
        return NextResponse.json({ error: "Group slot is not valid" }, { status: 400 });
      }
      data.groupSlot = groupSlotFromBody(body.groupSlot) ?? null;
    }

    const previousPlans = resolvedPlans
      ? await prisma.clientOffering.findMany({
          where: { clientId: id },
          orderBy: { sortOrder: "asc" },
          select: { offering: { select: { name: true } } },
        })
      : [];

    const updated = await prisma.client.update({
      where: { id },
      data,
    });
    if (resolvedPlans) {
      await replaceClientPlans(id, resolvedPlans);
    }

    const changes: string[] = [];
    if (data.fullName !== undefined && data.fullName !== client.fullName)
      changes.push(`Name: ${String(data.fullName)}`);
    if (data.phone !== undefined && data.phone !== client.phone)
      changes.push(`Phone: ${data.phone ?? "—"}`);
    if (data.email !== undefined && data.email !== client.email)
      changes.push(`Email: ${data.email ?? "—"}`);
    if (data.address !== undefined && data.address !== client.address)
      changes.push(`Address: ${data.address ?? "—"}`);
    if (data.subscriptionStartDate !== undefined) {
      const prev = client.subscriptionStartDate?.toISOString().slice(0, 10) ?? "—";
      const next = updated.subscriptionStartDate?.toISOString().slice(0, 10) ?? "—";
      if (prev !== next) changes.push(`Subscription start: ${next}`);
    }
    if (data.subscriptionEndDate !== undefined) {
      const prev = client.subscriptionEndDate?.toISOString().slice(0, 10) ?? "—";
      const next = updated.subscriptionEndDate?.toISOString().slice(0, 10) ?? "—";
      if (prev !== next) changes.push(`Expires: ${next}`);
    }
    if (data.subscriptionStatus !== undefined && data.subscriptionStatus !== client.subscriptionStatus)
      changes.push(`Status: ${String(data.subscriptionStatus)}`);
    if (resolvedPlans) {
      const nextLabel = resolvedPlans.length > 0 ? resolvedPlans.map((plan) => plan.name).join(", ") : "—";
      const previousLabel = previousPlans.map((row) => row.offering.name).join(", ") || "—";
      if (nextLabel !== previousLabel) changes.push(`Subscription: ${nextLabel}`);
    }
    if (data.personalTrainingId !== undefined && data.personalTrainingId !== client.personalTrainingId) {
      const nextName = data.personalTrainingId
        ? (await prisma.gymOffering.findUnique({ where: { id: String(data.personalTrainingId) }, select: { name: true } }))?.name
        : null;
      changes.push(`Group Class Subscription: ${nextName ?? "—"}`);
    }
    if (data.groupSlot !== undefined && data.groupSlot !== client.groupSlot) {
      changes.push(`Group Slot: ${data.groupSlot ?? "—"}`);
    }
    if (data.personalTrainerId !== undefined && data.personalTrainerId !== client.personalTrainerId) {
      const nextName = data.personalTrainerId
        ? (await prisma.gymOffering.findUnique({ where: { id: String(data.personalTrainerId) }, select: { name: true } }))?.name
        : null;
      changes.push(`Personal Trainer: ${nextName ?? "—"}`);
    }
    if (data.totalAmount !== undefined && Number(data.totalAmount) !== Number(client.totalAmount))
      changes.push(`Total amount: ₹${Number(updated.totalAmount)}`);

    if (changes.length > 0) {
      await prisma.clientHistory.create({
        data: {
          clientId: id,
          message: changes.join(" · "),
          details: { changes },
        },
      });
    }

    return NextResponse.json({
      ...updated,
      totalAmount: Number(updated.totalAmount),
      amountPaid: Number(updated.amountPaid),
    });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;

    const client = await prisma.client.findFirst({
      where: { id, gymId: session.gymId },
    });
    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    await prisma.client.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
