import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";

const logError = (step: string, error: unknown) => {
  console.error(`[sol-purchases] ${step}:`, error);
};

// PUT /api/sol-purchases/:id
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
    const existing = await prisma.solPurchase.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Purchase not found or unauthorized" }, { status: 404 });
    }

    const body = await request.json();
    const { date, usdwAmount, commissionUsdw, solPriceUsdw, solAmount, notes } = body;
    const data: Record<string, unknown> = {};
    if (date !== undefined) data.date = new Date(date);
    if (usdwAmount !== undefined) data.usdwAmount = usdwAmount;
    if (commissionUsdw !== undefined) data.commissionUsdw = commissionUsdw;
    if (solPriceUsdw !== undefined) data.solPriceUsdw = solPriceUsdw;
    if (solAmount !== undefined) data.solAmount = solAmount;
    if (notes !== undefined) data.notes = notes;

    const purchase = await prisma.solPurchase.update({ where: { id }, data });
    return NextResponse.json(purchase);
  } catch (error) {
    logError("PUT", error);
    return NextResponse.json({ error: "Failed to update purchase" }, { status: 500 });
  }
}

// DELETE /api/sol-purchases/:id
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

    const purchase = await prisma.solPurchase.findUnique({ where: { id } });
    if (!purchase || purchase.userId !== user.id) {
      return NextResponse.json({ error: "Purchase not found or unauthorized" }, { status: 404 });
    }

    await prisma.solPurchase.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    logError("DELETE", error);
    return NextResponse.json({ error: "Failed to delete purchase" }, { status: 500 });
  }
}
