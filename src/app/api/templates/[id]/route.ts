import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { workoutTemplates } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  const auth = await requireApiUser();
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const resolved = await Promise.resolve(context.params);
    const id = Number(resolved.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ ok: false, error: "ID invalide." }, { status: 400 });
    }
    await db
      .delete(workoutTemplates)
      .where(and(eq(workoutTemplates.id, id), eq(workoutTemplates.userId, auth.user.id)));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur suppression modèle.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
