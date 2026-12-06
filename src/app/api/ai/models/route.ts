import { NextResponse } from "next/server";
import { listModelsForCurrentProvider } from "@/lib/ai-coach";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await listModelsForCurrentProvider();
    return NextResponse.json({
      ok: !result.warning,
      provider: result.provider,
      models: result.models,
      error: result.warning,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur chargement modèles IA.";
    return NextResponse.json({ ok: false, models: [], error: message }, { status: 500 });
  }
}
