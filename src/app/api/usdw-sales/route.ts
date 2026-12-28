import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { usdwSaleSchema } from "@/lib/trade-schemas";

// GET /api/usdw-sales
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sales = await prisma.usdwSale.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(sales);
  } catch (error) {
    return apiError("usdw-sales", "GET", error);
  }
}

// POST /api/usdw-sales
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = usdwSaleSchema.parse(await request.json());
    const sale = await prisma.usdwSale.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(sale, { status: 201 });
  } catch (error) {
    return apiError("usdw-sales", "POST", error);
  }
}
