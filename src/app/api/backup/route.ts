import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { db, sqlite } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  dailyNutrition,
  dailyWellness,
  exercises,
  nutritionFavorites,
  nutritionSettings,
  planBlocks,
  planWorkouts,
  racePlans,
  thresholdHistory,
  trainingPlans,
  userSettings,
  workouts,
  workoutTemplates,
} from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const format = req.nextUrl.searchParams.get("format") ?? "json";
    const stamp = new Date().toISOString().slice(0, 10);
    const userId = auth.user.id;

    if (format === "json") {
      const [
        settingsRows,
        workoutRows,
        planRows,
        racePlanRows,
        exerciseRows,
        wellnessRows,
        templateRows,
        thresholdRows,
        nutritionSettingsRows,
        dailyNutritionRows,
        favoritesRows,
      ] = await Promise.all([
        db.select().from(userSettings).where(eq(userSettings.id, userId)),
        db.select().from(workouts).where(eq(workouts.userId, userId)),
        db.select().from(trainingPlans).where(eq(trainingPlans.userId, userId)),
        db.select().from(racePlans).where(eq(racePlans.userId, userId)),
        db.select().from(exercises),
        db.select().from(dailyWellness).where(eq(dailyWellness.userId, userId)),
        db.select().from(workoutTemplates).where(eq(workoutTemplates.userId, userId)),
        db.select().from(thresholdHistory).where(eq(thresholdHistory.userId, userId)),
        db.select().from(nutritionSettings).where(eq(nutritionSettings.id, userId)),
        db.select().from(dailyNutrition).where(eq(dailyNutrition.userId, userId)),
        db.select().from(nutritionFavorites).where(eq(nutritionFavorites.userId, userId)),
      ]);

      const planIds = planRows.map((p) => p.id);
      const [planBlockRows, planWorkoutRows] =
        planIds.length > 0
          ? await Promise.all([
              db.select().from(planBlocks).where(inArray(planBlocks.planId, planIds)),
              db.select().from(planWorkouts).where(inArray(planWorkouts.planId, planIds)),
            ])
          : [[], []];

      const snapshot = {
        exportedAt: new Date().toISOString(),
        app: "PlanSport (veloxlog)",
        account: { email: auth.user.email, name: auth.user.name },
        userSettings: settingsRows,
        nutritionSettings: nutritionSettingsRows,
        workouts: workoutRows,
        trainingPlans: planRows,
        planBlocks: planBlockRows,
        planWorkouts: planWorkoutRows,
        racePlans: racePlanRows,
        exercises: exerciseRows,
        dailyWellness: wellnessRows,
        dailyNutrition: dailyNutritionRows,
        nutritionFavorites: favoritesRows,
        workoutTemplates: templateRows,
        thresholdHistory: thresholdRows,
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

    // Export SQLite complet réservé exclusivement au propriétaire de l'instance
    if (auth.user.role !== "owner") {
      return NextResponse.json(
        {
          ok: false,
          error:
            "L'export binaire SQLite complet est réservé à l'administrateur. Utilisez format=json pour vos données personnelles.",
        },
        { status: 403 }
      );
    }

    const tmpFile = path.join(os.tmpdir(), `plansport-backup-${crypto.randomUUID()}.db`);
    await sqlite.backup(tmpFile);
    const stat = fs.statSync(tmpFile);
    const nodeStream = fs.createReadStream(tmpFile);

    const cleanup = () => {
      fs.unlink(tmpFile, () => {});
    };
    nodeStream.on("close", cleanup);
    nodeStream.on("error", cleanup);

    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-sqlite3",
        "Content-Disposition": `attachment; filename="plansport-training-${stamp}.db"`,
        "Content-Length": String(stat.size),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[PlanSport][GET /api/backup]", err);
    return NextResponse.json(
      { ok: false, error: "Erreur lors de la sauvegarde." },
      { status: 500 }
    );
  }
}
