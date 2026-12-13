import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { workouts } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import { getUserSettings } from "@/actions/workout-actions";
import { encodeWorkoutToFit } from "@/lib/encoders/fit-workout-encoder";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const numericId = Number(id);

  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "Identifiant de séance invalide." }, { status: 400 });
  }

  const rows = await db
    .select()
    .from(workouts)
    .where(and(eq(workouts.id, numericId), eq(workouts.userId, auth.user.id)))
    .limit(1);
  if (rows.length === 0) {
    return NextResponse.json({ error: "Séance introuvable." }, { status: 404 });
  }

  const workout = rows[0];
  const settings = await getUserSettings(auth.user.id);

  const fitBytes = encodeWorkoutToFit({
    title: workout.title,
    sport: workout.sport,
    steps: workout.structureJson ?? [],
    settings,
  });

  const safeSlug = workout.title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);

  const filename = `${workout.date}_${safeSlug || "seance"}.fit`;

  return new NextResponse(Buffer.from(fitBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}