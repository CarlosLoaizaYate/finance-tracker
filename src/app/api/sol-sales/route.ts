import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { solSaleSchema } from "@/lib/trade-schemas";

// GET /api/sol-sales
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sales = await prisma.solSale.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(sales);
  } catch (error) {
    return apiError("sol-sales", "GET", error);
  }
}

// POST /api/sol-sales
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = solSaleSchema.parse(await request.json());
    const sale = await prisma.solSale.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return apiError("sol-sales", "POST", error);
  }
}
