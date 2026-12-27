import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";

const logError = (step: string, error: unknown) => {
  console.error(`[sol-sales] ${step}:`, error);
};

// PUT /api/sol-sales/:id
export async function PUT(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const existing = await prisma.solSale.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    const body = await request.json();
    const { date, solAmount, commissionUsdw, solPriceUsdw, usdwReceived, notes } = body;
    const data: Record<string, unknown> = {};
    if (date !== undefined) data.date = new Date(date);
    if (solAmount !== undefined) data.solAmount = solAmount;
    if (commissionUsdw !== undefined) data.commissionUsdw = commissionUsdw;
    if (solPriceUsdw !== undefined) data.solPriceUsdw = solPriceUsdw;
    if (usdwReceived !== undefined) data.usdwReceived = usdwReceived;
    if (notes !== undefined) data.notes = notes;

    const sale = await prisma.solSale.update({ where: { id }, data });
    return NextResponse.json(sale);
  } catch (error) {
    logError("PUT", error);
    return NextResponse.json({ error: "Failed to update sale" }, { status: 500 });
  }
}

// DELETE /api/sol-sales/:id
export async function DELETE(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;

    const sale = await prisma.solSale.findUnique({ where: { id } });
    if (!sale || sale.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    await prisma.solSale.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    logError("DELETE", error);
    return NextResponse.json({ error: "Failed to delete sale" }, { status: 500 });
  }
}
