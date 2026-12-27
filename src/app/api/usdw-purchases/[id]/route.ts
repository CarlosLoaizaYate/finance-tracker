import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";

const logError = (step: string, error: unknown) => {
  console.error(`[usdw-purchases] ${step}:`, error);
};

// PUT /api/usdw-purchases/:id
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
    const existing = await prisma.usdwPurchase.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Purchase not found or unauthorized" }, { status: 404 });
    }

    const body = await request.json();
    const { date, copAmount, commissionCop, usdwAmount, notes } = body;
    const data: Record<string, unknown> = {};
    if (date !== undefined) data.date = new Date(date);
    if (copAmount !== undefined) data.copAmount = copAmount;
    if (commissionCop !== undefined) data.commissionCop = commissionCop;
    if (usdwAmount !== undefined) data.usdwAmount = usdwAmount;
    if (notes !== undefined) data.notes = notes;

    const purchase = await prisma.usdwPurchase.update({ where: { id }, data });
    return NextResponse.json(purchase);
  } catch (error) {
    logError("PUT", error);
    return NextResponse.json({ error: "Failed to update purchase" }, { status: 500 });
  }
}

// DELETE /api/usdw-purchases/:id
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

    const purchase = await prisma.usdwPurchase.findUnique({ where: { id } });
    if (!purchase || purchase.userId !== user.id) {
      return NextResponse.json({ error: "Purchase not found or unauthorized" }, { status: 404 });
    }

    await prisma.usdwPurchase.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    logError("DELETE", error);
    return NextResponse.json({ error: "Failed to delete purchase" }, { status: 500 });
  }
}
