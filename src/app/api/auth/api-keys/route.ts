import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { userApiKeys } from "@/db/schema";
import { generateUserApiKey, requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  const keys = await db
    .select({
      id: userApiKeys.id,
      label: userApiKeys.label,
      keyPrefix: userApiKeys.keyPrefix,
      lastUsedAt: userApiKeys.lastUsedAt,
      createdAt: userApiKeys.createdAt,
    })
    .from(userApiKeys)
    .where(eq(userApiKeys.userId, auth.user.id))
    .orderBy(desc(userApiKeys.id));

  return NextResponse.json({ ok: true, keys });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    const body = (await req.json().catch(() => ({}))) as { label?: string };
    const created = await generateUserApiKey(auth.user.id, body.label ?? "Raccourci iOS");
    return NextResponse.json({ ok: true, key: created }, { status: 201 });
  } catch (err) {
    console.error("[PlanSport][POST /api/auth/api-keys]", err);
    return NextResponse.json({ ok: false, error: "Erreur création clé API." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ ok: false, error: "Identifiant de clé invalide." }, { status: 400 });
  }

  await db
    .delete(userApiKeys)
    .where(and(eq(userApiKeys.id, id), eq(userApiKeys.userId, auth.user.id)));

  return NextResponse.json({ ok: true });
}
