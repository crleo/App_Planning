import type { SportType, StreamPoint, UserSettingsData, WorkoutRecord } from "./types";
import { addDaysISO } from "./date-utils";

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

export interface AnalyticsSummary {
  pmcSeries: DailyPmcPoint[];
  latestPmc: DailyPmcPoint;
  vector3d: Vector3DLoad;
  decouplingHistory: DecouplingEntry[];
  monotony: MonotonyMetrics;
  interferenceAlerts: InterferenceAlert[];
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

  return {
    pmcSeries,
    latestPmc,
    vector3d,
    decouplingHistory,
    monotony: monotonyMetrics,
    interferenceAlerts,
    completedCount90d: completed.length,
  };
}