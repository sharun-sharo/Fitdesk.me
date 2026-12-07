import { NextResponse } from "next/server";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEffectiveSubscriptionStatus } from "@/lib/utils";
import {
  buildRenewalReminderMessage,
  sendWhatsApp,
  whatsappMeUrl,
  WhatsAppNotConfiguredError,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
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
      select: {
        id: true,
        fullName: true,
        phone: true,
        subscriptionStatus: true,
        subscriptionEndDate: true,
        gym: { select: { name: true } },
      },
    });

    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    const effectiveStatus = getEffectiveSubscriptionStatus(
      client.subscriptionStatus,
      client.subscriptionEndDate?.toISOString() ?? null
    );

    let daysUntil: number | null = null;
    if (client.subscriptionEndDate) {
      const now = new Date();
      daysUntil = Math.ceil(
        (client.subscriptionEndDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      );
    }
    const expiringSoon = daysUntil !== null && daysUntil >= 0 && daysUntil <= 7;

    if (effectiveStatus !== "EXPIRED" && !expiringSoon) {
      return NextResponse.json(
        { error: "Send message is only for expired or expiring-soon subscriptions" },
        { status: 400 }
      );
    }

    const phone = client.phone?.trim();
    if (!phone) {
      return NextResponse.json(
        { error: "Client has no phone number. Add a phone number to send a WhatsApp message." },
        { status: 400 }
      );
    }

    const body = buildRenewalReminderMessage(client.fullName, client.gym.name);
    try {
      await sendWhatsApp({ to: phone, body });
    } catch (err) {
      if (err instanceof WhatsAppNotConfiguredError) {
        return NextResponse.json({
          success: true,
          fallback: true,
          url: whatsappMeUrl(phone, body),
        });
      }
      throw err;
    }

    return NextResponse.json({ success: true, message: "WhatsApp message sent" });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("Send reminder error:", e);
    const message =
      e instanceof Error && e.message ? e.message : "Failed to send WhatsApp message";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
