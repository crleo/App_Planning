import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireApiUser } from "@/lib/auth";
import {
  isStravaConfigured,
  syncStravaActivitiesForUser,
} from "@/lib/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    if (!isStravaConfigured()) {
      return NextResponse.json(
        { ok: false, error: "Strava non configuré (STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET)." },
        { status: 400 }
      );
    }

    let daysBack = 30;
    try {
      const body = (await req.json()) as { daysBack?: number };
      if (body.daysBack && Number.isFinite(body.daysBack)) {
        daysBack = body.daysBack;
      }
    } catch {
      // body optionnel
    }

    const result = await syncStravaActivitiesForUser(auth.user.id, { daysBack });
    if (result.imported > 0) {
      revalidatePath("/");
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur synchronisation Strava.";
    console.error("[PlanSport][POST /api/integrations/strava/sync]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
