import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { workouts } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const resolved = await Promise.resolve(context.params);
    const workoutId = Number(resolved.id);
    if (!Number.isFinite(workoutId) || workoutId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    const rows = await db
      .select()
      .from(workouts)
      .where(eq(workouts.id, workoutId))
      .limit(1);

    if (rows.length === 0) {
      return NextResponse.json({ ok: false, error: "Séance introuvable." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, workout: rows[0] });
  } catch (err) {
    console.error("[PlanSport][GET /api/workouts/[id]]", err);
    return NextResponse.json(
      { ok: false, error: "Erreur lors de la lecture de la séance." },
      { status: 500 }
    );
  }
}
