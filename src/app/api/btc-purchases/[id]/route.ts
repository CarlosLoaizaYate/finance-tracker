import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { btcPurchaseSchema } from "@/lib/trade-schemas";

// PUT /api/btc-purchases/:id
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
    const existing = await prisma.btcPurchase.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Purchase not found or unauthorized" }, { status: 404 });
    }

    const data = btcPurchaseSchema.partial().parse(await request.json());

    const purchase = await prisma.btcPurchase.update({ where: { id }, data });
    return NextResponse.json(purchase);
  } catch (error) {
    return apiError("btc-purchases", "PUT", error);
  }
}

// DELETE /api/btc-purchases/:id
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

    const purchase = await prisma.btcPurchase.findUnique({ where: { id } });
    if (!purchase || purchase.userId !== user.id) {
      return NextResponse.json({ error: "Purchase not found or unauthorized" }, { status: 404 });
    }

    await prisma.btcPurchase.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError("btc-purchases", "DELETE", error);
  }
}
