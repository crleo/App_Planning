import { NextRequest, NextResponse } from "next/server";
import { desc, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { gear, type GearCategory, type GearStatus } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function ensureGearTable() {
  db.run(sql`
    CREATE TABLE IF NOT EXISTS gear (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'running_shoes' NOT NULL,
      brand TEXT,
      distance_km REAL DEFAULT 0 NOT NULL,
      max_distance_km REAL,
      status TEXT DEFAULT 'active' NOT NULL,
      purchase_date TEXT,
      retired_at TEXT,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
  `);
}

const VALID_CATEGORIES: GearCategory[] = ["running_shoes", "bike", "wetsuit", "other"];

export async function GET() {
  try {
    ensureGearTable();
    const items = await db
      .select()
      .from(gear)
      .orderBy(asc(gear.status), desc(gear.id));
    return NextResponse.json({ ok: true, items });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture du matériel.";
    console.error("[PlanSport][GET /api/gear]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    ensureGearTable();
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

    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { ok: false, error: "Le nom du matériel est requis." },
        { status: 400 }
      );
    }

    const category: GearCategory =
      body.category && VALID_CATEGORIES.includes(body.category)
        ? body.category
        : "running_shoes";

    const distanceKm = Math.max(0, Math.round((Number(body.distanceKm) || 0) * 10) / 10);
    const maxDistanceKm =
      body.maxDistanceKm !== undefined &&
      body.maxDistanceKm !== null &&
      Number(body.maxDistanceKm) > 0
        ? Math.round(Number(body.maxDistanceKm) * 10) / 10
        : null;

    const status: GearStatus = body.status === "retired" ? "retired" : "active";

    const [inserted] = await db
      .insert(gear)
      .values({
        name,
        category,
        brand: body.brand && body.brand.trim() ? body.brand.trim() : null,
        distanceKm,
        maxDistanceKm,
        status,
        purchaseDate:
          body.purchaseDate && body.purchaseDate.trim() ? body.purchaseDate.trim() : null,
        retiredAt: status === "retired" ? new Date().toISOString().slice(0, 10) : null,
        notes: body.notes && body.notes.trim() ? body.notes.trim() : null,
      })
      .returning();

    return NextResponse.json({ ok: true, item: inserted }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur ajout du matériel.";
    console.error("[PlanSport][POST /api/gear]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
