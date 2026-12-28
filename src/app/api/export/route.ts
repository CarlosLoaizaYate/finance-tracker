import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { BACKUP_SETTINGS, readBackupTables } from "@/lib/backup";

// GET /api/export — a full backup of everything this user has entered, across every feature.
// Downloaded as a single JSON file, which POST /api/restore accepts.
export async function GET() {
  try {
    const user = await getAuthUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const backup = {
      exportedAt: new Date().toISOString(),
      userEmail: user.email,
      settings: Object.fromEntries(BACKUP_SETTINGS.map((key) => [key, user[key]])),
      ...(await readBackupTables(prisma, user.id)),
    };

    const filename = `finance-tracker-backup-${new Date().toISOString().split("T")[0]}.json`;
    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return apiError("export", "GET", error);
  }
}
