import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { stockTransactionSchema } from "@/lib/trade-schemas";

// GET /api/stock-transactions?investmentId=...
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

    const transactions = await prisma.stockTransaction.findMany({
      where,
      orderBy: { transactionDate: "desc" },
    });

    return NextResponse.json(transactions);
  } catch (error) {
    return apiError("stock-transactions", "GET", error);
  }
}

// POST /api/stock-transactions
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = stockTransactionSchema.parse(await request.json());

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

    // Create transaction
    const transaction = await prisma.stockTransaction.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    return apiError("stock-transactions", "POST", error);
  }
}

