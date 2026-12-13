import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { oauthConnections } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE() {
  ensureExtendedTables();
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  await db
    .delete(oauthConnections)
    .where(
      and(
        eq(oauthConnections.userId, auth.user.id),
        eq(oauthConnections.provider, "strava")
      )
    );

  return NextResponse.json({ ok: true });
}
