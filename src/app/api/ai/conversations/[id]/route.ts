import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { aiConversations, aiMessages } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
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

    const messages = await db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.conversationId, id))
      .orderBy(asc(aiMessages.id));

    return NextResponse.json({ ok: true, messages });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture messages.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/** Permet d'importer manuellement une réponse (mode Briefing sans clé API) dans le fil SQLite */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const resolved = await Promise.resolve(context.params);
    const id = Number(resolved.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ ok: false, error: "ID invalide." }, { status: 400 });
    }

    const body = (await req.json()) as {
      userText?: string;
      modelText?: string;
    };

    const now = new Date().toISOString();
    const inserted: Array<typeof aiMessages.$inferSelect> = [];

    if (body.userText?.trim()) {
      const [u] = await db
        .insert(aiMessages)
        .values({
          conversationId: id,
          role: "user",
          text: body.userText.trim(),
          providerUsed: "manual",
          modelUsed: "briefing",
          createdAt: now,
        })
        .returning();
      inserted.push(u);
    }

    if (body.modelText?.trim()) {
      const [m] = await db
        .insert(aiMessages)
        .values({
          conversationId: id,
          role: "model",
          text: body.modelText.trim(),
          providerUsed: "manual",
          modelUsed: "import-manuel",
          createdAt: now,
        })
        .returning();
      inserted.push(m);
    }

    await db
      .update(aiConversations)
      .set({ updatedAt: now })
      .where(eq(aiConversations.id, id));

    return NextResponse.json({ ok: true, messages: inserted });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur enregistrement message.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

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
    await db.delete(aiConversations).where(eq(aiConversations.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur suppression conversation.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
