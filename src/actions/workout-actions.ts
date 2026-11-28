"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSettings, workouts } from "@/db/schema";
import { estimatePlannedWorkoutLoad } from "@/lib/metrics";
import type {
  SportType,
  StrengthBlockItem,
  UserSettingsData,
  WorkoutStatus,
  WorkoutStep,
} from "@/lib/types";

export async function getUserSettings(): Promise<UserSettingsData> {
  const rows = await db.select().from(userSettings).where(eq(userSettings.id, 1)).limit(1);
  if (rows.length > 0) {
    return rows[0];
  }
  const fallback: UserSettingsData = {
    id: 1,
    ftpWatts: 260,
    lthrBpm: 172,
    maxHrBpm: 192,
    restingHrBpm: 48,
    thresholdPaceSecPerKm: 255,
    swimCssSecPer100m: 105,
    weightKg: 70,
  };
  await db.insert(userSettings).values(fallback).onConflictDoNothing();
  return fallback;
}

export async function updateUserSettingsAction(input: {
  ftpWatts: number;
  lthrBpm: number;
  maxHrBpm: number;
  restingHrBpm: number;
  thresholdPaceSecPerKm: number;
  swimCssSecPer100m: number;
  weightKg: number;
}): Promise<{ success: boolean }> {
  await db
    .update(userSettings)
    .set({
      ftpWatts: Math.max(50, Math.round(input.ftpWatts)),
      lthrBpm: Math.max(100, Math.round(input.lthrBpm)),
      maxHrBpm: Math.max(120, Math.round(input.maxHrBpm)),
      restingHrBpm: Math.max(30, Math.round(input.restingHrBpm)),
      thresholdPaceSecPerKm: Math.max(120, Math.round(input.thresholdPaceSecPerKm)),
      swimCssSecPer100m: Math.max(50, Math.round(input.swimCssSecPer100m)),
      weightKg: Math.max(35, Number(input.weightKg)),
    })
    .where(eq(userSettings.id, 1));

  revalidatePath("/");
  return { success: true };
}

export async function createPlannedWorkoutAction(input: {
  title: string;
  sport: SportType;
  date: string;
  description: string | null;
  manualDurationMin: number | null;
  manualTss: number | null;
  structureJson: WorkoutStep[] | null;
  strengthJson: StrengthBlockItem[] | null;
}): Promise<{ success: boolean; id: number }> {
  const settings = await getUserSettings();

  let plannedDurationSec: number | null =
    input.manualDurationMin && input.manualDurationMin > 0
      ? Math.round(input.manualDurationMin * 60)
      : null;
  let plannedDistanceM: number | null = null;
  let plannedTss: number | null =
    input.manualTss && input.manualTss > 0 ? Math.round(input.manualTss * 10) / 10 : null;

  if (input.structureJson && input.structureJson.length > 0) {
    const est = estimatePlannedWorkoutLoad(input.sport, input.structureJson, settings);
    if (!plannedDurationSec && est.estimatedDurationSec > 0) {
      plannedDurationSec = est.estimatedDurationSec;
    }
    if (est.estimatedDistanceM > 0) {
      plannedDistanceM = est.estimatedDistanceM;
    }
    if (!plannedTss && est.estimatedTss > 0) {
      plannedTss = est.estimatedTss;
    }
  }

  // Règle impérative Drizzle : jamais undefined, toujours null explicite
  const inserted = await db
    .insert(workouts)
    .values({
      title: input.title.trim() || "Séance planifiée",
      sport: input.sport,
      date: input.date,
      status: "planned",
      source: "manual",
      fileHash: null,
      description: input.description && input.description.trim() ? input.description.trim() : null,
      plannedDurationSec: plannedDurationSec ?? null,
      plannedDistanceM: plannedDistanceM ?? null,
      plannedTss: plannedTss ?? null,
      actualDurationSec: null,
      actualDistanceM: null,
      elevationGainM: null,
      avgHr: null,
      maxHr: null,
      avgPower: null,
      normalizedPower: null,
      avgPaceSecPerKm: null,
      tss: null,
      intensityFactor: null,
      rpe: null,
      feelingNotes: null,
      structureJson: input.structureJson && input.structureJson.length > 0 ? input.structureJson : null,
      strengthJson: input.strengthJson && input.strengthJson.length > 0 ? input.strengthJson : null,
      createdAt: new Date().toISOString(),
    })
    .returning({ id: workouts.id });

  revalidatePath("/");
  return { success: true, id: inserted[0].id };
}

export async function updateWorkoutFeedbackAction(input: {
  id: number;
  rpe: number | null;
  feelingNotes: string | null;
  status: WorkoutStatus;
  date: string;
}): Promise<{ success: boolean }> {
  await db
    .update(workouts)
    .set({
      rpe: input.rpe !== null ? Math.min(10, Math.max(1, Math.round(input.rpe))) : null,
      feelingNotes:
        input.feelingNotes && input.feelingNotes.trim().length > 0
          ? input.feelingNotes.trim()
          : null,
      status: input.status,
      date: input.date,
    })
    .where(eq(workouts.id, input.id));

  revalidatePath("/");
  return { success: true };
}

export async function deleteWorkoutAction(id: number): Promise<{ success: boolean }> {
  await db.delete(workouts).where(eq(workouts.id, id));
  revalidatePath("/");
  return { success: true };
}