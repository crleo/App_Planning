import type {
  SportType,
  StreamPoint,
  UserSettingsData,
  WorkoutRecord,
  WorkoutStep,
} from "./types";

/**
 * Facteur de coût énergétique en course selon la pente (Minetti et al., 2002).
 * C(i) = 155.4 i^5 - 30.4 i^4 - 43.3 i^3 + 46.3 i^2 + 19.5 i + 3.6 (J/kg/m)
 */
export function computeMinettiGradeFactor(grade: number): number {
  const i = Math.min(0.35, Math.max(-0.25, Number.isFinite(grade) ? grade : 0));
  const cost =
    155.4 * Math.pow(i, 5) -
    30.4 * Math.pow(i, 4) -
    43.3 * Math.pow(i, 3) +
    46.3 * Math.pow(i, 2) +
    19.5 * i +
    3.6;
  return Math.min(4.2, Math.max(0.55, cost / 3.6));
}

/**
 * Vitesse équivalente plat (GAP / Grade Adjusted Speed en m/s) à partir de la vitesse brute et de la pente.
 */
export function computeGradeAdjustedSpeedMps(speedMps: number, grade: number): number {
  if (!Number.isFinite(speedMps) || speedMps <= 0) return 0;
  return speedMps * computeMinettiGradeFactor(grade);
}

/**
 * Estime la pente lissée (ratio dElev / dDist) pour chaque point d'un stream sur une fenêtre glissante (~40 m).
 */
export function estimateStreamGrades(streams: StreamPoint[]): number[] {
  const n = streams.length;
  const grades = new Array<number>(n).fill(0);
  if (n < 3) return grades;

  const cumDist = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    const dt = streams[i].t - streams[i - 1].t;
    const speed = streams[i].speedMps ?? streams[i - 1].speedMps ?? 0;
    const validDt = dt > 0 && dt <= 15 ? dt : 0;
    const validSpeed = speed > 0.3 && speed < 15 ? speed : 0;
    cumDist[i] = cumDist[i - 1] + validSpeed * validDt;
  }

  let left = 0;
  for (let i = 0; i < n; i++) {
    const elevI = streams[i].elevationM;
    if (elevI === null || !Number.isFinite(elevI)) continue;

    while (left < i && cumDist[i] - cumDist[left] > 60) {
      left++;
    }
    const dist = cumDist[i] - cumDist[left];
    const elevL = streams[left].elevationM;
    if (dist >= 20 && elevL !== null && Number.isFinite(elevL)) {
      const rawGrade = (elevI - elevL) / dist;
      grades[i] = Math.min(0.35, Math.max(-0.25, rawGrade));
    }
  }
  return grades;
}

/**
 * Calcule la Normalized Graded Speed (m/s) sur fenêtre glissante 30s (moyenne^4)^(1/4)
 * en prenant en compte la pente (Minetti) et en excluant les pauses > 5s.
 */
export function calculateRunNgpSpeedMps(streams: StreamPoint[]): number | null {
  if (streams.length < 15) return null;

  const sorted = [...streams]
    .filter((p) => Number.isFinite(p.t) && p.speedMps !== null && Number.isFinite(p.speedMps) && p.speedMps >= 0 && p.speedMps <= 12)
    .sort((a, b) => a.t - b.t);
  if (sorted.length < 15) return null;

  const grades = estimateStreamGrades(sorted);
  const MAX_ACTIVE_SECONDS = 172_800;
  const MAX_INTERPOLATE_GAP_SEC = 5;
  const perSecond: number[] = [];

  for (let i = 0; i < sorted.length && perSecond.length < MAX_ACTIVE_SECONDS; i++) {
    const rawSpeed = sorted[i].speedMps ?? 0;
    const gapSpeed = rawSpeed > 0.4 ? computeGradeAdjustedSpeedMps(rawSpeed, grades[i]) : 0;

    if (i === 0) {
      perSecond.push(gapSpeed);
      continue;
    }

    const dt = Math.round(sorted[i].t - sorted[i - 1].t);
    if (dt <= 0) {
      perSecond[perSecond.length - 1] = gapSpeed;
    } else if (dt <= MAX_INTERPOLATE_GAP_SEC) {
      const prevSpeed = perSecond[perSecond.length - 1] ?? gapSpeed;
      for (let s = 1; s < dt && perSecond.length < MAX_ACTIVE_SECONDS; s++) {
        perSecond.push(prevSpeed);
      }
      if (perSecond.length < MAX_ACTIVE_SECONDS) {
        perSecond.push(gapSpeed);
      }
    } else {
      perSecond.push(gapSpeed);
    }
  }

  if (perSecond.length < 30) {
    const moving = perSecond.filter((v) => v > 0.5);
    if (moving.length === 0) return null;
    return moving.reduce((a, b) => a + b, 0) / moving.length;
  }

  let windowSum = 0;
  let fourthSum = 0;
  let count = 0;
  for (let i = 0; i < perSecond.length; i++) {
    windowSum += perSecond[i];
    if (i >= 30) windowSum -= perSecond[i - 30];
    if (i >= 29) {
      const avg30 = windowSum / 30;
      if (avg30 > 0.4) {
        fourthSum += Math.pow(avg30, 4);
        count++;
      }
    }
  }

  if (count === 0) return null;
  return Math.pow(fourthSum / count, 0.25);
}

/**
 * Fallback TSS unifié entre tous les modules (PMC, Zones, Vector3D, Feedback).
 */
export function getEffectiveWorkoutTss(
  w: Pick<WorkoutRecord, "tss" | "sport" | "actualDurationSec" | "plannedDurationSec">
): number {
  if (w.tss !== null && w.tss !== undefined && Number.isFinite(w.tss) && w.tss > 0) {
    return w.tss;
  }
  const durSec = w.actualDurationSec ?? w.plannedDurationSec ?? 0;
  if (durSec <= 0) return 0;
  const tssPerHour =
    w.sport === "mobility" ? 20 : w.sport === "strength" ? 42 : 48;
  return Math.round(((durSec / 3600) * tssPerHour) * 10) / 10;
}

/**
 * Calcule la Normalized Power (NP) sur fenêtre glissante de 30 secondes.
 * NP = ( moyenne( (moyenne_glissante_30s(P))^4 ) )^(1/4)
 * Protégé contre les pauses longues (pas de maintien sur trou > 5s) et les timestamps corrompus (anti-OOM).
 */
export function calculateNormalizedPower(streams: StreamPoint[]): number | null {
  if (streams.length === 0) return null;

  const validPowerPoints = streams
    .filter(
      (p) =>
        p.power !== null &&
        Number.isFinite(p.power) &&
        p.power >= 0 &&
        p.power <= 2500 &&
        Number.isFinite(p.t)
    )
    .sort((a, b) => a.t - b.t);

  if (validPowerPoints.length < 10) return null;

  // Construction d'une série active à 1 Hz bornée (max 48h = 172 800 s) sans propager la puissance pendant les pauses (> 5 s)
  const MAX_ACTIVE_SECONDS = 172_800;
  const MAX_INTERPOLATE_GAP_SEC = 5;
  const perSecond: number[] = [];

  for (let i = 0; i < validPowerPoints.length && perSecond.length < MAX_ACTIVE_SECONDS; i++) {
    const pt = validPowerPoints[i];
    const power = pt.power ?? 0;

    if (i === 0) {
      perSecond.push(power);
      continue;
    }

    const prevPt = validPowerPoints[i - 1];
    const dt = Math.round(pt.t - prevPt.t);
    if (dt <= 0) {
      // Remplacer le point à la même seconde
      perSecond[perSecond.length - 1] = power;
    } else if (dt <= MAX_INTERPOLATE_GAP_SEC) {
      const prevPower = prevPt.power ?? power;
      for (let s = 1; s < dt && perSecond.length < MAX_ACTIVE_SECONDS; s++) {
        perSecond.push(prevPower);
      }
      if (perSecond.length < MAX_ACTIVE_SECONDS) {
        perSecond.push(power);
      }
    } else {
      // Pause ou trou > 5s : on ne recopie pas la puissance précédente
      perSecond.push(power);
    }
  }

  if (perSecond.length < 30) {
    const avg = perSecond.reduce((acc, v) => acc + v, 0) / Math.max(1, perSecond.length);
    return Math.round(avg);
  }

  // Fenêtre glissante de 30 secondes (accumulation directe sans allouer un 2e tableau géant)
  let windowSum = 0;
  let fourthPowerSum = 0;
  let fourthPowerCount = 0;

  for (let i = 0; i < perSecond.length; i++) {
    windowSum += perSecond[i];
    if (i >= 30) {
      windowSum -= perSecond[i - 30];
    }
    if (i >= 29) {
      const avg30 = windowSum / 30;
      fourthPowerSum += Math.pow(avg30, 4);
      fourthPowerCount++;
    }
  }

  if (fourthPowerCount === 0) return null;

  const np = Math.pow(fourthPowerSum / fourthPowerCount, 0.25);
  return Math.round(np);
}

/**
 * Calcule le TSS Vélo basé sur la Normalized Power et la FTP
 */
export function calculateBikeTss(
  durationSec: number,
  normalizedPower: number,
  ftpWatts: number
): { tss: number; intensityFactor: number } {
  const safeFtp = ftpWatts > 0 ? ftpWatts : 250;
  const intensityFactor = Math.min(1.5, Math.max(0.3, normalizedPower / safeFtp));
  const tss = ((durationSec * Math.pow(intensityFactor, 2)) / 3600) * 100;
  return {
    tss: Math.round(tss * 10) / 10,
    intensityFactor: Math.round(intensityFactor * 100) / 100,
  };
}

/**
 * Calcule le rTSS Course à pied :
 * - Prioritairement basé sur le NGP (Normalized Graded Pace) calculé point par point sur les streams
 * - Sinon fallback sur l'allure moyenne ajustée au D+
 */
export function calculateRunRtss(
  durationSec: number,
  avgPaceSecPerKm: number,
  elevationGainM: number,
  distanceM: number,
  thresholdPaceSecPerKm: number,
  streams?: StreamPoint[]
): { tss: number; intensityFactor: number } {
  const safeThresholdPace = thresholdPaceSecPerKm > 0 ? thresholdPaceSecPerKm : 255;
  const thresholdSpeed = 1000 / safeThresholdPace;

  let effectiveSpeed: number | null = null;
  if (streams && streams.length >= 15) {
    const ngpSpeed = calculateRunNgpSpeedMps(streams);
    if (ngpSpeed && ngpSpeed > 0.8) {
      effectiveSpeed = ngpSpeed;
    }
  }

  if (!effectiveSpeed) {
    // Fallback global : ~10m D+ équivaut à ~45m plat en coût énergétique
    const effectiveDistanceM = distanceM + Math.max(0, elevationGainM) * 4.5;
    const effectivePaceSecPerKm =
      effectiveDistanceM > 0 && durationSec > 0
        ? durationSec / (effectiveDistanceM / 1000)
        : avgPaceSecPerKm;
    effectiveSpeed = effectivePaceSecPerKm > 0 ? 1000 / effectivePaceSecPerKm : thresholdSpeed;
  }

  const intensityFactor = Math.min(1.5, Math.max(0.4, effectiveSpeed / thresholdSpeed));
  const tss = ((durationSec * Math.pow(intensityFactor, 2)) / 3600) * 100;

  return {
    tss: Math.round(tss * 10) / 10,
    intensityFactor: Math.round(intensityFactor * 100) / 100,
  };
}

/**
 * Calcule le sTSS Natation basé sur la CSS (Critical Swim Speed, sec/100m).
 * Formule TrainingPeaks : sTSS = (durée_h) * IF^3 * 100 (traînée hydrodynamique cubique).
 */
export function calculateSwimStss(
  durationSec: number,
  distanceM: number | null,
  avgPaceSecPerKm: number | null,
  swimCssSecPer100m: number
): { tss: number; intensityFactor: number } | null {
  const safeCss = swimCssSecPer100m > 40 ? swimCssSecPer100m : 105;
  let actualSecPer100m: number | null = null;
  if (distanceM && distanceM >= 100 && durationSec > 0) {
    actualSecPer100m = durationSec / (distanceM / 100);
  } else if (avgPaceSecPerKm && avgPaceSecPerKm > 300) {
    actualSecPer100m = avgPaceSecPerKm / 10;
  }
  if (!actualSecPer100m || actualSecPer100m < 45 || actualSecPer100m > 400) {
    return null;
  }

  const intensityFactor = Math.min(1.35, Math.max(0.4, safeCss / actualSecPer100m));
  const tss = ((durationSec * Math.pow(intensityFactor, 3)) / 3600) * 100;
  return {
    tss: Math.round(tss * 10) / 10,
    intensityFactor: Math.round(intensityFactor * 100) / 100,
  };
}

/**
 * Calcule le hrTSS basé sur la fréquence cardiaque moyenne et la LTHR
 */
export function calculateHrTss(
  durationSec: number,
  avgHr: number,
  lthrBpm: number
): { tss: number; intensityFactor: number } {
  const safeLthr = lthrBpm > 0 ? lthrBpm : 170;
  const intensityFactor = Math.min(1.35, Math.max(0.4, avgHr / safeLthr));
  const tss = ((durationSec * Math.pow(intensityFactor, 2)) / 3600) * 100;
  return {
    tss: Math.round(tss * 10) / 10,
    intensityFactor: Math.round(intensityFactor * 100) / 100,
  };
}

/**
 * Orchestrateur de calcul physiologique pour une activité importée
 */
export function computePhysiologicalMetrics(params: {
  sport: SportType;
  durationSec: number;
  distanceM: number | null;
  elevationGainM: number | null;
  avgHr: number | null;
  avgPower: number | null;
  avgPaceSecPerKm: number | null;
  streams: StreamPoint[];
  settings: UserSettingsData;
}): {
  normalizedPower: number | null;
  tss: number | null;
  intensityFactor: number | null;
} {
  const {
    sport,
    durationSec,
    distanceM,
    elevationGainM,
    avgHr,
    avgPower,
    avgPaceSecPerKm,
    streams,
    settings,
  } = params;

  if (durationSec <= 0) {
    return { normalizedPower: null, tss: null, intensityFactor: null };
  }

  const np = calculateNormalizedPower(streams) ?? avgPower;

  // 1. Vélo avec capteur de puissance -> TSS (NP / FTP)
  if (sport === "bike" && np && np > 0) {
    const { tss, intensityFactor } = calculateBikeTss(durationSec, np, settings.ftpWatts);
    return { normalizedPower: np, tss, intensityFactor };
  }

  // 2. Course à pied avec allure valide (ou streams vitesse) -> rTSS (NGP prioritaire)
  if (sport === "run" && ((avgPaceSecPerKm && avgPaceSecPerKm > 0) || streams.length >= 15)) {
    const { tss, intensityFactor } = calculateRunRtss(
      durationSec,
      avgPaceSecPerKm ?? settings.thresholdPaceSecPerKm,
      elevationGainM ?? 0,
      distanceM ?? 0,
      settings.thresholdPaceSecPerKm,
      streams
    );
    return { normalizedPower: np, tss, intensityFactor };
  }

  // 2b. Natation avec distance/allure valide -> sTSS basé sur CSS
  if (sport === "swim") {
    const swimRes = calculateSwimStss(
      durationSec,
      distanceM,
      avgPaceSecPerKm,
      settings.swimCssSecPer100m
    );
    if (swimRes) {
      return { normalizedPower: np, tss: swimRes.tss, intensityFactor: swimRes.intensityFactor };
    }
  }

  // 3. Fallback universel avec fréquence cardiaque -> hrTSS
  if (avgHr && avgHr > 0) {
    const { tss, intensityFactor } = calculateHrTss(durationSec, avgHr, settings.lthrBpm);
    return { normalizedPower: np, tss, intensityFactor };
  }

  // 4. Estimation minimale unifiée basée sur la durée & discipline
  const tssPerHour = sport === "mobility" ? 20 : sport === "strength" ? 42 : 48;
  const fallbackTss = Math.round(((durationSec / 3600) * tssPerHour) * 10) / 10;
  return { normalizedPower: np, tss: fallbackTss, intensityFactor: 0.7 };
}

/**
 * Estime la durée totale (secondes) et le TSS cible d'une séance structurée planifiée
 */
export function estimatePlannedWorkoutLoad(
  sport: SportType,
  steps: WorkoutStep[],
  settings: UserSettingsData
): { estimatedDurationSec: number; estimatedDistanceM: number; estimatedTss: number } {
  let totalSec = 0;
  let totalDistM = 0;
  let weightedTss = 0;

  const evaluateStep = (step: WorkoutStep, multiplier: number) => {
    if (step.type === "repeat" && step.steps && step.steps.length > 0) {
      const reps = Math.max(1, step.repeatCount ?? 1);
      for (const child of step.steps) {
        evaluateStep(child, multiplier * reps);
      }
      return;
    }

    let stepSec = 0;
    let stepDist = 0;

    if (step.durationType === "time") {
      stepSec = step.durationValue;
      if (sport === "run") {
        const pace =
          step.targetType === "pace" && step.targetMin
            ? step.targetMin
            : settings.thresholdPaceSecPerKm * 1.15;
        stepDist = pace > 0 ? (stepSec / pace) * 1000 : 0;
      } else if (sport === "bike") {
        stepDist = (stepSec / 3600) * 30000; // ~30 km/h estimation
      } else if (sport === "swim") {
        stepDist = (stepSec / settings.swimCssSecPer100m) * 100;
      }
    } else if (step.durationType === "distance") {
      stepDist = step.durationValue;
      if (sport === "run") {
        const pace =
          step.targetType === "pace" && step.targetMin
            ? step.targetMin
            : settings.thresholdPaceSecPerKm * 1.1;
        stepSec = (stepDist / 1000) * pace;
      } else if (sport === "bike") {
        stepSec = (stepDist / 30000) * 3600;
      } else if (sport === "swim") {
        stepSec = (stepDist / 100) * settings.swimCssSecPer100m;
      } else {
        stepSec = 60;
      }
    } else {
      stepSec = 300; // 5 min par défaut pour "open"
    }

    // Estimation de l'IF du bloc (utilise le point médian [targetMin, targetMax] si les deux bornes existent)
    const targetMid =
      step.targetMin && step.targetMax && step.targetMax > 0
        ? (step.targetMin + step.targetMax) / 2
        : step.targetMin;

    let intensityFactor = 0.72;
    if (step.type === "warmup" || step.type === "cooldown") intensityFactor = 0.65;
    if (step.type === "recovery") intensityFactor = 0.55;
    if (step.type === "active") {
      if (step.targetType === "power" && targetMid) {
        const watts =
          step.targetUnit === "percent_ftp"
            ? (targetMid / 100) * settings.ftpWatts
            : targetMid;
        intensityFactor = watts / Math.max(50, settings.ftpWatts);
      } else if (step.targetType === "pace" && targetMid && targetMid > 0) {
        intensityFactor = settings.thresholdPaceSecPerKm / targetMid;
      } else if (step.targetType === "hr" && targetMid) {
        intensityFactor = targetMid / Math.max(100, settings.lthrBpm);
      } else {
        intensityFactor = 0.92;
      }
    }

    const blockSec = stepSec * multiplier;
    const blockDist = stepDist * multiplier;
    totalSec += blockSec;
    totalDistM += blockDist;
    weightedTss += ((blockSec * Math.pow(intensityFactor, 2)) / 3600) * 100;
  };

  for (const s of steps) {
    evaluateStep(s, 1);
  }

  return {
    estimatedDurationSec: Math.round(totalSec),
    estimatedDistanceM: Math.round(totalDistM),
    estimatedTss: Math.round(weightedTss * 10) / 10,
  };
}