import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { backupSchema, restoreBackup } from "@/lib/backup";

// POST /api/restore — adds back the rows of an /api/export file that are missing from the account.
// Existing rows are never changed or deleted.
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const backup = backupSchema.parse(await req.json());
    // All or nothing. The default 5 s limit is short for ~60 queries against a remote database.
    const result = await prisma.$transaction((tx) => restoreBackup(tx, user.id, backup), { timeout: 60_000 });
    return NextResponse.json(result);
  } catch (error) {
    return apiError("restore", "POST", error);
  }
}
