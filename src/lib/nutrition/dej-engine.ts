import { findCompendiumActivity } from "./compendium";

export type PeriodMode = "day" | "week";
export type PosturalProfile = "sédentaire" | "peu actif" | "actif" | "très actif";
export type BiologicalSex = "homme" | "femme";
export type RunCalculationMethod = "hybrid_net" | "margaria_net" | "keytel_net";
export type StrengthIntensity = "Modérée" | "Intense";
export type StrengthZone = "upper" | "lower";
export type TefMode = "fixed_point" | "actual_grams";

export interface DejPhysioConstants {
  kPostural: Record<PosturalProfile, number>;
  strideFactor: number; // défaut 0.415
  walkNetCost: number; // défaut 0.50 kcal/kg/km
  stepsThreshold: number; // défaut 0 pas/j
  runMethod: RunCalculationMethod; // défaut "hybrid_net"
  margariaCr: number; // défaut 1.00 kcal/kg/km
  grossEfficiency: number; // défaut 0.23
  metUpperMod: number; // défaut 3.5
  metUpperInt: number; // défaut 4.8
  metLowerMod: number; // défaut 5.0
  metLowerInt: number; // défaut 6.0
  epocLowerInt: number; // défaut 0.05 (+5%)
  tauProt: number; // défaut 0.25
  tauCarbsMeal: number; // défaut 0.075
  tauCarbsEffort: number; // défaut 0.035
  tauFat: number; // défaut 0.025
  shareProt: number; // défaut 0.13
  shareCarbsEffort: number; // défaut 0.05
  shareFat: number; // défaut 0.22
  targetProtGKg: number; // défaut 1.80 g/kg/j
  targetFatGKg: number; // défaut 1.10 g/kg/j
  minFatPctDej: number; // défaut 0.20 (20% DEJ)
}

export const DEFAULT_DEJ_CONSTANTS: DejPhysioConstants = {
  kPostural: {
    "sédentaire": 1.1,
    "peu actif": 1.2,
    "actif": 1.35,
    "très actif": 1.5,
  },
  strideFactor: 0.415,
  walkNetCost: 0.5,
  stepsThreshold: 0,
  runMethod: "hybrid_net",
  margariaCr: 1.0,
  grossEfficiency: 0.23,
  metUpperMod: 3.5,
  metUpperInt: 4.8,
  metLowerMod: 5.0,
  metLowerInt: 6.0,
  epocLowerInt: 0.05,
  tauProt: 0.25,
  tauCarbsMeal: 0.075,
  tauCarbsEffort: 0.035,
  tauFat: 0.025,
  shareProt: 0.13,
  shareCarbsEffort: 0.05,
  shareFat: 0.22,
  targetProtGKg: 1.8,
  targetFatGKg: 1.1,
  minFatPctDej: 0.2,
};

export function mergeDejConstants(
  partial?: Partial<DejPhysioConstants> | null
): DejPhysioConstants {
  if (!partial) {
    return {
      ...DEFAULT_DEJ_CONSTANTS,
      kPostural: { ...DEFAULT_DEJ_CONSTANTS.kPostural },
    };
  }
  return {
    ...DEFAULT_DEJ_CONSTANTS,
    ...partial,
    kPostural: {
      ...DEFAULT_DEJ_CONSTANTS.kPostural,
      ...(partial.kPostural ?? {}),
    },
  };
}

export interface RunSessionInput {
  id?: string;
  label: string;
  paceMin: number;
  paceSec: number;
  /** Optionnel : distance exacte GPS (km) lorsqu'issue d'un fichier .fit/.gpx */
  exactDistanceKm?: number | null;
  /** Optionnel : dénivelé positif (m D+) pour le coût trail/vallonné */
  elevationGainM?: number | null;
  /** Optionnel : cadence moyenne réelle (pas/min) issue du fichier FIT */
  avgCadenceSpm?: number | null;
  avgHr: number;
  hours: number;
  minutes: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface RideSessionInput {
  id?: string;
  label: string;
  avgWatts: number;
  hours: number;
  minutes: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface StrengthSessionInput {
  id?: string;
  label: string;
  zone: StrengthZone;
  intensity: StrengthIntensity;
  hours: number;
  minutes: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface OtherMetActivityInput {
  id?: string;
  category: string;
  activityLabel: string;
  /** Si fourni, évite la résolution par libellé ou permet une surcharge MET */
  met?: number | null;
  hours: number;
  minutes: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface ActualMacroIntakeInput {
  proteinG: number;
  carbsMealG: number;
  carbsEffortG: number;
  fatG: number;
  /** Optionnel : calories directes saisies sans détail macro (TEF calculé au τ moyen pondéré) */
  directKcal?: number;
}

export interface DejComputationInput {
  periodMode?: PeriodMode; // défaut "day" (D=1)
  referenceDate?: string; // YYYY-MM-DD (défaut aujourd'hui)
  posturalProfile: PosturalProfile;
  sex: BiologicalSex;
  birthDate: string; // YYYY-MM-DD
  /** Optionnel : surcharge directe de l'âge révolu (tests unitaires) */
  ageYearsOverride?: number;
  weightKg: number;
  heightCm: number;
  steps: number;
  runs: RunSessionInput[];
  rides: RideSessionInput[];
  strengthSessions: StrengthSessionInput[];
  otherActivities: OtherMetActivityInput[];
  tefMode: TefMode;
  actualIntake?: ActualMacroIntakeInput | null;
  /** Offset d'objectif énergétique (kcal/j), défaut 0 = Maintien strict */
  targetDeltaKcal?: number;
  constants?: Partial<DejPhysioConstants> | null;
}

export interface RunSessionAudit {
  id?: string;
  label: string;
  durationHours: number;
  paceMinPerKm: number;
  speedKmh: number;
  distanceKm: number;
  avgHr: number;
  margariaNetKcal: number;
  keytelRateKcalPerMin: number;
  keytelGrossKcal: number;
  keytelDeductedMbKcal: number;
  keytelNetKcal: number;
  selectedNetKcal: number;
  methodUsed: "hybrid" | "margaria" | "keytel" | "none";
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface RideSessionAudit {
  id?: string;
  label: string;
  avgWatts: number;
  durationHours: number;
  workKj: number;
  grossKcal: number;
  deductedMbKcal: number;
  netKcal: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface StrengthSessionAudit {
  id?: string;
  label: string;
  zone: StrengthZone;
  intensity: StrengthIntensity;
  met: number;
  durationHours: number;
  grossKcal: number;
  deductedMbKcal: number;
  baseNetKcal: number;
  epocKcal: number;
  netKcal: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface OtherMetActivityAudit {
  id?: string;
  category: string;
  activityLabel: string;
  met: number;
  durationHours: number;
  grossKcal: number;
  deductedMbKcal: number;
  netKcal: number;
  sourceWorkoutId?: number;
  isPlanned?: boolean;
}

export interface MacroTargetItem {
  grams: number;
  kcal: number;
  pctOfTarget: number; // 0..1
  gPerKg: number;
}

export type CarbLoadTier = "light" | "moderate" | "sustained" | "very_high";

export interface NutritionRecommendationResult {
  targetCalories: number;
  targetDeltaKcal: number;
  protein: MacroTargetItem;
  fat: MacroTargetItem;
  carbs: MacroTargetItem;
  carbLoadTier: CarbLoadTier;
  headline: string;
  advice: string;
  redsWarning: string | null;
}

export interface DejBreakdownItem {
  key:
    | "mb"
    | "posture"
    | "steps"
    | "run"
    | "bike"
    | "strength"
    | "otherMet"
    | "tef";
  label: string;
  kcalPerDay: number;
  pctOfDej: number; // 0..1
}

export interface DejComputationResult {
  periodDivisor: 1 | 7;
  ageYears: number;
  weightKg: number;
  heightCm: number;
  kPostural: number;
  mb24hKcal: number;
  mbHourlyKcal: number;
  postureKcal: number;
  stepsAudit: {
    inputSteps: number;
    dailySteps: number;
    effectiveSteps: number;
    strideLengthM: number;
    netDistanceKm: number;
    kcalPerDay: number;
  };
  runsAudit: RunSessionAudit[];
  runDailyKcal: number;
  ridesAudit: RideSessionAudit[];
  bikeDailyKcal: number;
  strengthAudit: StrengthSessionAudit[];
  strengthDailyKcal: number;
  otherMetAudit: OtherMetActivityAudit[];
  otherMetDailyKcal: number;
  subtotalNoTefKcal: number;
  fixedPointAudit: {
    shareProt: number;
    shareCarbsMeal: number;
    shareCarbsEffort: number;
    shareFat: number;
    weightedTau: number; // ex. 0.08475
    tefKcal: number;
    dejKcal: number;
    equilibriumGrams: {
      proteinG: number;
      carbsMealG: number;
      carbsEffortG: number;
      fatG: number;
    };
  };
  actualIntakeAudit: {
    hasIntake: boolean;
    proteinG: number;
    carbsMealG: number;
    carbsEffortG: number;
    fatG: number;
    directKcal: number;
    totalCarbsG: number;
    energyIntakeKcal: number; // EI
    tefKcal: number;
    effectiveTau: number;
    dejKcal: number;
    energyBalanceKcal: number; // Δ = EI - DEJ_réelle
    coverageRatio: number; // EI / DEJ_réelle
  };
  activeTefMode: TefMode;
  activeTefKcal: number;
  dejKcal: number;
  weeklyDejKcal: number;
  breakdown: DejBreakdownItem[];
  recommendation: NutritionRecommendationResult;
}

/**
 * Calcule le nombre entier d'années révolues (équivalent Excel DATEDIF(birthDate; refDate; "Y")).
 */
export function computeCompletedYears(
  birthDateIso: string,
  referenceDateIso?: string
): number {
  const ref = referenceDateIso
    ? referenceDateIso.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const [by, bm, bd] = birthDateIso.slice(0, 10).split("-").map(Number);
  const [ry, rm, rd] = ref.split("-").map(Number);

  if (!by || !bm || !bd || !ry || !rm || !rd) {
    return 25;
  }

  let years = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) {
    years -= 1;
  }
  return Math.max(1, years);
}

/**
 * Métabolisme de Base — Black et al. (1996)
 */
export function computeBlackBasalMetabolism(params: {
  sex: BiologicalSex;
  weightKg: number;
  heightCm: number;
  ageYears: number;
}): number {
  const { sex, weightKg, heightCm, ageYears } = params;
  const safeW = Math.max(20, weightKg);
  const safeH = Math.max(100, heightCm);
  const safeA = Math.max(1, ageYears);
  const cSex = sex === "homme" ? 1.083 : 0.963;

  return (
    cSex *
    Math.pow(safeW, 0.48) *
    Math.pow(safeH / 100, 0.5) *
    Math.pow(safeA, -0.13) *
    (1000 / 4.1855)
  );
}

/**
 * Moteur complet DEJ v4 (« Zéro double-comptage »)
 */
export function computeDej(input: DejComputationInput): DejComputationResult {
  const constants = mergeDejConstants(input.constants);
  const D: 1 | 7 = input.periodMode === "week" ? 7 : 1;

  const weightKg = Math.max(25, Number(input.weightKg) || 70);
  const heightCm = Math.max(110, Number(input.heightCm) || 175);
  const ageYears =
    input.ageYearsOverride && input.ageYearsOverride > 0
      ? Math.floor(input.ageYearsOverride)
      : computeCompletedYears(input.birthDate, input.referenceDate);

  // 3.1 MB & Base posturale
  const mb24hKcal = computeBlackBasalMetabolism({
    sex: input.sex,
    weightKg,
    heightCm,
    ageYears,
  });
  const mbHourlyKcal = mb24hKcal / 24;
  const kPostural =
    constants.kPostural[input.posturalProfile] ??
    DEFAULT_DEJ_CONSTANTS.kPostural["sédentaire"];
  const postureKcal = mb24hKcal * (kPostural - 1);

  // 3.2 Pas quotidiens (NEAT net)
  const rawSteps = Math.max(0, Number(input.steps) || 0);
  const dailySteps = rawSteps / D;
  const effectiveSteps = Math.max(0, dailySteps - constants.stepsThreshold);
  const strideLengthM = constants.strideFactor * (heightCm / 100);
  const netDistanceKm =
    effectiveSteps * ((constants.strideFactor * heightCm) / 100_000);
  const stepsKcalPerDay = netDistanceKm * weightKg * constants.walkNetCost;

  // 3.3 Course à pied (Margaria / Keytel / Hybride NET)
  const runsAudit: RunSessionAudit[] = (input.runs ?? []).map((run) => {
    const tH = Math.max(0, (Number(run.hours) || 0) + (Number(run.minutes) || 0) / 60);
    const tMin = 60 * tH;
    const paceMinPerKm =
      Math.max(0, Number(run.paceMin) || 0) +
      Math.max(0, Number(run.paceSec) || 0) / 60;

    let speedKmh = paceMinPerKm > 0 ? 60 / paceMinPerKm : 0;
    let distanceKm =
      run.exactDistanceKm != null && run.exactDistanceKm > 0
        ? run.exactDistanceKm
        : speedKmh * tH;

    if (run.exactDistanceKm != null && run.exactDistanceKm > 0 && tH > 0) {
      speedKmh = distanceKm / tH;
    }

    const elevationGainM = Math.max(0, Number(run.elevationGainM) || 0);
    // Coût énergétique du dénivelé positif en course/trail : +100 m D+ ≈ +450 m équivalent plat (Minetti)
    const effectiveDistanceKm = distanceKm + (elevationGainM * 4.5) / 1000;
    const margariaNetKcal = constants.margariaCr * weightKg * effectiveDistanceKm;

    const hr = Math.max(0, Number(run.avgHr) || 0);
    let keytelRateKcalPerMin = 0;
    let keytelGrossKcal = 0;
    let keytelDeductedMbKcal = 0;
    let keytelNetKcal = 0;

    if (hr > 0 && tH > 0) {
      keytelRateKcalPerMin =
        input.sex === "homme"
          ? (-55.0969 + 0.6309 * hr + 0.1988 * weightKg + 0.2017 * ageYears) /
            4.184
          : (-20.4022 + 0.4472 * hr - 0.1263 * weightKg + 0.074 * ageYears) /
            4.184;
      keytelGrossKcal = Math.max(0, keytelRateKcalPerMin) * tMin;
      keytelDeductedMbKcal = mbHourlyKcal * tH;
      keytelNetKcal = Math.max(0, keytelGrossKcal - keytelDeductedMbKcal);
    }

    let selectedNetKcal = 0;
    let methodUsed: RunSessionAudit["methodUsed"] = "none";

    if (constants.runMethod === "margaria_net") {
      if (distanceKm > 0) {
        selectedNetKcal = margariaNetKcal;
        methodUsed = "margaria";
      } else if (hr > 0 && tH > 0) {
        selectedNetKcal = keytelNetKcal;
        methodUsed = "keytel";
      }
    } else if (constants.runMethod === "keytel_net") {
      if (hr > 0 && tH > 0) {
        selectedNetKcal = keytelNetKcal;
        methodUsed = "keytel";
      } else if (distanceKm > 0) {
        selectedNetKcal = margariaNetKcal;
        methodUsed = "margaria";
      }
    } else {
      // hybrid_net (défaut)
      if (distanceKm > 0 && hr > 0 && tH > 0) {
        selectedNetKcal = (margariaNetKcal + keytelNetKcal) / 2;
        methodUsed = "hybrid";
      } else if (distanceKm > 0) {
        selectedNetKcal = margariaNetKcal;
        methodUsed = "margaria";
      } else if (hr > 0 && tH > 0) {
        selectedNetKcal = keytelNetKcal;
        methodUsed = "keytel";
      }
    }

    return {
      id: run.id,
      label: run.label,
      durationHours: tH,
      paceMinPerKm: speedKmh > 0 ? 60 / speedKmh : paceMinPerKm,
      speedKmh,
      distanceKm,
      avgHr: hr,
      margariaNetKcal,
      keytelRateKcalPerMin,
      keytelGrossKcal,
      keytelDeductedMbKcal,
      keytelNetKcal,
      selectedNetKcal,
      methodUsed,
      sourceWorkoutId: run.sourceWorkoutId,
      isPlanned: run.isPlanned,
    };
  });
  const runDailyKcal =
    runsAudit.reduce((sum, r) => sum + r.selectedNetKcal, 0) / D;

  // 3.4 Cyclisme — Capteur de puissance (Dépense NETTE)
  const ridesAudit: RideSessionAudit[] = (input.rides ?? []).map((ride) => {
    const avgWatts = Math.max(0, Number(ride.avgWatts) || 0);
    const tH = Math.max(
      0,
      (Number(ride.hours) || 0) + (Number(ride.minutes) || 0) / 60
    );
    const workKj = avgWatts * tH * 3.6;
    const eta = Math.max(0.1, Math.min(0.4, constants.grossEfficiency));
    const grossKcal = avgWatts > 0 ? workKj / (4.1855 * eta) : 0;
    const deductedMbKcal = avgWatts > 0 && tH > 0 ? mbHourlyKcal * tH : 0;
    const netKcal = Math.max(0, grossKcal - deductedMbKcal);

    return {
      id: ride.id,
      label: ride.label,
      avgWatts,
      durationHours: tH,
      workKj,
      grossKcal,
      deductedMbKcal,
      netKcal,
      sourceWorkoutId: ride.sourceWorkoutId,
      isPlanned: ride.isPlanned,
    };
  });
  const bikeDailyKcal =
    ridesAudit.reduce((sum, r) => sum + r.netKcal, 0) / D;

  // 3.5 Musculation — Haut & Bas du corps (Dépense NETTE + EPOC)
  const strengthAudit: StrengthSessionAudit[] = (
    input.strengthSessions ?? []
  ).map((st) => {
    const tH = Math.max(
      0,
      (Number(st.hours) || 0) + (Number(st.minutes) || 0) / 60
    );
    const met =
      st.zone === "lower"
        ? st.intensity === "Intense"
          ? constants.metLowerInt
          : constants.metLowerMod
        : st.intensity === "Intense"
        ? constants.metUpperInt
        : constants.metUpperMod;

    const grossKcal = met * weightKg * tH;
    const deductedMbKcal = tH > 0 ? mbHourlyKcal * tH : 0;
    const baseNetKcal = Math.max(0, grossKcal - deductedMbKcal);
    const epocKcal =
      st.zone === "lower" && st.intensity === "Intense"
        ? baseNetKcal * constants.epocLowerInt
        : 0;
    const netKcal = baseNetKcal + epocKcal;

    return {
      id: st.id,
      label: st.label,
      zone: st.zone,
      intensity: st.intensity,
      met,
      durationHours: tH,
      grossKcal,
      deductedMbKcal,
      baseNetKcal,
      epocKcal,
      netKcal,
      sourceWorkoutId: st.sourceWorkoutId,
      isPlanned: st.isPlanned,
    };
  });
  const strengthDailyKcal =
    strengthAudit.reduce((sum, s) => sum + s.netKcal, 0) / D;

  // 3.6 Autres Activités — Base Compendium 2011 (Dépense NETTE)
  const otherMetAudit: OtherMetActivityAudit[] = (
    input.otherActivities ?? []
  ).map((act) => {
    const tH = Math.max(
      0,
      (Number(act.hours) || 0) + (Number(act.minutes) || 0) / 60
    );
    const resolvedMet =
      act.met != null && Number.isFinite(act.met) && act.met > 0
        ? act.met
        : findCompendiumActivity(act.category, act.activityLabel)?.met ?? 0;

    const grossKcal = resolvedMet * weightKg * tH;
    const deductedMbKcal =
      resolvedMet > 0 && tH > 0 ? mbHourlyKcal * tH : 0;
    const netKcal =
      resolvedMet > 0 ? Math.max(0, grossKcal - deductedMbKcal) : 0;

    return {
      id: act.id,
      category: act.category,
      activityLabel: act.activityLabel,
      met: resolvedMet,
      durationHours: tH,
      grossKcal,
      deductedMbKcal,
      netKcal,
      sourceWorkoutId: act.sourceWorkoutId,
      isPlanned: act.isPlanned,
    };
  });
  const otherMetDailyKcal =
    otherMetAudit.reduce((sum, a) => sum + a.netKcal, 0) / D;

  // 3.6b Zéro double-comptage postural : retirer le surcoût postural (kPostural - 1) pendant les heures de sport
  const totalSportHoursPerDay = Math.min(
    24,
    (runsAudit.reduce((s, r) => s + r.durationHours, 0) +
      ridesAudit.reduce((s, r) => s + r.durationHours, 0) +
      strengthAudit.reduce((s, r) => s + r.durationHours, 0) +
      otherMetAudit.reduce((s, a) => s + a.durationHours, 0)) /
      D
  );
  const netPostureKcal = Math.max(
    0,
    postureKcal - mbHourlyKcal * (kPostural - 1) * totalSportHoursPerDay
  );

  // 3.7 Sous-total S, TEF exact & DEJ Totale
  const subtotalNoTefKcal =
    mb24hKcal +
    netPostureKcal +
    stepsKcalPerDay +
    runDailyKcal +
    bikeDailyKcal +
    strengthDailyKcal +
    otherMetDailyKcal;

  // Mode A — Point fixe (normalisation si la somme des parts saisies dépasse 100 %)
  let shareProt = Math.max(0, constants.shareProt);
  let shareCarbsEffort = Math.max(0, constants.shareCarbsEffort);
  let shareFat = Math.max(0, constants.shareFat);
  const fixedShareSum = shareProt + shareCarbsEffort + shareFat;
  if (fixedShareSum > 1) {
    shareProt /= fixedShareSum;
    shareCarbsEffort /= fixedShareSum;
    shareFat /= fixedShareSum;
  }
  const shareCarbsMeal = Math.max(
    0,
    1 - shareProt - shareCarbsEffort - shareFat
  );

  const weightedTau = Math.min(
    0.5,
    Math.max(
      0,
      shareProt * constants.tauProt +
        shareCarbsMeal * constants.tauCarbsMeal +
        shareCarbsEffort * constants.tauCarbsEffort +
        shareFat * constants.tauFat
    )
  );
  const fixedTefKcal = subtotalNoTefKcal * (weightedTau / (1 - weightedTau));
  const fixedDejKcal = subtotalNoTefKcal + fixedTefKcal;

  // Mode B — Suivi réel (grammes/j + éventuelles calories directes sans macros)
  const pG = Math.max(0, Number(input.actualIntake?.proteinG) || 0);
  const gmG = Math.max(0, Number(input.actualIntake?.carbsMealG) || 0);
  const geG = Math.max(0, Number(input.actualIntake?.carbsEffortG) || 0);
  const fG = Math.max(0, Number(input.actualIntake?.fatG) || 0);
  const directKcal = Math.max(0, Number(input.actualIntake?.directKcal) || 0);
  const hasIntake =
    pG > 0 || gmG > 0 || geG > 0 || fG > 0 || directKcal > 0;

  const energyIntakeKcal = 4 * (pG + gmG + geG) + 9 * fG + directKcal;
  const actualTefKcal =
    4 * pG * constants.tauProt +
    4 * gmG * constants.tauCarbsMeal +
    4 * geG * constants.tauCarbsEffort +
    9 * fG * constants.tauFat +
    directKcal * weightedTau;
  const effectiveTau =
    energyIntakeKcal > 0 ? actualTefKcal / energyIntakeKcal : 0;
  const actualDejKcal = subtotalNoTefKcal + actualTefKcal;
  const energyBalanceKcal = energyIntakeKcal - actualDejKcal;
  const coverageRatio = actualDejKcal > 0 ? energyIntakeKcal / actualDejKcal : 0;

  const activeTefMode = input.tefMode;
  const activeTefKcal =
    activeTefMode === "actual_grams" ? actualTefKcal : fixedTefKcal;
  const dejKcal =
    activeTefMode === "actual_grams" ? actualDejKcal : fixedDejKcal;
  const weeklyDejKcal = 7 * dejKcal;

  const safeDej = dejKcal > 0 ? dejKcal : 1;
  const breakdown: DejBreakdownItem[] = [
    {
      key: "mb",
      label: "Métabolisme de Base",
      kcalPerDay: mb24hKcal,
      pctOfDej: mb24hKcal / safeDej,
    },
    {
      key: "posture",
      label: "Activité posturale",
      kcalPerDay: netPostureKcal,
      pctOfDej: netPostureKcal / safeDej,
    },
    {
      key: "steps",
      label: "Pas quotidiens (NEAT)",
      kcalPerDay: stepsKcalPerDay,
      pctOfDej: stepsKcalPerDay / safeDej,
    },
    {
      key: "run",
      label: "Course à pied",
      kcalPerDay: runDailyKcal,
      pctOfDej: runDailyKcal / safeDej,
    },
    {
      key: "bike",
      label: "Cyclisme",
      kcalPerDay: bikeDailyKcal,
      pctOfDej: bikeDailyKcal / safeDej,
    },
    {
      key: "strength",
      label: "Musculation",
      kcalPerDay: strengthDailyKcal,
      pctOfDej: strengthDailyKcal / safeDej,
    },
    {
      key: "otherMet",
      label: "Autres activités (MET)",
      kcalPerDay: otherMetDailyKcal,
      pctOfDej: otherMetDailyKcal / safeDej,
    },
    {
      key: "tef",
      label: "Effet Thermique (TEF)",
      kcalPerDay: activeTefKcal,
      pctOfDej: activeTefKcal / safeDej,
    },
  ];

  // 3.8 Recommandations nutritionnelles dynamiques & Conseil RED-S
  // Ancrées sur la DEJ d'équilibre (fixedDejKcal) afin que l'objectif calorique et les cibles P/G/L
  // restent stables du matin au soir même après la saisie partielle des premiers repas.
  const targetDeltaKcal = Number(input.targetDeltaKcal) || 0;
  const targetCalories = Math.max(mb24hKcal, fixedDejKcal + targetDeltaKcal);

  const recProtG = constants.targetProtGKg * weightKg;
  const recProtKcal = 4 * recProtG;

  // Plancher hormonal lipidique indexé sur min(DEJ équilibre, Cible) pour qu'un surplus aille vers les glucides
  const fatEnergyRef = Math.min(fixedDejKcal, targetCalories);
  const recFatG = Math.max(
    constants.targetFatGKg * weightKg,
    (constants.minFatPctDej * fatEnergyRef) / 9
  );
  const recFatKcal = 9 * recFatG;

  const recCarbsKcal = Math.max(0, targetCalories - recProtKcal - recFatKcal);
  const recCarbsG = recCarbsKcal / 4;
  const carbRatioGKg = recCarbsG / weightKg;

  let carbLoadTier: CarbLoadTier = "light";
  let headline = "Charge légère / repos";
  let advice =
    "Glucides modérés (3–5 g/kg), priorité à l'apport protéique régulier et aux lipides essentiels.";

  if (carbRatioGKg >= 9) {
    carbLoadTier = "very_high";
    headline = "Très forte charge d'endurance";
    advice =
      "Glucides d'effort indispensables (60–90 g/h) + collation riche en glucides immédiate post-séance (prévention RED-S).";
  } else if (carbRatioGKg >= 7) {
    carbLoadTier = "sustained";
    headline = "Charge soutenue";
    advice =
      "Fractionner les apports glucidiques autour des séances (boisson/gels intra-effort + recharge post-effort).";
  } else if (carbRatioGKg >= 5) {
    carbLoadTier = "moderate";
    headline = "Charge modérée";
    advice =
      "Maintien des stocks de glycogène par les repas principaux sans excès superflu.";
  }

  let redsWarning: string | null = null;
  if (hasIntake && energyBalanceKcal < -500) {
    redsWarning = `Déficit énergétique marqué aujourd'hui (${Math.round(
      energyBalanceKcal
    )} kcal, couverture ${Math.round(
      coverageRatio * 100
    )} % de la DEJ). Risque accru de fatigue résiduelle et de basse disponibilité énergétique (LEA / RED-S) si répété.`;
  } else if (targetDeltaKcal < -500) {
    redsWarning =
      "L'objectif de déficit dépasse -500 kcal/j : surveillez la récupération, le sommeil et évitez ce déficit sur les journées clés d'intensité.";
  }

  const safeTarget = targetCalories > 0 ? targetCalories : 1;

  return {
    periodDivisor: D,
    ageYears,
    weightKg,
    heightCm,
    kPostural,
    mb24hKcal,
    mbHourlyKcal,
    postureKcal: netPostureKcal,
    stepsAudit: {
      inputSteps: rawSteps,
      dailySteps,
      effectiveSteps,
      strideLengthM,
      netDistanceKm,
      kcalPerDay: stepsKcalPerDay,
    },
    runsAudit,
    runDailyKcal,
    ridesAudit,
    bikeDailyKcal,
    strengthAudit,
    strengthDailyKcal,
    otherMetAudit,
    otherMetDailyKcal,
    subtotalNoTefKcal,
    fixedPointAudit: {
      shareProt,
      shareCarbsMeal,
      shareCarbsEffort,
      shareFat,
      weightedTau,
      tefKcal: fixedTefKcal,
      dejKcal: fixedDejKcal,
      equilibriumGrams: {
        proteinG: (fixedDejKcal * shareProt) / 4,
        carbsMealG: (fixedDejKcal * shareCarbsMeal) / 4,
        carbsEffortG: (fixedDejKcal * shareCarbsEffort) / 4,
        fatG: (fixedDejKcal * shareFat) / 9,
      },
    },
    actualIntakeAudit: {
      hasIntake,
      proteinG: pG,
      carbsMealG: gmG,
      carbsEffortG: geG,
      fatG: fG,
      directKcal,
      totalCarbsG: gmG + geG,
      energyIntakeKcal,
      tefKcal: actualTefKcal,
      effectiveTau,
      dejKcal: actualDejKcal,
      energyBalanceKcal,
      coverageRatio,
    },
    activeTefMode,
    activeTefKcal,
    dejKcal,
    weeklyDejKcal,
    breakdown,
    recommendation: {
      targetCalories,
      targetDeltaKcal,
      protein: {
        grams: recProtG,
        kcal: recProtKcal,
        pctOfTarget: recProtKcal / safeTarget,
        gPerKg: recProtG / weightKg,
      },
      fat: {
        grams: recFatG,
        kcal: recFatKcal,
        pctOfTarget: recFatKcal / safeTarget,
        gPerKg: recFatG / weightKg,
      },
      carbs: {
        grams: recCarbsG,
        kcal: recCarbsKcal,
        pctOfTarget: recCarbsKcal / safeTarget,
        gPerKg: recCarbsG / weightKg,
      },
      carbLoadTier,
      headline,
      advice,
      redsWarning,
    },
  };
}
