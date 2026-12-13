import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { workoutTemplates } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import type { SportType, StrengthBlockItem, WorkoutStep } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const items = await db
      .select()
      .from(workoutTemplates)
      .where(eq(workoutTemplates.userId, auth.user.id))
      .orderBy(desc(workoutTemplates.id));
    return NextResponse.json({ ok: true, templates: items });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture des modèles.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const body = (await req.json()) as {
      title?: string;
      sport?: SportType;
      description?: string | null;
      plannedDurationSec?: number | null;
      plannedDistanceM?: number | null;
      plannedTss?: number | null;
      structureJson?: WorkoutStep[] | null;
      strengthJson?: StrengthBlockItem[] | null;
    };

    const title = (body.title ?? "").trim();
    if (!title || !body.sport) {
      return NextResponse.json(
        { ok: false, error: "Titre et sport obligatoires." },
        { status: 400 }
      );
    }

    const [inserted] = await db
      .insert(workoutTemplates)
      .values({
        userId: auth.user.id,
        title,
        sport: body.sport,
        description: body.description?.trim() ? body.description.trim() : null,
        plannedDurationSec: body.plannedDurationSec ?? null,
        plannedDistanceM: body.plannedDistanceM ?? null,
        plannedTss: body.plannedTss ?? null,
        structureJson:
          body.structureJson && body.structureJson.length > 0 ? body.structureJson : null,
        strengthJson:
          body.strengthJson && body.strengthJson.length > 0 ? body.strengthJson : null,
        createdAt: new Date().toISOString(),
      })
      .returning();

    return NextResponse.json({ ok: true, template: inserted }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur création du modèle.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
