import { NextRequest, NextResponse } from "next/server";
import type { AnalyticsSummary } from "@/lib/analytics";
import type { UserSettingsData } from "@/lib/types";

export const runtime = "nodejs";

const SCIENTIFIC_SYSTEM_PROMPT = `Tu es un physiologiste du sport et data scientist senior spécialisé dans l'entraînement d'endurance et la préparation physique (cadre PlanSport).

Analyse les données réelles de l'athlète selon :
- Modèle de Banister & PMC (CTL tau=42j, ATL tau=7j, TSB = CTL_{t-1} - ATL_{t-1}) — heuristique empirique à croiser avec le terrain.
- Charge vectorielle 3D (métabolique/TRIMP/sRPE ; mécanique/km course/D+/tonnage ; neuromusculaire/haute intensité/séries lourdes).
- Découplage aérobie (EF 1re vs 2e moitié, repère < 5%).
- Monotonie de Foster (alerte si > 2.0) et limites statistiques de l'ACWR.
- Affûtage (Bosquet et al.) : réduction exponentielle du volume de 41–60% sur 8–14j en maintenant l'intensité.
- Effet d'interférence (Hickson) : antagonisme AMPK vs mTORC1 (espacer de 6–24h, privilégier le travail neural lourd/explosif).
- Angles morts : contrainte mécanique/tendineuse non captée par le TSS, déclin de durabilité après accumulation de kJ, et fiabilité des capteurs.

Réponds en français, de façon claire, structurée et chiffrée (300 à 450 mots max).`;

const DEFAULT_CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-3.1-pro-preview",
  "gemini-2.5-flash",
] as const;

const TRANSIENT_RETRY_DELAYS_MS = [500, 1200] as const;
const REQUEST_TIMEOUT_MS = 30_000;

const PLACEHOLDER_KEY_PATTERNS = [
  "aizasyvotrecleapigeminiici",
  "your_api_key",
  "your-api-key",
  "votre_cle",
  "votrecle",
  "placeholder",
  "changeme",
  "replace_me",
];

type EndpointKind = "interactions" | "generateContent";

interface AttemptFailure {
  model: string;
  endpoint: EndpointKind;
  status: number;
  message: string;
}

interface EndpointCallResult {
  ok: boolean;
  text?: string;
  status: number;
  message: string;
}

interface GeminiErrorEnvelope {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
  errors?: Array<{
    code?: number;
    message?: string;
  }>;
  message?: string;
}

interface InteractionsResponse extends GeminiErrorEnvelope {
  output_text?: string;
  outputs?: Array<{
    type?: string;
    text?: string;
  }>;
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
    }>;
    error?: {
      code?: number;
      message?: string;
    };
  }>;
}

interface GenerateContentResponse extends GeminiErrorEnvelope {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
}

interface ModelsListResponse extends GeminiErrorEnvelope {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeSecrets(text: string, apiKey: string): string {
  if (!apiKey) return text;
  return text.split(apiKey).join("***");
}

function resolveApiKey(): string | null {
  const raw = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "")
    .trim()
    .replace(/^["']|["']$/g, "");

  if (!raw || raw.length < 10) {
    return null;
  }

  const lower = raw.toLowerCase();
  if (PLACEHOLDER_KEY_PATTERNS.some((pattern) => lower.includes(pattern))) {
    return null;
  }

  return raw;
}

function normalizeModelName(raw: string): string {
  return raw.trim().replace(/^["']|["']$/g, "").replace(/^models\//i, "");
}

function buildCandidateModels(): string[] {
  const seen = new Set<string>();
  const models: string[] = [];

  const envModel = process.env.GEMINI_MODEL ? normalizeModelName(process.env.GEMINI_MODEL) : "";
  if (
    envModel &&
    !envModel.includes("process.env") &&
    !envModel.toLowerCase().includes("placeholder") &&
    /^[a-z0-9._-]+$/i.test(envModel)
  ) {
    seen.add(envModel);
    models.push(envModel);
  }

  for (const candidate of DEFAULT_CANDIDATE_MODELS) {
    if (!seen.has(candidate)) {
      seen.add(candidate);
      models.push(candidate);
    }
  }

  return models;
}

function isTemporarySaturation(status: number, message: string): boolean {
  const lower = message.toLowerCase();
  // Un quota à 0 sur le Free Tier (limit: 0) ne se résout pas en quelques millisecondes
  if (lower.includes("limit: 0")) {
    return false;
  }
  if (status === 429 || status === 503) {
    return true;
  }
  return (
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("resource_exhausted") ||
    lower.includes("temporarily unavailable") ||
    lower.includes("rate limit")
  );
}

function isInvalidApiKeyError(status: number, message: string): boolean {
  const lower = message.toLowerCase();
  return (
    (status === 400 || status === 401 || status === 403) &&
    (lower.includes("api key not valid") ||
      lower.includes("api_key_invalid") ||
      lower.includes("invalid api key") ||
      lower.includes("api key expired"))
  );
}

function parseJsonSafe<T>(rawText: string): T | null {
  if (!rawText.trim()) return null;
  try {
    return JSON.parse(rawText) as T;
  } catch {
    return null;
  }
}

function extractErrorMessage(
  data: GeminiErrorEnvelope | null,
  rawText: string,
  status: number
): string {
  if (data?.error?.message) {
    return data.error.status
      ? `${data.error.status}: ${data.error.message}`
      : data.error.message;
  }
  if (data?.errors && data.errors.length > 0) {
    const joined = data.errors
      .map((e) => e.message)
      .filter(Boolean)
      .join(" | ");
    if (joined) return joined;
  }
  if (data?.message) {
    return data.message;
  }
  const snippet = rawText.trim().replace(/\s+/g, " ").slice(0, 240);
  return snippet || `Erreur HTTP ${status} sans détail`;
}

function extractInteractionsText(data: InteractionsResponse | null): string {
  if (!data) return "";

  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (Array.isArray(data.steps)) {
    const modelOutputText = data.steps
      .filter((step) => step.type === "model_output")
      .flatMap((step) => step.content ?? [])
      .filter((item) => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text ?? "")
      .join("")
      .trim();

    if (modelOutputText) {
      return modelOutputText;
    }
  }

  if (Array.isArray(data.outputs)) {
    const outputsText = data.outputs
      .filter((item) => item.type !== "thought" && typeof item.text === "string")
      .map((item) => item.text ?? "")
      .join("")
      .trim();

    if (outputsText) {
      return outputsText;
    }
  }

  return "";
}

function extractGenerateContentText(data: GenerateContentResponse | null): string {
  if (!data?.candidates?.length) return "";
  const parts = data.candidates[0]?.content?.parts ?? [];
  return parts
    .filter((part) => !part.thought && typeof part.text === "string")
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}

async function callInteractionsEndpoint(
  apiKey: string,
  model: string,
  userPromptText: string
): Promise<EndpointCallResult> {
  const url = "https://generativelanguage.googleapis.com/v1beta/interactions";
  const payload = {
    model,
    input: userPromptText,
    system_instruction: SCIENTIFIC_SYSTEM_PROMPT,
    generation_config: {
      max_output_tokens: 1200,
    },
  };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const rawText = await response.text();
    const data = parseJsonSafe<InteractionsResponse>(rawText);

    if (response.ok) {
      const text = extractInteractionsText(data);
      if (text) {
        return { ok: true, text, status: response.status, message: "OK" };
      }
      const stepErr = data?.steps?.find((s) => s.error?.message)?.error?.message;
      const fallbackMsg =
        stepErr ??
        extractErrorMessage(data, rawText, response.status) ??
        "Réponse Interactions vide";
      return {
        ok: false,
        status: response.status,
        message: `Réponse vide (${fallbackMsg})`,
      };
    }

    return {
      ok: false,
      status: response.status,
      message: extractErrorMessage(data, rawText, response.status),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 502, message: `Erreur réseau/timeout: ${msg}` };
  }
}

async function callGenerateContentEndpoint(
  apiKey: string,
  model: string,
  userPromptText: string
): Promise<EndpointCallResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
  const payload = {
    systemInstruction: {
      parts: [{ text: SCIENTIFIC_SYSTEM_PROMPT }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPromptText }],
      },
    ],
    generationConfig: {
      maxOutputTokens: 1200,
    },
  };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const rawText = await response.text();
    const data = parseJsonSafe<GenerateContentResponse>(rawText);

    if (response.ok) {
      const text = extractGenerateContentText(data);
      if (text) {
        return { ok: true, text, status: response.status, message: "OK" };
      }
      const reason =
        data?.promptFeedback?.blockReason ??
        data?.candidates?.[0]?.finishReason ??
        "aucun texte retourné";
      return {
        ok: false,
        status: response.status,
        message: `Réponse generateContent vide (${reason})`,
      };
    }

    return {
      ok: false,
      status: response.status,
      message: extractErrorMessage(data, rawText, response.status),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 502, message: `Erreur réseau/timeout: ${msg}` };
  }
}

async function callWithTransientRetries(
  fn: () => Promise<EndpointCallResult>
): Promise<EndpointCallResult> {
  let result = await fn();
  if (result.ok) {
    return result;
  }

  for (const delayMs of TRANSIENT_RETRY_DELAYS_MS) {
    if (!isTemporarySaturation(result.status, result.message)) {
      break;
    }
    await sleep(delayMs);
    result = await fn();
    if (result.ok) {
      return result;
    }
  }

  return result;
}

function rankDiscoveredModel(modelName: string): number {
  const lower = modelName.toLowerCase();
  // Écarter les modèles spécialisés (vidéo/omni, image, audio, embedding, etc.) souvent à limit: 0 en Free Tier
  const nonTextKeywords = [
    "omni",
    "embedding",
    "imagen",
    "veo",
    "tts",
    "audio",
    "image",
    "robotics",
    "computer-use",
    "deep-research",
    "live",
    "aqa",
  ];
  if (nonTextKeywords.some((kw) => lower.includes(kw))) {
    return 100;
  }
  if (/^gemini-\d+(\.\d+)?-flash$/.test(lower)) {
    return 1;
  }
  if (lower === "gemini-flash-latest" || /^gemini-\d+(\.\d+)?-flash-lite$/.test(lower)) {
    return 2;
  }
  if (lower.includes("gemini") && lower.includes("flash")) {
    return 3;
  }
  if (lower.includes("gemini") && lower.includes("pro")) {
    return 4;
  }
  if (lower.includes("gemini")) {
    return 5;
  }
  return 50;
}

async function discoverGenerateContentModels(
  apiKey: string
): Promise<{ models: string[]; error?: string; status?: number }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
    apiKey
  )}`;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const rawText = await response.text();
    const data = parseJsonSafe<ModelsListResponse>(rawText);

    if (!response.ok) {
      return {
        models: [],
        status: response.status,
        error: extractErrorMessage(data, rawText, response.status),
      };
    }

    const eligible = (data?.models ?? [])
      .filter((m) => {
        const methods = m.supportedGenerationMethods ?? [];
        const name = (m.name ?? "").toLowerCase();
        return (
          methods.includes("generateContent") &&
          (name.includes("gemini") || name.includes("flash") || name.includes("pro"))
        );
      })
      .map((m) => normalizeModelName(m.name ?? ""))
      .filter(Boolean);

    const unique = Array.from(new Set(eligible)).sort((a, b) => {
      const rankDiff = rankDiscoveredModel(a) - rankDiscoveredModel(b);
      if (rankDiff !== 0) return rankDiff;
      // Préférer les versions les plus récentes à rang égal
      return b.localeCompare(a, undefined, { numeric: true });
    });

    return { models: unique, status: response.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { models: [], status: 502, error: `Erreur réseau lors du listing des modèles: ${msg}` };
  }
}

export async function POST(req: NextRequest) {
  const apiKey = resolveApiKey();

  if (!apiKey) {
    const errorMessage =
      "Clé API Gemini manquante ou invalide (placeholder détecté). Définissez GEMINI_API_KEY (ou GOOGLE_API_KEY) dans .env.local puis redémarrez le serveur Next.js.";
    console.error(`[PlanSport][Gemini] ${errorMessage}`);
    return NextResponse.json({ ok: false, error: errorMessage }, { status: 400 });
  }

  try {
    const body = (await req.json()) as {
      promptType?: string;
      customQuestion?: string;
      analytics: AnalyticsSummary;
      settings: UserSettingsData;
    };

    const userQuestion =
      body.customQuestion && body.customQuestion.trim().length > 0
        ? body.customQuestion.trim()
        : body.promptType === "interference"
        ? "Fais un audit clair de la récupération, de la monotonie de Foster, du découplage aérobie et des risques d'interférence entre endurance et musculation."
        : body.promptType === "tapering"
        ? "Propose un protocole d'affûtage sur 10–12 jours adapté à mon CTL, ATL et TSB actuels."
        : "Fais un bilan clair et chiffré de ma charge actuelle (3 axes, CTL/ATL/TSB, découplage aérobie) et donne 2-3 ajustements concrets.";

    const payloadContext = {
      profilPhysiologique: body.settings,
      etatActuelPMC: body.analytics.latestPmc,
      chargeVectorielle3D_7j: body.analytics.vector3d,
      monotonieFoster_7j: body.analytics.monotony,
      decouplagesAerobiesRecents: body.analytics.decouplingHistory.slice(0, 5),
      alertesInterference14j: body.analytics.interferenceAlerts,
      historiqueSeances90j: body.analytics.completedCount90d,
    };

    const userPromptText = `Données de l'athlète :\n${JSON.stringify(
      payloadContext,
      null,
      2
    )}\n\nQuestion : ${userQuestion}`;

    const candidateModels = buildCandidateModels();
    const attempts: AttemptFailure[] = [];
    const testedModelSet = new Set<string>();
    let fatalAuthFailure = false;

    // 1. Parcours des modèles candidats : Interactions API puis GenerateContent
    for (const model of candidateModels) {
      testedModelSet.add(model);

      // 1a. Interactions API (/v1beta/interactions)
      const interactionsResult = await callWithTransientRetries(() =>
        callInteractionsEndpoint(apiKey, model, userPromptText)
      );

      if (interactionsResult.ok && interactionsResult.text) {
        return NextResponse.json({
          ok: true,
          modelUsed: model,
          endpointUsed: "interactions",
          analysis: interactionsResult.text,
        });
      }

      const cleanInteractionsMsg = sanitizeSecrets(interactionsResult.message, apiKey);
      attempts.push({
        model,
        endpoint: "interactions",
        status: interactionsResult.status,
        message: cleanInteractionsMsg,
      });

      if (isInvalidApiKeyError(interactionsResult.status, cleanInteractionsMsg)) {
        fatalAuthFailure = true;
        break;
      }

      // 1b. GenerateContent (/v1beta/models/{model}:generateContent)
      const generateResult = await callWithTransientRetries(() =>
        callGenerateContentEndpoint(apiKey, model, userPromptText)
      );

      if (generateResult.ok && generateResult.text) {
        return NextResponse.json({
          ok: true,
          modelUsed: model,
          endpointUsed: "generateContent",
          analysis: generateResult.text,
        });
      }

      const cleanGenerateMsg = sanitizeSecrets(generateResult.message, apiKey);
      attempts.push({
        model,
        endpoint: "generateContent",
        status: generateResult.status,
        message: cleanGenerateMsg,
      });

      if (isInvalidApiKeyError(generateResult.status, cleanGenerateMsg)) {
        fatalAuthFailure = true;
        break;
      }
    }

    // 2. Découverte dynamique via GET /v1beta/models si tous les candidats ont échoué
    let discoveryDiagnostic: string | null = null;
    if (!fatalAuthFailure) {
      const discovery = await discoverGenerateContentModels(apiKey);
      if (discovery.error) {
        discoveryDiagnostic = `Découverte /v1beta/models échouée (HTTP ${
          discovery.status ?? 502
        }) : ${sanitizeSecrets(discovery.error, apiKey)}`;
      } else if (discovery.models.length === 0) {
        discoveryDiagnostic =
          "Découverte /v1beta/models : aucun modèle compatible generateContent retourné pour cette clé API.";
      } else {
        const standardDiscovered = discovery.models.filter((m) => rankDiscoveredModel(m) < 100);
        const pool = standardDiscovered.length > 0 ? standardDiscovered : discovery.models;
        const remainingDiscovered = pool.filter((m) => !testedModelSet.has(m));
        const fallbackTargets = (
          remainingDiscovered.length > 0 ? remainingDiscovered : pool
        ).slice(0, 6);

        discoveryDiagnostic = `Découverte /v1beta/models : ${discovery.models.length} modèle(s) trouvé(s), prioritaires : ${pool
          .slice(0, 6)
          .join(", ")}`;

        for (const discoveredModel of fallbackTargets) {
          testedModelSet.add(discoveredModel);
          const discoveredResult = await callWithTransientRetries(() =>
            callGenerateContentEndpoint(apiKey, discoveredModel, userPromptText)
          );

          if (discoveredResult.ok && discoveredResult.text) {
            return NextResponse.json({
              ok: true,
              modelUsed: discoveredModel,
              endpointUsed: "generateContent (découverte auto)",
              analysis: discoveredResult.text,
            });
          }

          attempts.push({
            model: discoveredModel,
            endpoint: "generateContent",
            status: discoveredResult.status,
            message: sanitizeSecrets(discoveredResult.message, apiKey),
          });
        }
      }
    }

    // 3. Diagnostic explicite complet & log serveur
    const lastAttempt = attempts[attempts.length - 1];
    const httpStatus =
      lastAttempt && lastAttempt.status >= 400 && lastAttempt.status < 600
        ? lastAttempt.status
        : 502;

    const testedModels = Array.from(testedModelSet);
    const attemptLines = attempts.map(
      (a) => `- ${a.model} [${a.endpoint}] → HTTP ${a.status} : ${a.message}`
    );

    const detailedErrorParts = [
      `Échec de l'appel Gemini (dernier statut HTTP ${httpStatus} : ${
        lastAttempt?.message ?? "erreur inconnue"
      }).`,
      `Modèles testés : ${testedModels.join(", ")}.`,
      ...(discoveryDiagnostic ? [discoveryDiagnostic] : []),
      "Détails par tentative :",
      ...attemptLines,
    ];
    const detailedError = sanitizeSecrets(detailedErrorParts.join("\n"), apiKey);

    console.error("[PlanSport][Gemini /api/ai/analyze] Échec complet de l'analyse IA :", {
      httpStatus,
      testedModels,
      discoveryDiagnostic,
      attempts,
    });

    return NextResponse.json(
      {
        ok: false,
        error: detailedError,
        testedModels,
        attempts,
      },
      { status: httpStatus }
    );
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : "Erreur interne lors de l'appel à Gemini.";
    const safeMessage = sanitizeSecrets(rawMessage, apiKey);
    console.error("[PlanSport][Gemini /api/ai/analyze] Exception non gérée :", err);
    return NextResponse.json({ ok: false, error: safeMessage }, { status: 500 });
  }
}
