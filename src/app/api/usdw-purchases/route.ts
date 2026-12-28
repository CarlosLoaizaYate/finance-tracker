import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { usdwPurchaseSchema } from "@/lib/trade-schemas";

// GET /api/usdw-purchases
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const purchases = await prisma.usdwPurchase.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(purchases);
  } catch (error) {
    return apiError("usdw-purchases", "GET", error);
  }
}

// POST /api/usdw-purchases
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = usdwPurchaseSchema.parse(await request.json());
    const purchase = await prisma.usdwPurchase.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(purchase, { status: 201 });
  } catch (error) {
    return apiError("usdw-purchases", "POST", error);
  }
}
