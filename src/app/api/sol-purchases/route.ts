import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { solPurchaseSchema } from "@/lib/trade-schemas";

// GET /api/sol-purchases
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const purchases = await prisma.solPurchase.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(purchases);
  } catch (error) {
    return apiError("sol-purchases", "GET", error);
  }
}

// POST /api/sol-purchases
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = solPurchaseSchema.parse(await request.json());
    const purchase = await prisma.solPurchase.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(purchase, { status: 201 });
  } catch (error) {
    return apiError("sol-purchases", "POST", error);
  }
}
