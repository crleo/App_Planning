import type { SportType, StreamPoint, UserSettingsData, WorkoutStep } from "./types";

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
  const intensityFactor = normalizedPower / safeFtp;
  const tss = ((durationSec * normalizedPower * intensityFactor) / (safeFtp * 3600)) * 100;
  return {
    tss: Math.round(tss * 10) / 10,
    intensityFactor: Math.round(intensityFactor * 100) / 100,
  };
}

/**
 * Calcule le rTSS Course à pied basé sur l'allure moyenne (ou ajustée au dénivelé) vs allure seuil
 */
export function calculateRunRtss(
  durationSec: number,
  avgPaceSecPerKm: number,
  elevationGainM: number,
  distanceM: number,
  thresholdPaceSecPerKm: number
): { tss: number; intensityFactor: number } {
  const safeThresholdPace = thresholdPaceSecPerKm > 0 ? thresholdPaceSecPerKm : 255;

  // Ajustement léger NGP (Normalized Graded Pace) : ~10m D+ équivaut à ~45m plat en coût énergétique
  const effectiveDistanceM = distanceM + Math.max(0, elevationGainM) * 4.5;
  const effectivePaceSecPerKm =
    effectiveDistanceM > 0 && durationSec > 0
      ? durationSec / (effectiveDistanceM / 1000)
      : avgPaceSecPerKm;

  // Vitesse seuil / vitesse effective = allure effective / allure seuil -> inversé car vitesse = 1000 / allure
  const thresholdSpeed = 1000 / safeThresholdPace;
  const effectiveSpeed = effectivePaceSecPerKm > 0 ? 1000 / effectivePaceSecPerKm : thresholdSpeed;

  const intensityFactor = Math.min(1.5, Math.max(0.4, effectiveSpeed / thresholdSpeed));
  const tss = ((durationSec * Math.pow(intensityFactor, 2)) / 3600) * 100;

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

  // 2. Course à pied avec allure valide -> rTSS
  if (sport === "run" && avgPaceSecPerKm && avgPaceSecPerKm > 0) {
    const { tss, intensityFactor } = calculateRunRtss(
      durationSec,
      avgPaceSecPerKm,
      elevationGainM ?? 0,
      distanceM ?? 0,
      settings.thresholdPaceSecPerKm
    );
    return { normalizedPower: np, tss, intensityFactor };
  }

  // 3. Fallback universel avec fréquence cardiaque -> hrTSS
  if (avgHr && avgHr > 0) {
    const { tss, intensityFactor } = calculateHrTss(durationSec, avgHr, settings.lthrBpm);
    return { normalizedPower: np, tss, intensityFactor };
  }

  // 4. Estimation minimale basée sur la durée (50 TSS/h par défaut)
  const fallbackTss = Math.round(((durationSec / 3600) * 50) * 10) / 10;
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

    // Estimation de l'IF du bloc
    let intensityFactor = 0.72;
    if (step.type === "warmup" || step.type === "cooldown") intensityFactor = 0.65;
    if (step.type === "recovery") intensityFactor = 0.55;
    if (step.type === "active") {
      if (step.targetType === "power" && step.targetMin) {
        const watts =
          step.targetUnit === "percent_ftp"
            ? (step.targetMin / 100) * settings.ftpWatts
            : step.targetMin;
        intensityFactor = watts / settings.ftpWatts;
      } else if (step.targetType === "pace" && step.targetMin && step.targetMin > 0) {
        intensityFactor = settings.thresholdPaceSecPerKm / step.targetMin;
      } else if (step.targetType === "hr" && step.targetMin) {
        intensityFactor = step.targetMin / settings.lthrBpm;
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