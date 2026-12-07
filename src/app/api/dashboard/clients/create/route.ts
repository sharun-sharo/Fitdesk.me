import { NextResponse } from "next/server";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Decimal } from "@prisma/client/runtime/library";
import { buildClientWelcomeMessage, sendWhatsApp } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const fullName = body.fullName?.trim();
    if (!fullName) {
      return NextResponse.json(
        { error: "Full name is required" },
        { status: 400 }
      );
    }

    const offeringId =
      typeof body.offeringId === "string" && body.offeringId.trim()
        ? body.offeringId.trim()
        : null;
    const offering = offeringId
      ? await prisma.gymOffering.findFirst({
          where: {
            id: offeringId,
            gymId: session.gymId,
            type: { in: ["SUBSCRIPTION_PLAN", "GROUP_SESSION"] },
          },
          select: { id: true, name: true, period: true, price: true },
        })
      : null;
    if (offeringId && !offering) {
      return NextResponse.json({ error: "Subscription not found" }, { status: 400 });
    }

    const personalTrainingId =
      typeof body.personalTrainingId === "string" && body.personalTrainingId.trim()
        ? body.personalTrainingId.trim()
        : null;
    const personalTraining = personalTrainingId
      ? await prisma.gymOffering.findFirst({
          where: { id: personalTrainingId, gymId: session.gymId, type: "PERSONAL_TRAINING" },
          select: { id: true, name: true, period: true, price: true },
        })
      : null;
    if (personalTrainingId && !personalTraining) {
      return NextResponse.json({ error: "Group Class Subscription not found" }, { status: 400 });
    }

    const personalTrainerId =
      typeof body.personalTrainerId === "string" && body.personalTrainerId.trim()
        ? body.personalTrainerId.trim()
        : null;
    const personalTrainer = personalTrainerId
      ? await prisma.gymOffering.findFirst({
          where: { id: personalTrainerId, gymId: session.gymId, type: "GYM_SESSION" },
          select: { id: true, name: true, period: true, price: true },
        })
      : null;
    if (personalTrainerId && !personalTrainer) {
      return NextResponse.json({ error: "Personal Trainer not found" }, { status: 400 });
    }

    const gym = await prisma.gym.findUnique({
      where: { id: session.gymId },
      select: { name: true },
    });

    const client = await prisma.client.create({
      data: {
        gymId: session.gymId,
        fullName,
        phone: body.phone?.trim() || null,
        email: body.email?.trim() || null,
        address: body.address?.trim() || null,
        dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
        subscriptionStartDate: body.subscriptionStartDate
          ? new Date(body.subscriptionStartDate)
          : null,
        subscriptionEndDate: body.subscriptionEndDate
          ? new Date(body.subscriptionEndDate)
          : null,
        subscriptionStatus: body.subscriptionStatus || "ACTIVE",
        offeringId: offering?.id ?? null,
        personalTrainingId: personalTraining?.id ?? null,
        personalTrainerId: personalTrainer?.id ?? null,
        totalAmount: new Decimal(Number(body.totalAmount) || 0),
        amountPaid: new Decimal(Number(body.amountPaid) || 0),
      },
    });

    const phone = client.phone?.trim();
    let whatsappError: string | null = null;
    if (phone && gym) {
      try {
        await sendWhatsApp({
          to: phone,
          body: buildClientWelcomeMessage({
            fullName: client.fullName,
            gymName: gym.name,
            planName: offering?.name ?? null,
            planPeriod: offering?.period ?? null,
            trainingName: personalTrainer?.name ?? null,
            trainingPeriod: personalTrainer?.period ?? null,
            totalAmount: Number(client.totalAmount),
            startDate: client.subscriptionStartDate,
            endDate: client.subscriptionEndDate,
          }),
        });
      } catch (err) {
        whatsappError =
          err instanceof Error && err.message ? err.message : "Could not send the welcome WhatsApp";
        console.error("Welcome WhatsApp failed:", whatsappError);
      }
    }

    return NextResponse.json({
      ...client,
      totalAmount: Number(client.totalAmount),
      amountPaid: Number(client.amountPaid),
      whatsappError,
    });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
