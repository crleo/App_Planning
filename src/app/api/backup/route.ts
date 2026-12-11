import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db, sqlite } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  aiConversations,
  aiMessages,
  dailyNutrition,
  dailyWellness,
  exercises,
  nutritionSettings,
  planWorkouts,
  racePlans,
  thresholdHistory,
  trainingPlans,
  userSettings,
  workouts,
  workoutTemplates,
} from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    ensureExtendedTables();
    const format = req.nextUrl.searchParams.get("format") ?? "sqlite";
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === "json") {
      const [
        settingsRows,
        workoutRows,
        planRows,
        planWorkoutRows,
        racePlanRows,
        exerciseRows,
        wellnessRows,
        templateRows,
        thresholdRows,
        convRows,
        msgRows,
        nutritionSettingsRows,
        dailyNutritionRows,
      ] = await Promise.all([
        db.select().from(userSettings),
        db.select().from(workouts),
        db.select().from(trainingPlans),
        db.select().from(planWorkouts),
        db.select().from(racePlans),
        db.select().from(exercises),
        db.select().from(dailyWellness),
        db.select().from(workoutTemplates),
        db.select().from(thresholdHistory),
        db.select().from(aiConversations),
        db.select().from(aiMessages),
        db.select().from(nutritionSettings),
        db.select().from(dailyNutrition),
      ]);

      const snapshot = {
        exportedAt: new Date().toISOString(),
        app: "PlanSport (veloxlog)",
        userSettings: settingsRows,
        nutritionSettings: nutritionSettingsRows,
        workouts: workoutRows,
        trainingPlans: planRows,
        planWorkouts: planWorkoutRows,
        racePlans: racePlanRows,
        exercises: exerciseRows,
        dailyWellness: wellnessRows,
        dailyNutrition: dailyNutritionRows,
        workoutTemplates: templateRows,
        thresholdHistory: thresholdRows,
        aiConversations: convRows,
        aiMessages: msgRows,
      };

      const jsonText = JSON.stringify(snapshot, null, 2);
      return new NextResponse(jsonText, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="plansport-backup-${stamp}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // Sauvegarde SQLite cohérente à chaud via better-sqlite3 .backup()
    const tmpFile = path.join(os.tmpdir(), `plansport-backup-${Date.now()}.db`);
    try {
      await sqlite.backup(tmpFile);
      const buffer = fs.readFileSync(tmpFile);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type": "application/x-sqlite3",
          "Content-Disposition": `attachment; filename="plansport-training-${stamp}.db"`,
          "Content-Length": String(buffer.length),
          "Cache-Control": "no-store",
        },
      });
    } finally {
      if (fs.existsSync(tmpFile)) {
        fs.unlinkSync(tmpFile);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lors de la sauvegarde.";
    console.error("[PlanSport][GET /api/backup]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
