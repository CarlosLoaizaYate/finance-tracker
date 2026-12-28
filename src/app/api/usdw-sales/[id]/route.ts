import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { usdwSaleSchema } from "@/lib/trade-schemas";

// PATCH /api/usdw-sales/:id
export async function PATCH(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await ctx.params;
    const sale = await prisma.usdwSale.findUnique({ where: { id } });
    if (!sale || sale.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    const { isExpense } = usdwSaleSchema.pick({ isExpense: true }).required().parse(await request.json());
    const updated = await prisma.usdwSale.update({ where: { id }, data: { isExpense } });
    return NextResponse.json(updated);
  } catch (error) {
    return apiError("usdw-sales", "PATCH", error);
  }
}

// PUT /api/usdw-sales/:id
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
    const existing = await prisma.usdwSale.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    const data = usdwSaleSchema.partial().parse(await request.json());

    const sale = await prisma.usdwSale.update({ where: { id }, data });
    return NextResponse.json(sale);
  } catch (error) {
    return apiError("usdw-sales", "PUT", error);
  }
}

// DELETE /api/usdw-sales/:id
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

    const sale = await prisma.usdwSale.findUnique({ where: { id } });
    if (!sale || sale.userId !== user.id) {
      return NextResponse.json({ error: "Sale not found or unauthorized" }, { status: 404 });
    }

    await prisma.usdwSale.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError("usdw-sales", "DELETE", error);
  }
}
