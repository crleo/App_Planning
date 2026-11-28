import { XMLParser } from "fast-xml-parser";
import type { ParsedActivity } from "./fit-parser";
import type { SportType, StreamPoint } from "@/lib/types";
import { toISODateLocal } from "@/lib/date-utils";

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function mapXmlSport(raw: unknown): SportType {
  const s = String(raw ?? "").toLowerCase();
  if (s.includes("bik") || s.includes("cycl") || s.includes("ride")) return "bike";
  if (s.includes("swim")) return "swim";
  if (s.includes("strength") || s.includes("gym")) return "strength";
  return "run";
}

export function parseGpxOrTcx(xmlText: string): ParsedActivity {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    removeNSPrefix: true,
  });

  const doc = parser.parse(xmlText) as Record<string, unknown>;

  if (doc.gpx) {
    return parseGpxDocument(doc.gpx as Record<string, unknown>);
  }
  if (doc.TrainingCenterDatabase) {
    return parseTcxDocument(doc.TrainingCenterDatabase as Record<string, unknown>);
  }

  throw new Error("Format XML non reconnu (ni GPX ni TCX valide).");
}

function parseGpxDocument(gpx: Record<string, unknown>): ParsedActivity {
  const trkRaw = Array.isArray(gpx.trk) ? gpx.trk[0] : gpx.trk;
  const trk = (trkRaw ?? {}) as Record<string, unknown>;
  const name = typeof trk.name === "string" && trk.name.trim() ? trk.name.trim() : "Activité GPX";
  const sport = mapXmlSport(trk.type ?? name);

  const segsRaw = Array.isArray(trk.trkseg) ? trk.trkseg : trk.trkseg ? [trk.trkseg] : [];
  const points: Record<string, unknown>[] = [];
  for (const seg of segsRaw) {
    const s = seg as Record<string, unknown>;
    if (Array.isArray(s.trkpt)) {
      points.push(...(s.trkpt as Record<string, unknown>[]));
    } else if (s.trkpt) {
      points.push(s.trkpt as Record<string, unknown>);
    }
  }

  const streams: StreamPoint[] = [];
  let startMs: number | null = null;
  let totalDistM = 0;
  let elevationGainM = 0;
  let prevLat: number | null = null;
  let prevLon: number | null = null;
  let prevEle: number | null = null;
  let prevMs: number | null = null;

  for (const pt of points) {
    const lat = Number(pt["@_lat"]);
    const lon = Number(pt["@_lon"]);
    const ele = pt.ele !== undefined ? Number(pt.ele) : null;
    const timeStr = typeof pt.time === "string" ? pt.time : null;
    const ms = timeStr ? new Date(timeStr).getTime() : null;

    if (ms !== null && !Number.isNaN(ms) && startMs === null) {
      startMs = ms;
    }

    let stepDist = 0;
    if (Number.isFinite(lat) && Number.isFinite(lon) && prevLat !== null && prevLon !== null) {
      stepDist = haversineMeters(prevLat, prevLon, lat, lon);
      totalDistM += stepDist;
    }

    if (ele !== null && Number.isFinite(ele)) {
      if (prevEle !== null && ele > prevEle && ele - prevEle < 25) {
        elevationGainM += ele - prevEle;
      }
      prevEle = ele;
    }

    const ext = (pt.extensions ?? {}) as Record<string, unknown>;
    const tpx = (ext.TrackPointExtension ?? ext) as Record<string, unknown>;
    const hr = tpx.hr !== undefined ? Number(tpx.hr) : null;
    const power = ext.power !== undefined ? Number(ext.power) : null;
    const cadence = tpx.cad !== undefined ? Number(tpx.cad) : null;

    let speedMps: number | null = null;
    if (ms !== null && prevMs !== null && ms > prevMs && stepDist > 0) {
      speedMps = stepDist / ((ms - prevMs) / 1000);
    }

    const t =
      ms !== null && startMs !== null ? Math.max(0, Math.round((ms - startMs) / 1000)) : streams.length;

    streams.push({
      t,
      hr: hr !== null && Number.isFinite(hr) ? Math.round(hr) : null,
      power: power !== null && Number.isFinite(power) ? Math.round(power) : null,
      paceSecPerKm: speedMps && speedMps > 0.3 ? Math.round((1000 / speedMps) * 10) / 10 : null,
      speedMps,
      elevationM: ele !== null && Number.isFinite(ele) ? Math.round(ele * 10) / 10 : null,
      cadence: cadence !== null && Number.isFinite(cadence) ? Math.round(cadence) : null,
    });

    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      prevLat = lat;
      prevLon = lon;
    }
    if (ms !== null && !Number.isNaN(ms)) {
      prevMs = ms;
    }
  }

  const startDate = startMs !== null ? new Date(startMs) : new Date();
  const dateStr = toISODateLocal(startDate);
  const durationSec = streams.length > 0 ? streams[streams.length - 1].t : 0;

  const validHrs = streams.map((s) => s.hr).filter((v): v is number => v !== null);
  const validPowers = streams.map((s) => s.power).filter((v): v is number => v !== null);

  return {
    title: name,
    sport,
    date: dateStr,
    durationSec,
    distanceM: totalDistM > 0 ? Math.round(totalDistM) : null,
    elevationGainM: elevationGainM > 0 ? Math.round(elevationGainM) : null,
    avgHr:
      validHrs.length > 0
        ? Math.round(validHrs.reduce((a, b) => a + b, 0) / validHrs.length)
        : null,
    maxHr: validHrs.length > 0 ? Math.max(...validHrs) : null,
    avgPower:
      validPowers.length > 0
        ? Math.round(validPowers.reduce((a, b) => a + b, 0) / validPowers.length)
        : null,
    avgPaceSecPerKm:
      totalDistM > 50 && durationSec > 0
        ? Math.round((durationSec / (totalDistM / 1000)) * 10) / 10
        : null,
    streams: streams.length > 1000 ? streams.filter((_, i) => i % Math.ceil(streams.length / 1000) === 0) : streams,
  };
}

function parseTcxDocument(tcd: Record<string, unknown>): ParsedActivity {
  const activitiesObj = (tcd.Activities ?? {}) as Record<string, unknown>;
  const actRaw = Array.isArray(activitiesObj.Activity)
    ? activitiesObj.Activity[0]
    : activitiesObj.Activity;
  const act = (actRaw ?? {}) as Record<string, unknown>;

  const sport = mapXmlSport(act["@_Sport"]);
  const idStr = typeof act.Id === "string" ? act.Id : new Date().toISOString();
  const startDate = new Date(idStr);
  const dateStr = Number.isNaN(startDate.getTime()) ? toISODateLocal(new Date()) : toISODateLocal(startDate);

  const lapsRaw = Array.isArray(act.Lap) ? act.Lap : act.Lap ? [act.Lap] : [];
  let totalTimeSec = 0;
  let totalDistM = 0;
  const streams: StreamPoint[] = [];
  let startMs: number | null = null;
  let elevationGainM = 0;
  let prevEle: number | null = null;

  for (const lapItem of lapsRaw) {
    const lap = lapItem as Record<string, unknown>;
    totalTimeSec += Number(lap.TotalTimeSeconds ?? 0);
    totalDistM += Number(lap.DistanceMeters ?? 0);

    const track = (lap.Track ?? {}) as Record<string, unknown>;
    const tps = Array.isArray(track.Trackpoint)
      ? track.Trackpoint
      : track.Trackpoint
      ? [track.Trackpoint]
      : [];

    for (const tpItem of tps) {
      const tp = tpItem as Record<string, unknown>;
      const ms = typeof tp.Time === "string" ? new Date(tp.Time).getTime() : null;
      if (ms !== null && !Number.isNaN(ms) && startMs === null) {
        startMs = ms;
      }
      const t =
        ms !== null && startMs !== null ? Math.max(0, Math.round((ms - startMs) / 1000)) : streams.length;

      const hrObj = (tp.HeartRateBpm ?? {}) as Record<string, unknown>;
      const hr = hrObj.Value !== undefined ? Number(hrObj.Value) : null;
      const ele = tp.AltitudeMeters !== undefined ? Number(tp.AltitudeMeters) : null;
      const ext = (tp.Extensions ?? {}) as Record<string, unknown>;
      const tpx = (ext.TPX ?? ext) as Record<string, unknown>;
      const speedMps = tpx.Speed !== undefined ? Number(tpx.Speed) : null;
      const power = tpx.Watts !== undefined ? Number(tpx.Watts) : null;
      const cadence = tp.Cadence !== undefined ? Number(tp.Cadence) : null;

      if (ele !== null && Number.isFinite(ele)) {
        if (prevEle !== null && ele > prevEle && ele - prevEle < 25) {
          elevationGainM += ele - prevEle;
        }
        prevEle = ele;
      }

      streams.push({
        t,
        hr: hr !== null && Number.isFinite(hr) ? Math.round(hr) : null,
        power: power !== null && Number.isFinite(power) ? Math.round(power) : null,
        paceSecPerKm: speedMps && speedMps > 0.3 ? Math.round((1000 / speedMps) * 10) / 10 : null,
        speedMps,
        elevationM: ele !== null && Number.isFinite(ele) ? Math.round(ele * 10) / 10 : null,
        cadence: cadence !== null && Number.isFinite(cadence) ? Math.round(cadence) : null,
      });
    }
  }

  const validHrs = streams.map((s) => s.hr).filter((v): v is number => v !== null);
  const validPowers = streams.map((s) => s.power).filter((v): v is number => v !== null);
  const durationSec = totalTimeSec > 0 ? Math.round(totalTimeSec) : streams[streams.length - 1]?.t ?? 0;

  return {
    title: `Activité TCX (${dateStr})`,
    sport,
    date: dateStr,
    durationSec,
    distanceM: totalDistM > 0 ? Math.round(totalDistM) : null,
    elevationGainM: elevationGainM > 0 ? Math.round(elevationGainM) : null,
    avgHr:
      validHrs.length > 0
        ? Math.round(validHrs.reduce((a, b) => a + b, 0) / validHrs.length)
        : null,
    maxHr: validHrs.length > 0 ? Math.max(...validHrs) : null,
    avgPower:
      validPowers.length > 0
        ? Math.round(validPowers.reduce((a, b) => a + b, 0) / validPowers.length)
        : null,
    avgPaceSecPerKm:
      totalDistM > 50 && durationSec > 0
        ? Math.round((durationSec / (totalDistM / 1000)) * 10) / 10
        : null,
    streams: streams.length > 1000 ? streams.filter((_, i) => i % Math.ceil(streams.length / 1000) === 0) : streams,
  };
}