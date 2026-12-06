import { NextRequest, NextResponse } from "next/server";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { racePlans } from "@/db/schema";
import type {
  NutritionConfig,
  PacingStrategy,
  ParsedRaceCourse,
  RaceSport,
} from "@/lib/race-planner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function ensureRacePlansTable() {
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
      training_plan_id INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `);
  ensureExtendedTables();
}

export async function GET() {
  try {
    ensureRacePlansTable();
    const rows = await db.select().from(racePlans).orderBy(desc(racePlans.id));
    return NextResponse.json({ ok: true, plans: rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture plans de course.";
    console.error("[PlanSport][GET /api/race-plans]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    ensureRacePlansTable();
    const body = (await req.json()) as {
      name?: string;
      raceDate?: string | null;
      sport?: RaceSport;
      targetTimeSec?: number;
      pacingStrategy?: PacingStrategy;
      courseJson?: ParsedRaceCourse;
      nutritionJson?: NutritionConfig;
      trainingPlanId?: number | null;
    };

    const name = (body.name ?? "").trim();
    if (!name || !body.courseJson || !body.nutritionJson || !body.targetTimeSec) {
      return NextResponse.json(
        { ok: false, error: "Champs requis manquants (nom, parcours GPX, temps cible, nutrition)." },
        { status: 400 }
      );
    }

    const [inserted] = await db
      .insert(racePlans)
      .values({
        name,
        raceDate: body.raceDate && body.raceDate.trim() ? body.raceDate.trim() : null,
        sport: body.sport === "bike" ? "bike" : "run",
        targetTimeSec: Math.max(60, Math.round(body.targetTimeSec)),
        pacingStrategy: body.pacingStrategy ?? "even_effort",
        courseJson: body.courseJson,
        nutritionJson: body.nutritionJson,
        trainingPlanId:
          body.trainingPlanId && Number.isFinite(Number(body.trainingPlanId))
            ? Number(body.trainingPlanId)
            : null,
      })
      .returning();

    return NextResponse.json({ ok: true, plan: inserted }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur sauvegarde plan de course.";
    console.error("[PlanSport][POST /api/race-plans]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
