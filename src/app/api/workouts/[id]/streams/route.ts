import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workoutStreams } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolved = await Promise.resolve(context.params);
    const workoutId = Number(resolved.id);
    if (!Number.isFinite(workoutId) || workoutId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    const rows = await db
      .select({ pointsJson: workoutStreams.pointsJson })
      .from(workoutStreams)
      .where(eq(workoutStreams.workoutId, workoutId))
      .limit(1);

    return NextResponse.json({
      ok: true,
      streams: rows[0]?.pointsJson ?? [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture des streams.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
