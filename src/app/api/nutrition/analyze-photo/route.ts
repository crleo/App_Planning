import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { aiSettings } from "@/db/schema";
import { requireApiUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface AnalyzedMealItem {
  name: string;
  estimatedGrams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface AnalyzedMealPhotoResult {
  mealTitle: string;
  totalKcal: number;
  proteinG: number;
  carbsMealG: number;
  carbsEffortG: number;
  fatG: number;
  confidence: "faible" | "moyenne" | "élevée";
  items: AnalyzedMealItem[];
  notes: string;
}

const MAX_BASE64_CHARS = 7_000_000; // ~5 Mo binaire max
const ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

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
  if (auth.response) return auth.response;

  try {
    ensureExtendedTables();
    const body = (await req.json()) as {
      imageBase64?: string;
      mimeType?: string;
      userHint?: string;
    };

    const rawBase64 = (body.imageBase64 ?? "")
      .replace(/^data:[^;]+;base64,/i, "")
      .trim();
    const mimeType = (body.mimeType ?? "image/jpeg").toLowerCase().trim();
    const userHint = typeof body.userHint === "string" ? body.userHint.trim().slice(0, 400) : "";

    if (!rawBase64) {
      return NextResponse.json(
        { ok: false, error: "Aucune image fournie pour l'analyse." },
        { status: 400 }
      );
    }

    if (rawBase64.length > MAX_BASE64_CHARS) {
      return NextResponse.json(
        { ok: false, error: "L'image est trop volumineuse (max 5 Mo)." },
        { status: 413 }
      );
    }

    if (!ALLOWED_MIMES.has(mimeType)) {
      return NextResponse.json(
        { ok: false, error: `Format d'image non supporté (${mimeType}).` },
        { status: 400 }
      );
    }

    // Résoudre la clé API Gemini depuis les variables d'environnement (recommandé, jamais exposée en DB)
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
            "Clé GEMINI_API_KEY introuvable. Renseignez GEMINI_API_KEY dans votre fichier .env.local (ou dans l'environnement Docker Synology).",
        },
        { status: 503 }
      );
    }

    const promptText = [
      "Analyse cette photo de repas (ou ravitaillement sportif) pour un athlète d'endurance.",
      "Estime de manière réaliste chaque aliment visible (poids cuit ou prêt à consommer en grammes, calories, protéines, glucides, lipides).",
      "Tiens compte des matières grasses cachées probables (huile de cuisson, vinaigrette, beurre, sauce) si pertinent, et signale les incertitudes dans 'notes'.",
      "Classe les glucides dans 'carbsMealG' (repas classique) et mets 'carbsEffortG' à 0 sauf s'il s'agit clairement de nutrition intra-effort (gel, boisson isotonique, pâte de fruit, barre énergétique d'effort).",
      "Réponds strictement en français conformément au schéma JSON demandé.",
      userHint ? `Précision fournie par l'utilisateur : ${userHint}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const responseSchema = {
      type: "object",
      properties: {
        mealTitle: {
          type: "string",
          description: "Nom court et clair du repas en français (ex. Pâtes au poulet et brocolis).",
        },
        totalKcal: {
          type: "number",
          description: "Estimation calorique totale du repas (kcal).",
        },
        proteinG: {
          type: "number",
          description: "Protéines totales estimées (g).",
        },
        carbsMealG: {
          type: "number",
          description: "Glucides repas estimés (g).",
        },
        carbsEffortG: {
          type: "number",
          description: "Glucides intra-effort estimés (g, 0 pour un repas normal).",
        },
        fatG: {
          type: "number",
          description: "Lipides totaux estimés (g).",
        },
        confidence: {
          type: "string",
          enum: ["faible", "moyenne", "élevée"],
          description: "Niveau de confiance visuelle de l'estimation.",
        },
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
        notes: {
          type: "string",
          description:
            "Remarque brève (1-2 phrases) sur les portions ou les matières grasses cachées éventuelles.",
        },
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

    const ai = new GoogleGenAI({ apiKey });

    let interactionData: Record<string, unknown>;
    try {
      const response = await ai.interactions.create(
        {
          model,
          system_instruction:
            "Tu es un diététicien du sport spécialisé en endurance. Tu fournis des estimations nutritionnelles pragmatiques, cohérentes (4 kcal/g P et G, 9 kcal/g L) et honnêtes sur la marge d'erreur visuelle.",
          input: [
            { type: "text", text: promptText },
            {
              type: "image",
              data: rawBase64,
              mime_type: mimeType,
            },
          ],
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: responseSchema,
          },
        },
        { timeout_ms: 45_000 }
      );
      interactionData = response as unknown as Record<string, unknown>;
    } catch (sdkErr) {
      const errObj = sdkErr as { status?: number; name?: string; message?: string };
      const isTimeout =
        errObj?.name === "AbortError" ||
        errObj?.name === "TimeoutError" ||
        /timeout|aborted/i.test(errObj?.message ?? "");
      const status = isTimeout ? 504 : 502;
      const detail =
        typeof errObj?.message === "string" && errObj.message.trim()
          ? errObj.message.slice(0, 300)
          : "Erreur de communication avec Gemini Vision.";
      return NextResponse.json(
        {
          ok: false,
          error: isTimeout
            ? "L'analyse photo a expiré (délai dépassé). Réessayez avec une image plus légère."
            : `Erreur API Gemini${errObj?.status ? ` (${errObj.status})` : ""} : ${detail}`,
        },
        { status }
      );
    }

    const jsonText = extractInteractionJsonText(interactionData);
    if (!jsonText) {
      return NextResponse.json(
        { ok: false, error: "Réponse vide retournée par Gemini Vision." },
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
        {
          ok: false,
          error: "La réponse de Gemini Vision n'était pas un JSON valide. Réessayez l'analyse.",
        },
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
    const totalKcal = Math.round(
      cleanNum(parsed.totalKcal, 6000) || macroDerivedKcal
    );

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
          : "Repas analysé",
      totalKcal,
      proteinG,
      carbsMealG,
      carbsEffortG,
      fatG,
      confidence,
      items,
      notes:
        typeof parsed.notes === "string" ? parsed.notes.trim().slice(0, 500) : "",
    };

    return NextResponse.json({
      ok: true,
      modelUsed: model,
      analysis: result,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur lors de l'analyse photo.";
    console.error("[PlanSport][POST /api/nutrition/analyze-photo]", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
