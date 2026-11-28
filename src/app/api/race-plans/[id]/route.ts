import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { racePlans } from "@/db/schema";

export const runtime = "nodejs";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const planId = Number(id);
    if (!Number.isInteger(planId) || planId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    db.run(sql`
      CREATE TABLE IF NOT EXISTS race_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        name TEXT NOT NULL,
        race_date TEXT,
        sport TEXT DEFAULT 'run' NOT NULL,
        target_time_sec INTEGER NOT NULL,
        pacing_strategy TEXT DEFAULT 'even_effort' NOT NULL,
        course_json TEXT NOT NULL,
        nutrition_json TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
      )
    `);

    await db.delete(racePlans).where(eq(racePlans.id, planId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur suppression plan de course.";
    console.error("[PlanSport][DELETE /api/race-plans/[id]]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
