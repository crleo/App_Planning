import type { UserSettingsData, WorkoutRecord } from "@/lib/types";
import type {
  OtherMetActivityInput,
  RideSessionInput,
  RunSessionInput,
  StrengthIntensity,
  StrengthSessionInput,
  StrengthZone,
} from "./dej-engine";

export interface WorkoutNutritionOverride {
  /** true = forcer l'exclusion ; false = forcer l'inclusion (même séance passée non complétée) */
  excluded?: boolean;
  strengthZone?: StrengthZone;
  strengthIntensity?: StrengthIntensity;
  customWatts?: number | null;
  customMet?: number | null;
}

export interface SyncedWorkoutSummaryItem {
  workoutId: number;
  date: string;
  sport: WorkoutRecord["sport"];
  title: string;
  status: WorkoutRecord["status"];
  included: boolean;
  exclusionReason?: "user_excluded" | "past_uncompleted" | "superseded_by_completed";
  durationSec: number;
  moduleTarget: "run" | "bike" | "strength" | "otherMet";
  inferredDetails: string;
  isEstimatedMetric?: boolean;
  inferredStrengthZone?: StrengthZone;
  inferredStrengthIntensity?: StrengthIntensity;
  inferredWatts?: number;
  inferredMet?: number;
}

export interface MappedWorkoutsForDej {
  runs: RunSessionInput[];
  rides: RideSessionInput[];
  strengthSessions: StrengthSessionInput[];
  otherActivities: OtherMetActivityInput[];
  summaries: SyncedWorkoutSummaryItem[];
}

const LOWER_BODY_REGEX =
  /squat|fente|terre|rdl|deadlift|quadri|ischio|fessier|mollet|jambe|inf[ée]rieur|bas du corps|presse|leg|plyo|bondis|hip thrust|step[- ]?up/i;

const UPPER_BODY_REGEX =
  /d[ée]velopp[ée]|tirage|rowing|traction|pompe|pectora|[ée]paule|bras|biceps|triceps|haut du corps|gainage|core|abdo|dos/i;

const INTENSE_STRENGTH_REGEX =
  /intense|lourd|force max|explosi|plyo|max|puissance/i;

function splitHoursMinutes(durationSec: number): { hours: number; minutes: number } {
  const totalMin = Math.max(0, durationSec / 60);
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin - hours * 60;
  return { hours, minutes };
}

export function inferStrengthClassification(workout: WorkoutRecord): {
  zone: StrengthZone;
  intensity: StrengthIntensity;
} {
  const blocksText = (workout.strengthJson ?? [])
    .map((b) => `${b.category} ${b.exerciseName}`)
    .join(" ");
  const fullText = `${workout.title} ${workout.description ?? ""} ${blocksText}`;

  let zone: StrengthZone = "lower";
  const hasLower = LOWER_BODY_REGEX.test(fullText);
  const hasUpper = UPPER_BODY_REGEX.test(fullText);
  if (!hasLower && hasUpper) {
    zone = "upper";
  }

  let intensity: StrengthIntensity = "Modérée";
  if ((workout.rpe != null && workout.rpe >= 7) || INTENSE_STRENGTH_REGEX.test(workout.title)) {
    intensity = "Intense";
  }

  return { zone, intensity };
}

export function mapWorkoutsToDejInputs(params: {
  workouts: WorkoutRecord[];
  todayStr: string;
  settings: UserSettingsData;
  overrides?: Record<string, WorkoutNutritionOverride> | null;
}): MappedWorkoutsForDej {
  const { workouts, todayStr, settings, overrides } = params;
  const runs: RunSessionInput[] = [];
  const rides: RideSessionInput[] = [];
  const strengthSessions: StrengthSessionInput[] = [];
  const otherActivities: OtherMetActivityInput[] = [];
  const summaries: SyncedWorkoutSummaryItem[] = [];

  // Gestion bi-quotidienne : ne marquer une séance planifiée comme remplacée (`superseded_by_completed`)
  // que si une séance réalisée NON déjà fusionnée à une séance planifiée existe pour le même (date, sport).
  const unmergedCompletedCount = new Map<string, number>();
  for (const w of workouts) {
    if (w.status === "completed") {
      const wasMergedWithPlanned = Boolean(
        (w.plannedDurationSec && w.plannedDurationSec > 0) ||
          (w.plannedTss && w.plannedTss > 0)
      );
      if (!wasMergedWithPlanned) {
        const key = `${w.date}:::${w.sport}`;
        unmergedCompletedCount.set(key, (unmergedCompletedCount.get(key) ?? 0) + 1);
      }
    }
  }

  for (const w of workouts) {
    const ov = overrides?.[String(w.id)];
    const isDone = w.status === "completed";
    const durSec = isDone
      ? w.actualDurationSec || w.plannedDurationSec || 0
      : w.plannedDurationSec || 0;

    let included = true;
    let exclusionReason: SyncedWorkoutSummaryItem["exclusionReason"];
    const dateSportKey = `${w.date}:::${w.sport}`;
    const availableUnmerged = unmergedCompletedCount.get(dateSportKey) ?? 0;

    if (ov?.excluded === true) {
      included = false;
      exclusionReason = "user_excluded";
    } else if (ov?.excluded === false) {
      included = durSec > 0;
    } else if (!isDone && w.date < todayStr) {
      included = false;
      exclusionReason = "past_uncompleted";
    } else if (!isDone && availableUnmerged > 0) {
      included = false;
      exclusionReason = "superseded_by_completed";
      unmergedCompletedCount.set(dateSportKey, availableUnmerged - 1);
    } else if (durSec <= 0) {
      included = false;
    }

    const { hours, minutes } = splitHoursMinutes(durSec);
    const durH = durSec / 3600;

    if (w.sport === "run") {
      const distM = isDone
        ? w.actualDistanceM || w.plannedDistanceM || 0
        : w.plannedDistanceM || 0;
      let exactDistanceKm: number | null = distM > 0 ? distM / 1000 : null;
      let paceSecPerKm =
        isDone && w.avgPaceSecPerKm && w.avgPaceSecPerKm > 0
          ? w.avgPaceSecPerKm
          : exactDistanceKm && exactDistanceKm > 0 && durSec > 0
          ? durSec / exactDistanceKm
          : 0;
      let isEstimatedMetric = !isDone;

      if (paceSecPerKm <= 0 && durH > 0) {
        const refThreshold = settings.thresholdPaceSecPerKm || 255;
        const tss = (isDone ? w.tss : w.plannedTss) || 0;
        if (tss > 0) {
          const estIf = Math.min(1.15, Math.max(0.55, Math.sqrt(tss / (100 * durH))));
          paceSecPerKm = refThreshold / estIf;
        } else {
          paceSecPerKm = refThreshold * 1.18;
        }
        exactDistanceKm = durSec / paceSecPerKm;
        isEstimatedMetric = true;
      }

      const paceMin = paceSecPerKm > 0 ? Math.floor(paceSecPerKm / 60) : 0;
      const paceSec = paceSecPerKm > 0 ? paceSecPerKm - paceMin * 60 : 0;
      const avgHr = isDone && w.avgHr && w.avgHr > 0 ? w.avgHr : 0;
      const elevationGainM = w.elevationGainM && w.elevationGainM > 0 ? w.elevationGainM : 0;
      const avgCadenceSpm = w.analyticsJson?.sessionPrs?.avgCadence ?? null;

      if (included) {
        runs.push({
          id: `workout-${w.id}`,
          label: w.title,
          paceMin,
          paceSec,
          exactDistanceKm,
          elevationGainM,
          avgCadenceSpm,
          avgHr,
          hours,
          minutes,
          sourceWorkoutId: w.id,
          isPlanned: !isDone,
        });
      }

      const distLabel = exactDistanceKm ? `${exactDistanceKm.toFixed(1)} km` : "";
      const elevLabel = elevationGainM >= 50 ? ` • +${Math.round(elevationGainM)} m D+` : "";
      const hrLabel = avgHr > 0 ? ` • ${avgHr} bpm` : "";
      summaries.push({
        workoutId: w.id,
        date: w.date,
        sport: w.sport,
        title: w.title,
        status: w.status,
        included,
        exclusionReason,
        durationSec: durSec,
        moduleTarget: "run",
        inferredDetails: `${distLabel}${elevLabel}${hrLabel}${!isDone ? " (prévu)" : ""}`.trim(),
        isEstimatedMetric,
      });
      continue;
    }

    if (w.sport === "bike") {
      let avgWatts = 0;
      let isEstimatedMetric = false;

      if (ov?.customWatts && ov.customWatts > 0) {
        avgWatts = ov.customWatts;
      } else if (isDone && w.avgPower && w.avgPower > 0) {
        avgWatts = w.avgPower;
      } else {
        isEstimatedMetric = true;
        const safeFtp = settings.ftpWatts > 0 ? settings.ftpWatts : 240;
        const tss = (isDone ? w.tss : w.plannedTss) || 0;
        if (isDone && w.avgHr && w.avgHr > 0 && settings.lthrBpm > 0) {
          const hrRatio = Math.min(1.12, Math.max(0.45, w.avgHr / settings.lthrBpm));
          avgWatts = Math.round(safeFtp * hrRatio * 0.9);
        } else if (tss > 0 && durH > 0) {
          const estIf = Math.min(1.15, Math.max(0.45, Math.sqrt(tss / (100 * durH))));
          avgWatts = Math.round(safeFtp * estIf * 0.94);
        } else {
          avgWatts = Math.round(safeFtp * 0.68);
        }
      }

      if (included) {
        rides.push({
          id: `workout-${w.id}`,
          label: w.title,
          avgWatts,
          hours,
          minutes,
          sourceWorkoutId: w.id,
          isPlanned: !isDone,
        });
      }

      summaries.push({
        workoutId: w.id,
        date: w.date,
        sport: w.sport,
        title: w.title,
        status: w.status,
        included,
        exclusionReason,
        durationSec: durSec,
        moduleTarget: "bike",
        inferredDetails: `${avgWatts} W${isEstimatedMetric ? " (estimés)" : ""}`,
        isEstimatedMetric,
        inferredWatts: avgWatts,
      });
      continue;
    }

    if (w.sport === "strength") {
      const inferred = inferStrengthClassification(w);
      const zone = ov?.strengthZone ?? inferred.zone;
      const intensity = ov?.strengthIntensity ?? inferred.intensity;

      if (included) {
        strengthSessions.push({
          id: `workout-${w.id}`,
          label: w.title,
          zone,
          intensity,
          hours,
          minutes,
          sourceWorkoutId: w.id,
          isPlanned: !isDone,
        });
      }

      summaries.push({
        workoutId: w.id,
        date: w.date,
        sport: w.sport,
        title: w.title,
        status: w.status,
        included,
        exclusionReason,
        durationSec: durSec,
        moduleTarget: "strength",
        inferredDetails: `${zone === "lower" ? "Bas du corps" : "Haut du corps"} • ${intensity}`,
        inferredStrengthZone: zone,
        inferredStrengthIntensity: intensity,
      });
      continue;
    }

    // swim | mobility -> Autres Activités (MET Compendium)
    let category = "Salle, fitness & musculation";
    let activityLabel = "Yoga, Hatha · 2,5 MET";
    let met = 2.5;

    if (w.sport === "swim") {
      category = "Natation & sports nautiques";
      const isVigorous =
        (w.intensityFactor != null && w.intensityFactor >= 0.85) ||
        (w.rpe != null && w.rpe >= 7);
      if (isVigorous) {
        activityLabel =
          "Longueurs de piscine, nage libre, rythme rapide, effort vigoureux · 9,8 MET";
        met = 9.8;
      } else {
        activityLabel =
          "Longueurs de piscine, nage libre, crawl, rythme lent, effort modéré ou léger · 5,8 MET";
        met = 5.8;
      }
    }

    if (ov?.customMet && ov.customMet > 0) {
      met = ov.customMet;
    }

    if (included) {
      otherActivities.push({
        id: `workout-${w.id}`,
        category,
        activityLabel: `${w.title} (${activityLabel})`,
        met,
        hours,
        minutes,
        sourceWorkoutId: w.id,
        isPlanned: !isDone,
      });
    }

    summaries.push({
      workoutId: w.id,
      date: w.date,
      sport: w.sport,
      title: w.title,
      status: w.status,
      included,
      exclusionReason,
      durationSec: durSec,
      moduleTarget: "otherMet",
      inferredDetails: `${met.toFixed(1)} MET`,
      inferredMet: met,
    });
  }

  return {
    runs,
    rides,
    strengthSessions,
    otherActivities,
    summaries,
  };
}
