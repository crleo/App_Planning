import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { workoutTemplates } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const resolved = await Promise.resolve(context.params);
    const id = Number(resolved.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ ok: false, error: "ID invalide." }, { status: 400 });
    }
    await db.delete(workoutTemplates).where(eq(workoutTemplates.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur suppression modèle.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
