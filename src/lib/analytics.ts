import type { SportType, StreamPoint, UserSettingsData, WorkoutRecord } from "./types";
import { addDaysISO, getMondayOfWeek } from "./date-utils";
import {
  classifyHrToZoneIdx,
  classifyPaceToZoneIdx,
  classifyPowerToZoneIdx,
  classifyStreamPointToZoneIdx,
  resolveAthleteZones,
} from "./zones";

export interface DailyPmcPoint {
  date: string;
  shortDate: string;
  tss: number;
  trimp: number;
  sRpe: number;
  ctl: number; // Fitness (tau = 42j)
  atl: number; // Fatigue (tau = 7j)
  tsb: number; // Forme = CTL_{t-1} - ATL_{t-1}
  acwr: number; // Ratio ATL / CTL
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
  zone: "Z1" | "Z2" | "Z3" | "Z4" | "Z5";
  label: string;
  shortLabel: string;
  color: string;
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
  lowPct: number; // Z1 + Z2 (< VT1)
  moderatePct: number; // Z3 (VT1 - VT2)
  highPct: number; // Z4 + Z5 (> VT2)
  lowLoadPct: number;
  moderateLoadPct: number;
  highLoadPct: number;
  polarizationIndex: number | null; // Treff et al. log10(Z1_2 / Z3 * Z4_5)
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
  z4Min: number;
  z5Min: number;
  z1Pct: number;
  z2Pct: number;
  z3Pct: number;
  z4Pct: number;
  z5Pct: number;
  z1Tss: number;
  z2Tss: number;
  z3Tss: number;
  z4Tss: number;
  z5Tss: number;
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
  latestPmc: DailyPmcPoint;
  vector3d: Vector3DLoad;
  decouplingHistory: DecouplingEntry[];
  monotony: MonotonyMetrics;
  interferenceAlerts: InterferenceAlert[];
  zoneDistributions: Record<"7d" | "28d" | "90d", ZoneDistributionWindow>;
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

/**
 * Calcule le Découplage Aérobie (EF 1re moitié vs 2e moitié) à partir des streams
 * EF = (Puissance ou Vitesse m/min) / FC
 */
export function computeAerobicDecoupling(
  workout: WorkoutRecord,
  streams: StreamPoint[]
): DecouplingEntry | null {
  if (workout.sport !== "run" && workout.sport !== "bike") return null;
  const durationSec = workout.actualDurationSec ?? 0;
  if (durationSec < 1800 || streams.length < 40) return null; // Minimum 30 min

  const midIndex = Math.floor(streams.length / 2);
  const firstHalf = streams.slice(0, midIndex);
  const secondHalf = streams.slice(midIndex);

  const usePower =
    workout.sport === "bike" &&
    streams.filter((p) => p.power !== null && p.power > 0 && p.hr !== null && p.hr > 60).length > 30;

  const computeHalfEf = (pts: StreamPoint[]): number | null => {
    const valid = pts.filter((p) => {
      if (!p.hr || p.hr < 70) return false;
      if (usePower) return p.power !== null && p.power > 0;
      return p.speedMps !== null && p.speedMps > 0.8;
    });
    if (valid.length < 15) return null;

    const avgExternal =
      valid.reduce((acc, p) => {
        if (usePower) return acc + (p.power ?? 0);
        return acc + (p.speedMps ?? 0) * 60; // m/min
      }, 0) / valid.length;

    const avgHr = valid.reduce((acc, p) => acc + (p.hr ?? 0), 0) / valid.length;
    if (avgHr <= 0) return null;
    return avgExternal / avgHr;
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
  zone: "Z1" | "Z2" | "Z3" | "Z4" | "Z5";
  label: string;
  shortLabel: string;
  color: string;
  tssWeight: number;
}> = [
  { zone: "Z1", label: "Z1 • Récupération", shortLabel: "Z1 Récup", color: "#94a3b8", tssWeight: 0.25 },
  { zone: "Z2", label: "Z2 • Endurance (EF)", shortLabel: "Z2 Endur.", color: "#0ea5e9", tssWeight: 0.46 },
  { zone: "Z3", label: "Z3 • Tempo / Modérée", shortLabel: "Z3 Tempo", color: "#10b981", tssWeight: 0.69 },
  { zone: "Z4", label: "Z4 • Seuil (LT2)", shortLabel: "Z4 Seuil", color: "#f59e0b", tssWeight: 0.94 },
  { zone: "Z5", label: "Z5 • VO2max / Anaérobie", shortLabel: "Z5 VO2max", color: "#f43f5e", tssWeight: 1.25 },
];

function classifyRatioToZone(ratio: number, thresholds: [number, number, number, number]): 0 | 1 | 2 | 3 | 4 {
  if (ratio < thresholds[0]) return 0;
  if (ratio < thresholds[1]) return 1;
  if (ratio < thresholds[2]) return 2;
  if (ratio < thresholds[3]) return 3;
  return 4;
}

function classifyWorkoutZones(
  workout: WorkoutRecord,
  streams: StreamPoint[] | undefined,
  settings: UserSettingsData
): { zoneSec: [number, number, number, number, number]; usedStream: boolean } {
  const zoneSec: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const athleteZones = resolveAthleteZones(settings);

  // 1. Calcul précis point par point sur les streams en utilisant les zones personnalisées de l'athlète
  if (streams && streams.length >= 10) {
    let validStreamSec = 0;
    for (let i = 0; i < streams.length; i++) {
      const p = streams[i];
      const nextT = i + 1 < streams.length ? streams[i + 1].t : p.t + 1;
      const dt = Math.min(30, Math.max(1, nextT - p.t));

      const zIdx = classifyStreamPointToZoneIdx(p, workout.sport, athleteZones);

      if (zIdx !== null) {
        zoneSec[zIdx] += dt;
        validStreamSec += dt;
      }
    }

    if (validStreamSec >= 60) {
      const actualDur = workout.actualDurationSec ?? validStreamSec;
      if (actualDur > 0 && Math.abs(actualDur - validStreamSec) / actualDur > 0.08) {
        const scale = actualDur / validStreamSec;
        for (let k = 0; k < 5; k++) zoneSec[k] *= scale;
      }
      return { zoneSec, usedStream: true };
    }
  }

  // 2. Fallback sur les métriques globales de la séance avec zones personnelles (FC CAP, FC Vélo, Allure, Puissance)
  const dur = workout.actualDurationSec ?? workout.plannedDurationSec ?? 0;
  if (dur <= 0) return { zoneSec, usedStream: false };

  let primaryZone: 0 | 1 | 2 | 3 | 4 = 1;
  if (workout.sport === "bike" && (workout.normalizedPower || workout.avgPower)) {
    const pwr = workout.normalizedPower ?? workout.avgPower ?? 0;
    primaryZone = classifyPowerToZoneIdx(pwr, athleteZones);
  } else if (workout.sport === "run" && workout.avgPaceSecPerKm && workout.avgPaceSecPerKm > 120) {
    primaryZone = classifyPaceToZoneIdx(workout.avgPaceSecPerKm, athleteZones);
  } else if (workout.avgHr && workout.avgHr > 60) {
    primaryZone = classifyHrToZoneIdx(workout.avgHr, workout.sport, athleteZones);
  } else if (workout.intensityFactor && workout.intensityFactor > 0) {
    primaryZone = classifyRatioToZone(workout.intensityFactor, [0.6, 0.75, 0.88, 1.0]);
  } else if (workout.rpe && workout.rpe > 0) {
    if (workout.rpe <= 3) primaryZone = 0;
    else if (workout.rpe <= 5) primaryZone = 1;
    else if (workout.rpe <= 6) primaryZone = 2;
    else if (workout.rpe <= 8) primaryZone = 3;
    else primaryZone = 4;
  }

  if (primaryZone >= 3) {
    zoneSec[1] += dur * 0.3;
    zoneSec[primaryZone] += dur * 0.7;
  } else {
    zoneSec[primaryZone] += dur;
  }

  return { zoneSec, usedStream: false };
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
        "Répartition quasi exclusivement en endurance fondamentale (Z1–Z2). Idéal en reprise, fondation hivernale ou récupération, mais manque de stimulus haute intensité en phase spécifique.",
      polarizationIndex: pi,
    };
  }

  if (lowPct >= 75 && highPct >= 10 && moderatePct <= 8 && highPct > moderatePct && (pi === null || pi >= 2.0)) {
    return {
      profile: "polarized_strict",
      profileLabel: "Polarisé strict (80/20)",
      profileDescription:
        "Modèle polarisé pur (Seiler) : très fort socle en Z1–Z2, zone grise Z3 quasi absente et intensités franches en Z4–Z5. Optimal pour maximiser VO2max tout en limitant la fatigue chronique.",
      polarizationIndex: pi,
    };
  }

  if (lowPct >= 70 && highPct > moderatePct && moderatePct < 15) {
    return {
      profile: "polarized",
      profileLabel: "Polarisé",
      profileDescription:
        "Distribution polarisée équilibrée : majorité du temps en basse intensité (Z1–Z2) avec plus de travail haute intensité (Z4–Z5) que de zone modérée (Z3).",
      polarizationIndex: pi,
    };
  }

  if (lowPct >= 55 && lowPct > moderatePct && moderatePct >= highPct) {
    return {
      profile: "pyramidal",
      profileLabel: "Pyramidal",
      profileDescription:
        "Modèle pyramidal classique (Z1–Z2 > Z3 ≥ Z4–Z5) : solide base aérobie complétée par du tempo/allure spécifique puis une pointe d'intensité. Très efficace en préparation marathon, trail ou cyclosportive.",
      polarizationIndex: pi,
    };
  }

  if (highPct >= 25) {
    return {
      profile: "high_intensity",
      profileLabel: "Haute intensité (HIIT)",
      profileDescription:
        "Part élevée en Z4–Z5 (≥ 25%). Pertinent sur un bloc choc court, mais à surveiller pour éviter le surentraînement et préserver la fraîcheur.",
      polarizationIndex: pi,
    };
  }

  return {
    profile: "threshold",
    profileLabel: "Seuil / Zone modérée",
    profileDescription:
      "Forte proportion en zone modérée/tempo (Z3–Seuil). Utile pour travailler l'allure spécifique, mais attention à la « zone grise » qui génère de la fatigue sans maximiser les adaptations périphériques ou VO2max.",
    polarizationIndex: pi,
  };
}

function buildZoneDistributionWindow(
  windowDays: 7 | 28 | 90,
  todayStr: string,
  completedWorkouts: WorkoutRecord[],
  streamsByWorkoutId: Record<number, StreamPoint[]>,
  settings: UserSettingsData
): ZoneDistributionWindow {
  const startDate = addDaysISO(todayStr, -(windowDays - 1));
  const endurance = completedWorkouts.filter(
    (w) =>
      w.date >= startDate &&
      w.date <= todayStr &&
      (w.sport === "run" || w.sport === "bike" || w.sport === "swim")
  );

  const totalZoneSec: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const totalZoneTss: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let streamBasedCount = 0;

  for (const w of endurance) {
    const { zoneSec, usedStream } = classifyWorkoutZones(w, streamsByWorkoutId[w.id], settings);
    if (usedStream) streamBasedCount++;

    const durSec = zoneSec.reduce((a, b) => a + b, 0);
    const workoutTss = w.tss ?? (durSec > 0 ? (durSec / 3600) * 48 : 0);

    // Pondération du TSS par zone proportionnelle à durée * poids_intensité
    let weightedSum = 0;
    for (let k = 0; k < 5; k++) {
      weightedSum += zoneSec[k] * ZONE_META[k].tssWeight;
    }

    for (let k = 0; k < 5; k++) {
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
      label: meta.label,
      shortLabel: meta.shortLabel,
      color: meta.color,
      minutes,
      tss,
      timePercent,
      loadPercent,
    };
  });

  const lowPct = Math.round((zones[0].timePercent + zones[1].timePercent) * 10) / 10;
  const moderatePct = Math.round(zones[2].timePercent * 10) / 10;
  const highPct = Math.round((zones[3].timePercent + zones[4].timePercent) * 10) / 10;

  const lowLoadPct = Math.round((zones[0].loadPercent + zones[1].loadPercent) * 10) / 10;
  const moderateLoadPct = Math.round(zones[2].loadPercent * 10) / 10;
  const highLoadPct = Math.round((zones[3].loadPercent + zones[4].loadPercent) * 10) / 10;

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
 * Orchestre le calcul complet sur l'historique des 90 derniers jours
 */
export function buildAnalyticsSummary(params: {
  todayStr: string;
  workouts90d: WorkoutRecord[];
  streamsByWorkoutId: Record<number, StreamPoint[]>;
  settings: UserSettingsData;
}): AnalyticsSummary {
  const { todayStr, workouts90d, streamsByWorkoutId, settings } = params;

  const completed = workouts90d.filter((w) => w.status === "completed");
  const startDate = addDaysISO(todayStr, -89);

  // 1. Calcul quotidien CTL (tau=42) / ATL (tau=7) / TSB sur 90 jours
  let ctl = 0;
  let atl = 0;
  const fullPmc: DailyPmcPoint[] = [];

  for (let i = 0; i < 90; i++) {
    const d = addDaysISO(startDate, i);
    const dayWorkouts = completed.filter((w) => w.date === d);

    let dayTss = 0;
    let dayTrimp = 0;
    let daySrpe = 0;

    for (const w of dayWorkouts) {
      const dur = w.actualDurationSec ?? w.plannedDurationSec ?? 0;
      const tssVal = w.tss ?? (dur > 0 ? (dur / 3600) * 45 : 0);
      dayTss += tssVal;
      dayTrimp += computeBanisterTrimp(dur, w.avgHr, settings);
      daySrpe += computeFosterSrpe(dur, w.rpe);
    }

    const tsb = Math.round((ctl - atl) * 10) / 10;
    ctl = ctl + (dayTss - ctl) / 42;
    atl = atl + (dayTss - atl) / 7;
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
    });
  }

  // On expose les 42 derniers jours pour le graphique PMC
  const pmcSeries = fullPmc.slice(-42);
  const latestPmc = pmcSeries[pmcSeries.length - 1] ?? {
    date: todayStr,
    shortDate: `${todayStr.slice(8, 10)}/${todayStr.slice(5, 7)}`,
    tss: 0,
    trimp: 0,
    sRpe: 0,
    ctl: 0,
    atl: 0,
    tsb: 0,
    acwr: 1,
  };

  // 2. Architecture vectorielle 3D (7 derniers jours vs moyenne hebdo sur 28 jours)
  const date7dAgo = addDaysISO(todayStr, -6);
  const date28dAgo = addDaysISO(todayStr, -27);

  const w7d = completed.filter((w) => w.date >= date7dAgo && w.date <= todayStr);
  const w28d = completed.filter((w) => w.date >= date28dAgo && w.date <= todayStr);

  const sumTrimp = (list: WorkoutRecord[]) =>
    list.reduce(
      (acc, w) => acc + computeBanisterTrimp(w.actualDurationSec ?? 0, w.avgHr, settings),
      0
    );

  const sumRunKm = (list: WorkoutRecord[]) =>
    list
      .filter((w) => w.sport === "run")
      .reduce((acc, w) => acc + (w.actualDistanceM ?? 0) / 1000, 0);

  let weeklyStrengthTonnageKg = 0;
  let weeklyHeavyStrengthSets = 0;
  let weeklyHighIntensityMin = 0;

  for (const w of w7d) {
    const durMin = (w.actualDurationSec ?? 0) / 60;
    if ((w.intensityFactor ?? 0) >= 0.92) {
      weeklyHighIntensityMin += durMin;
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
    weeklyTss: Math.round(w7d.reduce((acc, w) => acc + (w.tss ?? 0), 0)),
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

  // 4. Découplage aérobie sur les dernières séances d'endurance avec streams
  const decouplingHistory: DecouplingEntry[] = [];
  const recentEndurance = [...completed]
    .filter((w) => w.sport === "run" || w.sport === "bike")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  for (const w of recentEndurance) {
    const pts = streamsByWorkoutId[w.id];
    if (pts && pts.length > 0) {
      const entry = computeAerobicDecoupling(w, pts);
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
    const hasHardBlocks = Boolean(
      w.structureJson?.some((s) => s.type === "repeat" || s.type === "active")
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

  // 6. Répartition par zones d'entraînement & modèle TID (7j / 28j / 90j)
  const zoneDistributions = {
    "7d": buildZoneDistributionWindow(7, todayStr, completed, streamsByWorkoutId, settings),
    "28d": buildZoneDistributionWindow(28, todayStr, completed, streamsByWorkoutId, settings),
    "90d": buildZoneDistributionWindow(90, todayStr, completed, streamsByWorkoutId, settings),
  };

  // 7. Distribution des zones semaine par semaine sur les 4 dernières semaines (S-3 -> Sem. actuelle)
  const currentMonday = getMondayOfWeek(todayStr);
  const weeklyZoneHistory4w: WeeklyZoneHistoryItem[] = [];

  for (let offset = -3; offset <= 0; offset++) {
    const wkStart = addDaysISO(currentMonday, offset * 7);
    const wkEnd = addDaysISO(wkStart, 6);
    const wkEndurance = completed.filter(
      (w) =>
        w.date >= wkStart &&
        w.date <= wkEnd &&
        (w.sport === "run" || w.sport === "bike" || w.sport === "swim")
    );

    const zSec: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    const zTss: [number, number, number, number, number] = [0, 0, 0, 0, 0];

    for (const w of wkEndurance) {
      const { zoneSec } = classifyWorkoutZones(w, streamsByWorkoutId[w.id], settings);
      const durSec = zoneSec.reduce((a, b) => a + b, 0);
      const workoutTss = w.tss ?? (durSec > 0 ? (durSec / 3600) * 48 : 0);
      let wSum = 0;
      for (let k = 0; k < 5; k++) wSum += zoneSec[k] * ZONE_META[k].tssWeight;
      for (let k = 0; k < 5; k++) {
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
      z4Min: mins(3),
      z5Min: mins(4),
      z1Pct: pct(0),
      z2Pct: pct(1),
      z3Pct: pct(2),
      z4Pct: pct(3),
      z5Pct: pct(4),
      z1Tss: Math.round(zTss[0]),
      z2Tss: Math.round(zTss[1]),
      z3Tss: Math.round(zTss[2]),
      z4Tss: Math.round(zTss[3]),
      z5Tss: Math.round(zTss[4]),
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

  const recentRpeEntries: RpePhysioEntry[] = [...completed]
    .filter((w) => (w.rpe && w.rpe > 0) || Boolean(w.feelingNotes) || Boolean(w.avgHr))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8)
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
    latestPmc,
    vector3d,
    decouplingHistory,
    monotony: monotonyMetrics,
    interferenceAlerts,
    zoneDistributions,
    weeklyZoneHistory4w,
    rpeSummary,
    completedCount90d: completed.length,
  };
}