import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { trainingPlans, planWorkouts, workouts } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { requireApiUser } from "@/lib/auth";
import { normalizeSportKey } from "@/lib/physiology/plannerEngine";
import type { SportType, WorkoutStep } from "@/lib/types";

interface IncomingBatchSession {
  scheduledDate: string;
  sport: SportType;
  title: string;
  description?: string;
  plannedDurationSec: number;
  plannedDistanceM: number;
  estimatedTss: number;
  structureJson?: string;
  blockId?: number | null;
}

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
    const sessions = (body.sessions || []) as IncomingBatchSession[];

    if (!Array.isArray(sessions) || sessions.length === 0) {
      return NextResponse.json(
        { error: "Aucune séance fournie." },
        { status: 400 }
      );
    }

    const [plan] = await db
      .select()
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)));

    if (!plan) {
      return NextResponse.json({ error: "Plan introuvable." }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    const insertedCount = db.transaction((tx) => {
      let count = 0;
      for (const s of sessions) {
        const sportKey = normalizeSportKey(s.sport);
        const parsedSteps = parseWorkoutSteps(s.structureJson);
        let linkedWorkoutId: number | null = null;

        if (plan.status === "validated") {
          const realInserted = tx
            .insert(workouts)
            .values({
              userId,
              date: s.scheduledDate,
              sport: sportKey,
              title: s.title,
              description: s.description || null,
              status: "planned",
              source: "manual",
              plannedDurationSec: s.plannedDurationSec,
              plannedDistanceM: s.plannedDistanceM || 0,
              plannedTss: s.estimatedTss,
              tss: null,
              structureJson: parsedSteps,
              sourcePlanId: planId,
              createdAt: nowIso,
            })
            .returning({ id: workouts.id })
            .get();

          linkedWorkoutId = realInserted.id;
        }

        tx.insert(planWorkouts)
          .values({
            planId,
            blockId: s.blockId ?? null,
            scheduledDate: s.scheduledDate,
            sport: sportKey,
            title: s.title,
            description: s.description || null,
            plannedDurationSec: s.plannedDurationSec,
            plannedDistanceM: s.plannedDistanceM || 0,
            estimatedTss: s.estimatedTss,
            structureJson: s.structureJson || null,
            linkedWorkoutId,
          })
          .run();

        count += 1;
      }

      tx.update(trainingPlans)
        .set({ updatedAt: nowIso })
        .where(eq(trainingPlans.id, planId))
        .run();

      return count;
    });

    return NextResponse.json({ insertedCount }, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/plans/[id]/workouts/batch:", error);
    return NextResponse.json(
      { error: "Erreur lors de l’ajout en lot." },
      { status: 500 }
    );
  }
}

export async function DELETE(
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
    const { searchParams } = new URL(req.url);
    const sessionId = Number(searchParams.get("sessionId"));

    if (!sessionId) {
      return NextResponse.json({ error: "sessionId requis" }, { status: 400 });
    }

    const [plan] = await db
      .select({ id: trainingPlans.id })
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
      .limit(1);
    if (!plan) {
      return NextResponse.json({ error: "Plan introuvable." }, { status: 404 });
    }

    db.transaction((tx) => {
      const target = tx
        .select()
        .from(planWorkouts)
        .where(eq(planWorkouts.id, sessionId))
        .get();

      if (target && target.planId === planId) {
        if (target.linkedWorkoutId) {
          tx.delete(workouts)
            .where(and(eq(workouts.id, target.linkedWorkoutId), eq(workouts.userId, userId)))
            .run();
        }
        tx.delete(planWorkouts).where(eq(planWorkouts.id, sessionId)).run();
      }
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Erreur DELETE /api/plans/[id]/workouts/batch:", error);
    return NextResponse.json(
      { error: "Erreur suppression séance" },
      { status: 500 }
    );
  }
}