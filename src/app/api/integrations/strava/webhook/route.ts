import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { oauthConnections } from "@/db/schema";
import { timingSafeStringEqual } from "@/lib/auth";
import { syncStravaActivityById } from "@/lib/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Validation de souscription Webhook Strava (hub.challenge) */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token") ?? "";
  const challenge = req.nextUrl.searchParams.get("hub.challenge") ?? "";
  const expected = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim() ?? "";

  if (mode === "subscribe" && expected && timingSafeStringEqual(token, expected)) {
    return NextResponse.json({ "hub.challenge": challenge });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/** Réception temps réel d'un événement Strava (create activity) */
export async function POST(req: NextRequest) {
  try {
    ensureExtendedTables();
    const payload = (await req.json()) as {
      object_type?: string;
      aspect_type?: string;
      object_id?: number;
      owner_id?: number;
    };

    if (
      payload.object_type === "activity" &&
      payload.aspect_type === "create" &&
      payload.object_id &&
      payload.owner_id
    ) {
      const [conn] = await db
        .select()
        .from(oauthConnections)
        .where(
          and(
            eq(oauthConnections.provider, "strava"),
            eq(oauthConnections.externalAthleteId, String(payload.owner_id))
          )
        )
        .limit(1);

      if (conn) {
        await syncStravaActivityById(conn.userId, payload.object_id).catch((err) => {
          console.error("[PlanSport][Strava webhook sync]", err);
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[PlanSport][POST /api/integrations/strava/webhook]", err);
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
