import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { aiConversations } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    ensureExtendedTables();
    const list = await db
      .select()
      .from(aiConversations)
      .orderBy(desc(aiConversations.updatedAt), desc(aiConversations.id))
      .limit(30);
    return NextResponse.json({ ok: true, conversations: list });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture conversations.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    ensureExtendedTables();
    const body = (await req.json().catch(() => ({}))) as { title?: string };
    const title = body.title?.trim() || "Nouvelle discussion";
    const now = new Date().toISOString();
    const [created] = await db
      .insert(aiConversations)
      .values({ title: title.slice(0, 80), createdAt: now, updatedAt: now })
      .returning();

    return NextResponse.json({ ok: true, conversation: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur création conversation.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
