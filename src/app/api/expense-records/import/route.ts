import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

const importSchema = z.object({
  records: z.array(z.object({
    itemId: z.string().min(1),
    day: z.number().int().min(1).max(31),
    month: z.number().int().min(0).max(11), // 0-based, like every ExpenseRecord
    year: z.number().int().min(2000).max(2100),
    realValue: z.number().int().positive().max(2_147_483_647),
    comment: z.string().max(500),
    paidWithCard: z.boolean(),
  })).min(1).max(1000),
});

// POST /api/expense-records/import — saves a reviewed bank statement in one go: all of it or none,
// so a failure never leaves half a statement behind to be told apart from the rest.
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { records } = importSchema.parse(await req.json());
    const itemIds = [...new Set(records.map((r) => r.itemId))];
    const owned = await prisma.expenseItem.count({ where: { id: { in: itemIds }, userId: user.id } });
    if (owned !== itemIds.length) return NextResponse.json({ error: "Unknown expense item" }, { status: 404 });

    const { count } = await prisma.expenseRecord.createMany({
      data: records.map((r) => ({ ...r, userId: user.id })),
    });
    return NextResponse.json({ created: count }, { status: 201 });
  } catch (error) {
    return apiError("expense-records/import", "POST", error);
  }
}
