import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

const balanceFields = {
  balance: z.number().int().min(0).max(2_147_483_647), // the column is a 32-bit integer
  date: z.iso.date(),
};
const createSchema = z.object({ name: z.string().trim().min(1), ...balanceFields });
const balanceSchema = z.object({ accountId: z.string().min(1), ...balanceFields });

export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const accounts = await prisma.cashAccount.findMany({
      where: { userId: user.id },
      include: { balances: { orderBy: { date: "desc" } } },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json(accounts);
  } catch (error) {
    return apiError("cash-accounts", "GET", error);
  }
}

// Creates an account together with its first balance
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { name, balance, date } = createSchema.parse(await req.json());
    const account = await prisma.cashAccount.create({
      data: {
        name,
        userId: user.id,
        balances: { create: { balance, date: new Date(date), userId: user.id } },
      },
      include: { balances: true },
    });
    return NextResponse.json(account, { status: 201 });
  } catch (error) {
    return apiError("cash-accounts", "POST", error);
  }
}

// Records an account's balance on a date, correcting it if that date already has one
export async function PUT(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { accountId, balance, date } = balanceSchema.parse(await req.json());
    const account = await prisma.cashAccount.findFirst({ where: { id: accountId, userId: user.id } });
    if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const saved = await prisma.cashBalance.upsert({
      where: { accountId_date: { accountId, date: new Date(date) } },
      update: { balance },
      create: { accountId, balance, date: new Date(date), userId: user.id },
    });
    return NextResponse.json(saved);
  } catch (error) {
    return apiError("cash-accounts", "PUT", error);
  }
}

// ?id= deletes an account with its balances; ?balanceId= deletes a single balance
export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const balanceId = searchParams.get("balanceId");
    if (!id === !balanceId) return NextResponse.json({ error: "Pass id or balanceId" }, { status: 400 });

    const { count } = id
      ? await prisma.cashAccount.deleteMany({ where: { id, userId: user.id } })
      : await prisma.cashBalance.deleteMany({ where: { id: balanceId!, userId: user.id } });
    if (count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError("cash-accounts", "DELETE", error);
  }
}
