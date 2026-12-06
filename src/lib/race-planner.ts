import { XMLParser } from "fast-xml-parser";
import type { UserSettingsData } from "./types";

export type RaceSport = "run" | "bike";
export type PacingStrategy = "even_effort" | "negative_split" | "conservative_finish";
export type NutritionStrategyPreset = "gels_only" | "mixed_drink_gels" | "long_trail_mixed";

export interface ElevationProfilePoint {
  km: number;
  elevationM: number;
  gradePct: number;
}

export interface GpxWaypoint {
  name: string;
  km: number;
  elevationM: number | null;
}

export interface RaceKmSegment {
  kmIndex: number; // 1, 2, ..., N
  startKm: number;
  endKm: number;
  distanceKm: number; // 1.0 sauf dernier tronçon partiel
  elevationStartM: number;
  elevationEndM: number;
  elevationAvgM: number;
  gainM: number;
  lossM: number;
  gradePct: number;
  difficulty: "descente" | "plat" | "faux_plat" | "montee" | "raide";
}

export interface ParsedRaceCourse {
  name: string;
  sport: RaceSport;
  totalDistanceKm: number;
  totalGainM: number;
  totalLossM: number;
  minElevationM: number;
  maxElevationM: number;
  hasElevation: boolean;
  pointCount: number;
  segments: RaceKmSegment[];
  profile: ElevationProfilePoint[];
  waypoints: GpxWaypoint[];
}

export interface TargetSuggestion {
  id: "comfort" | "realistic" | "ambitious";
  label: string;
  subtitle: string;
  targetTimeSec: number;
  avgPaceSecPerKm: number;
  avgSpeedKmh: number;
}

export interface NutritionConfig {
  carbsPerHourG: number;
  gelCarbsG: number;
  drinkCarbsPerFlaskG: number;
  solidCarbsG: number;
  intakeIntervalMin: number;
  preset: NutritionStrategyPreset;
  fluidMlPerHour: number;
}

export interface NutritionIntakeEvent {
  index: number;
  timeSec: number;
  km: number;
  kmIndex: number;
  itemType: "gel" | "drink" | "solid";
  label: string;
  carbsG: number;
  cumulativeCarbsG: number;
  note?: string;
}

export interface NutritionProposal {
  id: NutritionStrategyPreset;
  title: string;
  subtitle: string;
  recommended: boolean;
  config: NutritionConfig;
}

export interface NutritionPlanResult {
  totalCarbsG: number;
  actualCarbsPerHourG: number;
  totalFluidMl: number;
  gelCount: number;
  flaskCount: number;
  solidCount: number;
  events: NutritionIntakeEvent[];
  recommendedRangeGPerHour: { min: number; max: number; label: string };
  advice: string[];
}

export interface RaceKmPlanRow extends RaceKmSegment {
  targetPaceSecPerKm: number;
  targetSpeedKmh: number;
  segmentTimeSec: number;
  cumulativeTimeSec: number;
  effortZone: string;
  estimatedHrRange: string;
  nutritionEvents: NutritionIntakeEvent[];
  waypointNames: string[];
}

export interface FeasibilityAssessment {
  level: "comfort" | "realistic" | "ambitious" | "extreme";
  label: string;
  ratioPct: number; // % de l'allure seuil (ou % FTP en vélo)
  explanation: string;
}

export interface RacePlanComputation {
  targetTimeSec: number;
  avgPaceSecPerKm: number;
  avgSpeedKmh: number;
  equivalentFlatKm: number;
  feasibility: FeasibilityAssessment;
  suggestions: TargetSuggestion[];
  kmRows: RaceKmPlanRow[];
  nutrition: NutritionPlanResult;
  nutritionProposals: NutritionProposal[];
}

export interface SavedRacePlanRecord {
  id: number;
  name: string;
  raceDate: string | null;
  sport: RaceSport;
  targetTimeSec: number;
  pacingStrategy: PacingStrategy;
  courseJson: ParsedRaceCourse;
  nutritionJson: NutritionConfig;
  trainingPlanId?: number | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Utilitaires de formatage                                                   */
/* -------------------------------------------------------------------------- */

export function formatClockHMS(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}h${String(m).padStart(2, "0")}'${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatClockColon(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatPaceMinSec(secPerKm: number): string {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return "--:--";
  const rounded = Math.round(secPerKm);
  const min = Math.floor(rounded / 60);
  const sec = rounded % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

export function parseClockToSeconds(hms: string): number | null {
  const clean = hms.trim();
  if (!clean) return null;
  const parts = clean.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 3) {
    return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  if (parts.length === 2) {
    return Math.round(parts[0] * 3600 + parts[1] * 60);
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Parsing GPX de parcours (trk + rte + wpt + lissage altimétrique)           */
/* -------------------------------------------------------------------------- */

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function classifyDifficulty(gradePct: number): RaceKmSegment["difficulty"] {
  if (gradePct <= -3.5) return "descente";
  if (gradePct < 1.5) return "plat";
  if (gradePct < 4.5) return "faux_plat";
  if (gradePct < 8.5) return "montee";
  return "raide";
}

function toArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

export function parseRaceGpx(xmlText: string, fileName?: string): ParsedRaceCourse {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    removeNSPrefix: true,
  });

  const doc = parser.parse(xmlText) as Record<string, unknown>;
  const gpx = doc.gpx as Record<string, unknown> | undefined;
  if (!gpx) {
    throw new Error("Fichier GPX invalide : balise <gpx> introuvable.");
  }

  // Extraire le nom du parcours
  const metadata = (gpx.metadata ?? {}) as Record<string, unknown>;
  const tracks = toArray(gpx.trk as Record<string, unknown> | Record<string, unknown>[]);
  const routes = toArray(gpx.rte as Record<string, unknown> | Record<string, unknown>[]);

  let rawName = "";
  if (typeof tracks[0]?.name === "string" && tracks[0].name.trim()) {
    rawName = tracks[0].name.trim();
  } else if (typeof routes[0]?.name === "string" && routes[0].name.trim()) {
    rawName = routes[0].name.trim();
  } else if (typeof metadata.name === "string" && metadata.name.trim()) {
    rawName = metadata.name.trim();
  } else if (fileName) {
    rawName = fileName.replace(/\.gpx$/i, "").trim();
  }
  const name = rawName || "Parcours GPX";

  const typeHint = `${String(tracks[0]?.type ?? "")} ${name}`.toLowerCase();
  const sport: RaceSport =
    typeHint.includes("bik") || typeHint.includes("cycl") || typeHint.includes("vélo") || typeHint.includes("velo")
      ? "bike"
      : "run";

  // Extraire tous les points de trace (trkpt) ou de route (rtept)
  const rawPoints: Record<string, unknown>[] = [];
  for (const trk of tracks) {
    const segs = toArray(trk.trkseg as Record<string, unknown> | Record<string, unknown>[]);
    for (const seg of segs) {
      rawPoints.push(...toArray(seg.trkpt as Record<string, unknown> | Record<string, unknown>[]));
    }
  }
  if (rawPoints.length === 0) {
    for (const rte of routes) {
      rawPoints.push(...toArray(rte.rtept as Record<string, unknown> | Record<string, unknown>[]));
    }
  }

  interface TrackSample {
    lat: number;
    lon: number;
    distM: number;
    eleM: number | null;
  }

  const samples: TrackSample[] = [];
  let cumDistM = 0;

  for (const pt of rawPoints) {
    const lat = Number(pt["@_lat"]);
    const lon = Number(pt["@_lon"]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const eleRaw = pt.ele !== undefined ? Number(pt.ele) : null;
    const eleM = eleRaw !== null && Number.isFinite(eleRaw) ? eleRaw : null;

    if (samples.length > 0) {
      const prev = samples[samples.length - 1];
      const step = haversineMeters(prev.lat, prev.lon, lat, lon);
      // Filtrer les sauts GPS aberrants (> 500 m entre 2 points adjacents de trace)
      if (step > 0 && step < 2000) {
        cumDistM += step;
      }
    }
    samples.push({ lat, lon, distM: cumDistM, eleM });
  }

  if (samples.length < 2 || cumDistM < 200) {
    throw new Error("Le fichier GPX ne contient pas assez de points GPS exploitables (< 200 m).");
  }

  // Remplir les trous d'altitude éventuels par interpolation linéaire
  const validEleIndices: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].eleM !== null) validEleIndices.push(i);
  }
  const hasElevation = validEleIndices.length >= 2;

  const rawEle: number[] = new Array(samples.length).fill(0);
  if (hasElevation) {
    let vPtr = 0;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].eleM !== null) {
        rawEle[i] = samples[i].eleM as number;
        while (vPtr + 1 < validEleIndices.length && validEleIndices[vPtr + 1] <= i) {
          vPtr++;
        }
      } else {
        const leftIdx = validEleIndices[vPtr];
        const rightIdx = validEleIndices[Math.min(vPtr + 1, validEleIndices.length - 1)];
        if (leftIdx === rightIdx) {
          rawEle[i] = samples[leftIdx].eleM as number;
        } else {
          const span = Math.max(1, samples[rightIdx].distM - samples[leftIdx].distM);
          const ratio = Math.min(1, Math.max(0, (samples[i].distM - samples[leftIdx].distM) / span));
          rawEle[i] =
            (samples[leftIdx].eleM as number) +
            ratio * ((samples[rightIdx].eleM as number) - (samples[leftIdx].eleM as number));
        }
      }
    }
  }

  // Lissage altimétrique par fenêtre de distance (±35m) pour éliminer le micro-bruit GPS
  const smoothedEle: number[] = new Array(samples.length).fill(0);
  if (hasElevation) {
    let left = 0;
    let right = 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      const d = samples[i].distM;
      while (right < samples.length && samples[right].distM - d <= 35) {
        sum += rawEle[right];
        right++;
      }
      while (left < i && d - samples[left].distM > 35) {
        sum -= rawEle[left];
        left++;
      }
      const count = Math.max(1, right - left);
      smoothedEle[i] = sum / count;
    }
  }

  // Helper d'interpolation altitude à une distance exacte dM
  const sampleAtDistance = (targetM: number): number => {
    if (!hasElevation) return 0;
    if (targetM <= 0) return smoothedEle[0];
    if (targetM >= cumDistM) return smoothedEle[smoothedEle.length - 1];

    let lo = 0;
    let hi = samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].distM <= targetM) lo = mid;
      else hi = mid;
    }
    const span = Math.max(0.001, samples[hi].distM - samples[lo].distM);
    const ratio = (targetM - samples[lo].distM) / span;
    return smoothedEle[lo] + ratio * (smoothedEle[hi] - smoothedEle[lo]);
  };

  // Calcul D+ / D- cumulé avec seuil d'hystérésis 2.0m pour des chiffres réalistes
  const computeGainLossBetween = (startM: number, endM: number): { gain: number; loss: number; avg: number } => {
    if (!hasElevation || endM <= startM) return { gain: 0, loss: 0, avg: 0 };
    const stepM = 25;
    let gain = 0;
    let loss = 0;
    let refEle = sampleAtDistance(startM);
    let sumEle = refEle;
    let count = 1;

    for (let d = startM + stepM; d < endM; d += stepM) {
      const e = sampleAtDistance(d);
      sumEle += e;
      count++;
      const diff = e - refEle;
      if (diff >= 2.0) {
        gain += diff;
        refEle = e;
      } else if (diff <= -2.0) {
        loss += Math.abs(diff);
        refEle = e;
      }
    }

    const endEle = sampleAtDistance(endM);
    sumEle += endEle;
    count++;
    const finalDiff = endEle - refEle;
    if (finalDiff > 0) gain += finalDiff;
    else if (finalDiff < 0) loss += Math.abs(finalDiff);

    return { gain, loss, avg: sumEle / count };
  };

  // Découpage kilomètre par kilomètre
  const totalDistanceKm = Math.round((cumDistM / 1000) * 100) / 100;
  const fullKms = Math.floor(cumDistM / 1000);
  const remainderM = cumDistM - fullKms * 1000;
  const segmentCount = remainderM >= 50 ? fullKms + 1 : Math.max(1, fullKms);

  const segments: RaceKmSegment[] = [];
  let totalGainM = 0;
  let totalLossM = 0;

  for (let i = 0; i < segmentCount; i++) {
    const startM = i * 1000;
    const endM = i === segmentCount - 1 ? cumDistM : (i + 1) * 1000;
    const distM = Math.max(1, endM - startM);
    const eleStart = sampleAtDistance(startM);
    const eleEnd = sampleAtDistance(endM);
    const { gain, loss, avg } = computeGainLossBetween(startM, endM);
    const netDiff = eleEnd - eleStart;
    const gradePct = hasElevation ? Math.round(((netDiff / distM) * 100) * 10) / 10 : 0;

    totalGainM += gain;
    totalLossM += loss;

    segments.push({
      kmIndex: i + 1,
      startKm: Math.round((startM / 1000) * 100) / 100,
      endKm: Math.round((endM / 1000) * 100) / 100,
      distanceKm: Math.round((distM / 1000) * 100) / 100,
      elevationStartM: Math.round(eleStart),
      elevationEndM: Math.round(eleEnd),
      elevationAvgM: Math.round(avg),
      gainM: Math.round(gain),
      lossM: Math.round(loss),
      gradePct,
      difficulty: classifyDifficulty(gradePct),
    });
  }

  // Profil altimétrique échantillonné (~120 points max) pour Recharts
  const profilePointsCount = Math.min(120, Math.max(20, Math.round(totalDistanceKm * 4)));
  const profile: ElevationProfilePoint[] = [];
  for (let i = 0; i <= profilePointsCount; i++) {
    const dM = (cumDistM * i) / profilePointsCount;
    const ele = sampleAtDistance(dM);
    const prevDM = Math.max(0, dM - 150);
    const nextDM = Math.min(cumDistM, dM + 150);
    const grade =
      hasElevation && nextDM > prevDM
        ? ((sampleAtDistance(nextDM) - sampleAtDistance(prevDM)) / (nextDM - prevDM)) * 100
        : 0;
    profile.push({
      km: Math.round((dM / 1000) * 100) / 100,
      elevationM: Math.round(ele),
      gradePct: Math.round(grade * 10) / 10,
    });
  }

  // Waypoints (<wpt>) projetés sur le km le plus proche
  const rawWpts = toArray(gpx.wpt as Record<string, unknown> | Record<string, unknown>[]);
  const waypoints: GpxWaypoint[] = [];
  for (const wpt of rawWpts) {
    const wLat = Number(wpt["@_lat"]);
    const wLon = Number(wpt["@_lon"]);
    const wName = typeof wpt.name === "string" ? wpt.name.trim() : "";
    if (!wName || !Number.isFinite(wLat) || !Number.isFinite(wLon)) continue;

    let bestDist = Infinity;
    let bestKm = 0;
    const stride = Math.max(1, Math.floor(samples.length / 800));
    for (let i = 0; i < samples.length; i += stride) {
      const d = haversineMeters(wLat, wLon, samples[i].lat, samples[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestKm = samples[i].distM / 1000;
      }
    }
    if (bestDist <= 600) {
      waypoints.push({
        name: wName,
        km: Math.round(bestKm * 100) / 100,
        elevationM: wpt.ele !== undefined && Number.isFinite(Number(wpt.ele)) ? Math.round(Number(wpt.ele)) : null,
      });
    }
  }
  waypoints.sort((a, b) => a.km - b.km);

  const minElevationM = hasElevation ? Math.round(Math.min(...smoothedEle)) : 0;
  const maxElevationM = hasElevation ? Math.round(Math.max(...smoothedEle)) : 0;

  return {
    name,
    sport,
    totalDistanceKm,
    totalGainM: Math.round(totalGainM),
    totalLossM: Math.round(totalLossM),
    minElevationM,
    maxElevationM,
    hasElevation,
    pointCount: samples.length,
    segments,
    profile,
    waypoints,
  };
}

/* -------------------------------------------------------------------------- */
/* Modèle d'effort (GAP course / puissance vélo) & prédiction de niveau       */
/* -------------------------------------------------------------------------- */

/**
 * Multiplicateur relatif de temps sur un km en fonction de la pente moyenne (%).
 * Inspiré de Minetti et al. (2002) & courbe GAP en course à pied,
 * et du modèle puissance/gravité en cyclisme.
 */
function gradeTimeFactor(gradePct: number, sport: RaceSport): number {
  const g = Math.max(-0.35, Math.min(0.35, gradePct / 100));

  if (sport === "bike") {
    if (g >= 0) {
      // Sur vélo, la gravité domine vite : +5% ~ 1.95x plus lent, +8% ~ 2.65x
      return 1 + 17.5 * g + 45 * g * g;
    }
    // En descente vélo, gain plafonné (virages / freinage)
    return Math.max(0.58, 1 + 6.5 * g);
  }

  // Course à pied / Trail (GAP)
  if (g >= 0) {
    return 1 + 3.2 * g + 16 * g * g;
  }
  // Descente douce (-1% à -9%) : gain modéré ; descente raide (< -10%) : freinage excentrique
  if (g >= -0.09) {
    return Math.max(0.89, 1 + 1.35 * g);
  }
  const steepExtra = Math.abs(g) - 0.09;
  return Math.min(1.22, 0.89 + 1.9 * steepExtra);
}

/**
 * Estime un temps réaliste (secondes) pour le parcours selon les seuils de l'athlète
 * (allure seuil course ou FTP/poids vélo) + CTL optionnel.
 */
export function estimateRealisticTimeSec(
  course: ParsedRaceCourse,
  sport: RaceSport,
  settings: UserSettingsData,
  ctl = 40
): number {
  const distKm = Math.max(0.5, course.totalDistanceKm);

  // Petit bonus/malus de forme chronique (CTL) limité à ±3%
  const ctlFactor = ctl > 0 ? Math.max(0.97, Math.min(1.03, 1 + ((45 - ctl) / 45) * 0.025)) : 1;

  if (sport === "bike") {
    const ftp = Math.max(120, settings.ftpWatts || 250);
    const weight = Math.max(45, settings.weightKg || 70);
    const wPerKg = ftp / weight;
    // Vitesse plate de référence au seuil (~36 km/h pour 3.7 W/kg)
    const flatThresholdSpeedKmh = Math.max(24, Math.min(46, 23 + wPerKg * 3.5));
    const estHoursRough = distKm / (flatThresholdSpeedKmh * 0.85);
    // Facteur d'intensité soutenable (% FTP) selon la durée
    const sustainableIF = Math.max(0.65, Math.min(1.02, 0.98 * Math.pow(Math.max(0.5, estHoursRough), -0.09)));
    const basePaceSecPerKm = 3600 / (flatThresholdSpeedKmh * Math.pow(sustainableIF, 0.42));

    let totalSec = 0;
    for (const seg of course.segments) {
      totalSec += seg.distanceKm * basePaceSecPerKm * gradeTimeFactor(seg.gradePct, "bike");
    }
    return Math.round(totalSec * ctlFactor);
  }

  // Course à pied / Trail : formule de Riegel ancrée sur l'allure seuil (1h ≈ ~14 km à 4:15/km)
  const thresholdPace = Math.max(165, Math.min(480, settings.thresholdPaceSecPerKm || 255));
  const thresholdRefDistKm = 3600 / thresholdPace; // distance courue en 1h au seuil
  const equivalentKm = distKm + course.totalGainM / 100;

  // Riegel : pace(D) = thresholdPace * (D_eq / D_seuil)^0.065 (un peu plus prudent si D+ important)
  const trailExponent = course.totalGainM / distKm > 25 ? 0.08 : 0.062;
  const flatRacePaceSecPerKm =
    thresholdPace * Math.pow(Math.max(0.3, equivalentKm / thresholdRefDistKm), trailExponent);

  // Intégration km par km avec le coût de pente relatif (normalisé sur la moyenne des facteurs)
  let rawGradeWeightedKm = 0;
  for (const seg of course.segments) {
    rawGradeWeightedKm += seg.distanceKm * gradeTimeFactor(seg.gradePct, "run");
  }
  // On évite de compter le D+ deux fois : on utilise flatRacePace sur la distance réelle + GAP pur
  const baseFlatPaceForDist =
    thresholdPace * Math.pow(Math.max(0.3, distKm / thresholdRefDistKm), 0.06);
  const blendedTime =
    0.55 * (rawGradeWeightedKm * baseFlatPaceForDist) +
    0.45 * (equivalentKm * flatRacePaceSecPerKm);

  return Math.max(120, Math.round(blendedTime * ctlFactor));
}

export function buildTargetSuggestions(
  course: ParsedRaceCourse,
  sport: RaceSport,
  settings: UserSettingsData,
  ctl = 40
): TargetSuggestion[] {
  const realistic = estimateRealisticTimeSec(course, sport, settings, ctl);
  const comfort = Math.round((realistic * 1.06) / 10) * 10;
  const realisticRounded = Math.round(realistic / 10) * 10;
  const ambitious = Math.round((realistic * 0.955) / 10) * 10;

  const dist = Math.max(0.1, course.totalDistanceKm);

  return [
    {
      id: "comfort",
      label: "Prudent / Confort",
      subtitle: "Finir solide avec de la marge",
      targetTimeSec: comfort,
      avgPaceSecPerKm: comfort / dist,
      avgSpeedKmh: (dist / comfort) * 3600,
    },
    {
      id: "realistic",
      label: "Objectif réaliste",
      subtitle: "Calibré sur vos seuils actuels",
      targetTimeSec: realisticRounded,
      avgPaceSecPerKm: realisticRounded / dist,
      avgSpeedKmh: (dist / realisticRounded) * 3600,
    },
    {
      id: "ambitious",
      label: "Ambitieux / Record",
      subtitle: "Jour parfait + affûtage optimal",
      targetTimeSec: ambitious,
      avgPaceSecPerKm: ambitious / dist,
      avgSpeedKmh: (dist / ambitious) * 3600,
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* Nutrition à l'effort : recommandations, presets et chronologie             */
/* -------------------------------------------------------------------------- */

export function getRecommendedCarbsRange(durationSec: number): {
  min: number;
  max: number;
  defaultTarget: number;
  label: string;
} {
  const hours = durationSec / 3600;
  if (hours < 1.0) {
    return {
      min: 0,
      max: 30,
      defaultTarget: 20,
      label: "< 1h : faible besoin (0–30 g/h, 1 gel optionnel)",
    };
  }
  if (hours < 2.0) {
    return {
      min: 30,
      max: 60,
      defaultTarget: 50,
      label: "1h–2h : 30–60 g/h recommandés (glucose seul suffisant)",
    };
  }
  if (hours < 3.0) {
    return {
      min: 60,
      max: 80,
      defaultTarget: 70,
      label: "2h–3h : 60–80 g/h recommandés (ratio glucose:fructose 2:1)",
    };
  }
  return {
    min: 75,
    max: 100,
    defaultTarget: 85,
    label: "> 3h : 75–100 g/h recommandés (ratio 1:0,8 + entraînement digestif)",
  };
}

export function buildNutritionProposals(
  durationSec: number,
  carbsPerHourG: number,
  sport: RaceSport
): NutritionProposal[] {
  const hours = durationSec / 3600;
  const target = Math.max(0, Math.round(carbsPerHourG));
  const fluidDefault = sport === "bike" ? 650 : hours > 2 ? 550 : 500;

  const isLong = hours >= 2.5;
  const isShort = hours < 1.25;

  return [
    {
      id: "gels_only",
      title: "100% Gels + Eau",
      subtitle: "Minimaliste, léger, facile à doser sur route rapide",
      recommended: isShort,
      config: {
        carbsPerHourG: target,
        gelCarbsG: target >= 75 ? 30 : 25,
        drinkCarbsPerFlaskG: 0,
        solidCarbsG: 0,
        intakeIntervalMin: target >= 80 ? 20 : 25,
        preset: "gels_only",
        fluidMlPerHour: fluidDefault,
      },
    },
    {
      id: "mixed_drink_gels",
      title: "Mixte Boisson + Gels",
      subtitle: "Lisse les apports et limite les troubles gastriques",
      recommended: !isShort && !isLong,
      config: {
        carbsPerHourG: target,
        gelCarbsG: target >= 75 ? 30 : 25,
        drinkCarbsPerFlaskG: target >= 60 ? 30 : 20,
        solidCarbsG: 0,
        intakeIntervalMin: 25,
        preset: "mixed_drink_gels",
        fluidMlPerHour: fluidDefault,
      },
    },
    {
      id: "long_trail_mixed",
      title: "Endurance longue (Boisson + Gels + Solide)",
      subtitle: "Alternance sucré/solide pour éviter l'écœurement > 2h30",
      recommended: isLong,
      config: {
        carbsPerHourG: target,
        gelCarbsG: 25,
        drinkCarbsPerFlaskG: 30,
        solidCarbsG: 25,
        intakeIntervalMin: 25,
        preset: "long_trail_mixed",
        fluidMlPerHour: Math.max(fluidDefault, 600),
      },
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* Calcul complet du plan de course km par km + répartition nutrition         */
/* -------------------------------------------------------------------------- */

export function computeRacePlan(params: {
  course: ParsedRaceCourse;
  sport: RaceSport;
  targetTimeSec: number;
  pacingStrategy: PacingStrategy;
  settings: UserSettingsData;
  ctl?: number;
  nutritionConfig: NutritionConfig;
}): RacePlanComputation {
  const { course, sport, pacingStrategy, settings, nutritionConfig } = params;
  const ctl = params.ctl ?? 40;
  const targetTimeSec = Math.max(60, Math.round(params.targetTimeSec));
  const distKm = Math.max(0.1, course.totalDistanceKm);

  const suggestions = buildTargetSuggestions(course, sport, settings, ctl);
  const realisticTime = suggestions[1].targetTimeSec;

  // 1. Poids relatifs de temps par km (pente + stratégie de pacing)
  const rawWeights: number[] = course.segments.map((seg) => {
    const progress = (seg.startKm + seg.distanceKm / 2) / distKm; // 0..1
    let strategyFactor = 1.0;
    if (pacingStrategy === "negative_split") {
      // Départ +2.5% plus lent -> finish -2.5% plus rapide
      strategyFactor = 1.025 - 0.05 * progress;
    } else if (pacingStrategy === "conservative_finish") {
      // Légère dérive de fatigue anticipée en fin de course (+4% sur la fin)
      strategyFactor = 0.985 + 0.04 * Math.pow(progress, 1.5);
    }
    return seg.distanceKm * gradeTimeFactor(seg.gradePct, sport) * strategyFactor;
  });

  const sumWeights = rawWeights.reduce((a, b) => a + b, 0) || 1;

  // Normalisation exacte pour que la somme des segments égale targetTimeSec
  const exactDurations = rawWeights.map((w) => (w / sumWeights) * targetTimeSec);
  const roundedDurations = exactDurations.map((d) => Math.max(5, Math.round(d)));
  const roundingDiff = targetTimeSec - roundedDurations.reduce((a, b) => a + b, 0);
  if (roundedDurations.length > 0 && roundingDiff !== 0) {
    roundedDurations[roundedDurations.length - 1] = Math.max(
      5,
      roundedDurations[roundedDurations.length - 1] + roundingDiff
    );
  }

  // Zones d'effort & FC estimées selon l'intensité globale vs réaliste
  const intensityRatio = realisticTime / targetTimeSec; // > 1 = plus rapide que réaliste
  const lthr = Math.max(120, settings.lthrBpm || 172);
  const baseHrPct = Math.min(1.01, Math.max(0.76, 0.87 + (intensityRatio - 1) * 0.45));

  const kmRowsBase: RaceKmPlanRow[] = [];
  let cumTime = 0;

  for (let i = 0; i < course.segments.length; i++) {
    const seg = course.segments[i];
    const segSec = roundedDurations[i];
    cumTime += segSec;
    const paceSecPerKm = segSec / Math.max(0.05, seg.distanceKm);
    const speedKmh = (seg.distanceKm / segSec) * 3600;

    // Ajustement zone FC locale sur montée raide (+2 à +4%) vs descente (-3%)
    const gradeHrBump = seg.gradePct > 5 ? 0.03 : seg.gradePct > 2 ? 0.015 : seg.gradePct < -3 ? -0.025 : 0;
    const localHrPct = Math.min(1.03, Math.max(0.72, baseHrPct + gradeHrBump));
    const hrMid = Math.round(lthr * localHrPct);
    const hrLow = Math.max(100, hrMid - 4);
    const hrHigh = Math.min(settings.maxHrBpm || 195, hrMid + 4);

    let effortZone = "Z3 Tempo";
    if (localHrPct < 0.83) effortZone = "Z2 Endurance";
    else if (localHrPct < 0.91) effortZone = "Z3 Tempo";
    else if (localHrPct < 0.97) effortZone = "Z4 Seuil";
    else effortZone = "Z4+ / Z5";

    const wpNames = course.waypoints
      .filter((w) => w.km >= seg.startKm && (i === course.segments.length - 1 ? w.km <= seg.endKm + 0.05 : w.km < seg.endKm))
      .map((w) => w.name);

    kmRowsBase.push({
      ...seg,
      targetPaceSecPerKm: paceSecPerKm,
      targetSpeedKmh: Math.round(speedKmh * 10) / 10,
      segmentTimeSec: segSec,
      cumulativeTimeSec: cumTime,
      effortZone,
      estimatedHrRange: `${hrLow}–${hrHigh} bpm`,
      nutritionEvents: [],
      waypointNames: wpNames,
    });
  }

  // Helper : projeter un temps donné (secondes) sur le km exact de la course
  const projectTimeToKm = (timeSec: number): { km: number; kmIndex: number } => {
    let prevCum = 0;
    for (const row of kmRowsBase) {
      if (timeSec <= row.cumulativeTimeSec) {
        const frac = Math.max(
          0,
          Math.min(1, (timeSec - prevCum) / Math.max(1, row.segmentTimeSec))
        );
        const km = Math.round((row.startKm + frac * row.distanceKm) * 10) / 10;
        return { km, kmIndex: row.kmIndex };
      }
      prevCum = row.cumulativeTimeSec;
    }
    const last = kmRowsBase[kmRowsBase.length - 1];
    return { km: last?.endKm ?? distKm, kmIndex: last?.kmIndex ?? 1 };
  };

  // 2. Calcul du plan de nutrition à l'effort
  const durationHours = targetTimeSec / 3600;
  const targetTotalCarbsG = Math.round(Math.max(0, nutritionConfig.carbsPerHourG) * durationHours);
  const totalFluidMl = Math.round(Math.max(250, nutritionConfig.fluidMlPerHour) * durationHours);

  // Dernière prise utile : éviter de prendre un gel dans les 12 dernières minutes (sauf course < 45 min)
  const cutoffSec = targetTimeSec > 2700 ? targetTimeSec - 720 : targetTimeSec - 300;
  const intervalSec = Math.max(10, Math.min(60, nutritionConfig.intakeIntervalMin)) * 60;

  const events: NutritionIntakeEvent[] = [];
  let gelCount = 0;
  let solidCount = 0;
  let flaskCount = 0;

  const drinkCarbsPerHour =
    nutritionConfig.drinkCarbsPerFlaskG > 0
      ? Math.round((nutritionConfig.drinkCarbsPerFlaskG * Math.max(250, nutritionConfig.fluidMlPerHour)) / 500)
      : 0;

  if (targetTotalCarbsG > 0 && cutoffSec >= 600) {
    // Nombre de flasques / bidons 500ml sur toute la course
    const drinkCarbsTotal = Math.min(
      targetTotalCarbsG,
      Math.round(drinkCarbsPerHour * durationHours)
    );
    flaskCount =
      nutritionConfig.drinkCarbsPerFlaskG > 0
        ? Math.max(1, Math.round(totalFluidMl / 500))
        : 0;

    // Nombre de prises discrètes (gels / solides) nécessaires pour atteindre l'objectif
    const remainingForSolidsAndGels = Math.max(0, targetTotalCarbsG - drinkCarbsTotal);
    const slotTimes: number[] = [];
    for (let t = intervalSec; t <= cutoffSec; t += intervalSec) {
      slotTimes.push(t);
    }
    if (slotTimes.length === 0 && targetTotalCarbsG >= 15 && targetTimeSec >= 1800) {
      slotTimes.push(Math.round(targetTimeSec * 0.45));
    }

    // Répartition boisson en petites gorgées régulières (marquées toutes les ~30 min) + gels/solides
    const rawEvents: Array<{
      timeSec: number;
      itemType: "gel" | "drink" | "solid";
      label: string;
      carbsG: number;
      note?: string;
    }> = [];

    if (drinkCarbsTotal > 0 && flaskCount > 0) {
      const drinkSlots = Math.max(1, Math.round(durationHours * 2)); // 1 point boisson / 30 min
      const carbsPerSipBlock = Math.max(5, Math.round(drinkCarbsTotal / drinkSlots));
      for (let s = 1; s <= drinkSlots; s++) {
        const t = Math.round((cutoffSec * s) / drinkSlots);
        if (t < 300) continue;
        rawEvents.push({
          timeSec: t,
          itemType: "drink",
          label: `Boisson isotonique (~${Math.round(totalFluidMl / drinkSlots)} ml)`,
          carbsG: carbsPerSipBlock,
          note: "Petites gorgées régulières",
        });
      }
    }

    if (remainingForSolidsAndGels > 0 && (nutritionConfig.gelCarbsG > 0 || nutritionConfig.solidCarbsG > 0)) {
      const unitGel = Math.max(10, nutritionConfig.gelCarbsG || 25);
      const unitSolid = nutritionConfig.solidCarbsG > 0 ? nutritionConfig.solidCarbsG : 0;
      const avgUnit = unitSolid > 0 ? (unitGel * 2 + unitSolid) / 3 : unitGel;
      const neededIntakes = Math.max(1, Math.round(remainingForSolidsAndGels / avgUnit));

      // Espacement optimal sur la fenêtre [15–20 min .. cutoffSec]
      const firstIntakeSec = Math.min(intervalSec, Math.max(900, Math.round(cutoffSec / (neededIntakes + 1))));
      const spanSec = Math.max(0, cutoffSec - firstIntakeSec);

      for (let idx = 0; idx < neededIntakes; idx++) {
        const t =
          neededIntakes === 1
            ? Math.round(cutoffSec * 0.5)
            : Math.round(firstIntakeSec + (spanSec * idx) / (neededIntakes - 1));

        // Alterner solide sur les 2/3 initiaux si configuré (jamais en tout dernier km)
        const useSolid = unitSolid > 0 && idx % 3 === 1 && t < targetTimeSec * 0.72;
        if (useSolid) {
          solidCount++;
          rawEvents.push({
            timeSec: t,
            itemType: "solid",
            label: `Barre / Compote (${unitSolid} g)`,
            carbsG: unitSolid,
            note: "Mâcher avec 2–3 gorgées d'eau",
          });
        } else {
          gelCount++;
          const isLate = t >= targetTimeSec * 0.65 && durationHours >= 1.5;
          rawEvents.push({
            timeSec: t,
            itemType: "gel",
            label: isLate ? `Gel caféiné (${unitGel} g)` : `Gel énergétique (${unitGel} g)`,
            carbsG: unitGel,
            note: isLate ? "Option caféine pour la fin de course" : "Prendre avec de l'eau",
          });
        }
      }
    }

    rawEvents.sort((a, b) => a.timeSec - b.timeSec);
    let cumCarbs = 0;
    rawEvents.forEach((ev, idx) => {
      cumCarbs += ev.carbsG;
      const proj = projectTimeToKm(ev.timeSec);
      const item: NutritionIntakeEvent = {
        index: idx + 1,
        timeSec: ev.timeSec,
        km: proj.km,
        kmIndex: proj.kmIndex,
        itemType: ev.itemType,
        label: ev.label,
        carbsG: ev.carbsG,
        cumulativeCarbsG: cumCarbs,
        note: ev.note,
      };
      events.push(item);
      const targetRow = kmRowsBase.find((r) => r.kmIndex === proj.kmIndex);
      if (targetRow) targetRow.nutritionEvents.push(item);
    });
  }

  const totalScheduledCarbs = events.length > 0 ? events[events.length - 1].cumulativeCarbsG : 0;
  const actualCarbsPerHourG =
    durationHours > 0 ? Math.round(totalScheduledCarbs / durationHours) : 0;

  const recRange = getRecommendedCarbsRange(targetTimeSec);
  const advice: string[] = [];
  if (nutritionConfig.carbsPerHourG > 60) {
    advice.push(
      "Au-delà de 60 g/h, privilégiez des produits multi-transporteurs (glucose + fructose ratio 2:1 ou 1:0,8) testés à l'entraînement."
    );
  }
  if (durationHours >= 2) {
    advice.push(
      `Visez ~500–700 mg de sodium/h (total ≈ ${Math.round(durationHours * 600)} mg) pour limiter le risque de crampes et d'hyponatrémie.`
    );
  }
  if (nutritionConfig.carbsPerHourG > recRange.max + 10) {
    advice.push(
      `Votre cible (${nutritionConfig.carbsPerHourG} g/h) est élevée pour cette durée : vérifiez la tolérance digestive en séance longue.`
    );
  }
  if (nutritionConfig.carbsPerHourG < recRange.min && durationHours >= 1.5) {
    advice.push(
      `Votre apport (${nutritionConfig.carbsPerHourG} g/h) est sous la zone optimale (${recRange.min}–${recRange.max} g/h) : risque de coup de mou en fin de parcours.`
    );
  }
  if (advice.length === 0) {
    advice.push(
      "Répartition cohérente avec la durée de l'épreuve : commencez à vous alimenter dès les 20–25 premières minutes sans attendre la faim."
    );
  }

  // 3. Évaluation de faisabilité par rapport au niveau de l'athlète
  const ratioPct = Math.round(intensityRatio * 100);
  let feasibility: FeasibilityAssessment;
  if (intensityRatio <= 0.96) {
    feasibility = {
      level: "comfort",
      label: "Confortable / Prudent",
      ratioPct,
      explanation: `~${Math.abs(100 - ratioPct)}% plus prudent que votre potentiel estimé (${formatClockHMS(
        realisticTime
      )}) — bonne marge de sécurité.`,
    };
  } else if (intensityRatio <= 1.03) {
    feasibility = {
      level: "realistic",
      label: "Objectif réaliste",
      ratioPct,
      explanation: `En phase avec vos seuils actuels (${
        sport === "run"
          ? `allure seuil ${formatPaceMinSec(settings.thresholdPaceSecPerKm)}/km`
          : `FTP ${settings.ftpWatts} W`
      }, estimé ${formatClockHMS(realisticTime)}).`,
    };
  } else if (intensityRatio <= 1.08) {
    feasibility = {
      level: "ambitious",
      label: "Ambitieux",
      ratioPct,
      explanation: `+${ratioPct - 100}% au-dessus de l'estimation de base (${formatClockHMS(
        realisticTime
      )}) — exige un affûtage solide et une nutrition impeccable.`,
    };
  } else {
    feasibility = {
      level: "extreme",
      label: "Très exigeant",
      ratioPct,
      explanation: `+${ratioPct - 100}% au-dessus de votre niveau estimé (${formatClockHMS(
        realisticTime
      )}) — risque élevé de dérive en 2e moitié.`,
    };
  }

  const nutritionProposals = buildNutritionProposals(
    targetTimeSec,
    nutritionConfig.carbsPerHourG,
    sport
  );

  return {
    targetTimeSec,
    avgPaceSecPerKm: targetTimeSec / distKm,
    avgSpeedKmh: Math.round(((distKm / targetTimeSec) * 3600) * 10) / 10,
    equivalentFlatKm: Math.round((distKm + course.totalGainM / 100) * 10) / 10,
    feasibility,
    suggestions,
    kmRows: kmRowsBase,
    nutrition: {
      totalCarbsG: totalScheduledCarbs,
      actualCarbsPerHourG,
      totalFluidMl,
      gelCount,
      flaskCount,
      solidCount,
      events,
      recommendedRangeGPerHour: {
        min: recRange.min,
        max: recRange.max,
        label: recRange.label,
      },
      advice,
    },
    nutritionProposals,
  };
}
