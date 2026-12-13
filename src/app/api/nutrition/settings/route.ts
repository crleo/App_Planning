import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { nutritionSettings, userSettings } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import type {
  BiologicalSex,
  DejPhysioConstants,
  PosturalProfile,
} from "@/lib/nutrition/dej-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_SEX: BiologicalSex[] = ["homme", "femme"];
const VALID_POSTURES: PosturalProfile[] = [
  "sédentaire",
  "peu actif",
  "actif",
  "très actif",
];

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export async function GET() {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const rows = await db
      .select()
      .from(nutritionSettings)
      .where(eq(nutritionSettings.id, auth.user.id))
      .limit(1);

    return NextResponse.json({ ok: true, settings: rows[0] ?? null });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur lecture paramètres nutrition.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const userId = auth.user.id;
    const body = (await req.json()) as Record<string, unknown>;

    const existingRows = await db
      .select()
      .from(nutritionSettings)
      .where(eq(nutritionSettings.id, userId))
      .limit(1);
    const current = existingRows[0];

    const sex: BiologicalSex =
      typeof body.sex === "string" && VALID_SEX.includes(body.sex as BiologicalSex)
        ? (body.sex as BiologicalSex)
        : current?.sex ?? "homme";

    const birthDate =
      typeof body.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.birthDate)
        ? body.birthDate
        : current?.birthDate ?? "1990-01-01";

    const heightCm =
      body.heightCm !== undefined
        ? clampNum(body.heightCm, 120, 235, current?.heightCm ?? 175)
        : current?.heightCm ?? 175;

    const posturalProfile: PosturalProfile =
      typeof body.posturalProfile === "string" &&
      VALID_POSTURES.includes(body.posturalProfile as PosturalProfile)
        ? (body.posturalProfile as PosturalProfile)
        : current?.posturalProfile ?? "sédentaire";

    const defaultDailySteps =
      body.defaultDailySteps !== undefined
        ? Math.round(clampNum(body.defaultDailySteps, 0, 100_000, current?.defaultDailySteps ?? 0))
        : current?.defaultDailySteps ?? 0;

    const autoDeductSportSteps =
      body.autoDeductSportSteps !== undefined
        ? Boolean(body.autoDeductSportSteps)
        : current?.autoDeductSportSteps ?? true;

    const defaultTargetDeltaKcal =
      body.defaultTargetDeltaKcal !== undefined
        ? Math.round(clampNum(body.defaultTargetDeltaKcal, -2000, 3000, current?.defaultTargetDeltaKcal ?? 0))
        : current?.defaultTargetDeltaKcal ?? 0;

    let constantsJson: Partial<DejPhysioConstants> | null =
      current?.constantsJson ?? null;
    if (body.resetConstants === true) {
      constantsJson = null;
    } else if (body.constantsJson && typeof body.constantsJson === "object") {
      constantsJson = body.constantsJson as Partial<DejPhysioConstants>;
    }

    const updatedAt = new Date().toISOString();

    await db
      .insert(nutritionSettings)
      .values({
        id: userId,
        sex,
        birthDate,
        heightCm,
        posturalProfile,
        defaultDailySteps,
        autoDeductSportSteps,
        defaultTargetDeltaKcal,
        constantsJson,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: nutritionSettings.id,
        set: {
          sex,
          birthDate,
          heightCm,
          posturalProfile,
          defaultDailySteps,
          autoDeductSportSteps,
          defaultTargetDeltaKcal,
          constantsJson,
          updatedAt,
        },
      });

    // Synchroniser optionnellement le poids de référence dans user_settings
    if (body.weightKg !== undefined && body.weightKg !== null && body.weightKg !== "") {
      const nextW = clampNum(body.weightKg, 30, 180, 70);
      await db
        .update(userSettings)
        .set({ weightKg: nextW })
        .where(eq(userSettings.id, userId));
    }

    revalidatePath("/");

    const [updated] = await db
      .select()
      .from(nutritionSettings)
      .where(eq(nutritionSettings.id, userId))
      .limit(1);

    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur mise à jour paramètres nutrition.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
