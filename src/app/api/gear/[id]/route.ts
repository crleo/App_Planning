import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { gear, type GearCategory, type GearStatus } from "@/db/schema";
import { ensureGearTable } from "../route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_CATEGORIES: GearCategory[] = ["running_shoes", "bike", "wetsuit", "other"];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    ensureGearTable();
    const { id } = await context.params;
    const gearId = Number(id);
    if (!Number.isInteger(gearId) || gearId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    const body = (await req.json()) as {
      name?: string;
      category?: GearCategory;
      brand?: string | null;
      distanceKm?: number;
      maxDistanceKm?: number | null;
      status?: GearStatus;
      purchaseDate?: string | null;
      notes?: string | null;
    };

    const updates: Partial<typeof gear.$inferInsert> = {};

    if (body.name !== undefined) {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json(
          { ok: false, error: "Le nom ne peut pas être vide." },
          { status: 400 }
        );
      }
      updates.name = trimmed;
    }

    if (body.category !== undefined && VALID_CATEGORIES.includes(body.category)) {
      updates.category = body.category;
    }

    if (body.brand !== undefined) {
      updates.brand = body.brand && body.brand.trim() ? body.brand.trim() : null;
    }

    if (body.distanceKm !== undefined) {
      const val = Number(body.distanceKm);
      if (Number.isNaN(val) || val < 0) {
        return NextResponse.json(
          { ok: false, error: "Kilométrage invalide." },
          { status: 400 }
        );
      }
      updates.distanceKm = Math.round(val * 10) / 10;
    }

    if (body.maxDistanceKm !== undefined) {
      updates.maxDistanceKm =
        body.maxDistanceKm !== null && Number(body.maxDistanceKm) > 0
          ? Math.round(Number(body.maxDistanceKm) * 10) / 10
          : null;
    }

    if (body.status !== undefined) {
      const nextStatus: GearStatus = body.status === "retired" ? "retired" : "active";
      updates.status = nextStatus;
      updates.retiredAt = nextStatus === "retired" ? new Date().toISOString().slice(0, 10) : null;
    }

    if (body.purchaseDate !== undefined) {
      updates.purchaseDate =
        body.purchaseDate && body.purchaseDate.trim() ? body.purchaseDate.trim() : null;
    }

    if (body.notes !== undefined) {
      updates.notes = body.notes && body.notes.trim() ? body.notes.trim() : null;
    }

    const [updated] = await db
      .update(gear)
      .set(updates)
      .where(eq(gear.id, gearId))
      .returning();

    if (!updated) {
      return NextResponse.json({ ok: false, error: "Matériel introuvable." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur mise à jour du matériel.";
    console.error("[PlanSport][PATCH /api/gear/[id]]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    ensureGearTable();
    const { id } = await context.params;
    const gearId = Number(id);
    if (!Number.isInteger(gearId) || gearId <= 0) {
      return NextResponse.json({ ok: false, error: "Identifiant invalide." }, { status: 400 });
    }

    const [deleted] = await db.delete(gear).where(eq(gear.id, gearId)).returning();
    if (!deleted) {
      return NextResponse.json({ ok: false, error: "Matériel introuvable." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur suppression du matériel.";
    console.error("[PlanSport][DELETE /api/gear/[id]]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
