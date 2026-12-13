import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { nutritionSettings, userSettings, users } from "@/db/schema";
import {
  createSessionForUser,
  getUsersCount,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    ensureExtendedTables();
    const existingCount = await getUsersCount();

    const registrationAllowed =
      existingCount === 0 ||
      (process.env.ALLOW_REGISTRATION ?? "true").toLowerCase() !== "false";

    if (!registrationAllowed) {
      return NextResponse.json(
        {
          ok: false,
          error: "Les inscriptions publiques sont désactivées sur cette instance.",
        },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      email?: string;
      name?: string;
      password?: string;
    };

    const email = (body.email ?? "").trim().toLowerCase();
    const name = (body.name ?? "").trim().slice(0, 80);
    const password = body.password ?? "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: "Adresse email invalide." },
        { status: 400 }
      );
    }
    if (!name || name.length < 2) {
      return NextResponse.json(
        { ok: false, error: "Nom requis (2 caractères minimum)." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { ok: false, error: "Le mot de passe doit contenir au moins 8 caractères." },
        { status: 400 }
      );
    }

    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingEmail.length > 0) {
      return NextResponse.json(
        { ok: false, error: "Un compte existe déjà avec cette adresse email." },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const role: "owner" | "athlete" = existingCount === 0 ? "owner" : "athlete";
    const passwordHash = hashPassword(password);

    const [created] = await db
      .insert(users)
      .values({
        email,
        name,
        passwordHash,
        role,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
      });

    // Créer les profils par défaut si absents (pour id = 1, on préserve l'existant via onConflictDoNothing)
    await db
      .insert(userSettings)
      .values({
        id: created.id,
        ftpWatts: 260,
        lthrBpm: 172,
        maxHrBpm: 192,
        restingHrBpm: 48,
        thresholdPaceSecPerKm: 255,
        swimCssSecPer100m: 105,
        weightKg: 70,
      })
      .onConflictDoNothing();

    await db
      .insert(nutritionSettings)
      .values({
        id: created.id,
        sex: "homme",
        birthDate: "1990-01-01",
        heightCm: 175,
        posturalProfile: "sédentaire",
        defaultDailySteps: 0,
        autoDeductSportSteps: true,
        defaultTargetDeltaKcal: 0,
        constantsJson: null,
        updatedAt: nowIso,
      })
      .onConflictDoNothing();

    const { rawToken, expiresAt } = await createSessionForUser(created.id);
    await setSessionCookie(rawToken, expiresAt, req);

    return NextResponse.json({ ok: true, user: created }, { status: 201 });
  } catch (err) {
    console.error("[PlanSport][POST /api/auth/register]", err);
    return NextResponse.json(
      { ok: false, error: "Erreur lors de la création du compte." },
      { status: 500 }
    );
  }
}
