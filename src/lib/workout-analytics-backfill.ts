import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { workouts, workoutStreams } from "@/db/schema";
import {
  computeWorkoutPrecomputedAnalytics,
  WORKOUT_ANALYTICS_VERSION,
} from "@/lib/analytics";
import {
  computeThresholdsSignature,
  resolveSettingsAtDate,
} from "@/lib/zones";
import type {
  StreamPoint,
  ThresholdHistoryData,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";

/**
 * Hydrate et persiste paresseusement `workouts.analytics_json` pour les séances complétées
 * dont les métriques dérivées sont absentes ou obsolètes (changement de version ou de seuils).
 * Une fois persistées, le SSR ne lit plus jamais les blobs `workout_streams`.
 */
export async function ensureWorkoutsAnalyticsPrecomputed(
  workoutList: WorkoutRecord[],
  currentSettings: UserSettingsData,
  thresholdHistory?: ThresholdHistoryData[]
): Promise<WorkoutRecord[]> {
  const stale: Array<{ workout: WorkoutRecord; settingsAtDate: UserSettingsData }> = [];

  for (const w of workoutList) {
    if (w.status !== "completed") continue;
    const settingsAtDate = resolveSettingsAtDate(w.date, currentSettings, thresholdHistory);
    const expectedSig = computeThresholdsSignature(settingsAtDate);
    const existing = w.analyticsJson;
    if (
      !existing ||
      existing.version !== WORKOUT_ANALYTICS_VERSION ||
      existing.thresholdsSig !== expectedSig
    ) {
      stale.push({ workout: w, settingsAtDate });
    }
  }

  if (stale.length === 0) {
    return workoutList;
  }

  const staleIds = stale.map((s) => s.workout.id);
  const streamsById: Record<number, StreamPoint[]> = {};

  // Charger les streams par lots de 60 max uniquement pour les séances à (re)calculer
  for (let i = 0; i < staleIds.length; i += 60) {
    const chunk = staleIds.slice(i, i + 60);
    const rows = await db
      .select({
        workoutId: workoutStreams.workoutId,
        pointsJson: workoutStreams.pointsJson,
      })
      .from(workoutStreams)
      .where(inArray(workoutStreams.workoutId, chunk));

    for (const r of rows) {
      streamsById[r.workoutId] = r.pointsJson;
    }
  }

  const computedMap = new Map<number, NonNullable<WorkoutRecord["analyticsJson"]>>();
  for (const { workout, settingsAtDate } of stale) {
    const precomputed = computeWorkoutPrecomputedAnalytics(
      workout,
      streamsById[workout.id],
      settingsAtDate
    );
    computedMap.set(workout.id, precomputed);
  }

  // Persister en base SQLite dans une transaction atomique
  db.transaction((tx) => {
    for (const [workoutId, analyticsJson] of computedMap.entries()) {
      tx.update(workouts)
        .set({ analyticsJson })
        .where(eq(workouts.id, workoutId))
        .run();
    }
  });

  return workoutList.map((w) => {
    const updated = computedMap.get(w.id);
    return updated ? { ...w, analyticsJson: updated } : w;
  });
}
