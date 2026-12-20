import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

const createSchema = z.object({
  name: z.string().min(1),
  amount: z.number(),
  effectiveMonth: z.number(),
  effectiveYear: z.number(),
  recurring: z.boolean().optional(),
  // 0-based (0=Jan...11=Dec), matching effectiveMonth and the rest of this app's month fields.
  payoutMonths: z.array(z.number().int().min(0).max(11)).optional(),
});

export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const sources = await prisma.incomeSource.findMany({
      where: { userId: user.id },
      include: {
        history: { orderBy: [{ effectiveYear: "asc" }, { effectiveMonth: "asc" }] },
      },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(sources);
  } catch (error) {
    return apiError("income-sources", "GET", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = createSchema.parse(await req.json());
    const source = await prisma.incomeSource.create({
      data: {
        name: body.name,
        recurring: body.recurring ?? true,
        payoutMonths: body.payoutMonths ?? [],
        userId: user.id,
        history: {
          create: {
            amount: body.amount,
            effectiveMonth: body.effectiveMonth,
            effectiveYear: body.effectiveYear,
            userId: user.id,
          },
        },
      },
      include: {
        history: { orderBy: [{ effectiveYear: "asc" }, { effectiveMonth: "asc" }] },
      },
    });
    return NextResponse.json(source);
  } catch (error) {
    return apiError("income-sources", "POST", error);
  }
}

const updateScheduleSchema = z.object({
  id: z.string().min(1),
  recurring: z.boolean(),
  payoutMonths: z.array(z.number().int().min(0).max(11)),
});

// PUT: update an existing source's recurring/payoutMonths flags (not its name or history)
export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = updateScheduleSchema.parse(await req.json());
    const existing = await prisma.incomeSource.findUnique({ where: { id: body.id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Source not found or unauthorized" }, { status: 404 });
    }

    const source = await prisma.incomeSource.update({
      where: { id: body.id },
      data: { recurring: body.recurring, payoutMonths: body.payoutMonths },
      include: { history: { orderBy: [{ effectiveYear: "asc" }, { effectiveMonth: "asc" }] } },
    });
    return NextResponse.json(source);
  } catch (error) {
    return apiError("income-sources", "PUT", error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

    await prisma.incomeHistory.deleteMany({ where: { sourceId: id, userId: user.id } });
    await prisma.incomeSource.delete({ where: { id, userId: user.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError("income-sources", "DELETE", error);
  }
}
