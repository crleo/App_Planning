import type { SportType, StreamPoint, UserSettingsData, WorkoutStep } from "./types";

export type ZoneId = "Z1" | "Z2" | "Z3" | "Z4" | "Z5";

export const ZONE_IDS: ZoneId[] = ["Z1", "Z2", "Z3", "Z4", "Z5"];

export interface HrZoneRange {
  zone: ZoneId;
  minBpm: number;
  maxBpm: number;
}

export interface PaceZoneRange {
  zone: ZoneId;
  /** Allure rapide (borne basse en sec/km, ex. 245 = 4:05/km) */
  fastSecPerKm: number;
  /** Allure lente (borne haute en sec/km, ex. 260 = 4:20/km) */
  slowSecPerKm: number;
}

export interface PowerZoneRange {
  zone: ZoneId;
  minWatts: number;
  maxWatts: number;
}

export interface AthleteZonesConfig {
  runHr: HrZoneRange[];
  bikeHr: HrZoneRange[];
  runPace: PaceZoneRange[];
  bikePower: PowerZoneRange[];
}

export interface ZoneVisualStyle {
  zone: ZoneId;
  name: string;
  shortLabel: string;
  description: string;
  hex: string;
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
    name: "Z1 • Récupération",
    shortLabel: "Z1 Récup",
    description: "Très facile, récupération active, échauffement",
    hex: "#94a3b8",
    tssWeight: 0.25,
    defaultIf: 0.55,
    badgeClass: "bg-slate-200/80 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
    solidClass: "bg-slate-500 text-white border-slate-500",
    softBgClass: "bg-slate-500/10 border-slate-400/40",
    borderLeftClass: "border-l-slate-400",
    textClass: "text-slate-600 dark:text-slate-300",
  },
  Z2: {
    zone: "Z2",
    name: "Z2 • Endurance (EF)",
    shortLabel: "Z2 Endur.",
    description: "Endurance fondamentale, aisance respiratoire (< VT1)",
    hex: "#0ea5e9",
    tssWeight: 0.46,
    defaultIf: 0.72,
    badgeClass: "bg-sky-500/15 text-sky-700 border-sky-500/35 dark:text-sky-300 dark:border-sky-500/40",
    solidClass: "bg-sky-500 text-white border-sky-500",
    softBgClass: "bg-sky-500/10 border-sky-500/35",
    borderLeftClass: "border-l-sky-500",
    textClass: "text-sky-600 dark:text-sky-400",
  },
  Z3: {
    zone: "Z3",
    name: "Z3 • Tempo / Allure spé",
    shortLabel: "Z3 Tempo",
    description: "Allure soutenue, marathon / sweet spot (VT1–VT2)",
    hex: "#10b981",
    tssWeight: 0.69,
    defaultIf: 0.85,
    badgeClass: "bg-emerald-500/15 text-emerald-700 border-emerald-500/35 dark:text-emerald-300 dark:border-emerald-500/40",
    solidClass: "bg-emerald-500 text-white border-emerald-500",
    softBgClass: "bg-emerald-500/10 border-emerald-500/35",
    borderLeftClass: "border-l-emerald-500",
    textClass: "text-emerald-600 dark:text-emerald-400",
  },
  Z4: {
    zone: "Z4",
    name: "Z4 • Seuil (LT2)",
    shortLabel: "Z4 Seuil",
    description: "Seuil lactique, allure 10 km / semi rapide",
    hex: "#f59e0b",
    tssWeight: 0.94,
    defaultIf: 0.98,
    badgeClass: "bg-amber-500/15 text-amber-800 border-amber-500/40 dark:text-amber-300 dark:border-amber-500/40",
    solidClass: "bg-amber-500 text-white border-amber-500 dark:text-slate-950",
    softBgClass: "bg-amber-500/10 border-amber-500/40",
    borderLeftClass: "border-l-amber-500",
    textClass: "text-amber-600 dark:text-amber-400",
  },
  Z5: {
    zone: "Z5",
    name: "Z5 • VO2max / VMA",
    shortLabel: "Z5 VO2max",
    description: "Haute intensité, VMA / anaérobie (> LT2)",
    hex: "#f43f5e",
    tssWeight: 1.25,
    defaultIf: 1.12,
    badgeClass: "bg-rose-500/15 text-rose-700 border-rose-500/35 dark:text-rose-300 dark:border-rose-500/40",
    solidClass: "bg-rose-500 text-white border-rose-500",
    softBgClass: "bg-rose-500/10 border-rose-500/35",
    borderLeftClass: "border-l-rose-500",
    textClass: "text-rose-600 dark:text-rose-400",
  },
};

export interface RpeMeta {
  value: number;
  label: string;
  shortLabel: string;
  badgeClass: string;
  activeClass: string;
}

export const RPE_SCALE: RpeMeta[] = [
  {
    value: 1,
    label: "Très très facile (repos actif)",
    shortLabel: "Très facile",
    badgeClass: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    activeClass: "bg-slate-500 text-white border-slate-500",
  },
  {
    value: 2,
    label: "Facile (récupération)",
    shortLabel: "Facile",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    activeClass: "bg-sky-500 text-white border-sky-500",
  },
  {
    value: 3,
    label: "Modéré léger (EF souple)",
    shortLabel: "Léger",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    activeClass: "bg-sky-500 text-white border-sky-500",
  },
  {
    value: 4,
    label: "Endurance confortable (EF)",
    shortLabel: "Confort",
    badgeClass: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
    activeClass: "bg-cyan-500 text-white border-cyan-500",
  },
  {
    value: 5,
    label: "Soutenu contrôlé (Tempo)",
    shortLabel: "Soutenu",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    activeClass: "bg-emerald-500 text-white border-emerald-500",
  },
  {
    value: 6,
    label: "Assez difficile (Tempo haut)",
    shortLabel: "Assez dur",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    activeClass: "bg-emerald-600 text-white border-emerald-600",
  },
  {
    value: 7,
    label: "Difficile (Seuil / LT2)",
    shortLabel: "Difficile",
    badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    activeClass: "bg-amber-500 text-white border-amber-500",
  },
  {
    value: 8,
    label: "Très difficile (Seuil+ / 10k)",
    shortLabel: "Très dur",
    badgeClass: "bg-orange-500/15 text-orange-800 dark:text-orange-300",
    activeClass: "bg-orange-500 text-white border-orange-500",
  },
  {
    value: 9,
    label: "Extrêmement dur (VO2max)",
    shortLabel: "Extrême",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    activeClass: "bg-rose-500 text-white border-rose-500",
  },
  {
    value: 10,
    label: "Maximal (épuisement / course)",
    shortLabel: "Maximal",
    badgeClass: "bg-rose-600/20 text-rose-800 dark:text-rose-200",
    activeClass: "bg-rose-600 text-white border-rose-600",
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

/**
 * Calcule automatiquement les 4 grilles de zones (FC CAP, FC Vélo, Allure CAP, Puissance Vélo)
 * à partir des seuils physiologiques de l'athlète.
 */
export function buildDefaultAthleteZones(
  settings: Partial<UserSettingsData>
): AthleteZonesConfig {
  const lthr = Math.max(115, settings.lthrBpm || 172);
  const maxHr = Math.max(lthr + 8, settings.maxHrBpm || 192);
  const restHr = Math.max(32, Math.min(lthr - 40, settings.restingHrBpm || 48));
  const ftp = Math.max(80, settings.ftpWatts || 260);
  const thrPace = Math.max(150, settings.thresholdPaceSecPerKm || 255); // sec/km

  // FC Course à pied (basée sur LTHR - Friel / Coggan)
  const rZ1Max = Math.round(lthr * 0.81);
  const rZ2Max = Math.round(lthr * 0.89);
  const rZ3Max = Math.round(lthr * 0.95);
  const rZ4Max = Math.round(lthr * 1.01);

  const runHr: HrZoneRange[] = [
    { zone: "Z1", minBpm: restHr + 30, maxBpm: rZ1Max },
    { zone: "Z2", minBpm: rZ1Max + 1, maxBpm: rZ2Max },
    { zone: "Z3", minBpm: rZ2Max + 1, maxBpm: rZ3Max },
    { zone: "Z4", minBpm: rZ3Max + 1, maxBpm: rZ4Max },
    { zone: "Z5", minBpm: rZ4Max + 1, maxBpm: maxHr },
  ];

  // FC Vélo (classiquement ~6 bpm plus basse qu'en CAP à même contrainte métabolique)
  const bikeLthr = Math.max(110, lthr - 6);
  const bikeMax = Math.max(bikeLthr + 8, maxHr - 6);
  const bZ1Max = Math.round(bikeLthr * 0.81);
  const bZ2Max = Math.round(bikeLthr * 0.89);
  const bZ3Max = Math.round(bikeLthr * 0.95);
  const bZ4Max = Math.round(bikeLthr * 1.01);

  const bikeHr: HrZoneRange[] = [
    { zone: "Z1", minBpm: restHr + 25, maxBpm: bZ1Max },
    { zone: "Z2", minBpm: bZ1Max + 1, maxBpm: bZ2Max },
    { zone: "Z3", minBpm: bZ2Max + 1, maxBpm: bZ3Max },
    { zone: "Z4", minBpm: bZ3Max + 1, maxBpm: bZ4Max },
    { zone: "Z5", minBpm: bZ4Max + 1, maxBpm: bikeMax },
  ];

  // Allure Course à pied (en sec/km : plus petit = plus rapide)
  // Seuils alignés avec l'analyse : 78%, 88%, 95%, 103% de la vitesse seuil
  const paceAtSpeedRatio = (ratio: number) => Math.round(thrPace / ratio);
  const pZ1Fast = paceAtSpeedRatio(0.78); // limite Z1/Z2
  const pZ2Fast = paceAtSpeedRatio(0.88); // limite Z2/Z3
  const pZ3Fast = paceAtSpeedRatio(0.95); // limite Z3/Z4
  const pZ4Fast = paceAtSpeedRatio(1.03); // limite Z4/Z5

  const runPace: PaceZoneRange[] = [
    { zone: "Z1", fastSecPerKm: pZ1Fast + 1, slowSecPerKm: paceAtSpeedRatio(0.65) },
    { zone: "Z2", fastSecPerKm: pZ2Fast + 1, slowSecPerKm: pZ1Fast },
    { zone: "Z3", fastSecPerKm: pZ3Fast + 1, slowSecPerKm: pZ2Fast },
    { zone: "Z4", fastSecPerKm: pZ4Fast + 1, slowSecPerKm: pZ3Fast },
    { zone: "Z5", fastSecPerKm: paceAtSpeedRatio(1.18), slowSecPerKm: pZ4Fast },
  ];

  // Puissance Vélo (Coggan : 55%, 75%, 90%, 105% FTP)
  const wZ1Max = Math.round(ftp * 0.55);
  const wZ2Max = Math.round(ftp * 0.75);
  const wZ3Max = Math.round(ftp * 0.9);
  const wZ4Max = Math.round(ftp * 1.05);

  const bikePower: PowerZoneRange[] = [
    { zone: "Z1", minWatts: 0, maxWatts: wZ1Max },
    { zone: "Z2", minWatts: wZ1Max + 1, maxWatts: wZ2Max },
    { zone: "Z3", minWatts: wZ2Max + 1, maxWatts: wZ3Max },
    { zone: "Z4", minWatts: wZ3Max + 1, maxWatts: wZ4Max },
    { zone: "Z5", minWatts: wZ4Max + 1, maxWatts: Math.round(ftp * 1.35) },
  ];

  return { runHr, bikeHr, runPace, bikePower };
}

export function resolveAthleteZones(
  settings?: Partial<UserSettingsData> | null
): AthleteZonesConfig {
  const defaults = buildDefaultAthleteZones(settings ?? {});
  const custom = settings?.zonesJson;
  if (!custom) return defaults;

  return {
    runHr: Array.isArray(custom.runHr) && custom.runHr.length === 5 ? custom.runHr : defaults.runHr,
    bikeHr:
      Array.isArray(custom.bikeHr) && custom.bikeHr.length === 5 ? custom.bikeHr : defaults.bikeHr,
    runPace:
      Array.isArray(custom.runPace) && custom.runPace.length === 5
        ? custom.runPace
        : defaults.runPace,
    bikePower:
      Array.isArray(custom.bikePower) && custom.bikePower.length === 5
        ? custom.bikePower
        : defaults.bikePower,
  };
}

/**
 * Retourne les champs cibles d'un WorkoutStep lorsqu'on clique sur une zone Z1..Z5.
 */
export function buildStepTargetFromZone(params: {
  zone: ZoneId;
  basis: "pace" | "hr" | "power";
  sport: SportType;
  zones: AthleteZonesConfig;
}): Pick<WorkoutStep, "targetZone" | "targetType" | "targetMin" | "targetMax" | "targetUnit"> {
  const { zone, basis, sport, zones } = params;

  if (basis === "pace") {
    const r = zones.runPace.find((z) => z.zone === zone) ?? zones.runPace[1];
    return {
      targetZone: zone,
      targetType: "pace",
      targetMin: r.fastSecPerKm,
      targetMax: r.slowSecPerKm,
      targetUnit: "sec_per_km",
    };
  }

  if (basis === "power") {
    const r = zones.bikePower.find((z) => z.zone === zone) ?? zones.bikePower[1];
    return {
      targetZone: zone,
      targetType: "power",
      targetMin: r.minWatts,
      targetMax: r.maxWatts,
      targetUnit: "watts",
    };
  }

  const hrList = sport === "bike" ? zones.bikeHr : zones.runHr;
  const r = hrList.find((z) => z.zone === zone) ?? hrList[1];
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
    return r ? `${formatPaceShort(r.fastSecPerKm)}–${formatPaceShort(r.slowSecPerKm)}/km` : "";
  }
  if (basis === "power") {
    const r = zones.bikePower.find((z) => z.zone === zone);
    return r ? `${r.minWatts}–${r.maxWatts} W` : "";
  }
  const list = sport === "bike" ? zones.bikeHr : zones.runHr;
  const r = list.find((z) => z.zone === zone);
  return r ? `${r.minBpm}–${r.maxBpm} bpm` : "";
}

/**
 * Classifie une valeur (FC, Allure sec/km, Puissance W) dans un index de zone 0..4 (Z1..Z5)
 * en utilisant les zones personnalisées de l'athlète.
 */
export function classifyHrToZoneIdx(bpm: number, sport: SportType, zones: AthleteZonesConfig): 0 | 1 | 2 | 3 | 4 {
  const list = sport === "bike" ? zones.bikeHr : zones.runHr;
  if (bpm <= list[0].maxBpm) return 0;
  if (bpm <= list[1].maxBpm) return 1;
  if (bpm <= list[2].maxBpm) return 2;
  if (bpm <= list[3].maxBpm) return 3;
  return 4;
}

export function classifyPaceToZoneIdx(secPerKm: number, zones: AthleteZonesConfig): 0 | 1 | 2 | 3 | 4 {
  const list = zones.runPace;
  // Plus secPerKm est grand, plus on court lentement -> Z1
  if (secPerKm >= list[0].fastSecPerKm) return 0;
  if (secPerKm >= list[1].fastSecPerKm) return 1;
  if (secPerKm >= list[2].fastSecPerKm) return 2;
  if (secPerKm >= list[3].fastSecPerKm) return 3;
  return 4;
}

export function classifyPowerToZoneIdx(watts: number, zones: AthleteZonesConfig): 0 | 1 | 2 | 3 | 4 {
  const list = zones.bikePower;
  if (watts <= list[0].maxWatts) return 0;
  if (watts <= list[1].maxWatts) return 1;
  if (watts <= list[2].maxWatts) return 2;
  if (watts <= list[3].maxWatts) return 3;
  return 4;
}

export function classifyStreamPointToZoneIdx(
  p: StreamPoint,
  sport: SportType,
  zones: AthleteZonesConfig
): 0 | 1 | 2 | 3 | 4 | null {
  if (sport === "bike" && p.power !== null && p.power > 0) {
    return classifyPowerToZoneIdx(p.power, zones);
  }
  if (sport === "run" && p.speedMps !== null && p.speedMps > 0.8) {
    return classifyPaceToZoneIdx(1000 / p.speedMps, zones);
  }
  if (sport === "run" && p.paceSecPerKm !== null && p.paceSecPerKm > 120 && p.paceSecPerKm < 900) {
    return classifyPaceToZoneIdx(p.paceSecPerKm, zones);
  }
  if (p.hr !== null && p.hr > 60) {
    return classifyHrToZoneIdx(p.hr, sport, zones);
  }
  return null;
}

/**
 * Déduit la zone Z1..Z5 d'une étape structurée (WorkoutStep).
 */
export function inferStepZone(
  step: WorkoutStep,
  sport: SportType,
  zones: AthleteZonesConfig
): ZoneId {
  if (step.targetZone && ZONE_IDS.includes(step.targetZone)) {
    return step.targetZone;
  }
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
  if (step.type === "recovery") return "Z1";
  if (step.type === "warmup" || step.type === "cooldown") return "Z2";
  return "Z2";
}

export interface PlannedZoneSummaryItem {
  zone: ZoneId;
  label: string;
  shortLabel: string;
  color: string;
  seconds: number;
  minutes: number;
  percent: number;
}

export interface PlannedZoneDistribution {
  totalSeconds: number;
  totalMinutes: number;
  zones: PlannedZoneSummaryItem[];
  lowPct: number;
  moderatePct: number;
  highPct: number;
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
          : zones.runPace[1].fastSecPerKm;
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
      label: ZONE_STYLES[z].name,
      shortLabel: ZONE_STYLES[z].shortLabel,
      color: ZONE_STYLES[z].hex,
      seconds: sec,
      minutes: Math.round((sec / 60) * 10) / 10,
      percent: pct,
    };
  });

  const lowPct = Math.round((zones[0].percent + zones[1].percent) * 10) / 10;
  const moderatePct = Math.round(zones[2].percent * 10) / 10;
  const highPct = Math.round((zones[3].percent + zones[4].percent) * 10) / 10;

  return {
    totalSeconds: Math.round(totalSeconds),
    totalMinutes: Math.round(totalSeconds / 60),
    zones,
    lowPct,
    moderatePct,
    highPct,
  };
}

export function computeStepsZoneDistribution(
  steps: WorkoutStep[],
  sport: SportType,
  zones: AthleteZonesConfig
): PlannedZoneDistribution {
  const buckets: Record<ZoneId, number> = { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 };
  accumulateStepsZones(steps, sport, zones, buckets, 1);
  return finalizePlannedZoneDistribution(buckets);
}
