import type {
  SportType,
  StreamPoint,
  ThresholdHistoryData,
  UserSettingsData,
  WorkoutPrecomputedAnalytics,
  WorkoutRecord,
  WorkoutStep,
} from "./types";
import { addDaysISO, getMondayOfWeek } from "./date-utils";
import {
  calculateNormalizedPower,
  calculateRunNgpSpeedMps,
  estimateStreamGrades,
  getEffectiveWorkoutTss,
} from "./metrics";
import { extractWorkoutSessionPrs } from "./records";
import {
  classifyHrToZoneIdx,
  classifyPaceToZoneIdx,
  classifyPowerToZoneIdx,
  classifyStreamPointToZoneIdx,
  classifySwimPaceToZoneIdx,
  computeThresholdsSignature,
  inferStepZone,
  resolveAthleteZones,
  resolveSettingsAtDate,
  ZONE_STYLES,
} from "./zones";

export const WORKOUT_ANALYTICS_VERSION = 2;

export interface DailyPmcPoint {
  date: string;
  shortDate: string;
  tss: number;
  plannedTss?: number;
  trimp: number;
  sRpe: number;
  ctl: number; // Fitness (tau = 42j, EWMA exacte)
  atl: number; // Fatigue (tau = 7j, EWMA exacte)
  tsb: number; // Forme = CTL_{t-1} - ATL_{t-1}
  acwr: number; // Ratio ATL / CTL
  isProjected?: boolean;
}

export interface Vector3DLoad {
  // Axe 1 : Métabolique & Cardiorespiratoire
  weeklyTrimp: number;
  avg28dWeeklyTrimp: number;
  weeklySrpe: number;
  weeklyTss: number;
  // Axe 2 : Mécanique & Tissulaire
  weeklyRunKm: number;
  avg28dWeeklyRunKm: number;
  weeklyElevationGainM: number;
  weeklyStrengthTonnageKg: number;
  // Axe 3 : Neuromusculaire & Glycolytique
  weeklyHighIntensityMin: number;
  weeklyHeavyStrengthSets: number;
}

export interface DecouplingEntry {
  workoutId: number;
  date: string;
  title: string;
  sport: SportType;
  durationMin: number;
  efFirstHalf: number;
  efSecondHalf: number;
  decouplingPercent: number;
  metricBasis: "Puissance/FC" | "Vitesse/FC";
}

export interface InterferenceAlert {
  dateA: string;
  workoutA: string;
  sportA: SportType;
  dateB: string;
  workoutB: string;
  sportB: SportType;
  sameDay: boolean;
  recommendation: string;
}

export interface MonotonyMetrics {
  weeklyMeanLoad: number;
  weeklyStdDev: number;
  monotony: number; // mu / sigma (> 2.0 = alerte)
  strain: number; // Charge totale * Monotonie
  status: "optimal" | "moderate" | "high_risk";
}

export type TidProfileType =
  | "polarized_strict"
  | "polarized"
  | "pyramidal"
  | "threshold"
  | "high_intensity"
  | "base_endurance"
  | "insufficient_data";

export interface TrainingZoneBucket {
  zone: "Z1" | "Z2" | "Z3";
  thresholdTag: string;
  label: string;
  shortLabel: string;
  color: string;
  darkColor: string;
  minutes: number;
  tss: number;
  timePercent: number;
  loadPercent: number;
}

export interface ZoneDistributionWindow {
  windowDays: 7 | 28 | 90;
  totalMinutes: number;
  totalTss: number;
  sessionsCount: number;
  streamBasedCount: number;
  zones: TrainingZoneBucket[];
  /** Regroupement 3 zones physiologiques (Seiler) */
  lowPct: number;      // Z1 (< LT1)
  moderatePct: number; // Z2 (LT1 - LT2)
  highPct: number;     // Z3 (> LT2)
  lowLoadPct: number;
  moderateLoadPct: number;
  highLoadPct: number;
  polarizationIndex: number | null; // Treff et al. log10(Z1 / Z2 * Z3 * 100)
  profile: TidProfileType;
  profileLabel: string;
  profileDescription: string;
}

export interface WeeklyZoneHistoryItem {
  weekStart: string;
  weekLabel: string;
  totalMinutes: number;
  totalTss: number;
  sessionsCount: number;
  z1Min: number;
  z2Min: number;
  z3Min: number;
  z1Pct: number;
  z2Pct: number;
  z3Pct: number;
  z1Tss: number;
  z2Tss: number;
  z3Tss: number;
}

export interface RpePhysioEntry {
  workoutId: number;
  date: string;
  title: string;
  sport: SportType;
  durationMin: number;
  rpe: number | null;
  sRpe: number;
  avgHr: number | null;
  tss: number | null;
  feelingNotes: string | null;
}

export interface RpePhysioSummary {
  avgRpe7d: number | null;
  avgRpe28d: number | null;
  weeklySrpe: number;
  avg28dWeeklySrpe: number;
  ratedCount28d: number;
  recentEntries: RpePhysioEntry[];
}

export interface AnalyticsSummary {
  pmcSeries: DailyPmcPoint[];
  /** Historique PMC étendu (jusqu'à 365 j + 14 j projetés via séances planifiées) */
  pmcHistoryFull?: DailyPmcPoint[];
  latestPmc: DailyPmcPoint;
  vector3d: Vector3DLoad;
  decouplingHistory: DecouplingEntry[];
  monotony: MonotonyMetrics;
  interferenceAlerts: InterferenceAlert[];
  zoneDistributions: Record<"7d" | "28d" | "90d", ZoneDistributionWindow>;
  zoneDistributionsBySport?: Partial<
    Record<"run" | "bike" | "swim", Record<"7d" | "28d" | "90d", ZoneDistributionWindow>>
  >;
  weeklyZoneHistory4w: WeeklyZoneHistoryItem[];
  rpeSummary: RpePhysioSummary;
  completedCount90d: number;
}

/**
 * Calcule le TRIMP de Banister (1975) :
 * TRIMP = D_min * deltaFCr * 0.64 * exp(1.92 * deltaFCr)
 */
export function computeBanisterTrimp(
  durationSec: number,
  avgHr: number | null,
  settings: UserSettingsData
): number {
  if (!avgHr || avgHr <= settings.restingHrBpm || durationSec <= 0) return 0;
  const hrReserve = Math.max(20, settings.maxHrBpm - settings.restingHrBpm);
  const deltaHr = Math.min(1.0, Math.max(0, (avgHr - settings.restingHrBpm) / hrReserve));
  const durationMin = durationSec / 60;
  const trimp = durationMin * deltaHr * 0.64 * Math.exp(1.92 * deltaHr);
  return Math.round(trimp * 10) / 10;
}

/**
 * Calcule le Session-RPE de Foster : sRPE = RPE_CR10 * D_min
 */
export function computeFosterSrpe(durationSec: number, rpe: number | null): number {
  if (!rpe || rpe <= 0 || durationSec <= 0) return 0;
  return Math.round(rpe * (durationSec / 60));
}

function hasHighIntensityIntervalStructure(
  steps: WorkoutStep[] | null | undefined,
  sport: SportType,
  settings?: UserSettingsData
): boolean {
  if (!steps || steps.length === 0) return false;
  const zones = resolveAthleteZones(settings);
  const check = (list: WorkoutStep[]): boolean => {
    for (const s of list) {
      if (s.type === "repeat" && s.steps && s.steps.length > 0) {
        if ((s.repeatCount ?? 1) >= 2 && check(s.steps)) return true;
      }
      if (s.type === "active") {
        const z = inferStepZone(s, sport, zones);
        if (z === "Z3") return true;
      }
    }
    return false;
  };
  return check(steps);
}

/**
 * Calcule le Découplage Aérobie (EF 1re moitié vs 2e moitié) à partir des streams.
 * - Exclut les séances fractionnées (structure HIIT ou variabilité CV > 0.32)
 * - Ignore les 10 premières minutes d'échauffement si durée >= 40 min
 * - Coupe strictement à la moitié temporelle (t_mid = (t_start + t_end) / 2)
 * - Utilise NP (vélo) ou NGP (course) sur chaque moitié, pondérés par dt
 */
export function computeAerobicDecoupling(
  workout: WorkoutRecord,
  streams: StreamPoint[],
  settings?: UserSettingsData
): DecouplingEntry | null {
  if (workout.sport !== "run" && workout.sport !== "bike") return null;
  const durationSec = workout.actualDurationSec ?? 0;
  if (durationSec < 1800 || streams.length < 40) return null; // Minimum 30 min

  // Exclure les séances de fractionné structuré haute intensité (découplage non interprétable)
  if (hasHighIntensityIntervalStructure(workout.structureJson, workout.sport, settings)) {
    return null;
  }

  const sorted = [...streams].filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
  if (sorted.length < 40) return null;

  const t0 = sorted[0].t;
  const tEnd = sorted[sorted.length - 1].t;
  const span = tEnd - t0;
  if (span < 1600) return null;

  // Ignorer les 10 premières minutes d'échauffement si la séance dure >= 40 min
  const analysisStartT = span >= 2400 ? t0 + 600 : t0;
  const analysisPts = sorted.filter((p) => p.t >= analysisStartT);
  if (analysisPts.length < 30) return null;

  const usePower =
    workout.sport === "bike" &&
    analysisPts.filter((p) => p.power !== null && p.power > 0 && p.hr !== null && p.hr > 60).length > 30;

  // Rejeter les séances très intermittentes (CV externe > 0.35 en course ou > 0.45 en vélo hors roues libres)
  const extVals = analysisPts
    .map((p) => (usePower ? p.power : p.speedMps))
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > (usePower ? 30 : 1.0));
  if (extVals.length < 25) return null;
  const extMean = extVals.reduce((a, b) => a + b, 0) / extVals.length;
  if (extMean <= 0) return null;
  const extVar = extVals.reduce((acc, v) => acc + Math.pow(v - extMean, 2), 0) / extVals.length;
  const extCv = Math.sqrt(extVar) / extMean;
  const maxAllowedCv = usePower ? 0.45 : 0.32;
  if (extCv > maxAllowedCv) return null;

  const tMid = (analysisPts[0].t + analysisPts[analysisPts.length - 1].t) / 2;
  const firstHalf = analysisPts.filter((p) => p.t < tMid);
  const secondHalf = analysisPts.filter((p) => p.t >= tMid);
  if (firstHalf.length < 15 || secondHalf.length < 15) return null;

  const computeHalfEf = (pts: StreamPoint[]): number | null => {
    let hrSum = 0;
    let hrDt = 0;
    let extFallbackSum = 0;
    let extFallbackDt = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const rawDt = i + 1 < pts.length ? pts[i + 1].t - pts[i].t : 1;
      const dt = rawDt > 0 && rawDt <= 15 ? rawDt : 1;

      if (p.hr !== null && p.hr >= 70 && p.hr <= 225) {
        hrSum += p.hr * dt;
        hrDt += dt;
      }

      if (usePower && p.power !== null && p.power >= 0) {
        extFallbackSum += p.power * dt;
        extFallbackDt += dt;
      } else if (!usePower && p.speedMps !== null && p.speedMps > 0.8) {
        extFallbackSum += p.speedMps * 60 * dt;
        extFallbackDt += dt;
      }
    }

    if (hrDt < 180 || extFallbackDt < 180) return null;
    const avgHr = hrSum / hrDt;
    if (avgHr <= 0) return null;

    let externalMetric: number | null = null;
    if (usePower) {
      externalMetric = calculateNormalizedPower(pts) ?? extFallbackSum / extFallbackDt;
    } else {
      const ngpMps = calculateRunNgpSpeedMps(pts);
      externalMetric = ngpMps && ngpMps > 0.8 ? ngpMps * 60 : extFallbackSum / extFallbackDt;
    }

    if (!externalMetric || externalMetric <= 0) return null;
    return externalMetric / avgHr;
  };

  const ef1 = computeHalfEf(firstHalf);
  const ef2 = computeHalfEf(secondHalf);
  if (!ef1 || !ef2 || ef1 <= 0) return null;

  const decoupling = ((ef1 - ef2) / ef1) * 100;

  return {
    workoutId: workout.id,
    date: workout.date,
    title: workout.title,
    sport: workout.sport,
    durationMin: Math.round(durationSec / 60),
    efFirstHalf: Math.round(ef1 * 100) / 100,
    efSecondHalf: Math.round(ef2 * 100) / 100,
    decouplingPercent: Math.round(decoupling * 10) / 10,
    metricBasis: usePower ? "Puissance/FC" : "Vitesse/FC",
  };
}

const ZONE_META: Array<{
  zone: "Z1" | "Z2" | "Z3";
  thresholdTag: string;
  label: string;
  shortLabel: string;
  color: string;
  darkColor: string;
  tssWeight: number;
}> = [
  {
    zone: "Z1",
    thresholdTag: "< LT1",
    label: ZONE_STYLES.Z1.name,
    shortLabel: ZONE_STYLES.Z1.shortLabel,
    color: ZONE_STYLES.Z1.hex,
    darkColor: ZONE_STYLES.Z1.darkHex,
    tssWeight: ZONE_STYLES.Z1.tssWeight,
  },
  {
    zone: "Z2",
    thresholdTag: "LT1–LT2",
    label: ZONE_STYLES.Z2.name,
    shortLabel: ZONE_STYLES.Z2.shortLabel,
    color: ZONE_STYLES.Z2.hex,
    darkColor: ZONE_STYLES.Z2.darkHex,
    tssWeight: ZONE_STYLES.Z2.tssWeight,
  },
  {
    zone: "Z3",
    thresholdTag: "> LT2",
    label: ZONE_STYLES.Z3.name,
    shortLabel: ZONE_STYLES.Z3.shortLabel,
    color: ZONE_STYLES.Z3.hex,
    darkColor: ZONE_STYLES.Z3.darkHex,
    tssWeight: ZONE_STYLES.Z3.tssWeight,
  },
];

export function classifyWorkoutZones(
  workout: WorkoutRecord,
  streams: StreamPoint[] | undefined,
  settings: UserSettingsData
): { zoneSec: [number, number, number]; usedStream: boolean } {
  const sig = computeThresholdsSignature(settings);
  if (
    workout.analyticsJson &&
    workout.analyticsJson.version === WORKOUT_ANALYTICS_VERSION &&
    workout.analyticsJson.thresholdsSig === sig &&
    Array.isArray(workout.analyticsJson.zoneSec) &&
    workout.analyticsJson.zoneSec.length === 3
  ) {
    return {
      zoneSec: [
        workout.analyticsJson.zoneSec[0],
        workout.analyticsJson.zoneSec[1],
        workout.analyticsJson.zoneSec[2],
      ],
      usedStream: workout.analyticsJson.usedStream,
    };
  }

  const zoneSec: [number, number, number] = [0, 0, 0];
  const athleteZones = resolveAthleteZones(settings);

  // 1. Calcul précis point par point sur les streams (modèle 3 zones <LT1 / LT1–LT2 / >LT2)
  if (streams && streams.length >= 10) {
    const grades = workout.sport === "run" ? estimateStreamGrades(streams) : null;
    const hasPowerMeter =
      workout.sport === "bike" &&
      streams.filter((p) => p.power !== null && p.power > 0).length >= 15;

    let validStreamSec = 0;
    for (let i = 0; i < streams.length; i++) {
      const p = streams[i];
      const nextT = i + 1 < streams.length ? streams[i + 1].t : p.t + 1;
      const dt = Math.min(30, Math.max(1, nextT - p.t));

      const zIdx = classifyStreamPointToZoneIdx(p, workout.sport, athleteZones, {
        grade: grades ? grades[i] : 0,
        swimCssSecPer100m: settings.swimCssSecPer100m,
        hasPowerMeter,
      });

      if (zIdx !== null) {
        zoneSec[zIdx] += dt;
        validStreamSec += dt;
      }
    }

    if (validStreamSec >= 60) {
      const actualDur = workout.actualDurationSec ?? validStreamSec;
      if (actualDur > 0 && Math.abs(actualDur - validStreamSec) / actualDur > 0.08) {
        const scale = actualDur / validStreamSec;
        for (let k = 0; k < 3; k++) zoneSec[k] *= scale;
      }
      return { zoneSec, usedStream: true };
    }
  }

  // 2. Fallback sur les métriques globales de la séance
  const dur = workout.actualDurationSec ?? workout.plannedDurationSec ?? 0;
  if (dur <= 0) return { zoneSec, usedStream: false };

  let primaryZone: 0 | 1 | 2 = 0; // Z1 (< LT1) par défaut
  if (workout.sport === "bike" && (workout.normalizedPower || workout.avgPower)) {
    const pwr = workout.normalizedPower ?? workout.avgPower ?? 0;
    primaryZone = classifyPowerToZoneIdx(pwr, athleteZones);
  } else if (workout.sport === "run" && workout.avgPaceSecPerKm && workout.avgPaceSecPerKm > 120) {
    primaryZone = classifyPaceToZoneIdx(workout.avgPaceSecPerKm, athleteZones);
  } else if (
    workout.sport === "swim" &&
    workout.actualDistanceM &&
    workout.actualDistanceM >= 100 &&
    dur > 0
  ) {
    const secPer100m = dur / (workout.actualDistanceM / 100);
    primaryZone = classifySwimPaceToZoneIdx(secPer100m, settings.swimCssSecPer100m);
  } else if (workout.avgHr && workout.avgHr > 60) {
    primaryZone = classifyHrToZoneIdx(workout.avgHr, workout.sport, athleteZones);
  } else if (workout.intensityFactor && workout.intensityFactor > 0) {
    primaryZone = workout.intensityFactor < 0.78 ? 0 : workout.intensityFactor <= 0.99 ? 1 : 2;
  } else if (workout.rpe && workout.rpe > 0) {
    if (workout.rpe <= 4) primaryZone = 0;
    else if (workout.rpe <= 6) primaryZone = 1;
    else primaryZone = 2;
  }

  // Pour les séances intenses sans stream (> LT2), on compte 35% d'échauffement/récup en Z1 (< LT1)
  if (primaryZone === 2) {
    zoneSec[0] += dur * 0.35;
    zoneSec[2] += dur * 0.65;
  } else if (primaryZone === 1) {
    zoneSec[0] += dur * 0.2;
    zoneSec[1] += dur * 0.8;
  } else {
    zoneSec[0] += dur;
  }

  return { zoneSec, usedStream: false };
}

/**
 * Pré-calcule toutes les métriques dérivées d'une séance (zones 3 niveaux, TRIMP,
 * découplage aérobie et PRs de séance) pour persistance dans `workouts.analytics_json`.
 */
export function computeWorkoutPrecomputedAnalytics(
  workout: WorkoutRecord,
  streams: StreamPoint[] | undefined,
  settingsAtDate: UserSettingsData
): WorkoutPrecomputedAnalytics {
  // Forcer le calcul frais (sans relire un ancien analyticsJson)
  const cleanWorkout: WorkoutRecord = { ...workout, analyticsJson: null };
  const { zoneSec, usedStream } = classifyWorkoutZones(cleanWorkout, streams, settingsAtDate);

  const durSec = workout.actualDurationSec ?? workout.plannedDurationSec ?? 0;
  const trimp = computeBanisterTrimp(durSec, workout.avgHr, settingsAtDate);

  const decEntry =
    streams && streams.length >= 40
      ? computeAerobicDecoupling(cleanWorkout, streams, settingsAtDate)
      : null;

  const sessionPrs = extractWorkoutSessionPrs(cleanWorkout, streams);

  return {
    version: WORKOUT_ANALYTICS_VERSION,
    zoneSec: [
      Math.round(zoneSec[0]),
      Math.round(zoneSec[1]),
      Math.round(zoneSec[2]),
    ],
    usedStream,
    trimp,
    decoupling: decEntry
      ? {
          efFirstHalf: decEntry.efFirstHalf,
          efSecondHalf: decEntry.efSecondHalf,
          decouplingPercent: decEntry.decouplingPercent,
          metricBasis: decEntry.metricBasis,
        }
      : null,
    sessionPrs,
    thresholdsSig: computeThresholdsSignature(settingsAtDate),
    computedAt: new Date().toISOString(),
  };
}

function classifyTidProfile(
  lowPct: number,
  moderatePct: number,
  highPct: number,
  totalMinutes: number
): {
  profile: TidProfileType;
  profileLabel: string;
  profileDescription: string;
  polarizationIndex: number | null;
} {
  if (totalMinutes < 30) {
    return {
      profile: "insufficient_data",
      profileLabel: "Données insuffisantes",
      profileDescription:
        "Complétez au moins 30 min d'endurance (course, vélo ou natation) sur cette période pour identifier votre modèle de répartition.",
      polarizationIndex: null,
    };
  }

  // Indice de polarisation de Treff et al. (2019) : PI = log10(Z1_2 / Z3 * Z4_5 * 100)
  let pi: number | null = null;
  if (highPct > 0 && lowPct > 0) {
    const z1 = lowPct / 100;
    const z2 = Math.max(0.01, moderatePct / 100);
    const z3 = highPct / 100;
    const rawPi = Math.log10((z1 / z2) * z3 * 100);
    pi = Math.round(rawPi * 100) / 100;
  }

  if (lowPct >= 90 && highPct < 5) {
    return {
      profile: "base_endurance",
      profileLabel: "Base aérobie / Volume",
      profileDescription:
        "Répartition quasi exclusivement sous LT1 (Z1). Idéal en reprise, fondation hivernale ou récupération, mais manque de stimulus haute intensité (> LT2) en phase spécifique.",
      polarizationIndex: pi,
    };
  }

  if (lowPct >= 75 && highPct >= 10 && moderatePct <= 8 && highPct > moderatePct && (pi === null || pi >= 2.0)) {
    return {
      profile: "polarized_strict",
      profileLabel: "Polarisé strict (80/20)",
      profileDescription:
        "Modèle polarisé pur (Seiler) : très fort socle en Z1 (< LT1), zone intermédiaire Z2 (LT1–LT2) minimale et intensités franches en Z3 (> LT2). Optimal pour développer VO2max tout en limitant la fatigue chronique.",
      polarizationIndex: pi,
    };
  }

  if (lowPct >= 70 && highPct > moderatePct && moderatePct < 15) {
    return {
      profile: "polarized",
      profileLabel: "Polarisé",
      profileDescription:
        "Distribution polarisée équilibrée : majorité du volume en Z1 (< LT1) avec davantage de travail intense en Z3 (> LT2) que en Z2 (LT1–LT2).",
      polarizationIndex: pi,
    };
  }

  if (lowPct >= 55 && lowPct > moderatePct && moderatePct >= highPct) {
    return {
      profile: "pyramidal",
      profileLabel: "Pyramidal",
      profileDescription:
        "Modèle pyramidal classique (Z1 > Z2 ≥ Z3) : solide socle sous LT1 complété par du tempo/allure spécifique (LT1–LT2) puis une pointe au-dessus de LT2.",
      polarizationIndex: pi,
    };
  }

  if (highPct >= 25) {
    return {
      profile: "high_intensity",
      profileLabel: "Haute intensité (HIIT)",
      profileDescription:
        "Part élevée au-dessus de LT2 (Z3 ≥ 25 %). Pertinent sur un bloc choc court, mais à surveiller pour préserver la fraîcheur.",
      polarizationIndex: pi,
    };
  }

  return {
    profile: "threshold",
    profileLabel: "Seuil / Zone modérée",
    profileDescription:
      "Forte proportion entre LT1 et LT2 (Z2). Utile pour l'allure spécifique marathon/semi, mais attention à la fatigue cumulative de la zone intermédiaire.",
    polarizationIndex: pi,
  };
}

function buildZoneDistributionWindow(
  windowDays: 7 | 28 | 90,
  todayStr: string,
  completedWorkouts: WorkoutRecord[],
  streamsByWorkoutId: Record<number, StreamPoint[]>,
  settings: UserSettingsData,
  thresholdHistory?: ThresholdHistoryData[],
  sportFilter?: "run" | "bike" | "swim"
): ZoneDistributionWindow {
  const startDate = addDaysISO(todayStr, -(windowDays - 1));
  const endurance = completedWorkouts.filter((w) => {
    if (w.date < startDate || w.date > todayStr) return false;
    if (sportFilter) return w.sport === sportFilter;
    return w.sport === "run" || w.sport === "bike" || w.sport === "swim";
  });

  const totalZoneSec: [number, number, number] = [0, 0, 0];
  const totalZoneTss: [number, number, number] = [0, 0, 0];
  let streamBasedCount = 0;

  for (const w of endurance) {
    const settingsAtDate = resolveSettingsAtDate(w.date, settings, thresholdHistory);
    const { zoneSec, usedStream } = classifyWorkoutZones(
      w,
      streamsByWorkoutId[w.id],
      settingsAtDate
    );
    if (usedStream) streamBasedCount++;

    const workoutTss = getEffectiveWorkoutTss(w);

    let weightedSum = 0;
    for (let k = 0; k < 3; k++) {
      weightedSum += zoneSec[k] * ZONE_META[k].tssWeight;
    }

    for (let k = 0; k < 3; k++) {
      totalZoneSec[k] += zoneSec[k];
      if (weightedSum > 0 && workoutTss > 0) {
        totalZoneTss[k] += workoutTss * ((zoneSec[k] * ZONE_META[k].tssWeight) / weightedSum);
      }
    }
  }

  const sumSec = totalZoneSec.reduce((a, b) => a + b, 0);
  const sumTss = totalZoneTss.reduce((a, b) => a + b, 0);
  const totalMinutes = Math.round(sumSec / 60);

  const zones: TrainingZoneBucket[] = ZONE_META.map((meta, idx) => {
    const minutes = Math.round((totalZoneSec[idx] / 60) * 10) / 10;
    const tss = Math.round(totalZoneTss[idx] * 10) / 10;
    const timePercent = sumSec > 0 ? Math.round((totalZoneSec[idx] / sumSec) * 1000) / 10 : 0;
    const loadPercent = sumTss > 0 ? Math.round((totalZoneTss[idx] / sumTss) * 1000) / 10 : 0;
    return {
      zone: meta.zone,
      thresholdTag: meta.thresholdTag,
      label: meta.label,
      shortLabel: meta.shortLabel,
      color: meta.color,
      darkColor: meta.darkColor,
      minutes,
      tss,
      timePercent,
      loadPercent,
    };
  });

  const lowPct = zones[0].timePercent;
  const moderatePct = zones[1].timePercent;
  const highPct = zones[2].timePercent;

  const lowLoadPct = zones[0].loadPercent;
  const moderateLoadPct = zones[1].loadPercent;
  const highLoadPct = zones[2].loadPercent;

  const tid = classifyTidProfile(lowPct, moderatePct, highPct, totalMinutes);

  return {
    windowDays,
    totalMinutes,
    totalTss: Math.round(sumTss),
    sessionsCount: endurance.length,
    streamBasedCount,
    zones,
    lowPct,
    moderatePct,
    highPct,
    lowLoadPct,
    moderateLoadPct,
    highLoadPct,
    polarizationIndex: tid.polarizationIndex,
    profile: tid.profile,
    profileLabel: tid.profileLabel,
    profileDescription: tid.profileDescription,
  };
}

/**
 * Orchestre le calcul complet sur l'historique disponible (jusqu'à 365+ jours) + projection 14 j.
 */
export function buildAnalyticsSummary(params: {
  todayStr: string;
  workouts90d: WorkoutRecord[];
  streamsByWorkoutId: Record<number, StreamPoint[]>;
  settings: UserSettingsData;
  thresholdHistory?: ThresholdHistoryData[];
}): AnalyticsSummary {
  const { todayStr, workouts90d, streamsByWorkoutId, settings, thresholdHistory } = params;

  const completed = workouts90d.filter((w) => w.status === "completed");
  const completedByDate = new Map<string, WorkoutRecord[]>();
  const plannedByDate = new Map<string, WorkoutRecord[]>();

  let earliestCompletedDate = addDaysISO(todayStr, -89);
  for (const w of workouts90d) {
    if (w.status === "completed") {
      if (w.date < earliestCompletedDate) {
        earliestCompletedDate = w.date;
      }
      const list = completedByDate.get(w.date) ?? [];
      list.push(w);
      completedByDate.set(w.date, list);
    } else if (w.status === "planned" && w.date >= todayStr) {
      const list = plannedByDate.get(w.date) ?? [];
      list.push(w);
      plannedByDate.set(w.date, list);
    }
  }

  // Limiter le warmup PMC à 450 jours maximum avant aujourd'hui
  const maxStart = addDaysISO(todayStr, -450);
  const startDate = earliestCompletedDate < maxStart ? maxStart : earliestCompletedDate;
  const totalHistDays =
    Math.round(
      (Date.parse(`${todayStr}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000
    ) + 1;

  // 1. Calcul quotidien CTL (tau=42) / ATL (tau=7) / TSB avec EWMA exacte
  const kCtl = 1 - Math.exp(-1 / 42);
  const kAtl = 1 - Math.exp(-1 / 7);
  let ctl = 0;
  let atl = 0;
  const fullPmc: DailyPmcPoint[] = [];

  for (let i = 0; i < totalHistDays; i++) {
    const d = addDaysISO(startDate, i);
    const dayWorkouts = completedByDate.get(d) ?? [];

    let dayTss = 0;
    let dayTrimp = 0;
    let daySrpe = 0;

    for (const w of dayWorkouts) {
      const dur = w.actualDurationSec ?? w.plannedDurationSec ?? 0;
      const settingsAtDate = resolveSettingsAtDate(w.date, settings, thresholdHistory);
      dayTss += getEffectiveWorkoutTss(w);
      dayTrimp +=
        w.analyticsJson?.trimp ?? computeBanisterTrimp(dur, w.avgHr, settingsAtDate);
      daySrpe += computeFosterSrpe(dur, w.rpe);
    }

    const tsb = Math.round((ctl - atl) * 10) / 10;
    ctl = ctl + (dayTss - ctl) * kCtl;
    atl = atl + (dayTss - atl) * kAtl;
    const acwr = ctl > 5 ? Math.round((atl / ctl) * 100) / 100 : 1.0;

    fullPmc.push({
      date: d,
      shortDate: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
      tss: Math.round(dayTss),
      trimp: Math.round(dayTrimp),
      sRpe: Math.round(daySrpe),
      ctl: Math.round(ctl * 10) / 10,
      atl: Math.round(atl * 10) / 10,
      tsb,
      acwr,
      isProjected: false,
    });
  }

  const latestPmc = fullPmc[fullPmc.length - 1] ?? {
    date: todayStr,
    shortDate: `${todayStr.slice(8, 10)}/${todayStr.slice(5, 7)}`,
    tss: 0,
    trimp: 0,
    sRpe: 0,
    ctl: 0,
    atl: 0,
    tsb: 0,
    acwr: 1,
    isProjected: false,
  };

  // Projection PMC sur les 14 prochains jours via plannedTss
  const projectedPmc: DailyPmcPoint[] = [];
  let projCtl = ctl;
  let projAtl = atl;
  for (let offset = 1; offset <= 14; offset++) {
    const d = addDaysISO(todayStr, offset);
    const dayPlanned = plannedByDate.get(d) ?? [];
    let dayPlannedTss = 0;
    for (const w of dayPlanned) {
      if (w.plannedTss && w.plannedTss > 0) {
        dayPlannedTss += w.plannedTss;
      } else if (w.plannedDurationSec && w.plannedDurationSec > 0) {
        dayPlannedTss += getEffectiveWorkoutTss({ ...w, tss: null, actualDurationSec: w.plannedDurationSec });
      }
    }

    const tsb = Math.round((projCtl - projAtl) * 10) / 10;
    projCtl = projCtl + (dayPlannedTss - projCtl) * kCtl;
    projAtl = projAtl + (dayPlannedTss - projAtl) * kAtl;
    const acwr = projCtl > 5 ? Math.round((projAtl / projCtl) * 100) / 100 : 1.0;

    projectedPmc.push({
      date: d,
      shortDate: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
      tss: 0,
      plannedTss: Math.round(dayPlannedTss),
      trimp: 0,
      sRpe: 0,
      ctl: Math.round(projCtl * 10) / 10,
      atl: Math.round(projAtl * 10) / 10,
      tsb,
      acwr,
      isProjected: true,
    });
  }

  // On expose les 42 derniers jours sur pmcSeries (compatibilité) et jusqu'à 365 j + 14 j projetés sur pmcHistoryFull
  const pmcSeries = fullPmc.slice(-42);
  const pmcHistoryFull = [...fullPmc.slice(-365), ...projectedPmc];

  // 2. Architecture vectorielle 3D (7 derniers jours vs moyenne hebdo sur 28 jours)
  const date7dAgo = addDaysISO(todayStr, -6);
  const date28dAgo = addDaysISO(todayStr, -27);
  const date90dAgo = addDaysISO(todayStr, -89);

  const w7d = completed.filter((w) => w.date >= date7dAgo && w.date <= todayStr);
  const w28d = completed.filter((w) => w.date >= date28dAgo && w.date <= todayStr);
  const completed90d = completed.filter((w) => w.date >= date90dAgo && w.date <= todayStr);

  const sumTrimp = (list: WorkoutRecord[]) =>
    list.reduce((acc, w) => {
      const sAtDate = resolveSettingsAtDate(w.date, settings, thresholdHistory);
      return (
        acc +
        (w.analyticsJson?.trimp ??
          computeBanisterTrimp(w.actualDurationSec ?? 0, w.avgHr, sAtDate))
      );
    }, 0);

  const sumRunKm = (list: WorkoutRecord[]) =>
    list
      .filter((w) => w.sport === "run")
      .reduce((acc, w) => acc + (w.actualDistanceM ?? 0) / 1000, 0);

  let weeklyStrengthTonnageKg = 0;
  let weeklyHeavyStrengthSets = 0;
  let weeklyHighIntensityMin = 0;

  for (const w of w7d) {
    if (w.sport === "run" || w.sport === "bike" || w.sport === "swim") {
      const sAtDate = resolveSettingsAtDate(w.date, settings, thresholdHistory);
      const { zoneSec } = classifyWorkoutZones(w, streamsByWorkoutId[w.id], sAtDate);
      weeklyHighIntensityMin += zoneSec[2] / 60;
    }
    if (w.strengthJson) {
      for (const item of w.strengthJson) {
        const repsNum = parseInt(item.reps, 10) || 8;
        if (item.loadKg && item.loadKg > 0) {
          weeklyStrengthTonnageKg += item.sets * repsNum * item.loadKg;
        }
        if (repsNum <= 6) {
          weeklyHeavyStrengthSets += item.sets;
        }
      }
    }
  }

  const vector3d: Vector3DLoad = {
    weeklyTrimp: Math.round(sumTrimp(w7d)),
    avg28dWeeklyTrimp: Math.round(sumTrimp(w28d) / 4),
    weeklySrpe: w7d.reduce((acc, w) => acc + computeFosterSrpe(w.actualDurationSec ?? 0, w.rpe), 0),
    weeklyTss: Math.round(w7d.reduce((acc, w) => acc + getEffectiveWorkoutTss(w), 0)),
    weeklyRunKm: Math.round(sumRunKm(w7d) * 10) / 10,
    avg28dWeeklyRunKm: Math.round((sumRunKm(w28d) / 4) * 10) / 10,
    weeklyElevationGainM: Math.round(w7d.reduce((acc, w) => acc + (w.elevationGainM ?? 0), 0)),
    weeklyStrengthTonnageKg: Math.round(weeklyStrengthTonnageKg),
    weeklyHighIntensityMin: Math.round(weeklyHighIntensityMin),
    weeklyHeavyStrengthSets,
  };

  // 3. Monotonie et Contrainte de Foster sur les 7 derniers jours
  const last7DailyTss = fullPmc.slice(-7).map((d) => d.tss);
  const total7Tss = last7DailyTss.reduce((a, b) => a + b, 0);
  const mean7 = total7Tss / 7;
  const variance7 =
    last7DailyTss.reduce((acc, val) => acc + Math.pow(val - mean7, 2), 0) / 7;
  const stdDev7 = Math.sqrt(variance7);
  const monotonyRaw = stdDev7 > 0.5 ? mean7 / stdDev7 : mean7 > 0 ? 2.5 : 0;
  const monotony = Math.round(monotonyRaw * 100) / 100;
  const strain = Math.round(total7Tss * monotony);

  const monotonyMetrics: MonotonyMetrics = {
    weeklyMeanLoad: Math.round(mean7 * 10) / 10,
    weeklyStdDev: Math.round(stdDev7 * 10) / 10,
    monotony,
    strain,
    status: monotony > 2.0 ? "high_risk" : monotony > 1.5 ? "moderate" : "optimal",
  };

  // 4. Découplage aérobie sur les dernières séances d'endurance (pré-calculé prioritaire)
  const decouplingHistory: DecouplingEntry[] = [];
  const recentEndurance = [...completed90d]
    .filter((w) => w.sport === "run" || w.sport === "bike")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 20);

  for (const w of recentEndurance) {
    if (w.analyticsJson && w.analyticsJson.version === WORKOUT_ANALYTICS_VERSION) {
      const dec = w.analyticsJson.decoupling;
      if (dec) {
        decouplingHistory.push({
          workoutId: w.id,
          date: w.date,
          title: w.title,
          sport: w.sport,
          durationMin: Math.round((w.actualDurationSec ?? w.plannedDurationSec ?? 0) / 60),
          efFirstHalf: dec.efFirstHalf,
          efSecondHalf: dec.efSecondHalf,
          decouplingPercent: dec.decouplingPercent,
          metricBasis: dec.metricBasis,
        });
      }
      continue;
    }

    const pts = streamsByWorkoutId[w.id];
    if (pts && pts.length > 0) {
      const sAtDate = resolveSettingsAtDate(w.date, settings, thresholdHistory);
      const entry = computeAerobicDecoupling(w, pts, sAtDate);
      if (entry) decouplingHistory.push(entry);
    }
  }

  // 5. Détection d'effet d'interférence (Hickson : Endurance intense vs Musculation sur 14 jours)
  const date14dWindowStart = addDaysISO(todayStr, -7);
  const date14dWindowEnd = addDaysISO(todayStr, 7);
  const windowWorkouts = workouts90d.filter(
    (w) => w.date >= date14dWindowStart && w.date <= date14dWindowEnd
  );

  const strengthSessions = windowWorkouts.filter((w) => w.sport === "strength");
  const intenseEnduranceSessions = windowWorkouts.filter((w) => {
    if (w.sport !== "run" && w.sport !== "bike" && w.sport !== "swim") return false;
    const isHighIf = (w.intensityFactor ?? 0) >= 0.88;
    const zonesAtDate = resolveAthleteZones(
      resolveSettingsAtDate(w.date, settings, thresholdHistory)
    );
    const hasHardBlocks = Boolean(
      w.structureJson?.some((s) => {
        if (s.type === "repeat" && s.steps) {
          return s.steps.some(
            (child) => child.type === "active" && inferStepZone(child, w.sport, zonesAtDate) !== "Z1"
          );
        }
        return s.type === "active" && inferStepZone(s, w.sport, zonesAtDate) !== "Z1";
      })
    );
    return isHighIf || hasHardBlocks;
  });

  const interferenceAlerts: InterferenceAlert[] = [];
  for (const str of strengthSessions) {
    for (const endu of intenseEnduranceSessions) {
      const sameDay = str.date === endu.date;
      const nextDay = addDaysISO(str.date, 1) === endu.date || addDaysISO(endu.date, 1) === str.date;
      if (sameDay || nextDay) {
        interferenceAlerts.push({
          dateA: endu.date,
          workoutA: endu.title,
          sportA: endu.sport,
          dateB: str.date,
          workoutB: str.title,
          sportB: str.sport,
          sameDay,
          recommendation: sameDay
            ? "Même journée : placer l'endurance clé le matin, recharger en glucides/protéines, et espacer la musculation d'au moins 6h (inhiber l'antagonisme AMPK -> mTORC1)."
            : "Jours consécutifs : privilégier des charges neurales lourdes à faible volume (3-5 reps, 80-90% 1RM) pour limiter les DOMS avant la séance clé.",
        });
      }
    }
  }

  // 6. Répartition par zones d'entraînement & modèle TID (7j / 28j / 90j) global + par sport
  const zoneDistributions = {
    "7d": buildZoneDistributionWindow(7, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory),
    "28d": buildZoneDistributionWindow(28, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory),
    "90d": buildZoneDistributionWindow(90, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory),
  };

  const zoneDistributionsBySport: NonNullable<AnalyticsSummary["zoneDistributionsBySport"]> = {
    run: {
      "7d": buildZoneDistributionWindow(7, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "run"),
      "28d": buildZoneDistributionWindow(28, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "run"),
      "90d": buildZoneDistributionWindow(90, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "run"),
    },
    bike: {
      "7d": buildZoneDistributionWindow(7, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "bike"),
      "28d": buildZoneDistributionWindow(28, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "bike"),
      "90d": buildZoneDistributionWindow(90, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "bike"),
    },
    swim: {
      "7d": buildZoneDistributionWindow(7, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "swim"),
      "28d": buildZoneDistributionWindow(28, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "swim"),
      "90d": buildZoneDistributionWindow(90, todayStr, completed90d, streamsByWorkoutId, settings, thresholdHistory, "swim"),
    },
  };

  // 7. Distribution des zones semaine par semaine sur les 4 dernières semaines (S-3 -> Sem. actuelle)
  const currentMonday = getMondayOfWeek(todayStr);
  const weeklyZoneHistory4w: WeeklyZoneHistoryItem[] = [];

  for (let offset = -3; offset <= 0; offset++) {
    const wkStart = addDaysISO(currentMonday, offset * 7);
    const wkEnd = addDaysISO(wkStart, 6);
    const wkEndurance = completed90d.filter(
      (w) =>
        w.date >= wkStart &&
        w.date <= wkEnd &&
        (w.sport === "run" || w.sport === "bike" || w.sport === "swim")
    );

    const zSec: [number, number, number] = [0, 0, 0];
    const zTss: [number, number, number] = [0, 0, 0];

    for (const w of wkEndurance) {
      const sAtDate = resolveSettingsAtDate(w.date, settings, thresholdHistory);
      const { zoneSec } = classifyWorkoutZones(w, streamsByWorkoutId[w.id], sAtDate);
      const workoutTss = getEffectiveWorkoutTss(w);
      let wSum = 0;
      for (let k = 0; k < 3; k++) wSum += zoneSec[k] * ZONE_META[k].tssWeight;
      for (let k = 0; k < 3; k++) {
        zSec[k] += zoneSec[k];
        if (wSum > 0 && workoutTss > 0) {
          zTss[k] += workoutTss * ((zoneSec[k] * ZONE_META[k].tssWeight) / wSum);
        }
      }
    }

    const sumSec = zSec.reduce((a, b) => a + b, 0);
    const sumTss = zTss.reduce((a, b) => a + b, 0);
    const pct = (idx: number) =>
      sumSec > 0 ? Math.round((zSec[idx] / sumSec) * 1000) / 10 : 0;
    const mins = (idx: number) => Math.round(zSec[idx] / 60);

    weeklyZoneHistory4w.push({
      weekStart: wkStart,
      weekLabel:
        offset === 0
          ? `Actuelle (${wkStart.slice(8, 10)}/${wkStart.slice(5, 7)})`
          : `Sem. ${wkStart.slice(8, 10)}/${wkStart.slice(5, 7)}`,
      totalMinutes: Math.round(sumSec / 60),
      totalTss: Math.round(sumTss),
      sessionsCount: wkEndurance.length,
      z1Min: mins(0),
      z2Min: mins(1),
      z3Min: mins(2),
      z1Pct: pct(0),
      z2Pct: pct(1),
      z3Pct: pct(2),
      z1Tss: Math.round(zTss[0]),
      z2Tss: Math.round(zTss[1]),
      z3Tss: Math.round(zTss[2]),
    });
  }

  // 8. Synthèse Physiologie & Ressenti (RPE / sRPE)
  const rated7d = w7d.filter((w) => w.rpe && w.rpe > 0);
  const rated28d = w28d.filter((w) => w.rpe && w.rpe > 0);
  const avgRpe7d =
    rated7d.length > 0
      ? Math.round((rated7d.reduce((a, w) => a + (w.rpe ?? 0), 0) / rated7d.length) * 10) / 10
      : null;
  const avgRpe28d =
    rated28d.length > 0
      ? Math.round((rated28d.reduce((a, w) => a + (w.rpe ?? 0), 0) / rated28d.length) * 10) / 10
      : null;
  const totalSrpe28d = w28d.reduce(
    (acc, w) => acc + computeFosterSrpe(w.actualDurationSec ?? w.plannedDurationSec ?? 0, w.rpe),
    0
  );

  const recentRpeEntries: RpePhysioEntry[] = [...completed90d]
    .filter((w) => (w.rpe && w.rpe > 0) || Boolean(w.feelingNotes) || Boolean(w.avgHr))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 15)
    .map((w) => {
      const durSec = w.actualDurationSec ?? w.plannedDurationSec ?? 0;
      return {
        workoutId: w.id,
        date: w.date,
        title: w.title,
        sport: w.sport,
        durationMin: Math.round(durSec / 60),
        rpe: w.rpe,
        sRpe: computeFosterSrpe(durSec, w.rpe),
        avgHr: w.avgHr,
        tss: w.tss ? Math.round(w.tss) : null,
        feelingNotes: w.feelingNotes,
      };
    });

  const rpeSummary: RpePhysioSummary = {
    avgRpe7d,
    avgRpe28d,
    weeklySrpe: vector3d.weeklySrpe,
    avg28dWeeklySrpe: Math.round(totalSrpe28d / 4),
    ratedCount28d: rated28d.length,
    recentEntries: recentRpeEntries,
  };

  return {
    pmcSeries,
    pmcHistoryFull,
    latestPmc,
    vector3d,
    decouplingHistory,
    monotony: monotonyMetrics,
    interferenceAlerts,
    zoneDistributions,
    zoneDistributionsBySport,
    weeklyZoneHistory4w,
    rpeSummary,
    completedCount90d: completed90d.length,
  };
}