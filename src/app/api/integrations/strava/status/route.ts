import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import {
  getStravaConnectionForUser,
  isStravaConfigured,
} from "@/lib/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const configured = isStravaConfigured();
  const conn = await getStravaConnectionForUser(auth.user.id);

  return NextResponse.json({
    ok: true,
    configured,
    connected: Boolean(conn),
    athleteName: conn?.athleteName ?? null,
    externalAthleteId: conn?.externalAthleteId ?? null,
    lastSyncAt: conn?.lastSyncAt ?? null,
  });
}
