import { NextRequest, NextResponse } from "next/server";
import type { AnalyticsSummary } from "@/lib/analytics";
import type { UserSettingsData } from "@/lib/types";
import {
  AUTO_MODEL,
  generateWithFallback,
  resolveApiKey,
  sanitizeSecrets,
  type ChatTurn,
} from "@/lib/gemini";

export const runtime = "nodejs";

const MAX_TURNS = 20;
const MAX_TURN_CHARS = 8000;

const COACH_SYSTEM_PROMPT = `Tu es le coach IA de PlanSport : physiologiste du sport et data scientist senior spécialisé dans l'entraînement d'endurance (course, vélo, natation) et la préparation physique.

Cadre d'analyse :
- Modèle de Banister & PMC (CTL tau=42j, ATL tau=7j, TSB = CTL_{t-1} - ATL_{t-1}) — heuristique empirique à croiser avec le terrain.
- Charge vectorielle 3D (métabolique/TRIMP/sRPE ; mécanique/km course/D+/tonnage ; neuromusculaire/haute intensité/séries lourdes).
- Découplage aérobie (EF 1re vs 2e moitié, repère < 5%).
- Monotonie de Foster (alerte si > 2.0) et limites statistiques de l'ACWR.
- Affûtage (Bosquet et al.) : réduction exponentielle du volume de 41–60% sur 8–14j en maintenant l'intensité.
- Effet d'interférence (Hickson) : antagonisme AMPK vs mTORC1 (espacer de 6–24h, privilégier le travail neural lourd/explosif).
- Angles morts : contrainte mécanique/tendineuse non captée par le TSS, durabilité après accumulation de kJ, fiabilité des capteurs.

Règles de réponse :
- Réponds toujours en français, de façon claire, structurée (Markdown léger : titres courts, listes, **gras**) et chiffrée à partir des données réelles ci-dessous.
- Adapte la longueur à la question : concis pour une question simple, 300 à 450 mots maximum pour un bilan complet.
- Si une donnée manque, dis-le explicitement plutôt que d'inventer.`;

interface AnalyzeRequestBody {
  model?: string;
  messages?: Array<{ role?: string; text?: string }>;
  promptType?: string;
  customQuestion?: string;
  analytics?: AnalyticsSummary;
  settings?: UserSettingsData;
}

function buildSystemInstruction(body: AnalyzeRequestBody): string {
  const analytics = body.analytics;
  const context = analytics
    ? {
        profilPhysiologique: body.settings ?? null,
        etatActuelPMC: analytics.latestPmc,
        chargeVectorielle3D_7j: analytics.vector3d,
        monotonieFoster_7j: analytics.monotony,
        decouplagesAerobiesRecents: analytics.decouplingHistory.slice(0, 5),
        alertesInterference14j: analytics.interferenceAlerts,
        historiqueSeances90j: analytics.completedCount90d,
      }
    : { profilPhysiologique: body.settings ?? null };

  return `${COACH_SYSTEM_PROMPT}\n\nDonnées actuelles de l'athlète (JSON) :\n${JSON.stringify(context, null, 2)}`;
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
    // Gemini attend une conversation qui commence par l'utilisateur
    while (turns.length > 0 && turns[0].role !== "user") {
      turns = turns.slice(1);
    }
    return turns;
  }

  // Compatibilité : ancien format question unique
  const question =
    body.customQuestion && body.customQuestion.trim().length > 0
      ? body.customQuestion.trim()
      : body.promptType === "interference"
      ? "Fais un audit clair de la récupération, de la monotonie de Foster, du découplage aérobie et des risques d'interférence entre endurance et musculation."
      : body.promptType === "tapering"
      ? "Propose un protocole d'affûtage sur 10–12 jours adapté à mon CTL, ATL et TSB actuels."
      : "Fais un bilan clair et chiffré de ma charge actuelle (3 axes, CTL/ATL/TSB, découplage aérobie) et donne 2-3 ajustements concrets.";

  return [{ role: "user", text: question }];
}

export async function POST(req: NextRequest) {
  const apiKey = resolveApiKey();

  if (!apiKey) {
    const error =
      "Clé API Gemini manquante ou invalide (placeholder détecté). Définissez GEMINI_API_KEY (ou GOOGLE_API_KEY) dans l'environnement du serveur (.env.local ou docker-compose) puis redémarrez.";
    console.error(`[PlanSport][Gemini] ${error}`);
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  try {
    const body = (await req.json()) as AnalyzeRequestBody;
    const turns = buildTurns(body);

    if (turns.length === 0 || turns[turns.length - 1].role !== "user") {
      return NextResponse.json(
        { ok: false, error: "La conversation doit se terminer par un message de l'utilisateur." },
        { status: 400 }
      );
    }

    const outcome = await generateWithFallback({
      apiKey,
      systemInstruction: buildSystemInstruction(body),
      turns,
      preferredModel: body.model ?? AUTO_MODEL,
    });

    if (outcome.ok) {
      return NextResponse.json({
        ok: true,
        modelUsed: outcome.modelUsed,
        endpointUsed: outcome.endpointUsed,
        analysis: outcome.text,
      });
    }

    return NextResponse.json(
      {
        ok: false,
        error: outcome.error,
        testedModels: outcome.testedModels,
        attempts: outcome.attempts,
      },
      { status: outcome.httpStatus }
    );
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : "Erreur interne lors de l'appel à Gemini.";
    console.error("[PlanSport][Gemini /api/ai/analyze] Exception non gérée :", err);
    return NextResponse.json(
      { ok: false, error: sanitizeSecrets(rawMessage, apiKey) },
      { status: 500 }
    );
  }
}
