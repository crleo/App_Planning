"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  nutritionSettings,
  thresholdHistory,
  userSettings,
  workouts,
  workoutStreams,
} from "@/db/schema";
import { requireCurrentUser } from "@/lib/auth";
import { estimatePlannedWorkoutLoad } from "@/lib/metrics";
import { addDaysISO, toISODateLocal } from "@/lib/date-utils";
import type {
  NutritionSettingsData,
  SportType,
  StrengthBlockItem,
  UserSettingsData,
  WorkoutStatus,
  WorkoutStep,
} from "@/lib/types";
import type { AthleteZonesConfig } from "@/lib/zones";

export async function getUserSettings(explicitUserId?: number): Promise<UserSettingsData> {
  ensureExtendedTables();
  const uid = explicitUserId ?? (await requireCurrentUser()).id;
  const rows = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.id, uid))
    .limit(1);
  if (rows.length > 0) {
    return rows[0];
  }
  const fallback: UserSettingsData = {
    id: uid,
    ftpWatts: 260,
    lthrBpm: 172,
    maxHrBpm: 192,
    restingHrBpm: 48,
    thresholdPaceSecPerKm: 255,
    swimCssSecPer100m: 105,
    weightKg: 70,
    recentRaceDistanceM: null,
    recentRaceTimeSec: null,
    zonesJson: null,
  };
  await db.insert(userSettings).values(fallback).onConflictDoNothing();
  return fallback;
}

export async function getNutritionSettings(explicitUserId?: number): Promise<NutritionSettingsData> {
  ensureExtendedTables();
  const uid = explicitUserId ?? (await requireCurrentUser()).id;
  const rows = await db
    .select()
    .from(nutritionSettings)
    .where(eq(nutritionSettings.id, uid))
    .limit(1);
  if (rows.length > 0) {
    return rows[0];
  }
  const fallback: NutritionSettingsData = {
    id: uid,
    sex: "homme",
    birthDate: "1990-01-01",
    heightCm: 175,
    posturalProfile: "sédentaire",
    defaultDailySteps: 0,
    autoDeductSportSteps: true,
    defaultTargetDeltaKcal: 0,
    constantsJson: null,
    updatedAt: new Date().toISOString(),
  };
  await db.insert(nutritionSettings).values(fallback).onConflictDoNothing();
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
  recentRaceDistanceM?: number | null;
  recentRaceTimeSec?: number | null;
  zonesJson?: AthleteZonesConfig | null;
  notes?: string | null;
}): Promise<{ success: boolean }> {
  ensureExtendedTables();
  const user = await requireCurrentUser();
  const prev = await getUserSettings(user.id);

  const next = {
    ftpWatts: Math.max(50, Math.round(input.ftpWatts)),
    lthrBpm: Math.max(100, Math.round(input.lthrBpm)),
    maxHrBpm: Math.max(120, Math.round(input.maxHrBpm)),
    restingHrBpm: Math.max(30, Math.round(input.restingHrBpm)),
    thresholdPaceSecPerKm: Math.max(120, Math.round(input.thresholdPaceSecPerKm)),
    swimCssSecPer100m: Math.max(50, Math.round(input.swimCssSecPer100m)),
    weightKg: Math.max(35, Number(input.weightKg)),
  };

  const racePatch =
    input.recentRaceDistanceM !== undefined || input.recentRaceTimeSec !== undefined
      ? {
          recentRaceDistanceM:
            input.recentRaceDistanceM && input.recentRaceDistanceM >= 800
              ? Math.round(input.recentRaceDistanceM)
              : null,
          recentRaceTimeSec:
            input.recentRaceTimeSec && input.recentRaceTimeSec >= 110
              ? Math.round(input.recentRaceTimeSec)
              : null,
        }
      : {};

  await db
    .update(userSettings)
    .set({
      ...next,
      ...racePatch,
      ...(input.zonesJson !== undefined ? { zonesJson: input.zonesJson } : {}),
    })
    .where(eq(userSettings.id, user.id));

  const changed =
    prev.ftpWatts !== next.ftpWatts ||
    prev.lthrBpm !== next.lthrBpm ||
    prev.maxHrBpm !== next.maxHrBpm ||
    prev.restingHrBpm !== next.restingHrBpm ||
    prev.thresholdPaceSecPerKm !== next.thresholdPaceSecPerKm ||
    prev.swimCssSecPer100m !== next.swimCssSecPer100m ||
    Math.abs(prev.weightKg - next.weightKg) > 0.05;

  if (changed) {
    await db.insert(thresholdHistory).values({
      userId: user.id,
      recordedAt: toISODateLocal(new Date()),
      ...next,
      source: "manual",
      notes: input.notes && input.notes.trim() ? input.notes.trim() : null,
    });
  }

  revalidatePath("/");
  return { success: true };
}

function resolvePlannedMetrics(
  sport: SportType,
  manualDurationMin: number | null,
  manualTss: number | null,
  structureJson: WorkoutStep[] | null,
  settings: UserSettingsData
): {
  plannedDurationSec: number | null;
  plannedDistanceM: number | null;
  plannedTss: number | null;
} {
  let plannedDurationSec: number | null =
    manualDurationMin && manualDurationMin > 0
      ? Math.round(manualDurationMin * 60)
      : null;
  let plannedDistanceM: number | null = null;
  let plannedTss: number | null =
    manualTss && manualTss > 0 ? Math.round(manualTss * 10) / 10 : null;

  if (structureJson && structureJson.length > 0) {
    const est = estimatePlannedWorkoutLoad(sport, structureJson, settings);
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

  return { plannedDurationSec, plannedDistanceM, plannedTss };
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
  const user = await requireCurrentUser();
  const settings = await getUserSettings(user.id);
  const { plannedDurationSec, plannedDistanceM, plannedTss } = resolvePlannedMetrics(
    input.sport,
    input.manualDurationMin,
    input.manualTss,
    input.structureJson,
    settings
  );

  const inserted = await db
    .insert(workouts)
    .values({
      userId: user.id,
      title: input.title.trim() || "Séance planifiée",
      sport: input.sport,
      date: input.date,
      status: "planned",
      source: "manual",
      fileHash: null,
      description:
        input.description && input.description.trim()
          ? input.description.trim()
          : null,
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
      structureJson:
        input.structureJson && input.structureJson.length > 0
          ? input.structureJson
          : null,
      strengthJson:
        input.strengthJson && input.strengthJson.length > 0
          ? input.strengthJson
          : null,
      createdAt: new Date().toISOString(),
    })
    .returning({ id: workouts.id });

  revalidatePath("/");
  return { success: true, id: inserted[0].id };
}

export async function updateWorkoutAction(input: {
  id: number;
  title: string;
  sport: SportType;
  date: string;
  description: string | null;
  manualDurationMin: number | null;
  manualTss: number | null;
  structureJson: WorkoutStep[] | null;
  strengthJson: StrengthBlockItem[] | null;
}): Promise<{ success: boolean }> {
  const user = await requireCurrentUser();
  const [existing] = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, input.id), eq(workouts.userId, user.id)))
    .limit(1);

  if (!existing) {
    throw new Error("Séance introuvable.");
  }

  const settings = await getUserSettings(user.id);
  const cleanStructure =
    input.structureJson && input.structureJson.length > 0
      ? input.structureJson
      : null;
  const cleanStrength =
    input.strengthJson && input.strengthJson.length > 0
      ? input.strengthJson
      : null;

  const { plannedDurationSec, plannedDistanceM, plannedTss } =
    resolvePlannedMetrics(
      input.sport,
      input.manualDurationMin,
      input.manualTss,
      cleanStructure,
      settings
    );

  // Si la séance était réalisée manuellement (sans fichier importé), on garde actual* synchronisé si modifié
  const isManualCompleted =
    existing.status === "completed" && existing.source === "manual";

  await db
    .update(workouts)
    .set({
      title: input.title.trim() || existing.title,
      sport: input.sport,
      date: input.date,
      description:
        input.description && input.description.trim()
          ? input.description.trim()
          : null,
      plannedDurationSec: plannedDurationSec ?? existing.plannedDurationSec,
      plannedDistanceM: plannedDistanceM ?? existing.plannedDistanceM,
      plannedTss: plannedTss ?? existing.plannedTss,
      actualDurationSec: isManualCompleted
        ? plannedDurationSec ?? existing.actualDurationSec
        : existing.actualDurationSec,
      actualDistanceM: isManualCompleted
        ? plannedDistanceM ?? existing.actualDistanceM
        : existing.actualDistanceM,
      tss: isManualCompleted
        ? plannedTss ?? existing.tss
        : existing.tss,
      structureJson: cleanStructure,
      strengthJson: cleanStrength,
      analyticsJson: null,
    })
    .where(and(eq(workouts.id, input.id), eq(workouts.userId, user.id)));

  revalidatePath("/");
  return { success: true };
}

export async function updateWorkoutFeedbackAction(input: {
  id: number;
  rpe: number | null;
  feelingNotes: string | null;
  status: WorkoutStatus;
  date: string;
  avgHr?: number | null;
  maxHr?: number | null;
}): Promise<{ success: boolean }> {
  const user = await requireCurrentUser();
  const [existing] = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, input.id), eq(workouts.userId, user.id)))
    .limit(1);

  if (!existing) {
    throw new Error("Séance introuvable.");
  }

  let nextActualDurationSec = existing.actualDurationSec;
  let nextActualDistanceM = existing.actualDistanceM;
  let nextTss = existing.tss;

  if (input.status === "completed") {
    if (!nextActualDurationSec && existing.plannedDurationSec) {
      nextActualDurationSec = existing.plannedDurationSec;
    }
    if (!nextActualDistanceM && existing.plannedDistanceM) {
      nextActualDistanceM = existing.plannedDistanceM;
    }
    if (!nextTss) {
      if (existing.plannedTss && existing.plannedTss > 0) {
        nextTss = existing.plannedTss;
      } else if (nextActualDurationSec && nextActualDurationSec > 0) {
        const ratePerHour =
          existing.sport === "mobility"
            ? 20
            : existing.sport === "strength"
            ? 42
            : 48;
        nextTss = Math.round(((nextActualDurationSec / 3600) * ratePerHour) * 10) / 10;
      }
    }
  }

  const nextAvgHr =
    input.avgHr !== undefined
      ? input.avgHr && input.avgHr >= 40 && input.avgHr <= 230
        ? Math.round(input.avgHr)
        : null
      : existing.avgHr;
  const nextMaxHr =
    input.maxHr !== undefined
      ? input.maxHr && input.maxHr >= 50 && input.maxHr <= 235
        ? Math.round(input.maxHr)
        : null
      : existing.maxHr;

  await db
    .update(workouts)
    .set({
      rpe:
        input.rpe !== null
          ? Math.min(10, Math.max(1, Math.round(input.rpe)))
          : null,
      feelingNotes:
        input.feelingNotes && input.feelingNotes.trim().length > 0
          ? input.feelingNotes.trim()
          : null,
      status: input.status,
      date: input.date,
      actualDurationSec: nextActualDurationSec,
      actualDistanceM: nextActualDistanceM,
      tss: nextTss,
      avgHr: nextAvgHr,
      maxHr: nextMaxHr,
      analyticsJson: null,
    })
    .where(and(eq(workouts.id, input.id), eq(workouts.userId, user.id)));

  revalidatePath("/");
  return { success: true };
}

export async function duplicateWorkoutAction(input: {
  id: number;
  targetDate?: string;
}): Promise<{ success: boolean; id: number }> {
  const user = await requireCurrentUser();
  const [src] = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, input.id), eq(workouts.userId, user.id)))
    .limit(1);

  if (!src) {
    throw new Error("Séance introuvable.");
  }

  const targetDate = input.targetDate || addDaysISO(src.date, 1);
  const durationSec = src.plannedDurationSec ?? src.actualDurationSec ?? null;
  const distanceM = src.plannedDistanceM ?? src.actualDistanceM ?? null;
  const tss = src.plannedTss ?? src.tss ?? null;

  const [inserted] = await db
    .insert(workouts)
    .values({
      userId: user.id,
      title: src.title,
      sport: src.sport,
      date: targetDate,
      status: "planned",
      source: "manual",
      fileHash: null,
      description: src.description ?? null,
      plannedDurationSec: durationSec,
      plannedDistanceM: distanceM,
      plannedTss: tss,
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
      structureJson: src.structureJson ?? null,
      strengthJson: src.strengthJson ?? null,
      sourcePlanId: null,
      createdAt: new Date().toISOString(),
    })
    .returning({ id: workouts.id });

  revalidatePath("/");
  return { success: true, id: inserted.id };
}

export async function shiftWorkoutDateAction(
  id: number,
  deltaDays: number
): Promise<{ success: boolean; newDate: string }> {
  const user = await requireCurrentUser();
  const [src] = await db
    .select({ id: workouts.id, date: workouts.date })
    .from(workouts)
    .where(and(eq(workouts.id, id), eq(workouts.userId, user.id)))
    .limit(1);

  if (!src) {
    throw new Error("Séance introuvable.");
  }

  const newDate = addDaysISO(src.date, deltaDays);
  await db
    .update(workouts)
    .set({ date: newDate })
    .where(and(eq(workouts.id, id), eq(workouts.userId, user.id)));
  revalidatePath("/");
  return { success: true, newDate };
}

/**
 * Fusionne une séance planifiée et une séance réalisée (importée) :
 * conserve tout le planifié (durée/distance/TSS/blocs/exercices/consignes) + toutes les données réalisées & streams.
 */
export async function mergePlannedWithCompletedAction(input: {
  plannedId: number;
  completedId: number;
}): Promise<{ success: boolean; mergedWorkoutId: number }> {
  if (input.plannedId === input.completedId) {
    throw new Error("Impossible de fusionner une séance avec elle-même.");
  }

  const user = await requireCurrentUser();
  const [planned] = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, input.plannedId), eq(workouts.userId, user.id)))
    .limit(1);
  const [completed] = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, input.completedId), eq(workouts.userId, user.id)))
    .limit(1);

  if (!planned || !completed) {
    throw new Error("Séance planifiée ou réalisée introuvable.");
  }

  const genericTitle = /^Sortie\s|^Séance\s|^Activité\s/i.test(completed.title);
  const mergedTitle = genericTitle ? planned.title : completed.title;
  const mergedNotes = [planned.feelingNotes, completed.feelingNotes]
    .filter(Boolean)
    .join("\n") || null;

  db.transaction((tx) => {
    tx.update(workouts)
      .set({
        title: mergedTitle,
        description: planned.description ?? completed.description ?? null,
        plannedDurationSec: planned.plannedDurationSec ?? completed.plannedDurationSec ?? null,
        plannedDistanceM: planned.plannedDistanceM ?? completed.plannedDistanceM ?? null,
        plannedTss: planned.plannedTss ?? completed.plannedTss ?? null,
        structureJson: planned.structureJson ?? completed.structureJson ?? null,
        strengthJson: planned.strengthJson ?? completed.strengthJson ?? null,
        sourcePlanId: planned.sourcePlanId ?? completed.sourcePlanId ?? null,
        rpe: completed.rpe ?? planned.rpe ?? null,
        feelingNotes: mergedNotes,
      })
      .where(and(eq(workouts.id, completed.id), eq(workouts.userId, user.id)))
      .run();

    tx.update(workoutStreams)
      .set({ workoutId: completed.id })
      .where(eq(workoutStreams.workoutId, planned.id))
      .run();

    tx.delete(workouts)
      .where(and(eq(workouts.id, planned.id), eq(workouts.userId, user.id)))
      .run();
  });

  revalidatePath("/");
  return { success: true, mergedWorkoutId: completed.id };
}

export async function duplicateWeekAction(input: {
  sourceMonday: string;
  targetMonday: string;
}): Promise<{ success: boolean; copiedCount: number }> {
  const user = await requireCurrentUser();
  const sourceSunday = addDaysISO(input.sourceMonday, 6);
  const sourceWorkouts = await db
    .select()
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, user.id),
        gte(workouts.date, input.sourceMonday),
        lte(workouts.date, sourceSunday)
      )
    );

  if (sourceWorkouts.length === 0) {
    return { success: true, copiedCount: 0 };
  }

  const nowIso = new Date().toISOString();
  const baseMs = Date.parse(`${input.sourceMonday}T00:00:00Z`);

  db.transaction((tx) => {
    for (const w of sourceWorkouts) {
      const wMs = Date.parse(`${w.date}T00:00:00Z`);
      const dayOffset = Math.round((wMs - baseMs) / 86_400_000);
      const targetDate = addDaysISO(input.targetMonday, dayOffset);

      tx.insert(workouts)
        .values({
          userId: user.id,
          title: w.title,
          sport: w.sport,
          date: targetDate,
          status: "planned",
          source: "manual",
          fileHash: null,
          description: w.description ?? null,
          plannedDurationSec: w.plannedDurationSec ?? w.actualDurationSec ?? null,
          plannedDistanceM: w.plannedDistanceM ?? w.actualDistanceM ?? null,
          plannedTss: w.plannedTss ?? w.tss ?? null,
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
          structureJson: w.structureJson ?? null,
          strengthJson: w.strengthJson ?? null,
          sourcePlanId: null,
          createdAt: nowIso,
        })
        .run();
    }
  });

  revalidatePath("/");
  return { success: true, copiedCount: sourceWorkouts.length };
}

export async function deleteWorkoutAction(id: number): Promise<{ success: boolean }> {
  const user = await requireCurrentUser();
  await db
    .delete(workouts)
    .where(and(eq(workouts.id, id), eq(workouts.userId, user.id)));
  revalidatePath("/");
  return { success: true };
}
