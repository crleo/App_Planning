import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { oauthConnections } from "@/db/schema";
import { ingestNormalizedActivity } from "@/actions/import-actions";
import type { ParsedActivity } from "@/lib/parsers/fit-parser";
import type { SportType, StreamPoint } from "@/lib/types";

const STRAVA_AUTH_URL = "https://www.strava.com/oauth/authorize";
const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token";
const STRAVA_API_BASE = "https://www.strava.com/api/v3";

export function isStravaConfigured(): boolean {
  return Boolean(
    process.env.STRAVA_CLIENT_ID?.trim() && process.env.STRAVA_CLIENT_SECRET?.trim()
  );
}

export function getStravaRedirectUri(requestOrigin?: string): string {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ||
    (requestOrigin ? requestOrigin.replace(/\/+$/, "") : "http://localhost:3000");
  return `${base}/api/integrations/strava/callback`;
}

export function buildStravaAuthorizeUrl(state: string, requestOrigin?: string): string {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim() ?? "";
  const redirectUri = getStravaRedirectUri(requestOrigin);
  const url = new URL(STRAVA_AUTH_URL);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", "read,activity:read_all");
  url.searchParams.set("state", state);
  return url.toString();
}

interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: {
    id?: number;
    firstname?: string;
    lastname?: string;
    username?: string;
  };
}

export async function exchangeStravaCode(code: string): Promise<StravaTokenResponse> {
  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID?.trim(),
      client_secret: process.env.STRAVA_CLIENT_SECRET?.trim(),
      code,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Strava OAuth échoué (${res.status}): ${txt.slice(0, 180)}`);
  }
  return (await res.json()) as StravaTokenResponse;
}

export async function upsertStravaConnection(
  userId: number,
  token: StravaTokenResponse,
  scope = "read,activity:read_all"
) {
  ensureExtendedTables();
  const externalAthleteId = String(token.athlete?.id ?? "");
  const athleteName = token.athlete
    ? [token.athlete.firstname, token.athlete.lastname].filter(Boolean).join(" ").trim() ||
      token.athlete.username ||
      `Athlète #${externalAthleteId}`
    : null;
  const nowIso = new Date().toISOString();

  await db
    .insert(oauthConnections)
    .values({
      userId,
      provider: "strava",
      externalAthleteId,
      athleteName,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: token.expires_at,
      scope,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: [oauthConnections.userId, oauthConnections.provider],
      set: {
        externalAthleteId,
        athleteName,
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresAt: token.expires_at,
        scope,
        updatedAt: nowIso,
      },
    });
}

export async function getStravaConnectionForUser(userId: number) {
  ensureExtendedTables();
  const rows = await db
    .select()
    .from(oauthConnections)
    .where(and(eq(oauthConnections.userId, userId), eq(oauthConnections.provider, "strava")))
    .limit(1);
  return rows[0] ?? null;
}

export async function getValidStravaAccessToken(userId: number): Promise<string> {
  const conn = await getStravaConnectionForUser(userId);
  if (!conn) {
    throw new Error("Compte Strava non connecté.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (conn.expiresAt > nowSec + 120) {
    return conn.accessToken;
  }

  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID?.trim(),
      client_secret: process.env.STRAVA_CLIENT_SECRET?.trim(),
      refresh_token: conn.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Impossible de rafraîchir le token Strava (${res.status}): ${txt.slice(0, 150)}`);
  }

  const refreshed = (await res.json()) as StravaTokenResponse;
  await db
    .update(oauthConnections)
    .set({
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token,
      expiresAt: refreshed.expires_at,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(oauthConnections.id, conn.id));

  return refreshed.access_token;
}

export function mapStravaSport(stravaType?: string | null): SportType {
  const key = (stravaType ?? "").toLowerCase();
  if (key.includes("run") || key.includes("hike") || key.includes("walk")) return "run";
  if (key.includes("ride") || key.includes("bike") || key.includes("cycling") || key.includes("velomobile"))
    return "bike";
  if (key.includes("swim")) return "swim";
  if (key.includes("yoga") || key.includes("stretch") || key.includes("pilates")) return "mobility";
  if (key.includes("weight") || key.includes("workout") || key.includes("crossfit") || key.includes("strength"))
    return "strength";
  return "run";
}

interface StravaActivitySummary {
  id: number;
  name: string;
  sport_type?: string;
  type?: string;
  start_date_local?: string;
  start_date?: string;
  moving_time?: number;
  elapsed_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_watts?: number;
  weighted_average_watts?: number;
  average_speed?: number;
}

interface StravaStreamSet {
  time?: { data?: number[] };
  heartrate?: { data?: number[] };
  watts?: { data?: number[] };
  velocity_smooth?: { data?: number[] };
  altitude?: { data?: number[] };
  cadence?: { data?: number[] };
}

function decimateStreams(points: StreamPoint[], maxPoints = 600): StreamPoint[] {
  if (points.length <= maxPoints) return points;
  const step = Math.ceil(points.length / maxPoints);
  const out: StreamPoint[] = [];
  for (let i = 0; i < points.length; i += step) {
    out.push(points[i]);
  }
  return out;
}

async function fetchStravaActivityStreams(
  activityId: number,
  accessToken: string,
  sport: SportType
): Promise<{ rawStreams: StreamPoint[]; streams: StreamPoint[] }> {
  try {
    const keys = "time,heartrate,watts,velocity_smooth,altitude,cadence";
    const res = await fetch(
      `${STRAVA_API_BASE}/activities/${activityId}/streams?keys=${keys}&key_by_type=true`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) return { rawStreams: [], streams: [] };

    const data = (await res.json()) as StravaStreamSet;
    const times = data.time?.data ?? [];
    if (times.length === 0) return { rawStreams: [], streams: [] };

    const hrs = data.heartrate?.data ?? [];
    const watts = data.watts?.data ?? [];
    const vels = data.velocity_smooth?.data ?? [];
    const alts = data.altitude?.data ?? [];
    const cads = data.cadence?.data ?? [];

    const rawStreams: StreamPoint[] = [];
    for (let i = 0; i < times.length; i++) {
      const speedMps =
        typeof vels[i] === "number" && Number.isFinite(vels[i]) && vels[i] >= 0 ? vels[i] : null;
      const paceSecPerKm =
        speedMps && speedMps > 0.35 ? Math.round(1000 / speedMps) : null;
      let cad =
        typeof cads[i] === "number" && Number.isFinite(cads[i]) && cads[i] > 0
          ? Math.round(cads[i])
          : null;
      // Strava renvoie la cadence course en pas/min par jambe (SPM/2) → normalisation pas totaux/min
      if (sport === "run" && cad !== null && cad >= 45 && cad <= 115) {
        cad = cad * 2;
      }
      rawStreams.push({
        t: Math.round(times[i]),
        hr: typeof hrs[i] === "number" && hrs[i] >= 35 && hrs[i] <= 235 ? Math.round(hrs[i]) : null,
        power:
          typeof watts[i] === "number" && watts[i] >= 0 && watts[i] <= 2500
            ? Math.round(watts[i])
            : null,
        paceSecPerKm,
        speedMps,
        elevationM:
          typeof alts[i] === "number" && Number.isFinite(alts[i]) ? Math.round(alts[i] * 10) / 10 : null,
        cadence: cad,
      });
    }

    return { rawStreams, streams: decimateStreams(rawStreams, 600) };
  } catch {
    return { rawStreams: [], streams: [] };
  }
}

export async function importSingleStravaActivity(
  userId: number,
  activity: StravaActivitySummary,
  accessToken: string
) {
  const sport = mapStravaSport(activity.sport_type ?? activity.type);
  const dateRaw = activity.start_date_local ?? activity.start_date ?? new Date().toISOString();
  const date = dateRaw.slice(0, 10);
  const durationSec = Math.max(
    0,
    Math.round(activity.moving_time ?? activity.elapsed_time ?? 0)
  );
  const distanceM =
    typeof activity.distance === "number" && activity.distance > 0
      ? Math.round(activity.distance)
      : null;

  const avgPaceSecPerKm =
    (sport === "run" || sport === "swim") && distanceM && distanceM > 50 && durationSec > 0
      ? Math.round((durationSec / distanceM) * 1000)
      : null;

  const { rawStreams, streams } = await fetchStravaActivityStreams(
    activity.id,
    accessToken,
    sport
  );

  const parsed: ParsedActivity = {
    title: activity.name?.trim() || `Sortie Strava #${activity.id}`,
    sport,
    date,
    durationSec,
    distanceM,
    elevationGainM:
      typeof activity.total_elevation_gain === "number"
        ? Math.round(activity.total_elevation_gain)
        : null,
    avgHr:
      typeof activity.average_heartrate === "number"
        ? Math.round(activity.average_heartrate)
        : null,
    maxHr:
      typeof activity.max_heartrate === "number" ? Math.round(activity.max_heartrate) : null,
    avgPower:
      typeof activity.average_watts === "number" ? Math.round(activity.average_watts) : null,
    avgPaceSecPerKm,
    streams,
    rawStreams,
  };

  const fileHash = crypto
    .createHash("sha256")
    .update(`strava:${activity.id}`)
    .digest("hex");

  return await ingestNormalizedActivity({
    userId,
    parsed,
    fileHash,
    sourceLabel: "strava_api",
    filename: `strava-${activity.id}`,
    formatLabel: "STRAVA",
    skipRevalidate: true,
  });
}

export async function syncStravaActivityById(userId: number, activityId: number) {
  const accessToken = await getValidStravaAccessToken(userId);
  const res = await fetch(`${STRAVA_API_BASE}/activities/${activityId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Activité Strava #${activityId} inaccessible (${res.status}).`);
  }
  const activity = (await res.json()) as StravaActivitySummary;
  return await importSingleStravaActivity(userId, activity, accessToken);
}

export async function syncStravaActivitiesForUser(
  userId: number,
  options?: { daysBack?: number; perPage?: number }
) {
  const accessToken = await getValidStravaAccessToken(userId);
  const daysBack = Math.min(90, Math.max(1, options?.daysBack ?? 30));
  const perPage = Math.min(50, Math.max(5, options?.perPage ?? 30));
  const afterEpoch = Math.floor(Date.now() / 1000) - daysBack * 86400;

  const res = await fetch(
    `${STRAVA_API_BASE}/athlete/activities?after=${afterEpoch}&per_page=${perPage}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Erreur API Strava (${res.status}): ${txt.slice(0, 160)}`);
  }

  const activities = (await res.json()) as StravaActivitySummary[];
  let imported = 0;
  let duplicates = 0;
  let errors = 0;
  const details: Array<{ id: number; title: string; status: string; message: string }> = [];

  for (const act of activities) {
    const r = await importSingleStravaActivity(userId, act, accessToken);
    if (r.status === "imported") imported++;
    else if (r.status === "duplicate") duplicates++;
    else errors++;
    details.push({
      id: act.id,
      title: act.name,
      status: r.status,
      message: r.message,
    });
  }

  await db
    .update(oauthConnections)
    .set({ lastSyncAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
    .where(and(eq(oauthConnections.userId, userId), eq(oauthConnections.provider, "strava")));

  return {
    totalChecked: activities.length,
    imported,
    duplicates,
    errors,
    details,
  };
}
