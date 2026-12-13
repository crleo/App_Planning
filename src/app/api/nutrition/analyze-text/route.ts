import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { aiSettings } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";
import type {
  AnalyzedMealItem,
  AnalyzedMealPhotoResult,
} from "../analyze-photo/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractInteractionJsonText(payload: Record<string, unknown>): string | null {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as Record<string, unknown>;
    if (step?.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block?.type === "text" && typeof block.text === "string" && block.text.trim()) {
          return block.text.trim();
        }
      }
    }
  }
  const outputs = Array.isArray(payload.outputs) ? payload.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i--) {
    const out = outputs[i] as Record<string, unknown>;
    if (out?.type === "text" && typeof out.text === "string" && out.text.trim()) {
      return out.text.trim();
    }
  }
  return null;
}

function cleanNum(v: unknown, max = 5000): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.round(n * 10) / 10);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  try {
    ensureExtendedTables();
    const body = (await req.json()) as { text?: string };
    const text = (body.text ?? "").trim().slice(0, 600);

    if (text.length < 3) {
      return NextResponse.json(
        { ok: false, error: "Décrivez votre repas (ex. « 2 œufs, 80g flocons d'avoine, 1 banane »)." },
        { status: 400 }
      );
    }

    let apiKey = process.env.GEMINI_API_KEY?.trim() || "";
    let model = process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";

    if (!apiKey && auth.user.role === "owner") {
      const [row] = await db
        .select()
        .from(aiSettings)
        .where(eq(aiSettings.id, 1))
        .limit(1);
      if (row?.provider === "gemini" && row.apiKey) {
        apiKey = row.apiKey.trim();
        if (row.model) model = row.model.trim();
      }
    }

    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Clé GEMINI_API_KEY introuvable. Renseignez GEMINI_API_KEY dans votre environnement serveur.",
        },
        { status: 503 }
      );
    }

    const responseSchema = {
      type: "object",
      properties: {
        mealTitle: { type: "string" },
        totalKcal: { type: "number" },
        proteinG: { type: "number" },
        carbsMealG: { type: "number" },
        carbsEffortG: { type: "number" },
        fatG: { type: "number" },
        confidence: { type: "string", enum: ["faible", "moyenne", "élevée"] },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              estimatedGrams: { type: "number" },
              kcal: { type: "number" },
              proteinG: { type: "number" },
              carbsG: { type: "number" },
              fatG: { type: "number" },
            },
            required: ["name", "estimatedGrams", "kcal", "proteinG", "carbsG", "fatG"],
          },
        },
        notes: { type: "string" },
      },
      required: [
        "mealTitle",
        "totalKcal",
        "proteinG",
        "carbsMealG",
        "carbsEffortG",
        "fatG",
        "confidence",
        "items",
        "notes",
      ],
    };

    const promptText = [
      "Convertis cette description de repas ou de ravitaillement sportif en valeurs nutritionnelles précises (CIQUAL/USDA) :",
      `"${text}"`,
      "Règles :",
      "- Si le poids n'est pas précisé, utilise une portion standard française réaliste.",
      "- Classe les glucides dans carbsMealG, sauf s'il s'agit explicitement de nutrition d'effort (gel, boisson isotonique, pâte de fruit, maltodextrine, barre d'effort) -> carbsEffortG.",
      "- Cohérence calorique : totalKcal ≈ 4*(proteinG + carbsMealG + carbsEffortG) + 9*fatG.",
      "- Réponds en français strictement au format JSON demandé.",
    ].join("\n");

    const ai = new GoogleGenAI({ apiKey });

    let interactionData: Record<string, unknown>;
    try {
      const response = await ai.interactions.create(
        {
          model,
          system_instruction:
            "Tu es un diététicien du sport spécialisé en endurance. Tu estimes les macronutriments et calories de descriptions textuelles de repas avec rigueur et pragmatisme.",
          input: promptText,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: responseSchema,
          },
        },
        { timeout_ms: 30_000 }
      );
      interactionData = response as unknown as Record<string, unknown>;
    } catch (sdkErr) {
      const errObj = sdkErr as { status?: number; name?: string; message?: string };
      const isTimeout =
        errObj?.name === "AbortError" ||
        errObj?.name === "TimeoutError" ||
        /timeout|aborted/i.test(errObj?.message ?? "");
      return NextResponse.json(
        {
          ok: false,
          error: isTimeout
            ? "Délai dépassé lors de l'estimation IA. Réessayez."
            : `Erreur API Gemini${errObj?.status ? ` (${errObj.status})` : ""} : ${(errObj?.message ?? "Erreur IA").slice(0, 220)}`,
        },
        { status: isTimeout ? 504 : 502 }
      );
    }

    const jsonText = extractInteractionJsonText(interactionData);
    if (!jsonText) {
      return NextResponse.json(
        { ok: false, error: "Réponse vide retournée par Gemini." },
        { status: 502 }
      );
    }

    const cleanedJson = jsonText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed: Partial<AnalyzedMealPhotoResult>;
    try {
      parsed = JSON.parse(cleanedJson) as Partial<AnalyzedMealPhotoResult>;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Réponse IA non-JSON. Réessayez." },
        { status: 502 }
      );
    }

    const proteinG = cleanNum(parsed.proteinG, 400);
    const carbsMealG = cleanNum(parsed.carbsMealG, 800);
    const carbsEffortG = cleanNum(parsed.carbsEffortG, 500);
    const fatG = cleanNum(parsed.fatG, 300);
    const macroDerivedKcal = Math.round(
      4 * (proteinG + carbsMealG + carbsEffortG) + 9 * fatG
    );
    const totalKcal = Math.round(cleanNum(parsed.totalKcal, 6000) || macroDerivedKcal);

    const items: AnalyzedMealItem[] = Array.isArray(parsed.items)
      ? parsed.items.slice(0, 15).map((it) => ({
          name: typeof it?.name === "string" ? it.name.slice(0, 120) : "Aliment",
          estimatedGrams: Math.round(cleanNum(it?.estimatedGrams, 3000)),
          kcal: Math.round(cleanNum(it?.kcal, 4000)),
          proteinG: cleanNum(it?.proteinG, 300),
          carbsG: cleanNum(it?.carbsG, 600),
          fatG: cleanNum(it?.fatG, 250),
        }))
      : [];

    const confidence: AnalyzedMealPhotoResult["confidence"] =
      parsed.confidence === "faible" ||
      parsed.confidence === "moyenne" ||
      parsed.confidence === "élevée"
        ? parsed.confidence
        : "moyenne";

    const result: AnalyzedMealPhotoResult = {
      mealTitle:
        typeof parsed.mealTitle === "string" && parsed.mealTitle.trim()
          ? parsed.mealTitle.trim().slice(0, 120)
          : text.slice(0, 60),
      totalKcal,
      proteinG,
      carbsMealG,
      carbsEffortG,
      fatG,
      confidence,
      items,
      notes: typeof parsed.notes === "string" ? parsed.notes.trim().slice(0, 500) : "",
    };

    return NextResponse.json({
      ok: true,
      modelUsed: model,
      analysis: result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur analyse texte.";
    console.error("[PlanSport][POST /api/nutrition/analyze-text]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
