import type {
  StreamPoint,
  UserSettingsData,
  WorkoutRecord,
  WorkoutSessionPrs,
} from "./types";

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
 * Calcule la meilleure moyenne sur une fenêtre glissante temporelle de `windowSec` secondes.
 * Inclut la roue libre (0 W / valeurs nulles) dans le temps actif de la fenêtre pour ne jamais
 * surestimer la puissance moyenne 20 min (eFTP), tout en ignorant les longues pauses (> 10 s).
 */
export function bestRollingWindowAverage(
  streams: StreamPoint[],
  windowSec: number,
  extractor: (p: StreamPoint) => number | null,
  options?: { treatZeroAsValid?: boolean }
): number | null {
  if (streams.length < 15) return null;

  const treatZeroAsValid = options?.treatZeroAsValid ?? true;
  const MAX_GAP_SEC = 10;

  // Pré-calculer dt actif par point et temps actif cumulé
  const dts: number[] = new Array(streams.length).fill(1);
  const vals: Array<number | null> = new Array(streams.length).fill(null);

  let totalActive = 0;
  for (let i = 0; i < streams.length; i++) {
    const rawDt = i + 1 < streams.length ? streams[i + 1].t - streams[i].t : 1;
    // Pause > 10 s : on borne dt à 1 s pour ne pas compter une pause café dans la fenêtre d'effort
    const dt = rawDt > 0 && rawDt <= MAX_GAP_SEC ? rawDt : 1;
    dts[i] = dt;
    totalActive += dt;
    const v = extractor(streams[i]);
    vals[i] = v !== null && Number.isFinite(v) && v >= 0 ? v : null;
  }

  if (totalActive < windowSec * 0.92) return null;

  let left = 0;
  let activeDur = 0;
  let sensorDur = 0;
  let weightedSum = 0;
  let bestAvg: number | null = null;

  for (let right = 0; right < streams.length; right++) {
    const rdt = dts[right];
    const rv = vals[right];
    activeDur += rdt;
    if (rv !== null) {
      weightedSum += rv * rdt;
      sensorDur += rdt;
    } else if (!treatZeroAsValid) {
      // Si l'appelant demande d'exclure les valeurs absentes (ex. vitesse CAP sans GPS), on ne les compte pas
    }

    while (left < right && activeDur - dts[left] >= windowSec) {
      const ldt = dts[left];
      const lv = vals[left];
      activeDur -= ldt;
      if (lv !== null) {
        weightedSum -= lv * ldt;
        sensorDur -= ldt;
      }
      left++;
    }

    if (activeDur >= windowSec * 0.95 && sensorDur >= activeDur * 0.65) {
      // Le dénominateur vaut au moins windowSec (roue libre incluse à 0 W, aucun bonus sur fenêtre tronquée à 95 %)
      const denom = treatZeroAsValid ? Math.max(windowSec, activeDur) : sensorDur;
      if (denom > 0) {
        const avg = weightedSum / denom;
        if (bestAvg === null || avg > bestAvg) {
          bestAvg = avg;
        }
      }
    }
  }

  return bestAvg;
}

/**
 * Meilleur temps actif pour parcourir une distance cible en course à pied sur un stream (speedMps).
 * Exclut les longues pauses (> 30 s) de façon cohérente entre distance et temps écoulé.
 */
export function bestTimeForDistanceRun(
  streams: StreamPoint[],
  targetMeters: number
): number | null {
  if (streams.length < 20) return null;

  const cumDist: number[] = [0];
  const cumActiveSec: number[] = [0];

  for (let i = 1; i < streams.length; i++) {
    const rawDt = streams[i].t - streams[i - 1].t;
    const isActive = rawDt > 0 && rawDt <= 30;
    const dt = isActive ? rawDt : 0;
    const speed = streams[i].speedMps ?? streams[i - 1].speedMps ?? 0;
    const validSpeed = speed > 0.5 && speed < 8.5 ? speed : 0;
    cumDist.push(cumDist[i - 1] + validSpeed * dt);
    cumActiveSec.push(cumActiveSec[i - 1] + dt);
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
      const elapsed = cumActiveSec[right] - cumActiveSec[left];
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

/**
 * Extrait une FC Max robuste (filtre médian sur 3 points consécutifs pour rejeter tout pic capteur isolé).
 */
export function extractCleanMaxHr(
  streams: StreamPoint[] | undefined,
  fallbackMaxHr: number | null
): number | null {
  if (streams && streams.length >= 5) {
    const hrs: number[] = [];
    for (const p of streams) {
      if (p.hr !== null && Number.isFinite(p.hr) && p.hr >= 100 && p.hr <= 225) {
        hrs.push(p.hr);
      }
    }
    if (hrs.length >= 3) {
      let maxMed = 0;
      for (let i = 1; i < hrs.length - 1; i++) {
        const a = hrs[i - 1];
        const b = hrs[i];
        const c = hrs[i + 1];
        const med = a + b + c - Math.min(a, b, c) - Math.max(a, b, c);
        if (med > maxMed) maxMed = med;
      }
      return maxMed >= 120 ? Math.round(maxMed) : null;
    }
  }
  if (fallbackMaxHr && fallbackMaxHr >= 120 && fallbackMaxHr <= 220) {
    return Math.round(fallbackMaxHr);
  }
  return null;
}

/**
 * Pré-calcule les meilleurs efforts (PRs de séance) et la cadence moyenne d'une activité
 * afin de les persister dans `workouts.analyticsJson` à l'import.
 */
export function extractWorkoutSessionPrs(
  workout: Pick<
    WorkoutRecord,
    "sport" | "actualDistanceM" | "actualDurationSec" | "avgPaceSecPerKm" | "normalizedPower" | "maxHr"
  >,
  streams?: StreamPoint[]
): WorkoutSessionPrs {
  const maxHrClean = extractCleanMaxHr(streams, workout.maxHr);

  let avgCadence: number | null = null;
  if (streams && streams.length > 0) {
    let cadSum = 0;
    let cadCount = 0;
    for (const p of streams) {
      if (p.cadence !== null && Number.isFinite(p.cadence) && p.cadence > 30) {
        cadSum += p.cadence;
        cadCount++;
      }
    }
    if (cadCount >= 10) {
      avgCadence = Math.round(cadSum / cadCount);
    }
  }

  let runBest5kSec: number | null = null;
  let runBest10kSec: number | null = null;
  let runBest20mSpeedMps: number | null = null;
  let bikeBest20mWatts: number | null = null;

  if (workout.sport === "run") {
    if (streams && streams.length >= 20) {
      const t5k = bestTimeForDistanceRun(streams, 5000);
      if (t5k && t5k > 750) runBest5kSec = Math.round(t5k * 10) / 10;

      const t10k = bestTimeForDistanceRun(streams, 10000);
      if (t10k && t10k > 1600) runBest10kSec = Math.round(t10k * 10) / 10;

      const speed20 = bestRollingWindowAverage(
        streams,
        1200,
        (p) => (p.speedMps && p.speedMps > 1.2 && p.speedMps < 7.5 ? p.speedMps : null),
        { treatZeroAsValid: false }
      );
      if (speed20) runBest20mSpeedMps = Math.round(speed20 * 1000) / 1000;
    } else if (workout.actualDistanceM && workout.actualDurationSec && workout.avgPaceSecPerKm) {
      if (workout.actualDistanceM >= 4900 && workout.actualDistanceM <= 5400) {
        const est5k = workout.avgPaceSecPerKm * 5;
        if (est5k > 750) runBest5kSec = Math.round(est5k * 10) / 10;
      }
      if (workout.actualDistanceM >= 9800 && workout.actualDistanceM <= 10600) {
        const est10k = workout.avgPaceSecPerKm * 10;
        if (est10k > 1600) runBest10kSec = Math.round(est10k * 10) / 10;
      }
    }
  }

  if (workout.sport === "bike") {
    if (streams && streams.length >= 20) {
      // treatZeroAsValid: true inclut les secondes de roue libre (0 W) dans le dénominateur 20 min !
      const w20 = bestRollingWindowAverage(
        streams,
        1200,
        (p) => (p.power !== null && p.power >= 0 && p.power < 1500 ? p.power : null),
        { treatZeroAsValid: true }
      );
      if (w20 && w20 >= 60) bikeBest20mWatts = Math.round(w20);
    } else if (
      workout.normalizedPower &&
      (workout.actualDurationSec ?? 0) >= 1200 &&
      (workout.actualDurationSec ?? 0) <= 3600
    ) {
      // Ne pas assimiler la NP d'une sortie de 4h à un 20 min max
      bikeBest20mWatts = Math.round(workout.normalizedPower);
    }
  }

  return {
    runBest5kSec,
    runBest10kSec,
    runBest20mSpeedMps,
    bikeBest20mWatts,
    maxHrClean,
    avgCadence,
  };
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
    const prs = w.analyticsJson?.sessionPrs ?? extractWorkoutSessionPrs(w, pts);

    if (prs.maxHrClean && prs.maxHrClean >= 120 && prs.maxHrClean <= 225) {
      if (!highestHr || prs.maxHrClean > highestHr.bpm) {
        highestHr = { bpm: prs.maxHrClean, w };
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

      if (prs.runBest5kSec && prs.runBest5kSec > 750 && (!best5k || prs.runBest5kSec < best5k.sec)) {
        best5k = { sec: prs.runBest5kSec, w };
      }
      if (prs.runBest10kSec && prs.runBest10kSec > 1600 && (!best10k || prs.runBest10kSec < best10k.sec)) {
        best10k = { sec: prs.runBest10kSec, w };
      }
      if (
        prs.runBest20mSpeedMps &&
        (!bestRun20mSpeed || prs.runBest20mSpeedMps > bestRun20mSpeed.speedMps)
      ) {
        bestRun20mSpeed = { speedMps: prs.runBest20mSpeedMps, w };
      }
    }

    if (w.sport === "bike") {
      if (w.actualDistanceM && w.actualDistanceM > 1000) {
        if (!longestBike || w.actualDistanceM > longestBike.distM) {
          longestBike = { distM: w.actualDistanceM, w };
        }
      }

      if (
        prs.bikeBest20mWatts &&
        (!bestBike20mW || prs.bikeBest20mWatts > bestBike20mW.watts)
      ) {
        bestBike20mW = { watts: prs.bikeBest20mWatts, w };
      }
    }
  }

  if (best5k) {
    records.push({
      id: "run_5k",
      category: "run",
      label: "Meilleur 5 km",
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
      label: "Meilleur 10 km",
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
