import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { racePlans } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const planId = Number(id);
    if (!Number.isInteger(planId) || planId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    await db
      .delete(racePlans)
      .where(and(eq(racePlans.id, planId), eq(racePlans.userId, auth.user.id)));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur suppression plan de course.";
    console.error("[PlanSport][DELETE /api/race-plans/[id]]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
