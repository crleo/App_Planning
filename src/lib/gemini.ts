/**
 * Client Gemini partagé (serveur uniquement) : Interactions API + GenerateContent,
 * relances sur saturation, découverte dynamique des modèles et diagnostic détaillé.
 */

export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

export const DEFAULT_CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-3.1-pro-preview",
  "gemini-2.5-flash",
] as const;

export const AUTO_MODEL = "auto";

const TRANSIENT_RETRY_DELAYS_MS = [500, 1200] as const;
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_TOKENS = 4096;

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

const NON_TEXT_MODEL_KEYWORDS = [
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

export type ChatRole = "user" | "model";

export interface ChatTurn {
  role: ChatRole;
  text: string;
}

export type EndpointKind = "interactions" | "generateContent";

export interface AttemptFailure {
  model: string;
  endpoint: EndpointKind;
  status: number;
  message: string;
}

export interface DiscoveredModel {
  id: string;
  displayName: string;
}

export type GenerationOutcome =
  | { ok: true; text: string; modelUsed: string; endpointUsed: string }
  | {
      ok: false;
      httpStatus: number;
      error: string;
      testedModels: string[];
      attempts: AttemptFailure[];
    };

interface EndpointCallResult {
  ok: boolean;
  text?: string;
  status: number;
  message: string;
}

interface GeminiErrorEnvelope {
  error?: { code?: number; message?: string; status?: string };
  errors?: Array<{ code?: number; message?: string }>;
  message?: string;
}

interface InteractionsResponse extends GeminiErrorEnvelope {
  output_text?: string;
  outputs?: Array<{ type?: string; text?: string }>;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
    error?: { code?: number; message?: string };
  }>;
}

interface GenerateContentResponse extends GeminiErrorEnvelope {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

interface ModelsListResponse extends GeminiErrorEnvelope {
  models?: Array<{
    name?: string;
    displayName?: string;
    supportedGenerationMethods?: string[];
  }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizeSecrets(text: string, apiKey: string): string {
  if (!apiKey) return text;
  return text.split(apiKey).join("***");
}

export function resolveApiKey(): string | null {
  const raw = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "")
    .trim()
    .replace(/^["']|["']$/g, "");

  if (!raw || raw.length < 10) return null;

  const lower = raw.toLowerCase();
  if (PLACEHOLDER_KEY_PATTERNS.some((pattern) => lower.includes(pattern))) return null;

  return raw;
}

export function normalizeModelName(raw: string): string {
  return raw.trim().replace(/^["']|["']$/g, "").replace(/^models\//i, "");
}

export function isValidModelId(model: string): boolean {
  return /^[a-z0-9._-]+$/i.test(model) && !model.includes("process.env");
}

export function buildCandidateModels(): string[] {
  const seen = new Set<string>();
  const models: string[] = [];

  const envModel = process.env.GEMINI_MODEL ? normalizeModelName(process.env.GEMINI_MODEL) : "";
  if (envModel && isValidModelId(envModel) && !envModel.toLowerCase().includes("placeholder")) {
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
  if (lower.includes("limit: 0")) return false;
  if (status === 429 || status === 503) return true;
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
    return data.error.status ? `${data.error.status}: ${data.error.message}` : data.error.message;
  }
  if (data?.errors && data.errors.length > 0) {
    const joined = data.errors
      .map((e) => e.message)
      .filter(Boolean)
      .join(" | ");
    if (joined) return joined;
  }
  if (data?.message) return data.message;
  const snippet = rawText.trim().replace(/\s+/g, " ").slice(0, 240);
  return snippet || `Erreur HTTP ${status} sans détail`;
}

function extractInteractionsText(data: InteractionsResponse | null): string {
  if (!data) return "";

  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (Array.isArray(data.steps)) {
    // Uniquement la DERNIÈRE sortie du modèle (évite de répéter l'historique)
    const modelSteps = data.steps.filter((step) => step.type === "model_output");
    const lastStep = modelSteps[modelSteps.length - 1];
    const text = (lastStep?.content ?? [])
      .filter((item) => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text ?? "")
      .join("")
      .trim();
    if (text) return text;
  }

  if (Array.isArray(data.outputs)) {
    const text = data.outputs
      .filter((item) => item.type !== "thought" && typeof item.text === "string")
      .map((item) => item.text ?? "")
      .join("")
      .trim();
    if (text) return text;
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

/** Construit l'entrée texte de l'Interactions API (conversation sans état côté serveur). */
function buildInteractionsInput(turns: ChatTurn[]): string {
  if (turns.length === 1) return turns[0].text;

  const history = turns.slice(0, -1);
  const last = turns[turns.length - 1];
  const transcript = history
    .map((t) => `${t.role === "user" ? "[Athlète]" : "[Coach]"} ${t.text}`)
    .join("\n\n");

  return `Historique de la conversation :\n${transcript}\n\nNouveau message de l'athlète :\n${last.text}`;
}

async function callInteractionsEndpoint(
  apiKey: string,
  model: string,
  systemInstruction: string,
  turns: ChatTurn[]
): Promise<EndpointCallResult> {
  try {
    const response = await fetch(`${GEMINI_API_BASE}/interactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model,
        input: buildInteractionsInput(turns),
        system_instruction: systemInstruction,
        generation_config: { max_output_tokens: MAX_OUTPUT_TOKENS },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const rawText = await response.text();
    const data = parseJsonSafe<InteractionsResponse>(rawText);

    if (response.ok) {
      const text = extractInteractionsText(data);
      if (text) return { ok: true, text, status: response.status, message: "OK" };
      const stepErr = data?.steps?.find((s) => s.error?.message)?.error?.message;
      return {
        ok: false,
        status: response.status,
        message: `Réponse vide (${stepErr ?? extractErrorMessage(data, rawText, response.status)})`,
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
  systemInstruction: string,
  turns: ChatTurn[]
): Promise<EndpointCallResult> {
  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
          generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    );

    const rawText = await response.text();
    const data = parseJsonSafe<GenerateContentResponse>(rawText);

    if (response.ok) {
      const text = extractGenerateContentText(data);
      if (text) return { ok: true, text, status: response.status, message: "OK" };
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
  if (result.ok) return result;

  for (const delayMs of TRANSIENT_RETRY_DELAYS_MS) {
    if (!isTemporarySaturation(result.status, result.message)) break;
    await sleep(delayMs);
    result = await fn();
    if (result.ok) return result;
  }

  return result;
}

export function rankModel(modelName: string): number {
  const lower = modelName.toLowerCase();
  if (NON_TEXT_MODEL_KEYWORDS.some((kw) => lower.includes(kw))) return 100;
  if (/^gemini-\d+(\.\d+)?-flash$/.test(lower)) return 1;
  if (lower === "gemini-flash-latest" || /^gemini-\d+(\.\d+)?-flash-lite$/.test(lower)) return 2;
  if (lower.includes("gemini") && lower.includes("flash")) return 3;
  if (lower.includes("gemini") && lower.includes("pro")) return 4;
  if (lower.includes("gemini")) return 5;
  return 50;
}

let modelsCache: { at: number; models: DiscoveredModel[] } | null = null;
const MODELS_CACHE_TTL_MS = 10 * 60 * 1000;

/** Liste les modèles compatibles generateContent accessibles avec la clé (cache 10 min). */
export async function discoverModels(
  apiKey: string,
  options: { textOnly?: boolean; forceRefresh?: boolean } = {}
): Promise<{ models: DiscoveredModel[]; error?: string; status?: number }> {
  const { textOnly = false, forceRefresh = false } = options;

  const applyFilter = (list: DiscoveredModel[]) =>
    textOnly ? list.filter((m) => rankModel(m.id) < 100) : list;

  if (!forceRefresh && modelsCache && Date.now() - modelsCache.at < MODELS_CACHE_TTL_MS) {
    return { models: applyFilter(modelsCache.models), status: 200 };
  }

  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models?pageSize=200&key=${encodeURIComponent(apiKey)}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    );

    const rawText = await response.text();
    const data = parseJsonSafe<ModelsListResponse>(rawText);

    if (!response.ok) {
      return {
        models: [],
        status: response.status,
        error: sanitizeSecrets(extractErrorMessage(data, rawText, response.status), apiKey),
      };
    }

    const seen = new Set<string>();
    const models: DiscoveredModel[] = [];
    for (const m of data?.models ?? []) {
      const methods = m.supportedGenerationMethods ?? [];
      const id = normalizeModelName(m.name ?? "");
      const lower = id.toLowerCase();
      if (
        !id ||
        seen.has(id) ||
        !methods.includes("generateContent") ||
        !(lower.includes("gemini") || lower.includes("flash") || lower.includes("pro"))
      ) {
        continue;
      }
      seen.add(id);
      models.push({ id, displayName: m.displayName?.trim() || id });
    }

    models.sort((a, b) => {
      const rankDiff = rankModel(a.id) - rankModel(b.id);
      if (rankDiff !== 0) return rankDiff;
      return b.id.localeCompare(a.id, undefined, { numeric: true });
    });

    modelsCache = { at: Date.now(), models };
    return { models: applyFilter(models), status: response.status };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { models: [], status: 502, error: `Erreur réseau lors du listing des modèles: ${msg}` };
  }
}

/**
 * Génère une réponse :
 * - modèle explicite → uniquement ce modèle (Interactions puis GenerateContent) ;
 * - "auto" → candidats par défaut, puis découverte dynamique des modèles accessibles.
 */
export async function generateWithFallback(params: {
  apiKey: string;
  systemInstruction: string;
  turns: ChatTurn[];
  preferredModel?: string | null;
}): Promise<GenerationOutcome> {
  const { apiKey, systemInstruction, turns } = params;
  const preferred = params.preferredModel ? normalizeModelName(params.preferredModel) : "";
  const isExplicitModel = Boolean(preferred) && preferred !== AUTO_MODEL && isValidModelId(preferred);

  const attempts: AttemptFailure[] = [];
  const testedModelSet = new Set<string>();
  let fatalAuthFailure = false;

  const tryModel = async (
    model: string,
    endpoints: EndpointKind[]
  ): Promise<GenerationOutcome | null> => {
    testedModelSet.add(model);
    for (const endpoint of endpoints) {
      const result = await callWithTransientRetries(() =>
        endpoint === "interactions"
          ? callInteractionsEndpoint(apiKey, model, systemInstruction, turns)
          : callGenerateContentEndpoint(apiKey, model, systemInstruction, turns)
      );

      if (result.ok && result.text) {
        return { ok: true, text: result.text, modelUsed: model, endpointUsed: endpoint };
      }

      const message = sanitizeSecrets(result.message, apiKey);
      attempts.push({ model, endpoint, status: result.status, message });

      if (isInvalidApiKeyError(result.status, message)) {
        fatalAuthFailure = true;
        return null;
      }
    }
    return null;
  };

  const candidates = isExplicitModel ? [preferred] : buildCandidateModels();

  for (const model of candidates) {
    const outcome = await tryModel(model, ["interactions", "generateContent"]);
    if (outcome) return outcome;
    if (fatalAuthFailure) break;
  }

  let discoveryDiagnostic: string | null = null;

  if (!fatalAuthFailure && !isExplicitModel) {
    const discovery = await discoverModels(apiKey);
    if (discovery.error) {
      discoveryDiagnostic = `Découverte /v1beta/models échouée (HTTP ${discovery.status ?? 502}) : ${discovery.error}`;
    } else if (discovery.models.length === 0) {
      discoveryDiagnostic =
        "Découverte /v1beta/models : aucun modèle compatible generateContent retourné pour cette clé API.";
    } else {
      const ids = discovery.models.map((m) => m.id);
      const standard = ids.filter((id) => rankModel(id) < 100);
      const pool = standard.length > 0 ? standard : ids;
      const remaining = pool.filter((id) => !testedModelSet.has(id));
      const targets = (remaining.length > 0 ? remaining : pool).slice(0, 6);

      discoveryDiagnostic = `Découverte /v1beta/models : ${ids.length} modèle(s) trouvé(s), prioritaires : ${pool
        .slice(0, 6)
        .join(", ")}`;

      for (const model of targets) {
        const outcome = await tryModel(model, ["generateContent"]);
        if (outcome) {
          return outcome.ok
            ? { ...outcome, endpointUsed: "generateContent (découverte auto)" }
            : outcome;
        }
        if (fatalAuthFailure) break;
      }
    }
  }

  const lastAttempt = attempts[attempts.length - 1];
  const httpStatus =
    lastAttempt && lastAttempt.status >= 400 && lastAttempt.status < 600 ? lastAttempt.status : 502;
  const testedModels = Array.from(testedModelSet);

  const lines = [
    isExplicitModel
      ? `Le modèle « ${preferred} » a échoué (HTTP ${httpStatus} : ${lastAttempt?.message ?? "erreur inconnue"}). Essayez « Auto » ou un autre modèle.`
      : `Échec de l'appel Gemini (dernier statut HTTP ${httpStatus} : ${lastAttempt?.message ?? "erreur inconnue"}).`,
    `Modèles testés : ${testedModels.join(", ")}.`,
    ...(discoveryDiagnostic ? [discoveryDiagnostic] : []),
    "Détails par tentative :",
    ...attempts.map((a) => `- ${a.model} [${a.endpoint}] → HTTP ${a.status} : ${a.message}`),
  ];

  const error = sanitizeSecrets(lines.join("\n"), apiKey);

  console.error("[PlanSport][Gemini] Échec complet de la génération :", {
    httpStatus,
    preferredModel: preferred || AUTO_MODEL,
    testedModels,
    discoveryDiagnostic,
    attempts,
  });

  return { ok: false, httpStatus, error, testedModels, attempts };
}
