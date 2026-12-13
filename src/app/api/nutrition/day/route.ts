import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { dailyNutrition } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import { addDaysISO, toISODateLocal } from "@/lib/date-utils";
import type {
  NutritionExtraMetActivity,
  NutritionIntakeEntry,
} from "@/lib/types";
import type { PosturalProfile } from "@/lib/nutrition/dej-engine";
import type { WorkoutNutritionOverride } from "@/lib/nutrition/workout-mapper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_POSTURES: PosturalProfile[] = [
  "sédentaire",
  "peu actif",
  "actif",
  "très actif",
];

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

export async function GET(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const userId = auth.user.id;
    const dateParam = req.nextUrl.searchParams.get("date");
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [row] = await db
        .select()
        .from(dailyNutrition)
        .where(and(eq(dailyNutrition.userId, userId), eq(dailyNutrition.date, dateParam)))
        .limit(1);
      return NextResponse.json({ ok: true, entry: row ?? null });
    }

    const fromParam = req.nextUrl.searchParams.get("from");
    const toParam = req.nextUrl.searchParams.get("to");
    if (
      fromParam &&
      toParam &&
      /^\d{4}-\d{2}-\d{2}$/.test(fromParam) &&
      /^\d{4}-\d{2}-\d{2}$/.test(toParam)
    ) {
      const rows = await db
        .select()
        .from(dailyNutrition)
        .where(
          and(
            eq(dailyNutrition.userId, userId),
            gte(dailyNutrition.date, fromParam),
            lte(dailyNutrition.date, toParam)
          )
        )
        .orderBy(desc(dailyNutrition.date));
      return NextResponse.json({ ok: true, entries: rows });
    }

    const daysParam = Number(req.nextUrl.searchParams.get("days") ?? "42");
    const days = Number.isFinite(daysParam) ? Math.min(365, Math.max(7, daysParam)) : 42;
    const startDate = addDaysISO(toISODateLocal(new Date()), -days);

    const rows = await db
      .select()
      .from(dailyNutrition)
      .where(and(eq(dailyNutrition.userId, userId), gte(dailyNutrition.date, startDate)))
      .orderBy(desc(dailyNutrition.date));

    return NextResponse.json({ ok: true, entries: rows });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur lecture suivi nutritionnel.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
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

    const [existing] = await db
      .select()
      .from(dailyNutrition)
      .where(and(eq(dailyNutrition.userId, userId), eq(dailyNutrition.date, date)))
      .limit(1);

    const steps =
      body.steps !== undefined
        ? toOptInt(body.steps, 0, 150_000)
        : existing?.steps ?? null;

    const deductSportSteps: boolean | null =
      body.deductSportSteps !== undefined
        ? body.deductSportSteps === null
          ? null
          : Boolean(body.deductSportSteps)
        : existing?.deductSportSteps ?? null;

    const posturalProfileOverride: PosturalProfile | null =
      body.posturalProfileOverride !== undefined
        ? typeof body.posturalProfileOverride === "string" &&
          VALID_POSTURES.includes(body.posturalProfileOverride as PosturalProfile)
          ? (body.posturalProfileOverride as PosturalProfile)
          : null
        : existing?.posturalProfileOverride ?? null;

    const targetDeltaKcalOverride =
      body.targetDeltaKcalOverride !== undefined
        ? toOptNumber(body.targetDeltaKcalOverride, -2500, 3500)
        : existing?.targetDeltaKcalOverride ?? null;

    const tefModeOverride: "auto" | "fixed_point" | "actual_grams" =
      body.tefModeOverride !== undefined
        ? body.tefModeOverride === "fixed_point" ||
          body.tefModeOverride === "actual_grams"
          ? body.tefModeOverride
          : "auto"
        : existing?.tefModeOverride ?? "auto";

    const proteinG =
      body.proteinG !== undefined
        ? toOptNumber(body.proteinG, 0, 800)
        : existing?.proteinG ?? null;

    const carbsMealG =
      body.carbsMealG !== undefined
        ? toOptNumber(body.carbsMealG, 0, 2000)
        : existing?.carbsMealG ?? null;

    const carbsEffortG =
      body.carbsEffortG !== undefined
        ? toOptNumber(body.carbsEffortG, 0, 1500)
        : existing?.carbsEffortG ?? null;

    const fatG =
      body.fatG !== undefined
        ? toOptNumber(body.fatG, 0, 600)
        : existing?.fatG ?? null;

    const directKcal =
      body.directKcal !== undefined
        ? toOptNumber(body.directKcal, 0, 15_000)
        : existing?.directKcal ?? null;

    const intakeEntriesJson: NutritionIntakeEntry[] | null =
      body.intakeEntriesJson !== undefined
        ? Array.isArray(body.intakeEntriesJson)
          ? (body.intakeEntriesJson as NutritionIntakeEntry[])
          : null
        : existing?.intakeEntriesJson ?? null;

    const extraActivitiesJson: NutritionExtraMetActivity[] | null =
      body.extraActivitiesJson !== undefined
        ? Array.isArray(body.extraActivitiesJson)
          ? (body.extraActivitiesJson as NutritionExtraMetActivity[])
          : null
        : existing?.extraActivitiesJson ?? null;

    const workoutOverridesJson: Record<string, WorkoutNutritionOverride> | null =
      body.workoutOverridesJson !== undefined
        ? body.workoutOverridesJson && typeof body.workoutOverridesJson === "object"
          ? (body.workoutOverridesJson as Record<string, WorkoutNutritionOverride>)
          : null
        : existing?.workoutOverridesJson ?? null;

    const notes =
      body.notes !== undefined
        ? typeof body.notes === "string" && body.notes.trim().length > 0
          ? body.notes.trim().slice(0, 600)
          : null
        : existing?.notes ?? null;

    const updatedAt = new Date().toISOString();

    const payload = {
      userId,
      date,
      steps,
      deductSportSteps,
      posturalProfileOverride,
      targetDeltaKcalOverride,
      tefModeOverride,
      proteinG,
      carbsMealG,
      carbsEffortG,
      fatG,
      directKcal,
      intakeEntriesJson,
      extraActivitiesJson,
      workoutOverridesJson,
      notes,
      updatedAt,
    };

    await db
      .insert(dailyNutrition)
      .values(payload)
      .onConflictDoUpdate({
        target: [dailyNutrition.userId, dailyNutrition.date],
        set: payload,
      });

    revalidatePath("/");

    return NextResponse.json({ ok: true, entry: payload });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur enregistrement suivi nutritionnel.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
