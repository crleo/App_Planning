import type { StreamPoint, UserSettingsData, WorkoutRecord } from "./types";

export interface PersonalRecordItem {
  id: string;
  category: "run" | "bike" | "general";
  label: string;
  valueLabel: string;
  numericValue: number;
  date: string;
  workoutTitle: string;
  workoutId: number;
}

export interface ThresholdSuggestion {
  id: "ftp" | "threshold_pace" | "max_hr";
  label: string;
  currentLabel: string;
  suggestedLabel: string;
  suggestedNumeric: number;
  reason: string;
  date: string;
}

export interface PersonalRecordsSummary {
  records: PersonalRecordItem[];
  suggestions: ThresholdSuggestion[];
}

function formatPace(secPerKm: number): string {
  const r = Math.round(secPerKm);
  const m = Math.floor(r / 60);
  const s = r % 60;
  return `${m}:${String(s).padStart(2, "0")}/km`;
}

function formatDurationCompact(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.round(sec % 60);
  if (h > 0) return `${h}h${String(m).padStart(2, "0")}'${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Calcule la meilleure moyenne sur une fenêtre glissante de `windowSec` secondes sur un stream.
 */
function bestRollingWindowAverage(
  streams: StreamPoint[],
  windowSec: number,
  extractor: (p: StreamPoint) => number | null
): number | null {
  if (streams.length < 15) return null;
  const totalSpan = streams[streams.length - 1].t - streams[0].t;
  if (totalSpan < windowSec * 0.9) return null;

  let left = 0;
  let weightedSum = 0;
  let weightedDur = 0;
  let bestAvg: number | null = null;

  for (let right = 0; right < streams.length; right++) {
    const val = extractor(streams[right]);
    const dt =
      right + 1 < streams.length
        ? Math.min(30, Math.max(1, streams[right + 1].t - streams[right].t))
        : 1;

    if (val !== null && Number.isFinite(val) && val > 0) {
      weightedSum += val * dt;
      weightedDur += dt;
    }

    while (left < right && streams[right].t - streams[left].t > windowSec) {
      const lv = extractor(streams[left]);
      const ldt = Math.min(30, Math.max(1, streams[left + 1].t - streams[left].t));
      if (lv !== null && Number.isFinite(lv) && lv > 0) {
        weightedSum -= lv * ldt;
        weightedDur -= ldt;
      }
      left++;
    }

    const span = streams[right].t - streams[left].t;
    if (span >= windowSec * 0.92 && weightedDur >= windowSec * 0.8) {
      const avg = weightedSum / weightedDur;
      if (bestAvg === null || avg > bestAvg) {
        bestAvg = avg;
      }
    }
  }

  return bestAvg;
}

/**
 * Meilleur temps pour parcourir une distance cible en course à pied sur un stream (speedMps).
 */
function bestTimeForDistanceRun(
  streams: StreamPoint[],
  targetMeters: number
): number | null {
  if (streams.length < 20) return null;

  const cumDist: number[] = [0];
  for (let i = 1; i < streams.length; i++) {
    const dt = Math.min(30, Math.max(0, streams[i].t - streams[i - 1].t));
    const speed = streams[i].speedMps ?? streams[i - 1].speedMps ?? 0;
    const validSpeed = speed > 0.5 && speed < 8.5 ? speed : 0;
    cumDist.push(cumDist[i - 1] + validSpeed * dt);
  }

  const totalDist = cumDist[cumDist.length - 1];
  if (totalDist < targetMeters) return null;

  let left = 0;
  let bestSec: number | null = null;

  for (let right = 1; right < streams.length; right++) {
    while (left < right && cumDist[right] - cumDist[left + 1] >= targetMeters) {
      left++;
    }
    const covered = cumDist[right] - cumDist[left];
    if (covered >= targetMeters) {
      const elapsed = streams[right].t - streams[left].t;
      if (elapsed > 0) {
        const scaled = elapsed * (targetMeters / covered);
        if (bestSec === null || scaled < bestSec) {
          bestSec = scaled;
        }
      }
    }
  }

  return bestSec;
}

export function computePersonalRecordsAndSuggestions(params: {
  workouts: WorkoutRecord[];
  streamsByWorkoutId: Record<number, StreamPoint[]>;
  settings: UserSettingsData;
}): PersonalRecordsSummary {
  const { workouts, streamsByWorkoutId, settings } = params;
  const completed = workouts.filter((w) => w.status === "completed");

  const records: PersonalRecordItem[] = [];
  const suggestions: ThresholdSuggestion[] = [];

  // Course à pied : meilleur 5 km, meilleur 10 km, plus longue sortie, meilleure allure 20 min
  let best5k: { sec: number; w: WorkoutRecord } | null = null;
  let best10k: { sec: number; w: WorkoutRecord } | null = null;
  let bestRun20mSpeed: { speedMps: number; w: WorkoutRecord } | null = null;
  let longestRun: { distM: number; w: WorkoutRecord } | null = null;

  // Vélo : meilleur 20 min puissance, meilleure NP ≥ 45 min, plus longue sortie vélo, plus gros D+
  let bestBike20mW: { watts: number; w: WorkoutRecord } | null = null;
  let longestBike: { distM: number; w: WorkoutRecord } | null = null;
  let biggestClimb: { gainM: number; w: WorkoutRecord } | null = null;

  // Général : FC Max observée
  let highestHr: { bpm: number; w: WorkoutRecord } | null = null;

  for (const w of completed) {
    const pts = streamsByWorkoutId[w.id];

    if (w.maxHr && w.maxHr >= 120 && w.maxHr <= 225) {
      if (!highestHr || w.maxHr > highestHr.bpm) {
        highestHr = { bpm: w.maxHr, w };
      }
    }

    if (w.elevationGainM && w.elevationGainM > 50) {
      if (!biggestClimb || w.elevationGainM > biggestClimb.gainM) {
        biggestClimb = { gainM: w.elevationGainM, w };
      }
    }

    if (w.sport === "run") {
      if (w.actualDistanceM && w.actualDistanceM > 500) {
        if (!longestRun || w.actualDistanceM > longestRun.distM) {
          longestRun = { distM: w.actualDistanceM, w };
        }
      }

      if (pts && pts.length >= 20) {
        const t5k = bestTimeForDistanceRun(pts, 5000);
        if (t5k && t5k > 750 && (!best5k || t5k < best5k.sec)) {
          best5k = { sec: t5k, w };
        }
        const t10k = bestTimeForDistanceRun(pts, 10000);
        if (t10k && t10k > 1600 && (!best10k || t10k < best10k.sec)) {
          best10k = { sec: t10k, w };
        }
        const speed20 = bestRollingWindowAverage(pts, 1200, (p) =>
          p.speedMps && p.speedMps > 1.2 && p.speedMps < 7.5 ? p.speedMps : null
        );
        if (speed20 && (!bestRun20mSpeed || speed20 > bestRun20mSpeed.speedMps)) {
          bestRun20mSpeed = { speedMps: speed20, w };
        }
      } else if (w.actualDistanceM && w.actualDurationSec && w.avgPaceSecPerKm) {
        // Fallback sans stream : si la sortie fait entre 4.9 et 5.3 km ou 9.8 et 10.5 km
        if (w.actualDistanceM >= 4900 && w.actualDistanceM <= 5400) {
          const est5k = w.avgPaceSecPerKm * 5;
          if (est5k > 750 && (!best5k || est5k < best5k.sec)) {
            best5k = { sec: est5k, w };
          }
        }
        if (w.actualDistanceM >= 9800 && w.actualDistanceM <= 10600) {
          const est10k = w.avgPaceSecPerKm * 10;
          if (est10k > 1600 && (!best10k || est10k < best10k.sec)) {
            best10k = { sec: est10k, w };
          }
        }
      }
    }

    if (w.sport === "bike") {
      if (w.actualDistanceM && w.actualDistanceM > 1000) {
        if (!longestBike || w.actualDistanceM > longestBike.distM) {
          longestBike = { distM: w.actualDistanceM, w };
        }
      }

      if (pts && pts.length >= 20) {
        const w20 = bestRollingWindowAverage(pts, 1200, (p) =>
          p.power && p.power > 40 && p.power < 1200 ? p.power : null
        );
        if (w20 && (!bestBike20mW || w20 > bestBike20mW.watts)) {
          bestBike20mW = { watts: Math.round(w20), w };
        }
      } else if (w.normalizedPower && (w.actualDurationSec ?? 0) >= 1200) {
        const wApprox = Math.round(w.normalizedPower);
        if (!bestBike20mW || wApprox > bestBike20mW.watts) {
          bestBike20mW = { watts: wApprox, w };
        }
      }
    }
  }

  if (best5k) {
    records.push({
      id: "run_5k",
      category: "run",
      label: "Meilleur 5 km (90j)",
      valueLabel: `${formatDurationCompact(best5k.sec)} (${formatPace(best5k.sec / 5)})`,
      numericValue: Math.round(best5k.sec),
      date: best5k.w.date,
      workoutTitle: best5k.w.title,
      workoutId: best5k.w.id,
    });
  }

  if (best10k) {
    records.push({
      id: "run_10k",
      category: "run",
      label: "Meilleur 10 km (90j)",
      valueLabel: `${formatDurationCompact(best10k.sec)} (${formatPace(best10k.sec / 10)})`,
      numericValue: Math.round(best10k.sec),
      date: best10k.w.date,
      workoutTitle: best10k.w.title,
      workoutId: best10k.w.id,
    });
  }

  if (longestRun) {
    records.push({
      id: "run_longest",
      category: "run",
      label: "Plus longue sortie CAP",
      valueLabel: `${(longestRun.distM / 1000).toFixed(1)} km`,
      numericValue: Math.round(longestRun.distM),
      date: longestRun.w.date,
      workoutTitle: longestRun.w.title,
      workoutId: longestRun.w.id,
    });
  }

  if (bestBike20mW) {
    records.push({
      id: "bike_20m",
      category: "bike",
      label: "Meilleur 20 min Vélo",
      valueLabel: `${bestBike20mW.watts} W (eFTP ${Math.round(bestBike20mW.watts * 0.95)} W)`,
      numericValue: bestBike20mW.watts,
      date: bestBike20mW.w.date,
      workoutTitle: bestBike20mW.w.title,
      workoutId: bestBike20mW.w.id,
    });

    const estFtp = Math.round(bestBike20mW.watts * 0.95);
    if (estFtp >= settings.ftpWatts + 6) {
      suggestions.push({
        id: "ftp",
        label: "Réévaluation FTP Vélo",
        currentLabel: `${settings.ftpWatts} W`,
        suggestedLabel: `${estFtp} W`,
        suggestedNumeric: estFtp,
        reason: `Basé sur ${bestBike20mW.watts} W tenus sur 20 min lors de « ${bestBike20mW.w.title} » (${bestBike20mW.w.date}).`,
        date: bestBike20mW.w.date,
      });
    }
  }

  if (longestBike) {
    records.push({
      id: "bike_longest",
      category: "bike",
      label: "Plus longue sortie Vélo",
      valueLabel: `${(longestBike.distM / 1000).toFixed(1)} km`,
      numericValue: Math.round(longestBike.distM),
      date: longestBike.w.date,
      workoutTitle: longestBike.w.title,
      workoutId: longestBike.w.id,
    });
  }

  if (biggestClimb) {
    records.push({
      id: "general_climb",
      category: "general",
      label: "Plus gros dénivelé D+",
      valueLabel: `${Math.round(biggestClimb.gainM)} m`,
      numericValue: Math.round(biggestClimb.gainM),
      date: biggestClimb.w.date,
      workoutTitle: biggestClimb.w.title,
      workoutId: biggestClimb.w.id,
    });
  }

  if (highestHr) {
    records.push({
      id: "general_maxhr",
      category: "general",
      label: "FC Max observée",
      valueLabel: `${highestHr.bpm} bpm`,
      numericValue: highestHr.bpm,
      date: highestHr.w.date,
      workoutTitle: highestHr.w.title,
      workoutId: highestHr.w.id,
    });

    if (highestHr.bpm >= settings.maxHrBpm + 3) {
      suggestions.push({
        id: "max_hr",
        label: "FC Max supérieure au profil",
        currentLabel: `${settings.maxHrBpm} bpm`,
        suggestedLabel: `${highestHr.bpm} bpm`,
        suggestedNumeric: highestHr.bpm,
        reason: `Pic observé lors de « ${highestHr.w.title} » (${highestHr.w.date}).`,
        date: highestHr.w.date,
      });
    }
  }

  // Suggestion allure seuil course basée sur le meilleur 20 min (~96% vitesse seuil) ou 10 km
  if (bestRun20mSpeed) {
    const pace20Sec = 1000 / bestRun20mSpeed.speedMps;
    // Sur 20 min à fond, l'allure seuil 1h est environ +5% plus lente
    const estThresholdPace = Math.round(pace20Sec * 1.05);
    if (estThresholdPace <= settings.thresholdPaceSecPerKm - 5 && estThresholdPace >= 160) {
      suggestions.push({
        id: "threshold_pace",
        label: "Réévaluation Allure Seuil CAP",
        currentLabel: formatPace(settings.thresholdPaceSecPerKm),
        suggestedLabel: formatPace(estThresholdPace),
        suggestedNumeric: estThresholdPace,
        reason: `Meilleur 20 min à ${formatPace(pace20Sec)} lors de « ${bestRun20mSpeed.w.title} » (${bestRun20mSpeed.w.date}).`,
        date: bestRun20mSpeed.w.date,
      });
    }
  } else if (best10k) {
    const estThresholdPace = Math.round((best10k.sec / 10) * 1.02);
    if (estThresholdPace <= settings.thresholdPaceSecPerKm - 5 && estThresholdPace >= 160) {
      suggestions.push({
        id: "threshold_pace",
        label: "Réévaluation Allure Seuil CAP",
        currentLabel: formatPace(settings.thresholdPaceSecPerKm),
        suggestedLabel: formatPace(estThresholdPace),
        suggestedNumeric: estThresholdPace,
        reason: `Basé sur votre meilleur 10 km en ${formatDurationCompact(best10k.sec)} (${best10k.w.date}).`,
        date: best10k.w.date,
      });
    }
  }

  return { records, suggestions };
}
