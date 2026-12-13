import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { trainingPlans, planWorkouts, workouts } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { requireApiUser } from "@/lib/auth";
import { normalizeSportKey } from "@/lib/physiology/plannerEngine";
import type { WorkoutStep } from "@/lib/types";

function parseWorkoutSteps(raw?: string | null): WorkoutStep[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0 && "durationType" in parsed[0]) {
      return parsed as WorkoutStep[];
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const resolvedParams = await Promise.resolve(context.params);
    const planId = Number(resolvedParams.id);
    const body = await req.json();
    const action = body.action as "validate" | "standby";

    const [plan] = await db
      .select()
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)));

    if (!plan) {
      return NextResponse.json({ error: "Plan introuvable" }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    if (action === "validate" && plan.status !== "validated") {
      const draftSessions = await db
        .select()
        .from(planWorkouts)
        .where(eq(planWorkouts.planId, planId));

      db.transaction((tx) => {
        for (const s of draftSessions) {
          const parsedSteps = parseWorkoutSteps(s.structureJson);

          const inserted = tx
            .insert(workouts)
            .values({
              userId,
              date: s.scheduledDate,
              sport: normalizeSportKey(s.sport),
              title: s.title,
              description: s.description,
              status: "planned",
              source: "manual",
              plannedDurationSec: s.plannedDurationSec,
              plannedDistanceM: s.plannedDistanceM,
              plannedTss: s.estimatedTss,
              tss: null,
              structureJson: parsedSteps,
              sourcePlanId: planId,
              createdAt: nowIso,
            })
            .returning({ id: workouts.id })
            .get();

          tx.update(planWorkouts)
            .set({ linkedWorkoutId: inserted.id })
            .where(eq(planWorkouts.id, s.id))
            .run();
        }

        tx.update(trainingPlans)
          .set({
            status: "validated",
            validatedAt: nowIso,
            updatedAt: nowIso,
          })
          .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
          .run();
      });

      return NextResponse.json({
        status: "validated",
        injectedCount: draftSessions.length,
      });
    }

    if (action === "standby" && plan.status === "validated") {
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

        tx.update(planWorkouts)
          .set({ linkedWorkoutId: null })
          .where(eq(planWorkouts.planId, planId))
          .run();

        tx.update(trainingPlans)
          .set({
            status: "standby",
            validatedAt: null,
            updatedAt: nowIso,
          })
          .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
          .run();
      });

      return NextResponse.json({ status: "standby" });
    }

    return NextResponse.json({ status: plan.status });
  } catch (error) {
    console.error("Erreur POST /api/plans/[id]/status:", error);
    return NextResponse.json(
      { error: "Erreur changement de statut" },
      { status: 500 }
    );
  }
}