import type {
  NutritionSettingsData,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";
import { computeDej } from "./dej-engine";
import { mapWorkoutsToDejInputs } from "./workout-mapper";

export type EffortIntensityTier = "easy" | "moderate" | "hard";

export interface WorkoutFuelingRecommendation {
  workoutId: number;
  title: string;
  sport: WorkoutRecord["sport"];
  durationMin: number;
  intensityTier: EffortIntensityTier;
  netSportKcal: number;
  preCarbsG: number;
  intraCarbsPerHourG: number;
  intraTotalCarbsG: number;
  hydrationMlPerHour: number;
  postCarbsG: number;
  postProteinG: number;
  equivalentsLabel: string;
  protocolSummary: string;
}

export interface DailyPeriWorkoutPlan {
  totalNetSportKcal: number;
  totalTargetEffortCarbsG: number;
  maxPostProteinG: number;
  maxPostCarbsG: number;
  sessions: WorkoutFuelingRecommendation[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function inferIntensityTier(workout: WorkoutRecord): EffortIntensityTier {
  const durH = Math.max(
    0.1,
    ((workout.status === "completed"
      ? workout.actualDurationSec || workout.plannedDurationSec
      : workout.plannedDurationSec) || 0) / 3600
  );
  const tss = (workout.status === "completed" ? workout.tss : workout.plannedTss) ?? 0;
  const tssPerHour = tss > 0 ? tss / durH : 0;

  if (
    (workout.intensityFactor != null && workout.intensityFactor >= 0.88) ||
    (workout.rpe != null && workout.rpe >= 7) ||
    tssPerHour >= 75
  ) {
    return "hard";
  }

  if (
    (workout.intensityFactor != null && workout.intensityFactor >= 0.76) ||
    (workout.rpe != null && workout.rpe >= 5) ||
    tssPerHour >= 55
  ) {
    return "moderate";
  }

  // Vérifier la répartition Z2+Z3 si précalculée
  const z = workout.analyticsJson?.zoneSec;
  if (z && z[0] + z[1] + z[2] > 300) {
    const tot = z[0] + z[1] + z[2];
    const highShare = (z[1] + z[2]) / tot;
    if (z[2] / tot >= 0.15 || highShare >= 0.45) return "hard";
    if (highShare >= 0.22) return "moderate";
  }

  return "easy";
}

function estimateSingleWorkoutNetKcal(
  workout: WorkoutRecord,
  userSettings: UserSettingsData,
  nutritionSettings?: NutritionSettingsData | null
): number {
  const mapped = mapWorkoutsToDejInputs({
    workouts: [workout],
    todayStr: workout.date,
    settings: userSettings,
    overrides: { [String(workout.id)]: { excluded: false } },
  });

  const dej = computeDej({
    sex: nutritionSettings?.sex ?? "homme",
    birthDate: nutritionSettings?.birthDate ?? "1990-01-01",
    referenceDate: workout.date,
    weightKg: userSettings.weightKg || 70,
    heightCm: nutritionSettings?.heightCm ?? 175,
    posturalProfile: "sédentaire",
    steps: 0,
    runs: mapped.runs,
    rides: mapped.rides,
    strengthSessions: mapped.strengthSessions,
    otherActivities: mapped.otherActivities,
    tefMode: "fixed_point",
    targetDeltaKcal: 0,
    constants: nutritionSettings?.constantsJson ?? undefined,
  });

  return Math.round(
    dej.runDailyKcal +
      dej.bikeDailyKcal +
      dej.strengthDailyKcal +
      dej.otherMetDailyKcal
  );
}

/**
 * Calcule les besoins nutritionnels péri-entraînement (avant / pendant / après)
 * et le coût calorique net d'une séance selon sa durée, sa discipline et son intensité.
 */
export function computeWorkoutFuelingRecommendation(
  workout: WorkoutRecord,
  userSettings: UserSettingsData,
  nutritionSettings?: NutritionSettingsData | null
): WorkoutFuelingRecommendation {
  const weightKg = Math.max(40, userSettings.weightKg || 70);
  const durSec =
    workout.status === "completed"
      ? workout.actualDurationSec || workout.plannedDurationSec || 0
      : workout.plannedDurationSec || 0;
  const durationMin = Math.round(durSec / 60);
  const durH = durSec / 3600;
  const intensityTier = inferIntensityTier(workout);
  const netSportKcal = estimateSingleWorkoutNetKcal(
    workout,
    userSettings,
    nutritionSettings
  );

  const isEndurance =
    workout.sport === "run" ||
    workout.sport === "bike" ||
    workout.sport === "swim";

  let intraCarbsPerHourG = 0;
  let hydrationMlPerHour = 500;

  if (isEndurance) {
    if (durationMin < 55) {
      intraCarbsPerHourG = intensityTier === "hard" && durationMin >= 40 ? 20 : 0;
      hydrationMlPerHour = 450;
    } else if (durationMin < 90) {
      intraCarbsPerHourG =
        intensityTier === "hard" ? 45 : intensityTier === "moderate" ? 35 : 25;
      hydrationMlPerHour = 550;
    } else if (durationMin < 150) {
      intraCarbsPerHourG =
        intensityTier === "hard" ? 70 : intensityTier === "moderate" ? 60 : 45;
      hydrationMlPerHour = 650;
    } else {
      intraCarbsPerHourG =
        intensityTier === "hard" ? 85 : intensityTier === "moderate" ? 75 : 60;
      hydrationMlPerHour = 750;
    }
  } else if (workout.sport === "strength" && durationMin >= 75) {
    intraCarbsPerHourG = 20;
    hydrationMlPerHour = 500;
  }

  const rawIntraTotal = intraCarbsPerHourG * durH;
  const intraTotalCarbsG =
    intraCarbsPerHourG > 0 ? Math.max(15, Math.round(rawIntraTotal / 5) * 5) : 0;

  // Pré-séance (2–3h avant)
  const preFactor =
    durationMin >= 120
      ? 2.0
      : durationMin >= 75 || intensityTier === "hard"
      ? 1.3
      : 0.8;
  const preCarbsG =
    durationMin >= 35 ? Math.round((weightKg * preFactor) / 5) * 5 : 0;

  // Fenêtre de récupération post-séance (30–60 min)
  const postProteinG = Math.round(clamp(weightKg * 0.3, 20, 40));
  const postCarbFactor =
    !isEndurance
      ? workout.sport === "strength"
        ? 0.6
        : 0.3
      : durationMin >= 120 || (durationMin >= 75 && intensityTier === "hard")
      ? 1.1
      : durationMin >= 60
      ? 0.8
      : 0.5;
  const postCarbsG =
    durationMin >= 30 ? Math.round(clamp(weightKg * postCarbFactor, 25, 110) / 5) * 5 : 0;

  // Équivalent terrain lisible
  let equivalentsLabel = "Eau pure (ou électrolytes)";
  if (intraTotalCarbsG > 0) {
    const bottles = Math.floor(intraTotalCarbsG / 45);
    const rem = intraTotalCarbsG - bottles * 45;
    const gels = Math.max(0, Math.round(rem / 25));
    const parts: string[] = [];
    if (bottles > 0) parts.push(`${bottles} bidon${bottles > 1 ? "s" : ""} iso (~45g)`);
    if (gels > 0) parts.push(`${gels} gel${gels > 1 ? "s" : ""} (~25g)`);
    if (parts.length === 0) parts.push("1 gel / pâte de fruit (~25g)");
    equivalentsLabel = parts.join(" + ");
  }

  let protocolSummary = "";
  if (intraTotalCarbsG === 0) {
    protocolSummary = `Séance < 1h (${durationMin} min) : hydratation simple pendant l'effort, puis recharge ${postCarbsG}g G + ${postProteinG}g P.`;
  } else {
    protocolSummary = `Visez ${intraCarbsPerHourG} g/h (${intraTotalCarbsG}g au total : ${equivalentsLabel}) et ${hydrationMlPerHour} ml/h, puis récup ${postCarbsG}g G + ${postProteinG}g P dans les 45 min.`;
  }

  return {
    workoutId: workout.id,
    title: workout.title,
    sport: workout.sport,
    durationMin,
    intensityTier,
    netSportKcal,
    preCarbsG,
    intraCarbsPerHourG,
    intraTotalCarbsG,
    hydrationMlPerHour,
    postCarbsG,
    postProteinG,
    equivalentsLabel,
    protocolSummary,
  };
}

export function computeDailyPeriWorkoutPlan(params: {
  workoutsOnDate: WorkoutRecord[];
  todayStr: string;
  userSettings: UserSettingsData;
  nutritionSettings?: NutritionSettingsData | null;
}): DailyPeriWorkoutPlan {
  const { workoutsOnDate, todayStr, userSettings, nutritionSettings } = params;
  const mapped = mapWorkoutsToDejInputs({
    workouts: workoutsOnDate,
    todayStr,
    settings: userSettings,
  });
  const includedIds = new Set(
    mapped.summaries.filter((s) => s.included).map((s) => s.workoutId)
  );
  const activeWorkouts = workoutsOnDate.filter((w) => includedIds.has(w.id));

  const sessions = activeWorkouts.map((w) =>
    computeWorkoutFuelingRecommendation(w, userSettings, nutritionSettings)
  );

  const totalNetSportKcal = sessions.reduce((acc, s) => acc + s.netSportKcal, 0);
  const totalTargetEffortCarbsG = sessions.reduce(
    (acc, s) => acc + s.intraTotalCarbsG,
    0
  );
  const maxPostProteinG = sessions.reduce(
    (max, s) => Math.max(max, s.postProteinG),
    0
  );
  const maxPostCarbsG = sessions.reduce(
    (max, s) => Math.max(max, s.postCarbsG),
    0
  );

  return {
    totalNetSportKcal,
    totalTargetEffortCarbsG,
    maxPostProteinG,
    maxPostCarbsG,
    sessions,
  };
}
