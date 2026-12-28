import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { btcSaleSchema } from "@/lib/trade-schemas";

// PUT /api/btc-sales/:id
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
    const existing = await prisma.btcSale.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    const data = btcSaleSchema.partial().parse(await request.json());

    const sale = await prisma.btcSale.update({ where: { id }, data });
    return NextResponse.json(sale);
  } catch (error) {
    return apiError("btc-sales", "PUT", error);
  }
}

// DELETE /api/btc-sales/:id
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

    const sale = await prisma.btcSale.findUnique({ where: { id } });
    if (!sale || sale.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    await prisma.btcSale.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError("btc-sales", "DELETE", error);
  }
}
