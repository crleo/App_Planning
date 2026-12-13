import type {
  SportType,
  StreamPoint,
  ThresholdHistoryData,
  UserSettingsData,
  WorkoutStep,
} from "./types";
import { computeGradeAdjustedSpeedMps } from "./metrics";

/**
 * Modèle physiologique polarisé à 3 zones (Seiler / Faude / Daniels) :
 * - Z1 : < LT1  (Endurance fondamentale / basse intensité, < seuil aérobie VT1/LT1)
 * - Z2 : LT1 – LT2 (Zone tempo / modérée / allure spécifique, entre LT1 et LT2)
 * - Z3 : > LT2  (Haute intensité / VO2max / anaérobie, > seuil lactique VT2/LT2)
 */
export type ZoneId = "Z1" | "Z2" | "Z3";

export const ZONE_IDS: ZoneId[] = ["Z1", "Z2", "Z3"];

/**
 * Convertit un identifiant de zone stocké (v2: Z1..Z3, ou ancien v1: Z1..Z5).
 * Si `isLegacyFiveZone` est vrai, Z1/Z2 -> Z1, Z3 -> Z2, Z4/Z5 -> Z3.
 */
export function coerceZoneId(raw?: string | null): ZoneId | undefined {
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  if (upper === "Z1") return "Z1";
  if (upper === "Z2") return "Z2";
  if (upper === "Z3") return "Z3";
  if (upper === "Z4" || upper === "Z5") return "Z3";
  return undefined;
}

export interface HrZoneRange {
  zone: ZoneId;
  minBpm: number;
  maxBpm: number;
}

export interface PaceZoneRange {
  zone: ZoneId;
  /** Allure rapide (borne basse en sec/km, ex. 245 = 4:05/km) */
  fastSecPerKm: number;
  /** Allure lente (borne haute en sec/km, ex. 285 = 4:45/km) */
  slowSecPerKm: number;
}

export interface PowerZoneRange {
  zone: ZoneId;
  minWatts: number;
  maxWatts: number;
}

export interface AthleteZonesConfig {
  /** Version du schéma de zones (3 = modèle 3 zones <LT1 / LT1-LT2 / >LT2) */
  model?: "3_zones";
  runHr: HrZoneRange[];
  bikeHr: HrZoneRange[];
  runPace: PaceZoneRange[];
  bikePower: PowerZoneRange[];
  /** Seuils clés calculés / personnalisés */
  lt1RunBpm?: number;
  lt2RunBpm?: number;
  lt1BikeBpm?: number;
  lt2BikeBpm?: number;
  lt1RunPaceSecPerKm?: number;
  lt2RunPaceSecPerKm?: number;
  lt1BikeWatts?: number;
  lt2BikeWatts?: number;
}

export interface ZoneVisualStyle {
  zone: ZoneId;
  code: string;
  thresholdTag: string;
  name: string;
  shortLabel: string;
  description: string;
  /** Palette Nolio monotone : gris acier -> bleu ardoise -> bleu nuit foncé */
  hex: string;
  darkHex: string;
  tssWeight: number;
  defaultIf: number;
  badgeClass: string;
  solidClass: string;
  softBgClass: string;
  borderLeftClass: string;
  textClass: string;
}

export const ZONE_STYLES: Record<ZoneId, ZoneVisualStyle> = {
  Z1: {
    zone: "Z1",
    code: "Z1",
    thresholdTag: "< LT1",
    name: "Z1 • < LT1 (Endurance)",
    shortLabel: "Z1 < LT1",
    description: "Sous le seuil aérobie (LT1 / VT1) : endurance fondamentale, récupération active, socle aérobie (~75–80 % du volume).",
    hex: "#0d9468",
    darkHex: "#10b981",
    tssWeight: 0.42,
    defaultIf: 0.70,
    badgeClass:
      "bg-emerald-500/12 text-emerald-700 border-emerald-500/35 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-400/40",
    solidClass:
      "bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:border-emerald-400",
    softBgClass: "bg-emerald-500/10 border-emerald-500/35",
    borderLeftClass: "border-l-emerald-500 dark:border-l-emerald-400",
    textClass: "text-emerald-700 dark:text-emerald-300",
  },
  Z2: {
    zone: "Z2",
    code: "Z2",
    thresholdTag: "LT1 – LT2",
    name: "Z2 • LT1–LT2 (Modérée / Tempo)",
    shortLabel: "Z2 LT1–LT2",
    description: "Entre LT1 et LT2 : allure marathon / semi, tempo, sweet spot vélo (intensité modérée / zone grise à doser).",
    hex: "#0e5fa8",
    darkHex: "#3b82f6",
    tssWeight: 0.76,
    defaultIf: 0.88,
    badgeClass:
      "bg-sky-500/12 text-sky-700 border-sky-500/35 dark:bg-sky-500/22 dark:text-sky-300 dark:border-sky-400/45",
    solidClass:
      "bg-sky-500 text-white border-sky-500 dark:bg-sky-500 dark:border-sky-400",
    softBgClass: "bg-sky-500/10 border-sky-500/35",
    borderLeftClass: "border-l-sky-500 dark:border-l-sky-400",
    textClass: "text-sky-600 dark:text-sky-300",
  },
  Z3: {
    zone: "Z3",
    code: "Z3",
    thresholdTag: "> LT2",
    name: "Z3 • > LT2 (Haute intensité)",
    shortLabel: "Z3 > LT2",
    description: "Au-dessus du seuil lactique (LT2 / VT2) : allure 10 km / 5 km, VMA, VO2max et intervalles intenses.",
    hex: "#f25c2a",
    darkHex: "#ff7849",
    tssWeight: 1.18,
    defaultIf: 1.08,
    badgeClass:
      "bg-orange-500/14 text-orange-700 border-orange-500/40 dark:bg-orange-500/22 dark:text-orange-300 dark:border-orange-400/45",
    solidClass:
      "bg-orange-500 text-white border-orange-500 dark:bg-orange-500 dark:border-orange-400",
    softBgClass: "bg-orange-500/10 border-orange-500/35",
    borderLeftClass: "border-l-orange-500 dark:border-l-orange-400",
    textClass: "text-orange-600 dark:text-orange-300",
  },
};

export interface RpeMeta {
  value: number;
  label: string;
  shortLabel: string;
  badgeClass: string;
  activeClass: string;
}

/** Palette Borg CR-10 Endurance & Running : Vert (Z1) -> Bleu (Z2) -> Corail-Orange (Z3) */
export const RPE_SCALE: RpeMeta[] = [
  {
    value: 1,
    label: "Très très facile (repos actif)",
    shortLabel: "Très facile",
    badgeClass: "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    activeClass: "bg-emerald-500 text-white border-emerald-500",
  },
  {
    value: 2,
    label: "Facile (récupération)",
    shortLabel: "Facile",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    activeClass: "bg-emerald-500 text-white border-emerald-500",
  },
  {
    value: 3,
    label: "Modéré léger (< LT1 souple)",
    shortLabel: "Léger",
    badgeClass: "bg-emerald-500/18 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200",
    activeClass: "bg-emerald-600 text-white border-emerald-600",
  },
  {
    value: 4,
    label: "Endurance confortable (< LT1)",
    shortLabel: "Confort",
    badgeClass: "bg-emerald-500/20 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-200",
    activeClass: "bg-emerald-600 text-white border-emerald-600",
  },
  {
    value: 5,
    label: "Soutenu contrôlé (LT1–LT2 bas)",
    shortLabel: "Soutenu",
    badgeClass: "bg-sky-500/14 text-sky-700 dark:bg-sky-500/22 dark:text-sky-300",
    activeClass: "bg-sky-500 text-white border-sky-500",
  },
  {
    value: 6,
    label: "Assez difficile (LT1–LT2 haut)",
    shortLabel: "Assez dur",
    badgeClass: "bg-sky-500/18 text-sky-800 dark:bg-sky-500/28 dark:text-sky-200",
    activeClass: "bg-sky-500 text-white border-sky-500",
  },
  {
    value: 7,
    label: "Difficile (Seuil LT2)",
    shortLabel: "Difficile",
    badgeClass: "bg-sky-600/20 text-sky-900 dark:bg-sky-500/35 dark:text-white",
    activeClass: "bg-sky-600 text-white border-sky-600",
  },
  {
    value: 8,
    label: "Très difficile (> LT2 / 10 km)",
    shortLabel: "Très dur",
    badgeClass: "bg-orange-500/16 text-orange-700 dark:bg-orange-500/25 dark:text-orange-300",
    activeClass: "bg-orange-500 text-white border-orange-500",
  },
  {
    value: 9,
    label: "Extrêmement dur (VO2max)",
    shortLabel: "Extrême",
    badgeClass: "bg-orange-500 text-white dark:bg-orange-500 dark:text-white",
    activeClass: "bg-orange-600 text-white border-orange-600",
  },
  {
    value: 10,
    label: "Maximal (épuisement / course)",
    shortLabel: "Maximal",
    badgeClass: "bg-orange-600 text-white dark:bg-orange-600 dark:text-white",
    activeClass: "bg-orange-700 text-white border-orange-700",
  },
];

export function getRpeMeta(rpe: number | null | undefined): RpeMeta | null {
  if (!rpe || rpe < 1) return null;
  const clamped = Math.min(10, Math.max(1, Math.round(rpe)));
  return RPE_SCALE[clamped - 1] ?? null;
}

export function formatPaceShort(secPerKm: number): string {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return "--:--";
  const rounded = Math.round(secPerKm);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatRaceClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}h${String(m).padStart(2, "0")}'${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/* ========================================================================== */
/* Modèles mathématiques physiologiques fiables :                             */
/* - Jack Daniels & Gilbert (1979) : équation VO2 / VDOT & inversion          */
/* - Pete Riegel (1981) : loi de puissance endurance (t2 = t1 * (D2/D1)^1.06) */
/* - Karvonen / Swain et al. (1994) : %HRR ≈ %VO2R pour LT1 et LT2            */
/* - Millet et al. (2009) : décalage FC vélo vs course à pied                 */
/* ========================================================================== */

/** Coût en oxygène VO2 (ml/kg/min) pour une vitesse v (m/min) — Daniels & Gilbert (1979) */
export function danielsVo2FromVelocity(vMPerMin: number): number {
  return -4.6 + 0.182258 * vMPerMin + 0.000104 * vMPerMin * vMPerMin;
}

/** Fraction de VO2max soutenable pendant une durée tMin (minutes) — Daniels & Gilbert (1979) */
export function danielsFractionVo2Max(tMin: number): number {
  const safeT = Math.max(1, tMin);
  return (
    0.8 +
    0.1894393 * Math.exp(-0.012778 * safeT) +
    0.2989558 * Math.exp(-0.1932605 * safeT)
  );
}

/** Inversion exacte de l'équation de Daniels : vitesse (m/min) pour un VO2 cible */
export function danielsVelocityFromVo2(targetVo2: number): number {
  const a = 0.000104;
  const b = 0.182258;
  const c = -4.6 - targetVo2;
  const disc = Math.max(0, b * b - 4 * a * c);
  return (-b + Math.sqrt(disc)) / (2 * a);
}

/** Calcule le VDOT à partir d'une distance (mètres) et d'un temps (secondes) */
export function computeVdotFromRace(distanceM: number, timeSec: number): number | null {
  if (!Number.isFinite(distanceM) || !Number.isFinite(timeSec)) return null;
  if (distanceM < 800 || distanceM > 100000 || timeSec < 110 || timeSec > 36000) return null;
  const tMin = timeSec / 60;
  const v = distanceM / tMin;
  const vo2 = danielsVo2FromVelocity(v);
  const frac = danielsFractionVo2Max(tMin);
  if (frac <= 0 || vo2 <= 10) return null;
  const vdot = vo2 / frac;
  return Math.max(22, Math.min(88, Math.round(vdot * 10) / 10));
}

/** Prédit le temps (sec) sur une distance donnée (m) pour un VDOT donné (bissection exacte) */
export function predictRaceTimeFromVdot(vdot: number, targetDistanceM: number): number {
  let loMin = (targetDistanceM / 450); // ~2:13/km
  let hiMin = (targetDistanceM / 80);  // ~12:30/km
  for (let i = 0; i < 36; i++) {
    const mid = (loMin + hiMin) / 2;
    const estVdot = danielsVo2FromVelocity(targetDistanceM / mid) / danielsFractionVo2Max(mid);
    if (estVdot > vdot) loMin = mid;
    else hiMin = mid;
  }
  return Math.round(((loMin + hiMin) / 2) * 60);
}

/** Estime l'allure seuil 60 min (sec/km) via Riegel (1981) : t2 = t1 * (D2/D1)^1.06 */
export function computeRiegelLt2PaceSec(distanceM: number, timeSec: number): number | null {
  if (distanceM < 1000 || timeSec < 120) return null;
  const exp = distanceM >= 25000 ? 1.07 : 1.06;
  // On résout D_60m tel que timeSec * (D_60m / distanceM)^exp = 3600
  const d60m = distanceM * Math.pow(3600 / timeSec, 1 / exp);
  if (!Number.isFinite(d60m) || d60m <= 500) return null;
  return Math.round(3600 / (d60m / 1000));
}

/** Estime le VDOT équivalent à partir d'une allure au seuil LT2 (88% VDOT ≈ 55–60 min) */
export function estimateVdotFromThresholdPace(thresholdPaceSecPerKm: number): number {
  const safePace = Math.max(155, Math.min(540, thresholdPaceSecPerKm || 255));
  const vMPerMin = 60000 / safePace;
  const vo2 = danielsVo2FromVelocity(vMPerMin);
  return Math.max(24, Math.min(85, Math.round((vo2 / 0.88) * 10) / 10));
}

export interface PhysiologicalModelEstimation {
  source: "race_chrono" | "threshold_pace";
  vdot: number;
  vmaKmh: number;
  vmaPaceSecPerKm: number;
  /** LT2 estimé (modèle Daniels 88% VDOT) */
  danielsLt2PaceSecPerKm: number;
  /** LT2 estimé (modèle Riegel 60 min, si chrono présent) */
  riegelLt2PaceSecPerKm: number | null;
  /** LT2 recommandé (fusion 65% Daniels + 35% Riegel si chrono fourni) */
  recommendedLt2PaceSecPerKm: number;
  /** LT1 calculé selon VDOT (70–79% VDOT, Seiler / Faude / Daniels) */
  lt1FractionVdot: number;
  lt1PaceSecPerKm: number;
  /** Seuils FC estimés via Karvonen (HRR) + niveau VDOT */
  lt1RunBpm: number;
  lt2RunBpm: number;
  lt1BikeBpm: number;
  lt2BikeBpm: number;
  /** Prédictions de course issues du VDOT */
  predictions: {
    d5kSec: number;
    d10kSec: number;
    dHalfSec: number;
    dMarathonSec: number;
  };
}

export function computePhysiologicalEstimation(params: {
  maxHrBpm: number;
  restingHrBpm: number;
  thresholdPaceSecPerKm: number;
  recentRaceDistanceM?: number | null;
  recentRaceTimeSec?: number | null;
  /** Si true, ancre les allures LT1/LT2 directement sur le chrono (sinon garde LT2 saisi et déduit LT1 via le modèle) */
  anchorPaceOnRace?: boolean;
}): PhysiologicalModelEstimation {
  const maxHr = Math.max(130, Math.min(225, Math.round(params.maxHrBpm || 192)));
  const restHr = Math.max(32, Math.min(maxHr - 40, Math.round(params.restingHrBpm || 48)));
  const hrr = maxHr - restHr;

  const raceVdot =
    params.recentRaceDistanceM && params.recentRaceTimeSec
      ? computeVdotFromRace(params.recentRaceDistanceM, params.recentRaceTimeSec)
      : null;
  const riegelLt2 =
    params.recentRaceDistanceM && params.recentRaceTimeSec
      ? computeRiegelLt2PaceSec(params.recentRaceDistanceM, params.recentRaceTimeSec)
      : null;

  const paceVdot = estimateVdotFromThresholdPace(params.thresholdPaceSecPerKm);
  // Si un chrono représentatif est fourni, il pilote le VDOT (avec pondération douce si LT2 manuel différent)
  const effectiveVdot = raceVdot ?? paceVdot;

  const vVma = danielsVelocityFromVo2(effectiveVdot);
  const vmaKmh = Math.round(((vVma * 60) / 1000) * 10) / 10;
  const vmaPaceSecPerKm = Math.round(60000 / vVma);

  // LT2 Daniels (~88% VDOT, modulé très légèrement par le niveau : 85.5% débutant -> 89.5% élite)
  const level01 = Math.max(0, Math.min(1, (effectiveVdot - 32) / 36));
  const lt2FracVdot = 0.855 + level01 * 0.04;
  const danielsLt2Pace = Math.round(60000 / danielsVelocityFromVo2(effectiveVdot * lt2FracVdot));

  const recommendedLt2 =
    riegelLt2 !== null
      ? Math.round(danielsLt2Pace * 0.65 + riegelLt2 * 0.35)
      : danielsLt2Pace;

  // LT1 (seuil aérobie / VT1) : 70% VDOT (débutant) -> 78.5% VDOT (très entraîné)
  const lt1FracVdot = Math.round((0.70 + level01 * 0.085) * 1000) / 1000;
  const rawDanLt1Pace = Math.round(60000 / danielsVelocityFromVo2(effectiveVdot * lt1FracVdot));
  // Ratio physiologique vitesse LT1 / vitesse LT2 (typ. 0.82 -> 0.88)
  const lt1ToLt2SpeedRatio = danielsLt2Pace / Math.max(120, rawDanLt1Pace);

  const activeLt2Pace =
    params.anchorPaceOnRace && raceVdot !== null
      ? recommendedLt2
      : Math.max(155, Math.min(540, Math.round(params.thresholdPaceSecPerKm || recommendedLt2)));

  const lt1PaceSecPerKm =
    params.anchorPaceOnRace && raceVdot !== null
      ? rawDanLt1Pace
      : Math.round(activeLt2Pace / Math.max(0.76, Math.min(0.91, lt1ToLt2SpeedRatio)));

  // Seuils FC Karvonen (%HRR ≈ %VO2R, Swain et al. 1994) ajustés au niveau VDOT
  const lt1FracHrr = 0.68 + level01 * 0.09; // 68% -> 77% HRR (~76–83% FCmax)
  const lt2FracHrr = 0.83 + level01 * 0.06; // 83% -> 89% HRR (~87–92% FCmax)

  const lt1RunBpm = Math.round(restHr + hrr * lt1FracHrr);
  const lt2RunBpm = Math.min(maxHr - 5, Math.max(lt1RunBpm + 10, Math.round(restHr + hrr * lt2FracHrr)));

  // Décalage physiologique vélo vs CAP (Millet et al. 2009 : ~3.5% FCmax, env. 6–7 bpm)
  const bikeOffset = Math.max(4, Math.min(10, Math.round(maxHr * 0.035)));
  const lt1BikeBpm = Math.max(restHr + 25, lt1RunBpm - bikeOffset);
  const lt2BikeBpm = Math.max(lt1BikeBpm + 10, lt2RunBpm - bikeOffset);

  return {
    source: raceVdot !== null ? "race_chrono" : "threshold_pace",
    vdot: effectiveVdot,
    vmaKmh,
    vmaPaceSecPerKm,
    danielsLt2PaceSecPerKm: danielsLt2Pace,
    riegelLt2PaceSecPerKm: riegelLt2,
    recommendedLt2PaceSecPerKm: recommendedLt2,
    lt1FractionVdot: lt1FracVdot,
    lt1PaceSecPerKm,
    lt1RunBpm,
    lt2RunBpm,
    lt1BikeBpm,
    lt2BikeBpm,
    predictions: {
      d5kSec: predictRaceTimeFromVdot(effectiveVdot, 5000),
      d10kSec: predictRaceTimeFromVdot(effectiveVdot, 10000),
      dHalfSec: predictRaceTimeFromVdot(effectiveVdot, 21097.5),
      dMarathonSec: predictRaceTimeFromVdot(effectiveVdot, 42195),
    },
  };
}

/**
 * Construit automatiquement les 3 zones (< LT1, LT1–LT2, > LT2) pour :
 * - FC Course à pied (bpm)
 * - FC Vélo (bpm)
 * - Allure Course à pied (sec/km)
 * - Puissance Vélo (Watts)
 */
export function buildDefaultAthleteZones(
  settings: Partial<UserSettingsData>,
  options?: { anchorPaceOnRace?: boolean }
): AthleteZonesConfig {
  const maxHr = Math.max(130, Math.round(settings.maxHrBpm || 192));
  const restHr = Math.max(32, Math.min(maxHr - 40, Math.round(settings.restingHrBpm || 48)));
  const ftp = Math.max(80, Math.round(settings.ftpWatts || 260));
  const thrPace = Math.max(155, Math.round(settings.thresholdPaceSecPerKm || 255));

  const est = computePhysiologicalEstimation({
    maxHrBpm: maxHr,
    restingHrBpm: restHr,
    thresholdPaceSecPerKm: thrPace,
    recentRaceDistanceM: settings.recentRaceDistanceM,
    recentRaceTimeSec: settings.recentRaceTimeSec,
    anchorPaceOnRace: options?.anchorPaceOnRace ?? false,
  });

  // Respecter lthrBpm saisi s'il est cohérent, sinon utiliser la formule Karvonen
  const lt2RunBpm =
    settings.lthrBpm && settings.lthrBpm >= est.lt1RunBpm + 6 && settings.lthrBpm < maxHr
      ? Math.round(settings.lthrBpm)
      : est.lt2RunBpm;
  const lt1RunBpm = Math.min(lt2RunBpm - 8, est.lt1RunBpm);

  const bikeOffset = Math.max(4, Math.min(10, Math.round(maxHr * 0.035)));
  const lt2BikeBpm = Math.max(restHr + 35, lt2RunBpm - bikeOffset);
  const lt1BikeBpm = Math.max(restHr + 25, lt1RunBpm - bikeOffset);
  const bikeMaxHr = Math.max(lt2BikeBpm + 6, maxHr - bikeOffset);

  const lt2Pace = options?.anchorPaceOnRace ? est.recommendedLt2PaceSecPerKm : thrPace;
  const lt1Pace = Math.max(lt2Pace + 12, est.lt1PaceSecPerKm);
  const easySlowPace = Math.round(lt1Pace * 1.18);
  const vmaFastPace = Math.max(135, Math.min(lt2Pace - 15, est.vmaPaceSecPerKm - 8));

  const lt1Watts = Math.round(ftp * 0.75);
  const lt2Watts = ftp;

  return {
    model: "3_zones",
    lt1RunBpm,
    lt2RunBpm,
    lt1BikeBpm,
    lt2BikeBpm,
    lt1RunPaceSecPerKm: lt1Pace,
    lt2RunPaceSecPerKm: lt2Pace,
    lt1BikeWatts: lt1Watts,
    lt2BikeWatts: lt2Watts,
    runHr: [
      { zone: "Z1", minBpm: restHr + 25, maxBpm: lt1RunBpm },
      { zone: "Z2", minBpm: lt1RunBpm + 1, maxBpm: lt2RunBpm },
      { zone: "Z3", minBpm: lt2RunBpm + 1, maxBpm: maxHr },
    ],
    bikeHr: [
      { zone: "Z1", minBpm: restHr + 20, maxBpm: lt1BikeBpm },
      { zone: "Z2", minBpm: lt1BikeBpm + 1, maxBpm: lt2BikeBpm },
      { zone: "Z3", minBpm: lt2BikeBpm + 1, maxBpm: bikeMaxHr },
    ],
    runPace: [
      { zone: "Z1", fastSecPerKm: lt1Pace + 1, slowSecPerKm: easySlowPace },
      { zone: "Z2", fastSecPerKm: lt2Pace + 1, slowSecPerKm: lt1Pace },
      { zone: "Z3", fastSecPerKm: vmaFastPace, slowSecPerKm: lt2Pace },
    ],
    bikePower: [
      { zone: "Z1", minWatts: 0, maxWatts: lt1Watts },
      { zone: "Z2", minWatts: lt1Watts + 1, maxWatts: lt2Watts },
      { zone: "Z3", minWatts: lt2Watts + 1, maxWatts: Math.round(ftp * 1.35) },
    ],
  };
}

/**
 * Résout la configuration 3 zones de l'athlète.
 * Migre automatiquement toute ancienne config à 5 zones vers le modèle 3 zones (<LT1 / LT1–LT2 / >LT2).
 */
export function resolveAthleteZones(
  settings?: Partial<UserSettingsData> | null
): AthleteZonesConfig {
  const defaults = buildDefaultAthleteZones(settings ?? {});
  const custom = settings?.zonesJson;
  if (!custom) return defaults;

  if (
    custom.model === "3_zones" &&
    Array.isArray(custom.runHr) &&
    custom.runHr.length === 3 &&
    Array.isArray(custom.bikeHr) &&
    custom.bikeHr.length === 3 &&
    Array.isArray(custom.runPace) &&
    custom.runPace.length === 3 &&
    Array.isArray(custom.bikePower) &&
    custom.bikePower.length === 3
  ) {
    return {
      ...defaults,
      ...custom,
      model: "3_zones",
    };
  }

  // Ancienne grille 5 zones stockée en base -> recalcul propre sur le modèle 3 zones LT1/LT2
  return defaults;
}

/**
 * Retourne les champs cibles d'un WorkoutStep lorsqu'on clique sur une zone Z1 (<LT1), Z2 (LT1–LT2), Z3 (>LT2).
 */
export function buildStepTargetFromZone(params: {
  zone: ZoneId;
  basis: "pace" | "hr" | "power";
  sport: SportType;
  zones: AthleteZonesConfig;
}): Pick<WorkoutStep, "targetZone" | "targetType" | "targetMin" | "targetMax" | "targetUnit"> {
  const { zone, basis, sport, zones } = params;

  if (basis === "pace") {
    const r = zones.runPace.find((z) => z.zone === zone) ?? zones.runPace[0];
    return {
      targetZone: zone,
      targetType: "pace",
      targetMin: r.fastSecPerKm,
      targetMax: r.slowSecPerKm,
      targetUnit: "sec_per_km",
    };
  }

  if (basis === "power") {
    const r = zones.bikePower.find((z) => z.zone === zone) ?? zones.bikePower[0];
    return {
      targetZone: zone,
      targetType: "power",
      targetMin: r.minWatts,
      targetMax: r.maxWatts,
      targetUnit: "watts",
    };
  }

  const hrList = sport === "bike" ? zones.bikeHr : zones.runHr;
  const r = hrList.find((z) => z.zone === zone) ?? hrList[0];
  return {
    targetZone: zone,
    targetType: "hr",
    targetMin: r.minBpm,
    targetMax: r.maxBpm,
    targetUnit: "bpm",
  };
}

export function formatZoneRangeLabel(
  zone: ZoneId,
  basis: "pace" | "hr" | "power",
  sport: SportType,
  zones: AthleteZonesConfig
): string {
  if (basis === "pace") {
    const r = zones.runPace.find((z) => z.zone === zone);
    if (!r) return "";
    if (zone === "Z1") return `> ${formatPaceShort(r.fastSecPerKm)}/km`;
    if (zone === "Z3") return `< ${formatPaceShort(r.slowSecPerKm)}/km`;
    return `${formatPaceShort(r.fastSecPerKm)}–${formatPaceShort(r.slowSecPerKm)}/km`;
  }
  if (basis === "power") {
    const r = zones.bikePower.find((z) => z.zone === zone);
    if (!r) return "";
    if (zone === "Z1") return `≤ ${r.maxWatts} W`;
    if (zone === "Z3") return `> ${r.minWatts - 1} W`;
    return `${r.minWatts}–${r.maxWatts} W`;
  }
  const list = sport === "bike" ? zones.bikeHr : zones.runHr;
  const r = list.find((z) => z.zone === zone);
  if (!r) return "";
  if (zone === "Z1") return `≤ ${r.maxBpm} bpm`;
  if (zone === "Z3") return `${r.minBpm}–${r.maxBpm} bpm`;
  return `${r.minBpm}–${r.maxBpm} bpm`;
}

/**
 * Classifie une valeur (FC, Allure sec/km, Puissance W) dans un index 0 | 1 | 2 (Z1 <LT1, Z2 LT1–LT2, Z3 >LT2)
 */
export function classifyHrToZoneIdx(
  bpm: number,
  sport: SportType,
  zones: AthleteZonesConfig
): 0 | 1 | 2 {
  const list = sport === "bike" ? zones.bikeHr : zones.runHr;
  if (bpm <= list[0].maxBpm) return 0; // < LT1
  if (bpm <= list[1].maxBpm) return 1; // LT1 - LT2
  return 2; // > LT2
}

export function classifyPaceToZoneIdx(
  secPerKm: number,
  zones: AthleteZonesConfig
): 0 | 1 | 2 {
  const list = zones.runPace;
  // Plus secPerKm est grand, plus on court lentement -> Z1 (< LT1)
  if (secPerKm >= list[0].fastSecPerKm) return 0;
  if (secPerKm >= list[1].fastSecPerKm) return 1;
  return 2;
}

export function classifyPowerToZoneIdx(
  watts: number,
  zones: AthleteZonesConfig
): 0 | 1 | 2 {
  const list = zones.bikePower;
  if (watts <= list[0].maxWatts) return 0;
  if (watts <= list[1].maxWatts) return 1;
  return 2;
}

export function classifySwimPaceToZoneIdx(
  secPer100m: number,
  swimCssSecPer100m: number
): 0 | 1 | 2 {
  const safeCss = swimCssSecPer100m > 40 ? swimCssSecPer100m : 105;
  // Z1 (< LT1) : > 107% CSS ; Z2 (LT1–LT2) : 99–107% CSS ; Z3 (> LT2) : < 99% CSS
  if (secPer100m > safeCss * 1.07) return 0;
  if (secPer100m >= safeCss * 0.99) return 1;
  return 2;
}

export function classifyStreamPointToZoneIdx(
  p: StreamPoint,
  sport: SportType,
  zones: AthleteZonesConfig,
  opts?: {
    grade?: number;
    swimCssSecPer100m?: number;
    hasPowerMeter?: boolean;
  }
): 0 | 1 | 2 | null {
  if (sport === "bike") {
    if (opts?.hasPowerMeter) {
      if (p.power !== null && Number.isFinite(p.power) && p.power >= 0) {
        return classifyPowerToZoneIdx(p.power, zones);
      }
      return 0; // Roue libre avec capteur présent -> Z1 (< LT1), ne bascule pas sur la FC
    }
    if (p.power !== null && p.power > 0) {
      return classifyPowerToZoneIdx(p.power, zones);
    }
  }

  if (sport === "run") {
    const rawSpeed =
      p.speedMps !== null && p.speedMps > 0.5
        ? p.speedMps
        : p.paceSecPerKm !== null && p.paceSecPerKm > 120 && p.paceSecPerKm < 1200
        ? 1000 / p.paceSecPerKm
        : null;

    if (rawSpeed !== null) {
      const grade = opts?.grade ?? 0;
      const gapSpeed = computeGradeAdjustedSpeedMps(rawSpeed, grade);
      if (gapSpeed > 0.6) {
        return classifyPaceToZoneIdx(1000 / gapSpeed, zones);
      }
    }
  }

  if (sport === "swim") {
    if (p.speedMps !== null && p.speedMps > 0.25 && opts?.swimCssSecPer100m) {
      return classifySwimPaceToZoneIdx(100 / p.speedMps, opts.swimCssSecPer100m);
    }
  }

  if (p.hr !== null && p.hr > 60) {
    return classifyHrToZoneIdx(p.hr, sport, zones);
  }
  return null;
}

/**
 * Empreinte compacte des seuils utilisés pour invalider/vérifier les métriques pré-calculées.
 */
export function computeThresholdsSignature(settings: UserSettingsData): string {
  const z = resolveAthleteZones(settings);
  return [
    settings.ftpWatts,
    settings.lthrBpm,
    settings.maxHrBpm,
    settings.restingHrBpm,
    settings.thresholdPaceSecPerKm,
    settings.swimCssSecPer100m,
    z.lt1RunPaceSecPerKm,
    z.lt2RunPaceSecPerKm,
    z.lt1RunBpm,
    z.lt2RunBpm,
    z.lt1BikeWatts,
    z.lt2BikeWatts,
  ].join(":");
}

/**
 * Résout les seuils physiologiques en vigueur à une date donnée (YYYY-MM-DD)
 * à partir de l'historique `threshold_history` (trié chronologiquement).
 */
export function resolveSettingsAtDate(
  dateIso: string,
  currentSettings: UserSettingsData,
  thresholdHistory?: ThresholdHistoryData[] | null
): UserSettingsData {
  if (!thresholdHistory || thresholdHistory.length === 0) {
    return currentSettings;
  }

  const sorted = [...thresholdHistory].sort((a, b) =>
    a.recordedAt.localeCompare(b.recordedAt)
  );

  // Dernier enregistrement dont la date (YYYY-MM-DD) est <= dateIso
  let matched: ThresholdHistoryData | null = null;
  for (const row of sorted) {
    const rowDate = row.recordedAt.slice(0, 10);
    if (rowDate <= dateIso) {
      matched = row;
    } else {
      break;
    }
  }

  // Si la séance est antérieure au premier point d'historique, utiliser le premier point connu
  if (!matched) {
    matched = sorted[0];
  }

  const sameAsCurrent =
    matched.ftpWatts === currentSettings.ftpWatts &&
    matched.lthrBpm === currentSettings.lthrBpm &&
    matched.maxHrBpm === currentSettings.maxHrBpm &&
    matched.restingHrBpm === currentSettings.restingHrBpm &&
    matched.thresholdPaceSecPerKm === currentSettings.thresholdPaceSecPerKm &&
    matched.swimCssSecPer100m === currentSettings.swimCssSecPer100m;

  if (sameAsCurrent) {
    return currentSettings;
  }

  const historicalSettings: UserSettingsData = {
    ...currentSettings,
    ftpWatts: matched.ftpWatts,
    lthrBpm: matched.lthrBpm,
    maxHrBpm: matched.maxHrBpm,
    restingHrBpm: matched.restingHrBpm,
    thresholdPaceSecPerKm: matched.thresholdPaceSecPerKm,
    swimCssSecPer100m: matched.swimCssSecPer100m,
    weightKg: matched.weightKg,
    // Recalculer automatiquement les 3 zones sur ces seuils historiques
    zonesJson: buildDefaultAthleteZones({
      ftpWatts: matched.ftpWatts,
      lthrBpm: matched.lthrBpm,
      maxHrBpm: matched.maxHrBpm,
      restingHrBpm: matched.restingHrBpm,
      thresholdPaceSecPerKm: matched.thresholdPaceSecPerKm,
    }),
  };

  return historicalSettings;
}

/**
 * Déduit la zone Z1 (<LT1), Z2 (LT1–LT2) ou Z3 (>LT2) d'une étape structurée (WorkoutStep).
 * Priorise la valeur numérique exacte (allure/puissance/FC) si présente afin d'assurer la cohérence
 * avec d'anciennes séances créées en 5 zones !
 */
export function inferStepZone(
  step: WorkoutStep,
  sport: SportType,
  zones: AthleteZonesConfig
): ZoneId {
  if (step.targetType === "pace" && step.targetMin && step.targetMin > 0) {
    const mid =
      step.targetMax && step.targetMax > 0
        ? (step.targetMin + step.targetMax) / 2
        : step.targetMin;
    return ZONE_IDS[classifyPaceToZoneIdx(mid, zones)];
  }
  if (step.targetType === "power" && step.targetMin && step.targetMin > 0) {
    const mid =
      step.targetMax && step.targetMax > 0
        ? (step.targetMin + step.targetMax) / 2
        : step.targetMin;
    return ZONE_IDS[classifyPowerToZoneIdx(mid, zones)];
  }
  if (step.targetType === "hr" && step.targetMin && step.targetMin > 0) {
    const mid =
      step.targetMax && step.targetMax > 0
        ? (step.targetMin + step.targetMax) / 2
        : step.targetMin;
    return ZONE_IDS[classifyHrToZoneIdx(mid, sport, zones)];
  }
  const coerced = coerceZoneId(step.targetZone);
  if (coerced) return coerced;
  if (step.type === "recovery" || step.type === "warmup" || step.type === "cooldown") return "Z1";
  return "Z1";
}

export interface PlannedZoneSummaryItem {
  zone: ZoneId;
  thresholdTag: string;
  label: string;
  shortLabel: string;
  color: string;
  darkColor: string;
  seconds: number;
  minutes: number;
  percent: number;
}

export interface PlannedZoneDistribution {
  totalSeconds: number;
  totalMinutes: number;
  zones: PlannedZoneSummaryItem[];
  lowPct: number;      // Z1 (< LT1)
  moderatePct: number; // Z2 (LT1 - LT2)
  highPct: number;     // Z3 (> LT2)
}

function estimateSingleStepSeconds(
  step: WorkoutStep,
  sport: SportType,
  zones: AthleteZonesConfig
): number {
  if (step.durationType === "time" && step.durationValue > 0) {
    return step.durationValue;
  }
  if (step.durationType === "distance" && step.durationValue > 0) {
    if (sport === "run") {
      const pace =
        step.targetType === "pace" && step.targetMin && step.targetMin > 0
          ? step.targetMax && step.targetMax > 0
            ? (step.targetMin + step.targetMax) / 2
            : step.targetMin
          : zones.runPace[0].fastSecPerKm;
      return (step.durationValue / 1000) * pace;
    }
    if (sport === "bike") {
      return (step.durationValue / 30000) * 3600;
    }
    if (sport === "swim") {
      return (step.durationValue / 100) * 110;
    }
  }
  return 0;
}

export function accumulateStepsZones(
  steps: WorkoutStep[],
  sport: SportType,
  zones: AthleteZonesConfig,
  buckets: Record<ZoneId, number>,
  multiplier = 1
): void {
  for (const step of steps) {
    if (step.type === "repeat" && step.steps && step.steps.length > 0) {
      const reps = Math.max(1, step.repeatCount ?? 1);
      accumulateStepsZones(step.steps, sport, zones, buckets, multiplier * reps);
      continue;
    }
    const sec = estimateSingleStepSeconds(step, sport, zones) * multiplier;
    if (sec <= 0) continue;
    const z = inferStepZone(step, sport, zones);
    buckets[z] += sec;
  }
}

export function finalizePlannedZoneDistribution(
  buckets: Record<ZoneId, number>
): PlannedZoneDistribution {
  const totalSeconds = ZONE_IDS.reduce((acc, z) => acc + buckets[z], 0);
  const zones: PlannedZoneSummaryItem[] = ZONE_IDS.map((z) => {
    const sec = Math.round(buckets[z]);
    const pct = totalSeconds > 0 ? Math.round((sec / totalSeconds) * 1000) / 10 : 0;
    return {
      zone: z,
      thresholdTag: ZONE_STYLES[z].thresholdTag,
      label: ZONE_STYLES[z].name,
      shortLabel: ZONE_STYLES[z].shortLabel,
      color: ZONE_STYLES[z].hex,
      darkColor: ZONE_STYLES[z].darkHex,
      seconds: sec,
      minutes: Math.round((sec / 60) * 10) / 10,
      percent: pct,
    };
  });

  return {
    totalSeconds: Math.round(totalSeconds),
    totalMinutes: Math.round(totalSeconds / 60),
    zones,
    lowPct: zones[0].percent,
    moderatePct: zones[1].percent,
    highPct: zones[2].percent,
  };
}

export function computeStepsZoneDistribution(
  steps: WorkoutStep[],
  sport: SportType,
  zones: AthleteZonesConfig
): PlannedZoneDistribution {
  const buckets: Record<ZoneId, number> = { Z1: 0, Z2: 0, Z3: 0 };
  accumulateStepsZones(steps, sport, zones, buckets, 1);
  return finalizePlannedZoneDistribution(buckets);
}
