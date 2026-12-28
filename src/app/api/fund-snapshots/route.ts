import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { fundSnapshotSchema } from "@/lib/trade-schemas";

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const data = fundSnapshotSchema.parse(await request.json());

    const fund = await prisma.fund.findUnique({ where: { id: data.fundId } });
    if (!fund || fund.userId !== user.id) {
      return NextResponse.json({ error: "Fund not found" }, { status: 404 });
    }

    const snapshot = await prisma.fundSnapshot.create({
      data: { ...data, userId: user.id },
    });

    return NextResponse.json(snapshot, { status: 201 });
  } catch (err) {
    return apiError("fund-snapshots", "POST", err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const snap = await prisma.fundSnapshot.findUnique({ where: { id } });
    if (!snap || snap.userId !== user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    await prisma.fundSnapshot.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError("fund-snapshots", "DELETE", err);
  }
}
