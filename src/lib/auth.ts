import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { eq, gt, and } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { sessions, userApiKeys, users } from "@/db/schema";

export const SESSION_COOKIE_NAME = "velox_session";
const SESSION_TTL_DAYS = 30;

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: "owner" | "athlete";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function createSessionForUser(userId: number): Promise<{
  rawToken: string;
  expiresAt: Date;
}> {
  ensureExtendedTables();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000);

  await db.insert(sessions).values({
    id: tokenHash,
    userId,
    expiresAt: expiresAt.toISOString(),
    createdAt: new Date().toISOString(),
  });

  return { rawToken, expiresAt };
}

export async function setSessionCookie(
  rawToken: string,
  expiresAt: Date,
  req?: NextRequest
): Promise<void> {
  const proto = req?.headers.get("x-forwarded-proto") ?? "";
  const isHttps =
    proto === "https" ||
    (req?.nextUrl?.protocol === "https:") ||
    (process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false);

  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE_NAME)?.value;
  if (raw) {
    ensureExtendedTables();
    await db.delete(sessions).where(eq(sessions.id, sha256Hex(raw)));
  }
  jar.delete(SESSION_COOKIE_NAME);
}

/**
 * Retourne l'utilisateur actuellement authentifié via cookie de session, ou `null`.
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  ensureExtendedTables();
  const jar = await cookies();
  const rawToken = jar.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, tokenHash), gt(sessions.expiresAt, nowIso)))
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Exige un utilisateur authentifié (pour Server Actions / Server Components).
 */
export async function requireCurrentUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Authentification requise.");
  }
  return user;
}

/**
 * Helper pour les routes API : renvoie soit `{ user }`, soit `{ response: NextResponse(401) }`.
 */
export async function requireApiUser(): Promise<
  | { ok: true; user: AuthUser; response?: undefined }
  | { ok: false; user?: undefined; response: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Authentification requise." },
        { status: 401 }
      ),
    };
  }
  return { ok: true, user };
}

/**
 * Authentifie une requête d'import externe (`x-api-key`) :
 * 1) Clé API personnelle hashée dans `user_api_keys` (multi-utilisateurs)
 * 2) Rétrocompatibilité avec `process.env.VELOX_API_KEY` (comparaison temps constant -> propriétaire id = 1)
 */
export async function authenticateApiKey(
  req: NextRequest
): Promise<{ userId: number; keyLabel: string } | null> {
  ensureExtendedTables();
  const providedKey = req.headers.get("x-api-key")?.trim();
  if (!providedKey) return null;

  const providedHash = sha256Hex(providedKey);
  const [match] = await db
    .select()
    .from(userApiKeys)
    .where(eq(userApiKeys.keyHash, providedHash))
    .limit(1);

  if (match && timingSafeStringEqual(match.keyHash, providedHash)) {
    await db
      .update(userApiKeys)
      .set({ lastUsedAt: new Date().toISOString() })
      .where(eq(userApiKeys.id, match.id));
    return { userId: match.userId, keyLabel: match.label };
  }

  // Fallback rétrocompatible : clé globale .env pour le compte propriétaire (#1)
  const envKey = process.env.VELOX_API_KEY?.trim();
  if (envKey && envKey !== "votre_cle_raccourci_ios" && timingSafeStringEqual(providedKey, envKey)) {
    return { userId: 1, keyLabel: "VELOX_API_KEY (env)" };
  }

  return null;
}

/**
 * Génère une nouvelle clé API personnelle (affichée une seule fois en clair, stockée hashée SHA-256).
 */
export async function generateUserApiKey(
  userId: number,
  label: string
): Promise<{ id: number; rawKey: string; keyPrefix: string; label: string; createdAt: string }> {
  ensureExtendedTables();
  const rawKey = `vlx_${crypto.randomBytes(24).toString("base64url")}`;
  const keyHash = sha256Hex(rawKey);
  const keyPrefix = `${rawKey.slice(0, 12)}...`;
  const createdAt = new Date().toISOString();
  const cleanLabel = label.trim().slice(0, 60) || "Raccourci iOS";

  const [inserted] = await db
    .insert(userApiKeys)
    .values({
      userId,
      label: cleanLabel,
      keyHash,
      keyPrefix,
      createdAt,
    })
    .returning({ id: userApiKeys.id });

  return {
    id: inserted.id,
    rawKey,
    keyPrefix,
    label: cleanLabel,
    createdAt,
  };
}

export async function getUsersCount(): Promise<number> {
  ensureExtendedTables();
  const rows = await db.select({ id: users.id }).from(users);
  return rows.length;
}
