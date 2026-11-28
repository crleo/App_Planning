import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_CANDIDATE_MODELS, discoverModels, resolveApiKey } from "@/lib/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FALLBACK_MODELS = DEFAULT_CANDIDATE_MODELS.map((id) => ({ id, displayName: id }));

export async function GET(req: NextRequest) {
  const apiKey = resolveApiKey();

  if (!apiKey) {
    return NextResponse.json({
      ok: false,
      error: "Clé API Gemini manquante ou invalide côté serveur.",
      models: FALLBACK_MODELS,
    });
  }

  const forceRefresh = req.nextUrl.searchParams.get("refresh") === "1";
  const discovery = await discoverModels(apiKey, { textOnly: true, forceRefresh });

  if (discovery.error || discovery.models.length === 0) {
    console.error("[PlanSport][Gemini /api/ai/models] Listing impossible :", discovery.error);
    return NextResponse.json({
      ok: false,
      error: discovery.error ?? "Aucun modèle texte disponible pour cette clé API.",
      models: FALLBACK_MODELS,
    });
  }

  return NextResponse.json({ ok: true, models: discovery.models });
}
