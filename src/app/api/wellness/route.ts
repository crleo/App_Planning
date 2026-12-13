import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { dailyNutrition, dailyWellness } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import { addDaysISO, toISODateLocal } from "@/lib/date-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const daysParam = Number(req.nextUrl.searchParams.get("days") ?? "90");
    const days = Number.isFinite(daysParam) ? Math.min(365, Math.max(7, daysParam)) : 90;
    const startDate = addDaysISO(toISODateLocal(new Date()), -days);

    const rows = await db
      .select()
      .from(dailyWellness)
      .where(and(eq(dailyWellness.userId, auth.user.id), gte(dailyWellness.date, startDate)))
      .orderBy(desc(dailyWellness.date));

    return NextResponse.json({ ok: true, entries: rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture récupération.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

function toOptNumber(v: unknown, min: number, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

function toOptInt(v: unknown, min: number, max: number): number | null {
  const n = toOptNumber(v, min, max);
  return n === null ? null : Math.round(n);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const userId = auth.user.id;
    const body = (await req.json()) as Record<string, unknown>;
    const date =
      typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : toISODateLocal(new Date());

    const payload = {
      userId,
      date,
      restingHr: toOptInt(body.restingHr, 28, 120),
      hrvMs: toOptNumber(body.hrvMs, 5, 250),
      sleepHours: toOptNumber(body.sleepHours, 0, 18),
      sleepQuality: toOptInt(body.sleepQuality, 1, 5),
      energyScore: toOptInt(body.energyScore, 1, 5),
      sorenessScore: toOptInt(body.sorenessScore, 1, 5),
      weightKg: toOptNumber(body.weightKg, 30, 180),
      notes:
        typeof body.notes === "string" && body.notes.trim().length > 0
          ? body.notes.trim().slice(0, 500)
          : null,
      updatedAt: new Date().toISOString(),
    };

    await db
      .insert(dailyWellness)
      .values(payload)
      .onConflictDoUpdate({
        target: [dailyWellness.userId, dailyWellness.date],
        set: {
          restingHr: payload.restingHr,
          hrvMs: payload.hrvMs,
          sleepHours: payload.sleepHours,
          sleepQuality: payload.sleepQuality,
          energyScore: payload.energyScore,
          sorenessScore: payload.sorenessScore,
          weightKg: payload.weightKg,
          notes: payload.notes,
          updatedAt: payload.updatedAt,
        },
      });

    // Synchronisation bidirectionnelle optionnelle des pas du jour (NEAT)
    if (body.steps !== undefined) {
      const steps = toOptInt(body.steps, 0, 150_000);
      await db
        .insert(dailyNutrition)
        .values({
          userId,
          date,
          steps,
          updatedAt: payload.updatedAt,
        })
        .onConflictDoUpdate({
          target: [dailyNutrition.userId, dailyNutrition.date],
          set: {
            steps,
            updatedAt: payload.updatedAt,
          },
        });
    }

    return NextResponse.json({ ok: true, entry: payload });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur enregistrement récupération.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
