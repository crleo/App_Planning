import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { trainingPlans, planBlocks, planWorkouts, workouts } from "@/db/schema";
import { and, asc, eq, gte } from "drizzle-orm";
import { requireApiUser } from "@/lib/auth";
import {
  addDaysISO,
  getTodayISO,
  simulatePlanTrajectory,
  DailyLoadInput,
  normalizeSportKey,
} from "@/lib/physiology/plannerEngine";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const resolvedParams = await Promise.resolve(context.params);
    const planId = Number(resolvedParams.id);

    const [plan] = await db
      .select()
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)));

    if (!plan) {
      return NextResponse.json({ error: "Plan introuvable" }, { status: 404 });
    }

    const [sessions, blocks] = await Promise.all([
      db
        .select()
        .from(planWorkouts)
        .where(eq(planWorkouts.planId, planId))
        .orderBy(asc(planWorkouts.scheduledDate)),
      db
        .select()
        .from(planBlocks)
        .where(eq(planBlocks.planId, planId))
        .orderBy(asc(planBlocks.startDate), asc(planBlocks.sortOrder)),
    ]);

    const today = getTodayISO();
    const historyStart = addDaysISO(today, -90);

    const activeWorkouts = await db
      .select()
      .from(workouts)
      .where(and(eq(workouts.userId, userId), gte(workouts.date, historyStart)));

    const realInputs: DailyLoadInput[] = activeWorkouts.map((w) => {
      const actualDur = w.actualDurationSec ?? 0;
      const plannedDur = w.plannedDurationSec ?? 0;
      const actualDist = w.actualDistanceM ?? 0;
      const plannedDist = w.plannedDistanceM ?? 0;
      const actualTss = w.tss ?? 0;
      const plannedTss = w.plannedTss ?? 0;

      return {
        date: w.date,
        sport: normalizeSportKey(w.sport),
        durationSec:
          w.status === "completed" && actualDur > 0 ? actualDur : plannedDur,
        distanceM:
          w.status === "completed" && actualDist > 0 ? actualDist : plannedDist,
        tss:
          w.status === "completed" && actualTss > 0
            ? actualTss
            : plannedTss || actualTss,
        isSimulated: false,
      };
    });

    const standbyInputs: DailyLoadInput[] =
      plan.status === "standby"
        ? sessions.map((s) => ({
            date: s.scheduledDate,
            sport: normalizeSportKey(s.sport),
            durationSec: s.plannedDurationSec,
            distanceM: s.plannedDistanceM,
            tss: s.estimatedTss,
            isSimulated: true,
          }))
        : [];

    const trajectory = simulatePlanTrajectory({
      historyStartDate: historyStart,
      todayDate: today,
      targetRaceDate: plan.targetRaceDate,
      realWorkouts: realInputs,
      standbyPlanWorkouts: standbyInputs,
    });

    return NextResponse.json({
      plan,
      blocks,
      sessions,
      trajectory,
      today,
    });
  } catch (error) {
    console.error("Erreur GET /api/plans/[id]:", error);
    return NextResponse.json(
      { error: "Erreur chargement projection" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const resolvedParams = await Promise.resolve(context.params);
    const planId = Number(resolvedParams.id);

    const [plan] = await db
      .select({ id: trainingPlans.id })
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
      .limit(1);
    if (!plan) {
      return NextResponse.json({ error: "Plan introuvable" }, { status: 404 });
    }

    db.transaction((tx) => {
      tx.delete(workouts)
        .where(
          and(
            eq(workouts.userId, userId),
            eq(workouts.sourcePlanId, planId),
            eq(workouts.status, "planned")
          )
        )
        .run();

      tx.delete(trainingPlans)
        .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
        .run();
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Erreur DELETE /api/plans/[id]:", error);
    return NextResponse.json(
      { error: "Erreur suppression plan" },
      { status: 500 }
    );
  }
}