import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { stockSaleSchema } from "@/lib/trade-schemas";

// GET /api/stock-sales?investmentId=...
export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const investmentId = searchParams.get("investmentId");

    const where: { userId: string; investmentId?: string } = { userId: user.id };
    if (investmentId) {
      where.investmentId = investmentId;
    }

    const sales = await prisma.stockSale.findMany({
      where,
      orderBy: { saleDate: "desc" },
    });

    return NextResponse.json(sales);
  } catch (error) {
    return apiError("stock-sales", "GET", error);
  }
}

// POST /api/stock-sales
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = stockSaleSchema.parse(await request.json());

    // Verify investment belongs to user
    const investment = await prisma.stock.findUnique({
      where: { id: data.investmentId },
    });

    if (!investment || investment.userId !== user.id) {
      return NextResponse.json(
        { error: "Investment not found or unauthorized" },
        { status: 404 }
      );
    }

    const sale = await prisma.stockSale.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return apiError("stock-sales", "POST", error);
  }
}
