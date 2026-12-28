import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

const createSchema = z.object({ name: z.string().trim().min(1) });

export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const investmentTypes = await prisma.investmentType.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(investmentTypes);
  } catch (error) {
    return apiError("investment-types", "GET", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { name } = createSchema.parse(await req.json());
    const investmentType = await prisma.investmentType.create({ data: { name, userId: user.id } });
    return NextResponse.json(investmentType);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Investment type already exists" }, { status: 409 });
    }
    return apiError("investment-types", "POST", error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

    // Deleted stocks are only marked inactive, so they still need their type.
    const stocks = await prisma.stock.count({ where: { typeId: id, userId: user.id } });
    if (stocks > 0) {
      return NextResponse.json({ error: "Cannot delete a type that investments use" }, { status: 409 });
    }

    const { count } = await prisma.investmentType.deleteMany({ where: { id, userId: user.id } });
    if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError("investment-types", "DELETE", error);
  }
}
