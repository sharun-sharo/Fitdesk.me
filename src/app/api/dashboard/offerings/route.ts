import { NextResponse } from "next/server";
import { getSessionOrThrow } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Decimal } from "@prisma/client/runtime/library";
import { BillingPeriod, OfferingType } from "@prisma/client";
import { isBillingPeriod, isOfferingType } from "@/lib/billing-period";

export const dynamic = "force-dynamic";

function serialize(offering: {
  id: string;
  gymId: string;
  type: OfferingType;
  name: string;
  price: Decimal | number;
  period: BillingPeriod;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: offering.id,
    type: offering.type,
    name: offering.name,
    price: Number(offering.price),
    period: offering.period,
    createdAt: offering.createdAt.toISOString(),
    updatedAt: offering.updatedAt.toISOString(),
  };
}

export async function GET(request: Request) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const typeParam = new URL(request.url).searchParams.get("type");
    const type = typeParam && isOfferingType(typeParam) ? typeParam : undefined;

    const offerings = await prisma.gymOffering.findMany({
      where: { gymId: session.gymId, ...(type ? { type } : {}) },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ offerings: offerings.map(serialize) });
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSessionOrThrow();
    if (session.role !== "GYM_OWNER" || !session.gymId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const price = Number(body.price);
    const type = body.type;
    const period = body.period;

    if (!name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    if (!isOfferingType(type)) {
      return NextResponse.json({ error: "Invalid offering type" }, { status: 400 });
    }
    if (!isBillingPeriod(period)) {
      return NextResponse.json({ error: "Choose a billing period" }, { status: 400 });
    }
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: "Valid price is required" }, { status: 400 });
    }

    const offering = await prisma.gymOffering.create({
      data: {
        gymId: session.gymId,
        type,
        name,
        price: new Decimal(price),
        period,
      },
    });

    return NextResponse.json(serialize(offering));
  } catch (e) {
    if (e instanceof Error && e.message === "Unauthorized") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error(e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
