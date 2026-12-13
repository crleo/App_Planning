import type {
  DailyNutritionData,
  DailyWellnessData,
  NutritionExtraMetActivity,
  NutritionIntakeEntry,
  NutritionSettingsData,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";
import {
  computeDej,
  type DejComputationResult,
  type OtherMetActivityInput,
  type PosturalProfile,
  type RunSessionInput,
  type TefMode,
} from "./dej-engine";
import {
  mapWorkoutsToDejInputs,
  type SyncedWorkoutSummaryItem,
} from "./workout-mapper";

export interface ResolvedDayNutrition {
  date: string;
  weightKg: number;
  weightSource: "checkin_day" | "checkin_recent" | "profile";
  weightSourceDate: string | null;
  /** Pas bruts saisis (ou cible par défaut si non saisis) */
  rawSteps: number;
  /** Pas nets effectivement utilisés pour le calcul NEAT (après déduction éventuelle des pas sportifs) */
  steps: number;
  isEstimatedSteps: boolean;
  deductSportSteps: boolean;
  estimatedSportSteps: number;
  deductedSportSteps: number;
  posturalProfile: PosturalProfile;
  targetDeltaKcal: number;
  tefModeOverride: "auto" | "fixed_point" | "actual_grams";
  effectiveTefMode: TefMode;
  hasLoggedIntake: boolean;
  intake: {
    proteinG: number;
    carbsMealG: number;
    carbsEffortG: number;
    fatG: number;
    directKcal: number;
  };
  intakeEntries: NutritionIntakeEntry[];
  extraActivities: NutritionExtraMetActivity[];
  syncedWorkouts: SyncedWorkoutSummaryItem[];
  notes: string | null;
  dej: DejComputationResult;
}

export interface MultiDayNutritionSummary {
  daysCount: number;
  loggedIntakeDaysCount: number;
  totalDejKcal: number;
  avgDejKcal: number;
  totalTargetKcal: number;
  avgTargetKcal: number;
  avgLoggedEiKcal: number;
  cumulativeBalanceLoggedKcal: number;
  avgLoggedBalanceKcal: number;
  avgLoggedProteinG: number;
  avgLoggedCarbsG: number;
  avgLoggedFatG: number;
  avgSteps: number;
  breakdownTotalsPerDayAvg: Record<string, number>;
}

/**
 * Estime le nombre de pas générés par les séances de course à pied et de marche/randonnée MET
 * pour éviter tout double-comptage lorsqu'on recopie le total brut de la montre/iPhone.
 */
export function estimateSportSteps(params: {
  runs: RunSessionInput[];
  otherActivities: OtherMetActivityInput[];
  heightCm: number;
}): {
  runSteps: number;
  walkMetSteps: number;
  totalSportSteps: number;
} {
  const heightM = Math.max(1.2, (params.heightCm || 175) / 100);
  const runStrideM = 0.65 * heightM; // ~1,16 m à 179 cm

  let runSteps = 0;
  for (const r of params.runs) {
    // Ne jamais déduire les pas d'une séance planifiée non encore courue !
    if (r.isPlanned) continue;
    const tH = Math.max(0, (Number(r.hours) || 0) + (Number(r.minutes) || 0) / 60);
    const tMin = tH * 60;
    if (tMin <= 0) continue;

    // Priorité à la cadence réelle issue du fichier FIT si disponible
    if (r.avgCadenceSpm && r.avgCadenceSpm >= 130 && r.avgCadenceSpm <= 220) {
      runSteps += Math.round(tMin * r.avgCadenceSpm);
      continue;
    }

    const paceMinPerKm =
      Math.max(0, Number(r.paceMin) || 0) + Math.max(0, Number(r.paceSec) || 0) / 60;
    const distKm =
      r.exactDistanceKm != null && r.exactDistanceKm > 0
        ? r.exactDistanceKm
        : paceMinPerKm > 0
        ? (60 / paceMinPerKm) * tH
        : 0;

    let est = tMin * 172;
    if (distKm > 0) {
      const fromDist = (distKm * 1000) / runStrideM;
      // Borne physiologique réaliste : 155 à 190 pas/min en course
      est = Math.min(tMin * 190, Math.max(tMin * 155, fromDist));
    }
    runSteps += Math.round(est);
  }

  let walkMetSteps = 0;
  for (const act of params.otherActivities) {
    if (act.isPlanned) continue;
    const isWalkOrHike =
      /marche|randonn[ée]e/i.test(act.category) ||
      /course [àa] pied/i.test(act.category);
    if (!isWalkOrHike) continue;

    const tMin = Math.max(0, (Number(act.hours) || 0) * 60 + (Number(act.minutes) || 0));
    if (tMin <= 0) continue;

    const spm = /course [àa] pied/i.test(act.category) ? 170 : 105;
    walkMetSteps += Math.round(tMin * spm);
  }

  return {
    runSteps,
    walkMetSteps,
    totalSportSteps: runSteps + walkMetSteps,
  };
}

/**
 * Résout le poids applicable pour une date YYYY-MM-DD :
 * 1) Poids du check-in de ce jour exact
 * 2) Dernier poids connu dans daily_wellness <= date
 * 3) Poids de référence user_settings.weightKg
 */
export function resolveWeightForDate(params: {
  date: string;
  wellnessHistory: DailyWellnessData[];
  fallbackWeightKg: number;
}): {
  weightKg: number;
  source: "checkin_day" | "checkin_recent" | "profile";
  sourceDate: string | null;
} {
  const { date, wellnessHistory, fallbackWeightKg } = params;
  let bestEntry: DailyWellnessData | null = null;

  for (const entry of wellnessHistory) {
    if (entry.weightKg == null || entry.weightKg <= 0) continue;
    if (entry.date === date) {
      return {
        weightKg: entry.weightKg,
        source: "checkin_day",
        sourceDate: entry.date,
      };
    }
    if (entry.date < date) {
      if (!bestEntry || entry.date > bestEntry.date) {
        bestEntry = entry;
      }
    }
  }

  if (bestEntry && bestEntry.weightKg) {
    return {
      weightKg: bestEntry.weightKg,
      source: "checkin_recent",
      sourceDate: bestEntry.date,
    };
  }

  return {
    weightKg: fallbackWeightKg > 0 ? fallbackWeightKg : 70,
    source: "profile",
    sourceDate: null,
  };
}

export function resolveDayNutrition(params: {
  date: string;
  todayStr: string;
  workoutsOnDate: WorkoutRecord[];
  userSettings: UserSettingsData;
  nutritionSettings: NutritionSettingsData;
  dailyEntry?: DailyNutritionData | null;
  wellnessHistory: DailyWellnessData[];
}): ResolvedDayNutrition {
  const {
    date,
    todayStr,
    workoutsOnDate,
    userSettings,
    nutritionSettings,
    dailyEntry,
    wellnessHistory,
  } = params;

  const weightInfo = resolveWeightForDate({
    date,
    wellnessHistory,
    fallbackWeightKg: userSettings.weightKg,
  });

  const isEstimatedSteps = dailyEntry?.steps == null;
  const rawSteps =
    dailyEntry?.steps != null
      ? Math.max(0, dailyEntry.steps)
      : Math.max(0, nutritionSettings.defaultDailySteps ?? 0);

  const posturalProfile: PosturalProfile =
    dailyEntry?.posturalProfileOverride ?? nutritionSettings.posturalProfile;

  const targetDeltaKcal =
    dailyEntry?.targetDeltaKcalOverride != null
      ? dailyEntry.targetDeltaKcalOverride
      : nutritionSettings.defaultTargetDeltaKcal;

  const proteinG = Math.max(0, Number(dailyEntry?.proteinG ?? 0));
  const carbsMealG = Math.max(0, Number(dailyEntry?.carbsMealG ?? 0));
  const carbsEffortG = Math.max(0, Number(dailyEntry?.carbsEffortG ?? 0));
  const fatG = Math.max(0, Number(dailyEntry?.fatG ?? 0));
  const directKcal = Math.max(0, Number(dailyEntry?.directKcal ?? 0));

  const hasLoggedIntake =
    (dailyEntry?.proteinG != null ||
      dailyEntry?.carbsMealG != null ||
      dailyEntry?.carbsEffortG != null ||
      dailyEntry?.fatG != null ||
      dailyEntry?.directKcal != null) &&
    proteinG + carbsMealG + carbsEffortG + fatG + directKcal > 0;

  const tefModeOverride = dailyEntry?.tefModeOverride ?? "auto";
  const effectiveTefMode: TefMode =
    tefModeOverride === "fixed_point"
      ? "fixed_point"
      : tefModeOverride === "actual_grams"
      ? "actual_grams"
      : hasLoggedIntake
      ? "actual_grams"
      : "fixed_point";

  const mapped = mapWorkoutsToDejInputs({
    workouts: workoutsOnDate,
    todayStr,
    settings: userSettings,
    overrides: dailyEntry?.workoutOverridesJson ?? null,
  });

  const extraActivities = dailyEntry?.extraActivitiesJson ?? [];
  const combinedOtherActivities = [
    ...mapped.otherActivities,
    ...extraActivities.map((ex) => ({
      id: ex.id,
      category: ex.category,
      activityLabel: ex.activityLabel,
      met: ex.met,
      hours: ex.hours,
      minutes: ex.minutes,
    })),
  ];

  // Déduction optionnelle des pas issus de la course à pied & marche MET
  const deductSportSteps =
    dailyEntry?.deductSportSteps != null
      ? Boolean(dailyEntry.deductSportSteps)
      : nutritionSettings.autoDeductSportSteps ?? true;

  const sportStepsInfo = estimateSportSteps({
    runs: mapped.runs,
    otherActivities: combinedOtherActivities,
    heightCm: nutritionSettings.heightCm,
  });

  // Ne déduire les pas sportifs que lorsque l'utilisateur a saisi ses pas réels (jamais sur defaultDailySteps)
  const deductedSportSteps =
    deductSportSteps && !isEstimatedSteps
      ? Math.min(rawSteps, sportStepsInfo.totalSportSteps)
      : 0;
  const netSteps = Math.max(0, rawSteps - deductedSportSteps);

  const dej = computeDej({
    periodMode: "day",
    referenceDate: date,
    posturalProfile,
    sex: nutritionSettings.sex,
    birthDate: nutritionSettings.birthDate,
    weightKg: weightInfo.weightKg,
    heightCm: nutritionSettings.heightCm,
    steps: netSteps,
    runs: mapped.runs,
    rides: mapped.rides,
    strengthSessions: mapped.strengthSessions,
    otherActivities: combinedOtherActivities,
    tefMode: effectiveTefMode,
    actualIntake: {
      proteinG,
      carbsMealG,
      carbsEffortG,
      fatG,
      directKcal,
    },
    targetDeltaKcal,
    constants: nutritionSettings.constantsJson ?? null,
  });

  return {
    date,
    weightKg: weightInfo.weightKg,
    weightSource: weightInfo.source,
    weightSourceDate: weightInfo.sourceDate,
    rawSteps,
    steps: netSteps,
    isEstimatedSteps,
    deductSportSteps,
    estimatedSportSteps: sportStepsInfo.totalSportSteps,
    deductedSportSteps,
    posturalProfile,
    targetDeltaKcal,
    tefModeOverride,
    effectiveTefMode,
    hasLoggedIntake,
    intake: {
      proteinG,
      carbsMealG,
      carbsEffortG,
      fatG,
      directKcal,
    },
    intakeEntries: dailyEntry?.intakeEntriesJson ?? [],
    extraActivities,
    syncedWorkouts: mapped.summaries,
    notes: dailyEntry?.notes ?? null,
    dej,
  };
}

export function summarizeMultiDayNutrition(
  days: ResolvedDayNutrition[]
): MultiDayNutritionSummary {
  const daysCount = days.length || 1;
  let totalDejKcal = 0;
  let totalTargetKcal = 0;
  let totalSteps = 0;

  let loggedIntakeDaysCount = 0;
  let sumLoggedEi = 0;
  let sumLoggedBalance = 0;
  let sumLoggedProt = 0;
  let sumLoggedCarbs = 0;
  let sumLoggedFat = 0;

  const breakdownSums: Record<string, number> = {};

  for (const d of days) {
    totalDejKcal += d.dej.dejKcal;
    totalTargetKcal += d.dej.recommendation.targetCalories;
    totalSteps += d.steps;

    for (const b of d.dej.breakdown) {
      breakdownSums[b.key] = (breakdownSums[b.key] ?? 0) + b.kcalPerDay;
    }

    if (d.hasLoggedIntake) {
      loggedIntakeDaysCount += 1;
      sumLoggedEi += d.dej.actualIntakeAudit.energyIntakeKcal;
      sumLoggedBalance += d.dej.actualIntakeAudit.energyBalanceKcal;
      sumLoggedProt += d.intake.proteinG;
      sumLoggedCarbs += d.intake.carbsMealG + d.intake.carbsEffortG;
      sumLoggedFat += d.intake.fatG;
    }
  }

  const loggedDiv = loggedIntakeDaysCount || 1;
  const breakdownTotalsPerDayAvg: Record<string, number> = {};
  for (const [k, val] of Object.entries(breakdownSums)) {
    breakdownTotalsPerDayAvg[k] = val / daysCount;
  }

  return {
    daysCount: days.length,
    loggedIntakeDaysCount,
    totalDejKcal,
    avgDejKcal: totalDejKcal / daysCount,
    totalTargetKcal,
    avgTargetKcal: totalTargetKcal / daysCount,
    avgLoggedEiKcal: loggedIntakeDaysCount > 0 ? sumLoggedEi / loggedDiv : 0,
    cumulativeBalanceLoggedKcal: sumLoggedBalance,
    avgLoggedBalanceKcal:
      loggedIntakeDaysCount > 0 ? sumLoggedBalance / loggedDiv : 0,
    avgLoggedProteinG:
      loggedIntakeDaysCount > 0 ? sumLoggedProt / loggedDiv : 0,
    avgLoggedCarbsG:
      loggedIntakeDaysCount > 0 ? sumLoggedCarbs / loggedDiv : 0,
    avgLoggedFatG: loggedIntakeDaysCount > 0 ? sumLoggedFat / loggedDiv : 0,
    avgSteps: Math.round(totalSteps / daysCount),
    breakdownTotalsPerDayAvg,
  };
}
