import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { aiConversations, aiMessages } from "@/db/schema";
import { generateCoachReply, type ChatTurn } from "@/lib/ai-coach";
import { buildFullAthleteContext } from "@/lib/ai-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TURNS = 20;
const MAX_TURN_CHARS = 8000;

interface AnalyzeRequestBody {
  conversationId?: number | null;
  model?: string | null;
  messages?: Array<{ role?: string; text?: string }>;
  customQuestion?: string;
}

function buildTurns(body: AnalyzeRequestBody): ChatTurn[] {
  const fromMessages: ChatTurn[] = (body.messages ?? [])
    .filter(
      (m): m is { role: string; text: string } =>
        (m.role === "user" || m.role === "model") &&
        typeof m.text === "string" &&
        m.text.trim().length > 0
    )
    .map((m) => ({
      role: m.role as ChatTurn["role"],
      text: m.text.trim().slice(0, MAX_TURN_CHARS),
    }));

  if (fromMessages.length > 0) {
    let turns = fromMessages.slice(-MAX_TURNS);
    while (turns.length > 0 && turns[0].role !== "user") {
      turns = turns.slice(1);
    }
    return turns;
  }

  const question =
    body.customQuestion?.trim() ||
    "Fais un bilan clair et chiffré de ma charge actuelle (PMC, 3 axes, zones TID, récupération) et donne 2-3 ajustements concrets.";
  return [{ role: "user", text: question }];
}

export async function POST(req: NextRequest) {
  try {
    ensureExtendedTables();
    const body = (await req.json()) as AnalyzeRequestBody;
    const turns = buildTurns(body);

    if (turns.length === 0 || turns[turns.length - 1].role !== "user") {
      return NextResponse.json(
        { ok: false, error: "La conversation doit se terminer par un message de l'utilisateur." },
        { status: 400 }
      );
    }

    const { systemInstruction } = await buildFullAthleteContext();

    const outcome = await generateCoachReply({
      systemInstruction,
      turns,
      overrideModel: body.model,
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, error: outcome.error },
        { status: outcome.httpStatus }
      );
    }

    // Persistance SQLite synchronisée PC <-> iPhone
    const now = new Date().toISOString();
    const lastUserText = turns[turns.length - 1].text;
    let convId = body.conversationId ?? null;

    if (!convId) {
      const autoTitle = lastUserText.replace(/\s+/g, " ").slice(0, 56);
      const [created] = await db
        .insert(aiConversations)
        .values({
          title: autoTitle || "Discussion Coach",
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: aiConversations.id });
      convId = created.id;
    } else {
      await db
        .update(aiConversations)
        .set({ updatedAt: now })
        .where(eq(aiConversations.id, convId));
    }

    await db.insert(aiMessages).values([
      {
        conversationId: convId,
        role: "user",
        text: lastUserText,
        providerUsed: null,
        modelUsed: null,
        createdAt: now,
      },
      {
        conversationId: convId,
        role: "model",
        text: outcome.text,
        providerUsed: outcome.providerUsed,
        modelUsed: outcome.modelUsed,
        createdAt: now,
      },
    ]);

    return NextResponse.json({
      ok: true,
      conversationId: convId,
      providerUsed: outcome.providerUsed,
      modelUsed: outcome.modelUsed,
      analysis: outcome.text,
    });
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : "Erreur interne lors de l'appel IA.";
    console.error("[PlanSport][POST /api/ai/analyze]", err);
    return NextResponse.json({ ok: false, error: rawMessage }, { status: 500 });
  }
}
