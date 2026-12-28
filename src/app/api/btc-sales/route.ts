import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { btcSaleSchema } from "@/lib/trade-schemas";

// GET /api/btc-sales
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sales = await prisma.btcSale.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(sales);
  } catch (error) {
    return apiError("btc-sales", "GET", error);
  }
}

// POST /api/btc-sales
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = btcSaleSchema.parse(await request.json());
    const sale = await prisma.btcSale.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return apiError("btc-sales", "POST", error);
  }
}
