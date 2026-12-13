import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { trainingPlans, planWorkouts, workouts, userSettings } from "@/db/schema";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { requireApiUser } from "@/lib/auth";
import {
  addDaysISO,
  computeHistoricalWeeklyVolumes,
  getTodayISO,
  DailyLoadInput,
  normalizeSportKey,
} from "@/lib/physiology/plannerEngine";

export async function GET() {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const today = getTodayISO();
    const twelveWeeksAgo = addDaysISO(today, -90);

    const allPlans = await db
      .select()
      .from(trainingPlans)
      .where(eq(trainingPlans.userId, userId))
      .orderBy(desc(trainingPlans.createdAt));

    const planIds = allPlans.map((p) => p.id);
    const allDraftWorkouts =
      planIds.length > 0
        ? await db.select().from(planWorkouts).where(inArray(planWorkouts.planId, planIds))
        : [];

    const recentWorkouts = await db
      .select()
      .from(workouts)
      .where(and(eq(workouts.userId, userId), gte(workouts.date, twelveWeeksAgo)));

    const settingsRows = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.id, userId))
      .limit(1);

    const settings = settingsRows[0]
      ? {
          ftpWatts: settingsRows[0].ftpWatts,
          thresholdPaceSecPerKm: settingsRows[0].thresholdPaceSecPerKm,
          lthrBpm: settingsRows[0].lthrBpm,
          maxHrBpm: settingsRows[0].maxHrBpm,
          restingHrBpm: settingsRows[0].restingHrBpm,
          recentRaceDistanceM: settingsRows[0].recentRaceDistanceM ?? null,
          recentRaceTimeSec: settingsRows[0].recentRaceTimeSec ?? null,
          zonesJson: settingsRows[0].zonesJson ?? null,
        }
      : {
          ftpWatts: 260,
          thresholdPaceSecPerKm: 255,
          lthrBpm: 172,
          maxHrBpm: 192,
          restingHrBpm: 48,
          recentRaceDistanceM: null,
          recentRaceTimeSec: null,
          zonesJson: null,
        };

    const normalizedHistory: DailyLoadInput[] = recentWorkouts.map((w) => {
      const actualDur = w.actualDurationSec ?? 0;
      const plannedDur = w.plannedDurationSec ?? 0;
      const durationSec =
        w.status === "completed" && actualDur > 0 ? actualDur : plannedDur;

      const actualDist = w.actualDistanceM ?? 0;
      const plannedDist = w.plannedDistanceM ?? 0;
      const distanceM =
        w.status === "completed" && actualDist > 0 ? actualDist : plannedDist;

      const actualTss = w.tss ?? 0;
      const plannedTss = w.plannedTss ?? 0;
      const effectiveTss =
        w.status === "completed" && actualTss > 0
          ? actualTss
          : plannedTss || actualTss;

      return {
        date: w.date,
        sport: normalizeSportKey(w.sport),
        durationSec,
        distanceM,
        tss: effectiveTss,
      };
    });

    const weeklyVolumes = computeHistoricalWeeklyVolumes(
      normalizedHistory,
      today,
      12
    );

    const plansWithStats = allPlans.map((plan) => {
      const sessions = allDraftWorkouts.filter((pw) => pw.planId === plan.id);
      const totalPlannedTss = sessions.reduce(
        (acc, s) => acc + (s.estimatedTss || 0),
        0
      );
      const totalPlannedDurationSec = sessions.reduce(
        (acc, s) => acc + (s.plannedDurationSec || 0),
        0
      );

      return {
        ...plan,
        sessionCount: sessions.length,
        totalPlannedTss: Math.round(totalPlannedTss),
        totalPlannedDurationSec,
      };
    });

    return NextResponse.json({
      plans: plansWithStats,
      weeklyVolumes,
      settings,
    });
  } catch (error) {
    console.error("Erreur GET /api/plans:", error);
    return NextResponse.json(
      { error: "Impossible de charger les plans et volumes hebdomadaires" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const name = String(body.name || "").trim();
    const targetRaceName = String(body.targetRaceName || "").trim();
    const targetRaceDate = String(body.targetRaceDate || "").trim();
    const description = body.description ? String(body.description).trim() : null;

    if (!name || !targetRaceName || !targetRaceDate) {
      return NextResponse.json(
        { error: "Nom du plan, compétition cible et date sont obligatoires." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();

    const [created] = await db
      .insert(trainingPlans)
      .values({
        userId: auth.user.id,
        name,
        description,
        targetRaceName,
        targetRaceDate,
        status: "standby",
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    return NextResponse.json({ plan: created }, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/plans:", error);
    return NextResponse.json(
      { error: "Erreur création du plan" },
      { status: 500 }
    );
  }
}