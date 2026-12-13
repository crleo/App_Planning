import { Decoder, Stream } from "@garmin/fitsdk";
import type { SportType, StreamPoint } from "@/lib/types";
import { toISODateLocal } from "@/lib/date-utils";

export interface ParsedActivity {
  title: string;
  sport: SportType;
  date: string; // YYYY-MM-DD
  durationSec: number;
  distanceM: number | null;
  elevationGainM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgPower: number | null;
  avgPaceSecPerKm: number | null;
  streams: StreamPoint[];
  /** Flux haute résolution (1 Hz) non décimé utilisé à l'import pour NP/NGP/PRs/zones avant stockage */
  rawStreams?: StreamPoint[];
}

function sanitizeHr(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const r = Math.round(v);
  return r >= 30 && r <= 230 ? r : null;
}

function sanitizePower(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const r = Math.round(v);
  return r >= 0 && r <= 2500 ? r : null;
}

function sanitizeSpeed(v: unknown, sport: SportType): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  const maxSpeed = sport === "bike" ? 35 : sport === "swim" ? 3.5 : 12;
  return v <= maxSpeed ? v : null;
}

function normalizeCadence(v: unknown, sport: SportType): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  const r = Math.round(v);
  // Les fichiers FIT stockent la cadence course en cycles/min (~80-100) au lieu de pas/min (~160-200)
  if (sport === "run" && r >= 45 && r < 120) {
    return r * 2;
  }
  return r <= 260 ? r : null;
}

function mapFitSport(rawSport: unknown): SportType {
  const s = String(rawSport ?? "").toLowerCase();
  if (s.includes("run") || s.includes("trail") || s.includes("walk") || s.includes("hike")) {
    return "run";
  }
  if (s.includes("cycl") || s.includes("bik") || s.includes("ride")) {
    return "bike";
  }
  if (s.includes("swim")) {
    return "swim";
  }
  if (s.includes("train") || s.includes("strength") || s.includes("weight") || s.includes("gym")) {
    return "strength";
  }
  if (s.includes("yoga") || s.includes("flex") || s.includes("mobil") || s.includes("stretch")) {
    return "mobility";
  }
  return "run";
}

function defaultTitleForSport(sport: SportType, dateStr: string): string {
  const labels: Record<SportType, string> = {
    run: "Sortie Course à pied",
    bike: "Sortie Vélo",
    swim: "Séance Natation",
    strength: "Séance Musculation",
    mobility: "Séance Mobilité",
  };
  return `${labels[sport]} (${dateStr})`;
}

export function parseFitBuffer(buffer: Buffer): ParsedActivity {
  const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const stream = Stream.fromByteArray(Array.from(uint8));
  const decoder = new Decoder(stream);

  if (!decoder.isFIT() || !decoder.checkIntegrity()) {
    throw new Error("Fichier .FIT invalide ou corrompu (échec checkIntegrity).");
  }

  const { messages, errors } = decoder.read({
    applyScaleAndOffset: true,
    expandSubFields: true,
    expandComponents: true,
    convertDateTimesToDates: true,
    convertTypesToStrings: true,
  });

  if (errors && errors.length > 0 && !messages?.sessionMesgs?.length && !messages?.recordMesgs?.length) {
    throw new Error(`Erreur de décodage FIT : ${errors.map(String).join(", ")}`);
  }

  const sessions = (messages?.sessionMesgs ?? []) as Record<string, unknown>[];
  const records = (messages?.recordMesgs ?? []) as Record<string, unknown>[];
  const fileIds = (messages?.fileIdMesgs ?? []) as Record<string, unknown>[];
  const workoutMesgs = (messages?.workoutMesgs ?? []) as Record<string, unknown>[];

  const primarySession = sessions[0] ?? {};
  const sport = mapFitSport(primarySession.sport ?? primarySession.subSport);

  // Date de début
  const rawStart =
    primarySession.startTime ??
    primarySession.timestamp ??
    records[0]?.timestamp ??
    fileIds[0]?.timeCreated ??
    new Date();
  const startDate = rawStart instanceof Date ? rawStart : new Date(String(rawStart));
  const validStartDate = Number.isNaN(startDate.getTime()) ? new Date() : startDate;
  const dateStr = toISODateLocal(validStartDate);

  // Extraction des records (streams)
  const rawStreams: StreamPoint[] = [];
  let startTsMs: number | null = null;
  let computedElevationGain = 0;
  let prevAltitude: number | null = null;

  for (const rec of records) {
    const ts = rec.timestamp instanceof Date ? rec.timestamp.getTime() : null;
    if (ts !== null && startTsMs === null) {
      startTsMs = ts;
    }
    const elapsedSec =
      ts !== null && startTsMs !== null ? Math.max(0, Math.round((ts - startTsMs) / 1000)) : rawStreams.length;

    const hr = sanitizeHr(rec.heartRate);
    const power = sanitizePower(rec.power);
    const rawSpeed =
      typeof rec.enhancedSpeed === "number"
        ? rec.enhancedSpeed
        : typeof rec.speed === "number"
        ? rec.speed
        : null;
    const speedMps = sanitizeSpeed(rawSpeed, sport);
    const elevationM =
      typeof rec.enhancedAltitude === "number"
        ? Math.round(rec.enhancedAltitude * 10) / 10
        : typeof rec.altitude === "number"
        ? Math.round(rec.altitude * 10) / 10
        : null;
    const cadence = normalizeCadence(rec.cadence, sport);

    if (elevationM !== null) {
      if (prevAltitude !== null && elevationM > prevAltitude) {
        const diff = elevationM - prevAltitude;
        if (diff < 25) {
          computedElevationGain += diff;
        }
      }
      prevAltitude = elevationM;
    }

    const paceSecPerKm =
      speedMps !== null && speedMps > 0.3 ? Math.round((1000 / speedMps) * 10) / 10 : null;

    rawStreams.push({
      t: elapsedSec,
      hr,
      power,
      paceSecPerKm,
      speedMps,
      elevationM,
      cadence,
    });
  }

  // Sous-échantillonnage intelligent si > 1200 points pour garder SQLite ultra-rapide
  const streams = downsampleStreams(rawStreams, 1000);

  // Métriques globales de session
  const durationSec = Math.round(
    Number(
      primarySession.totalTimerTime ??
        primarySession.totalElapsedTime ??
        (rawStreams.length > 0 ? rawStreams[rawStreams.length - 1].t : 0)
    )
  );

  const distanceM =
    typeof primarySession.totalDistance === "number"
      ? Math.round(primarySession.totalDistance * 10) / 10
      : null;

  const elevationGainM =
    typeof primarySession.totalAscent === "number"
      ? Math.round(primarySession.totalAscent)
      : computedElevationGain > 0
      ? Math.round(computedElevationGain)
      : null;

  const avgHr =
    typeof primarySession.avgHeartRate === "number"
      ? Math.round(primarySession.avgHeartRate)
      : computeAverage(rawStreams.map((s) => s.hr));

  const maxHr =
    typeof primarySession.maxHeartRate === "number"
      ? Math.round(primarySession.maxHeartRate)
      : computeMax(rawStreams.map((s) => s.hr));

  const avgPower =
    typeof primarySession.avgPower === "number"
      ? Math.round(primarySession.avgPower)
      : computeAverage(rawStreams.map((s) => s.power));

  const sessionSpeed =
    typeof primarySession.enhancedAvgSpeed === "number"
      ? primarySession.enhancedAvgSpeed
      : typeof primarySession.avgSpeed === "number"
      ? primarySession.avgSpeed
      : null;

  let avgPaceSecPerKm: number | null = null;
  if (sessionSpeed && sessionSpeed > 0.3) {
    avgPaceSecPerKm = Math.round((1000 / sessionSpeed) * 10) / 10;
  } else if (distanceM && distanceM > 50 && durationSec > 0) {
    avgPaceSecPerKm = Math.round((durationSec / (distanceM / 1000)) * 10) / 10;
  }

  const wktName = workoutMesgs[0]?.wktName;
  const title =
    typeof wktName === "string" && wktName.trim().length > 0
      ? wktName.trim()
      : defaultTitleForSport(sport, dateStr);

  return {
    title,
    sport,
    date: dateStr,
    durationSec,
    distanceM,
    elevationGainM,
    avgHr,
    maxHr,
    avgPower,
    avgPaceSecPerKm,
    streams,
    rawStreams,
  };
}

function downsampleStreams(points: StreamPoint[], maxPoints: number): StreamPoint[] {
  if (points.length <= maxPoints) return points;
  const step = Math.ceil(points.length / maxPoints);
  const result: StreamPoint[] = [];
  for (let i = 0; i < points.length; i += step) {
    result.push(points[i]);
  }
  const lastPoint = points[points.length - 1];
  if (result[result.length - 1] !== lastPoint) {
    result.push(lastPoint);
  }
  return result;
}

function computeAverage(values: Array<number | null>): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (v !== null && Number.isFinite(v)) {
      sum += v;
      count++;
    }
  }
  if (count === 0) return null;
  return Math.round(sum / count);
}

function computeMax(values: Array<number | null>): number | null {
  let maxVal = -Infinity;
  for (const v of values) {
    if (v !== null && Number.isFinite(v) && v > maxVal) {
      maxVal = v;
    }
  }
  return maxVal === -Infinity ? null : maxVal;
}