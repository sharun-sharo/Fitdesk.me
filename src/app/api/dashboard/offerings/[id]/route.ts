import { NextResponse } from "next/server";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Decimal } from "@prisma/client/runtime/library";
import { isBillingPeriod } from "@/lib/billing-period";

export const dynamic = "force-dynamic";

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
    const existing = await prisma.gymOffering.findFirst({
      where: { id, gymId: session.gymId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Offering not found" }, { status: 404 });
    }

    const body = await request.json();
    const data: { name?: string; price?: Decimal; period?: typeof existing.period } = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0) {
        return NextResponse.json({ error: "Valid price is required" }, { status: 400 });
      }
      data.price = new Decimal(price);
    }
    if (body.period !== undefined) {
      if (!isBillingPeriod(body.period)) {
        return NextResponse.json({ error: "Choose a billing period" }, { status: 400 });
      }
      data.period = body.period;
    }

    const offering = await prisma.gymOffering.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      id: offering.id,
      type: offering.type,
      name: offering.name,
      price: Number(offering.price),
      period: offering.period,
      createdAt: offering.createdAt.toISOString(),
      updatedAt: offering.updatedAt.toISOString(),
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
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const existing = await prisma.gymOffering.findFirst({
      where: { id, gymId: session.gymId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Offering not found" }, { status: 404 });
    }

    await prisma.gymOffering.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
