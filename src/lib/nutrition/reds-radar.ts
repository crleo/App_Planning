import { addDaysISO } from "@/lib/date-utils";
import type { DailyPmcPoint } from "@/lib/analytics";
import type {
  DailyNutritionData,
  DailyWellnessData,
  NutritionSettingsData,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";
import { resolveDayNutrition } from "./daily-resolver";

export type RedsRiskLevel =
  | "optimal"
  | "vigilance"
  | "alert"
  | "insufficient_data";

export interface RedsDailyPoint {
  date: string;
  label: string;
  dejKcal: number;
  eiKcal: number | null;
  energyBalanceKcal: number | null;
  eaKcalPerKgFfm: number | null;
  tsb: number | null;
  sleepHours: number | null;
  hrvMs: number | null;
}

export interface RedsCrossRadarResult {
  riskLevel: RedsRiskLevel;
  riskLabel: string;
  summaryText: string;
  loggedDays7d: number;
  loggedDays14d: number;
  avgBalance7d: number | null;
  avgBalance14d: number | null;
  avgEa7d: number | null;
  avgEa14d: number | null;
  deficitDays7d: number;
  severeDeficitDays14d: number;
  avgSleep7d: number | null;
  avgHrv7d: number | null;
  avgHrv28d: number | null;
  avgRhr7d: number | null;
  avgRhr28d: number | null;
  latestTsb: number | null;
  latestAcwr: number | null;
  signals: Array<{
    severity: "info" | "warning" | "danger";
    title: string;
    detail: string;
  }>;
  dailySeries: RedsDailyPoint[];
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

/**
 * Radar croisé RED-S & Récupération :
 * Croise sur 7j / 14j la disponibilité énergétique (EA = (EI - EEE_sport) / FFM),
 * le bilan calorique (EI - DEJ), la charge PMC (TSB / ACWR) et les biomarqueurs Check-in
 * (sommeil, HRV, FC repos, énergie).
 */
export function computeRedsCrossRadar(params: {
  todayStr: string;
  workoutsHistory: WorkoutRecord[];
  dailyNutritionHistory: DailyNutritionData[];
  wellnessHistory: DailyWellnessData[];
  userSettings: UserSettingsData;
  nutritionSettings: NutritionSettingsData;
  pmcHistory: DailyPmcPoint[];
}): RedsCrossRadarResult {
  const {
    todayStr,
    workoutsHistory,
    dailyNutritionHistory,
    wellnessHistory,
    userSettings,
    nutritionSettings,
    pmcHistory,
  } = params;

  const nutriByDate = new Map(dailyNutritionHistory.map((n) => [n.date, n]));
  const wellnessByDate = new Map(wellnessHistory.map((w) => [w.date, w]));
  const pmcByDate = new Map(pmcHistory.map((p) => [p.date, p]));
  const workoutsByDate = new Map<string, WorkoutRecord[]>();
  for (const w of workoutsHistory) {
    const arr = workoutsByDate.get(w.date) ?? [];
    arr.push(w);
    workoutsByDate.set(w.date, arr);
  }

  const ffmRatio = nutritionSettings.sex === "femme" ? 0.78 : 0.86;
  const dailySeries: RedsDailyPoint[] = [];

  for (let i = 13; i >= 0; i--) {
    const date = addDaysISO(todayStr, -i);
    const resolved = resolveDayNutrition({
      date,
      todayStr,
      workoutsOnDate: workoutsByDate.get(date) ?? [],
      userSettings,
      nutritionSettings,
      dailyEntry: nutriByDate.get(date) ?? null,
      wellnessHistory,
    });

    const sportNetKcal =
      resolved.dej.runDailyKcal +
      resolved.dej.bikeDailyKcal +
      resolved.dej.strengthDailyKcal +
      resolved.dej.otherMetDailyKcal;
    const ffmKg = Math.max(30, resolved.weightKg * ffmRatio);

    const eiKcal = resolved.hasLoggedIntake
      ? Math.round(resolved.dej.actualIntakeAudit.energyIntakeKcal)
      : null;
    const energyBalanceKcal = resolved.hasLoggedIntake
      ? Math.round(resolved.dej.actualIntakeAudit.energyBalanceKcal)
      : null;
    const eaKcalPerKgFfm =
      eiKcal !== null
        ? Math.round(((eiKcal - sportNetKcal) / ffmKg) * 10) / 10
        : null;

    const pmc = pmcByDate.get(date);
    const well = wellnessByDate.get(date);

    dailySeries.push({
      date,
      label: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
      dejKcal: Math.round(resolved.dej.dejKcal),
      eiKcal,
      energyBalanceKcal,
      eaKcalPerKgFfm,
      tsb: pmc ? Math.round(pmc.tsb * 10) / 10 : null,
      sleepHours: well?.sleepHours ?? null,
      hrvMs: well?.hrvMs ?? null,
    });
  }

  const last7 = dailySeries.slice(-7);
  const logged7 = last7.filter((d) => d.energyBalanceKcal !== null);
  const logged14 = dailySeries.filter((d) => d.energyBalanceKcal !== null);

  const avgBalance7d = avg(logged7.map((d) => d.energyBalanceKcal!));
  const avgBalance14d = avg(logged14.map((d) => d.energyBalanceKcal!));
  const avgEa7d = avg(logged7.map((d) => d.eaKcalPerKgFfm!).filter((v) => v != null));
  const avgEa14d = avg(logged14.map((d) => d.eaKcalPerKgFfm!).filter((v) => v != null));

  const deficitDays7d = logged7.filter((d) => (d.energyBalanceKcal ?? 0) < -400).length;
  const severeDeficitDays14d = logged14.filter(
    (d) => (d.energyBalanceKcal ?? 0) < -500
  ).length;

  // Tendances Check-in (7j vs 28j)
  const date7Cut = addDaysISO(todayStr, -6);
  const date28Cut = addDaysISO(todayStr, -27);
  const well7 = wellnessHistory.filter((w) => w.date >= date7Cut && w.date <= todayStr);
  const well28 = wellnessHistory.filter((w) => w.date >= date28Cut && w.date <= todayStr);

  const avgSleep7d = avg(well7.map((w) => w.sleepHours).filter((v): v is number => v != null && v > 0));
  const avgHrv7d = avg(well7.map((w) => w.hrvMs).filter((v): v is number => v != null && v > 0));
  const avgHrv28d = avg(well28.map((w) => w.hrvMs).filter((v): v is number => v != null && v > 0));
  const avgRhr7d = avg(well7.map((w) => w.restingHr).filter((v): v is number => v != null && v > 0));
  const avgRhr28d = avg(well28.map((w) => w.restingHr).filter((v): v is number => v != null && v > 0));

  const latestPmcPoint =
    pmcByDate.get(todayStr) ??
    pmcHistory.filter((p) => p.date <= todayStr).at(-1) ??
    null;
  const latestTsb = latestPmcPoint ? Math.round(latestPmcPoint.tsb * 10) / 10 : null;
  const latestAcwr =
    latestPmcPoint && latestPmcPoint.ctl >= 10
      ? Math.round((latestPmcPoint.atl / latestPmcPoint.ctl) * 100) / 100
      : null;

  const signals: RedsCrossRadarResult["signals"] = [];
  let riskScore = 0;

  if (avgEa7d !== null && avgEa7d < 30) {
    riskScore += 3;
    signals.push({
      severity: "danger",
      title: `Disponibilité énergétique basse (${avgEa7d.toFixed(1)} kcal/kg FFM/j)`,
      detail:
        "Sous le seuil clinique IOC de 30 kcal/kg FFM/j sur 7 jours. Risque élevé de RED-S, baisse hormonale et fracture de fatigue.",
    });
  } else if (avgEa7d !== null && avgEa7d < 38) {
    riskScore += 1;
    signals.push({
      severity: "warning",
      title: `Disponibilité énergétique sub-optimale (${avgEa7d.toFixed(1)} kcal/kg FFM/j)`,
      detail:
        "Zone de vigilance (30–40 kcal/kg FFM/j). Surveillez la récupération et privilégiez les glucides péri-entraînement.",
    });
  }

  if (avgBalance7d !== null && avgBalance7d <= -450 && logged7.length >= 3) {
    riskScore += 2;
    signals.push({
      severity: "danger",
      title: `Déficit calorique chronique sur 7j (${Math.round(avgBalance7d)} kcal/j)`,
      detail: `${deficitDays7d} jour(s) sous -400 kcal cette semaine. Un déficit prolongé > 400 kcal/j freine les adaptations d'endurance.`,
    });
  } else if (avgBalance7d !== null && avgBalance7d <= -250 && logged7.length >= 3) {
    riskScore += 1;
    signals.push({
      severity: "warning",
      title: `Déficit énergétique modéré (${Math.round(avgBalance7d)} kcal/j sur 7j)`,
      detail:
        "Acceptable en phase contrôlée hors pic de charge, mais veillez à recharger les jours de séances clés.",
    });
  }

  // Signaux croisés Charge × Nutrition
  if (
    latestTsb !== null &&
    latestTsb <= -18 &&
    avgBalance7d !== null &&
    avgBalance7d < -250
  ) {
    riskScore += 2;
    signals.push({
      severity: "danger",
      title: `Double contrainte : Charge élevée (TSB ${latestTsb}) + Sous-alimentation`,
      detail:
        "Cumuler fatigue mécanique/nerveuse et déficit énergétique multiplie le risque de blessure et de surentraînement.",
    });
  }

  if (latestAcwr !== null && latestAcwr > 1.35) {
    riskScore += 1;
    signals.push({
      severity: "warning",
      title: `Surcharge aiguë détectée (ACWR ${latestAcwr.toFixed(2)})`,
      detail:
        "Votre charge 7j dépasse nettement votre socle 42j : assurez une couverture énergétique ≥ 100 % de la DEJ.",
    });
  }

  if (avgSleep7d !== null && avgSleep7d < 6.8) {
    riskScore += 1;
    signals.push({
      severity: "warning",
      title: `Dette de sommeil (${avgSleep7d.toFixed(1)} h/nuit sur 7j)`,
      detail:
        "Sous 7 h/nuit, la resynthèse du glycogène et la récupération musculaire diminuent sensiblement.",
    });
  }

  if (avgHrv7d !== null && avgHrv28d !== null && avgHrv7d < avgHrv28d * 0.9) {
    riskScore += 1;
    signals.push({
      severity: "warning",
      title: `HRV en retrait (${Math.round(avgHrv7d)} ms vs ${Math.round(avgHrv28d)} ms sur 28j)`,
      detail:
        "Marqueur de stress autonome : envisagez un jour de recharge glucidique ou d'allègement.",
    });
  }

  if (avgRhr7d !== null && avgRhr28d !== null && avgRhr7d > avgRhr28d + 4) {
    riskScore += 1;
    signals.push({
      severity: "warning",
      title: `FC repos en hausse (+${Math.round(avgRhr7d - avgRhr28d)} bpm vs 28j)`,
      detail:
        "Une FC matinale durablement plus haute signale une fatigue systémique ou une récupération incomplète.",
    });
  }

  let riskLevel: RedsRiskLevel = "optimal";
  let riskLabel = "Équilibre optimal";
  let summaryText =
    "Votre couverture énergétique, votre charge d'entraînement et vos marqueurs de récupération sont alignés.";

  if (logged14.length < 2) {
    riskLevel = "insufficient_data";
    riskLabel = "Données nutrition insuffisantes";
    summaryText =
      "Saisissez au moins 2–3 journées d'apports dans l'onglet Nutrition pour activer le radar croisé RED-S.";
  } else if (riskScore >= 4) {
    riskLevel = "alert";
    riskLabel = "Alerte RED-S / Surcharge";
    summaryText =
      "Plusieurs signaux convergents indiquent un déficit énergétique risqué face à votre charge actuelle. Priorité : remonter les apports glucidiques et le sommeil.";
  } else if (riskScore >= 2) {
    riskLevel = "vigilance";
    riskLabel = "Vigilance récupération";
    summaryText =
      "Quelques tensions apparaissent entre dépense, apports et récupération. Ajustez la nutrition péri-entraînement sur les prochaines séances.";
  }

  return {
    riskLevel,
    riskLabel,
    summaryText,
    loggedDays7d: logged7.length,
    loggedDays14d: logged14.length,
    avgBalance7d: avgBalance7d !== null ? Math.round(avgBalance7d) : null,
    avgBalance14d: avgBalance14d !== null ? Math.round(avgBalance14d) : null,
    avgEa7d: avgEa7d !== null ? Math.round(avgEa7d * 10) / 10 : null,
    avgEa14d: avgEa14d !== null ? Math.round(avgEa14d * 10) / 10 : null,
    deficitDays7d,
    severeDeficitDays14d,
    avgSleep7d: avgSleep7d !== null ? Math.round(avgSleep7d * 10) / 10 : null,
    avgHrv7d: avgHrv7d !== null ? Math.round(avgHrv7d) : null,
    avgHrv28d: avgHrv28d !== null ? Math.round(avgHrv28d) : null,
    avgRhr7d: avgRhr7d !== null ? Math.round(avgRhr7d) : null,
    avgRhr28d: avgRhr28d !== null ? Math.round(avgRhr28d) : null,
    latestTsb,
    latestAcwr,
    signals,
    dailySeries,
  };
}
