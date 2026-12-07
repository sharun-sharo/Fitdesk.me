import { NextResponse } from "next/server";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Decimal } from "@prisma/client/runtime/library";
import {
  buildClientWelcomeMessage,
  sendWhatsApp,
  whatsappMeUrl,
  WhatsAppNotConfiguredError,
} from "@/lib/whatsapp";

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
          where: { id: offeringId, gymId: session.gymId },
          select: { id: true, name: true, period: true },
        })
      : null;
    if (offeringId && !offering) {
      return NextResponse.json({ error: "Plan or session not found" }, { status: 400 });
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
        totalAmount: new Decimal(Number(body.totalAmount) || 0),
        amountPaid: new Decimal(Number(body.amountPaid) || 0),
      },
    });

    let whatsappSent = false;
    let whatsappError: string | null = null;
    let whatsappLink: string | null = null;
    const phone = client.phone?.trim();
    if (phone) {
      const welcome = buildClientWelcomeMessage({
        fullName: client.fullName,
        gymName: gym?.name ?? "",
        planName: offering?.name ?? null,
        planPeriod: offering?.period ?? null,
        startDate: client.subscriptionStartDate,
        endDate: client.subscriptionEndDate,
      });
      try {
        await sendWhatsApp({ to: phone, body: welcome });
        whatsappSent = true;
      } catch (err) {
        if (err instanceof WhatsAppNotConfiguredError) {
          whatsappLink = whatsappMeUrl(phone, welcome);
        } else {
          console.error("Welcome WhatsApp failed:", err);
          whatsappError =
            err instanceof Error && err.message
              ? err.message
              : "Failed to send WhatsApp message";
        }
      }
    }

    return NextResponse.json({
      ...client,
      totalAmount: Number(client.totalAmount),
      amountPaid: Number(client.amountPaid),
      whatsappSent,
      whatsappError,
      whatsappLink,
    });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
