import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { nutritionFavorites } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cleanNonNeg(val: unknown, max = 5000): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n * 10) / 10);
}

export async function GET() {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const rows = await db
      .select()
      .from(nutritionFavorites)
      .where(eq(nutritionFavorites.userId, auth.user.id))
      .orderBy(desc(nutritionFavorites.id))
      .limit(50);

    return NextResponse.json({ ok: true, favorites: rows });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur lecture favoris.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const body = (await req.json()) as {
      label?: string;
      proteinG?: number;
      carbsMealG?: number;
      carbsEffortG?: number;
      fatG?: number;
      directKcal?: number;
    };

    const label = (body.label ?? "").trim().slice(0, 120);
    if (!label) {
      return NextResponse.json(
        { ok: false, error: "Libellé du favori requis." },
        { status: 400 }
      );
    }

    const proteinG = cleanNonNeg(body.proteinG, 400);
    const carbsMealG = cleanNonNeg(body.carbsMealG, 800);
    const carbsEffortG = cleanNonNeg(body.carbsEffortG, 500);
    const fatG = cleanNonNeg(body.fatG, 300);
    const directKcal = Math.round(cleanNonNeg(body.directKcal, 6000));

    if (proteinG === 0 && carbsMealG === 0 && carbsEffortG === 0 && fatG === 0 && directKcal === 0) {
      return NextResponse.json(
        { ok: false, error: "Indiquez au moins une macro ou des calories." },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(nutritionFavorites)
      .values({
        userId: auth.user.id,
        label,
        proteinG,
        carbsMealG,
        carbsEffortG,
        fatG,
        directKcal,
      })
      .returning();

    return NextResponse.json({ ok: true, favorite: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur sauvegarde favori.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const id = Number(req.nextUrl.searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant favori invalide." }, { status: 400 });
    }

    await db
      .delete(nutritionFavorites)
      .where(
        and(
          eq(nutritionFavorites.id, id),
          eq(nutritionFavorites.userId, auth.user.id)
        )
      );

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur suppression favori.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
