import { NextRequest, NextResponse } from "next/server";
import {
  AI_PROVIDER_PRESETS,
  getEffectiveAiConfig,
  maskSecret,
  saveAiConfig,
  type AiProviderId,
} from "@/lib/ai-coach";
import { buildManualBriefingPrompt } from "@/lib/ai-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = await getEffectiveAiConfig();
    return NextResponse.json({
      ok: true,
      config: {
        provider: cfg.provider,
        hasKey: Boolean(cfg.apiKey),
        keyPreview: maskSecret(cfg.apiKey),
        apiKeySource: cfg.apiKeySource,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
      },
      presets: Object.values(AI_PROVIDER_PRESETS),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur lecture config IA.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      provider?: AiProviderId;
      apiKey?: string | null;
      clearApiKey?: boolean;
      baseUrl?: string | null;
      model?: string | null;
    };

    if (!body.provider || !AI_PROVIDER_PRESETS[body.provider]) {
      return NextResponse.json(
        { ok: false, error: "Fournisseur IA invalide." },
        { status: 400 }
      );
    }

    const saved = await saveAiConfig({
      provider: body.provider,
      apiKey: body.apiKey,
      clearApiKey: body.clearApiKey,
      baseUrl: body.baseUrl,
      model: body.model,
    });

    return NextResponse.json({
      ok: true,
      config: {
        provider: saved.provider,
        hasKey: Boolean(saved.apiKey),
        keyPreview: maskSecret(saved.apiKey),
        apiKeySource: saved.apiKeySource,
        baseUrl: saved.baseUrl,
        model: saved.model,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur sauvegarde config IA.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/** Génère un briefing complet prêt à copier-coller dans ChatGPT / Claude / Gemini Web (0 clé API) */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { question?: string };
    const prompt = await buildManualBriefingPrompt(body.question ?? "");
    return NextResponse.json({ ok: true, prompt });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur génération briefing.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
