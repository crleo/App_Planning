import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { workouts, workoutStreams } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import type { StreamPoint } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Décimation LTTB (Largest-Triangle-Three-Buckets) légère pour conserver
 * la forme visuelle (pics & vallées) tout en limitant le nombre de points SVG.
 */
function decimateStreamsLttb(points: StreamPoint[], maxPoints: number): StreamPoint[] {
  const n = points.length;
  if (n <= maxPoints || maxPoints < 3) return points;

  // Choisir la métrique principale disponible pour le calcul d'aire
  const getY = (p: StreamPoint): number =>
    p.power ?? p.hr ?? p.speedMps ?? p.elevationM ?? 0;

  const sampled: StreamPoint[] = new Array(maxPoints);
  const bucketSize = (n - 2) / (maxPoints - 2);

  let a = 0;
  sampled[0] = points[0];

  for (let i = 0; i < maxPoints - 2; i++) {
    const avgRangeStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgRangeEnd = Math.min(n, Math.floor((i + 2) * bucketSize) + 1);
    const avgRangeLen = Math.max(1, avgRangeEnd - avgRangeStart);

    let avgX = 0;
    let avgY = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      avgX += points[j].t;
      avgY += getY(points[j]);
    }
    avgX /= avgRangeLen;
    avgY /= avgRangeLen;

    const rangeOffs = Math.floor(i * bucketSize) + 1;
    const rangeTo = Math.min(n - 1, Math.floor((i + 1) * bucketSize) + 1);

    const pointAx = points[a].t;
    const pointAy = getY(points[a]);

    let maxArea = -1;
    let nextA = rangeOffs;

    for (let j = rangeOffs; j < rangeTo; j++) {
      const area = Math.abs(
        (pointAx - avgX) * (getY(points[j]) - pointAy) -
          (pointAx - points[j].t) * (avgY - pointAy)
      );
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }

    sampled[i + 1] = points[nextA];
    a = nextA;
  }

  sampled[maxPoints - 1] = points[n - 1];
  return sampled;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    const resolved = await Promise.resolve(context.params);
    const workoutId = Number(resolved.id);
    if (!Number.isFinite(workoutId) || workoutId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    // Vérifier que la séance appartient bien à l'utilisateur connecté
    const owned = await db
      .select({ id: workouts.id })
      .from(workouts)
      .where(and(eq(workouts.id, workoutId), eq(workouts.userId, auth.user.id)))
      .limit(1);
    if (owned.length === 0) {
      return NextResponse.json({ ok: false, error: "Séance introuvable." }, { status: 404 });
    }

    const maxPointsParam = req.nextUrl.searchParams.get("maxPoints");
    const parsedMax = maxPointsParam ? Number(maxPointsParam) : 450;
    const maxPoints = Number.isFinite(parsedMax)
      ? Math.min(2000, Math.max(50, Math.round(parsedMax)))
      : 450;

    const rows = await db
      .select({ pointsJson: workoutStreams.pointsJson })
      .from(workoutStreams)
      .where(eq(workoutStreams.workoutId, workoutId))
      .limit(1);

    const rawPoints = rows[0]?.pointsJson ?? [];
    const streams = decimateStreamsLttb(rawPoints, maxPoints);

    return NextResponse.json(
      {
        ok: true,
        totalPoints: rawPoints.length,
        streams,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=300",
        },
      }
    );
  } catch (err) {
    console.error("[PlanSport][GET /api/workouts/[id]/streams]", err);
    return NextResponse.json(
      { ok: false, error: "Erreur lors de la lecture des streams." },
      { status: 500 }
    );
  }
}
