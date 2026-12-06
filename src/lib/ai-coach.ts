import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { aiSettings, type AiProviderId } from "@/db/schema";
import {
  AUTO_MODEL,
  discoverModels as discoverGeminiModels,
  generateWithFallback as generateGeminiFallback,
  resolveApiKey as resolveGeminiEnvKey,
  sanitizeSecrets,
  type ChatTurn,
} from "./gemini";

export type { AiProviderId, ChatTurn };

export interface ProviderPreset {
  id: AiProviderId;
  label: string;
  badge: string;
  description: string;
  requiresKey: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: Array<{ id: string; displayName: string }>;
  signupUrl?: string;
}

export const AI_PROVIDER_PRESETS: Record<AiProviderId, ProviderPreset> = {
  groq: {
    id: "groq",
    label: "Groq (Recommandé — Gratuit & Rapide)",
    badge: "Gratuit",
    description:
      "API ultra-rapide avec quota gratuit généreux (Llama 3.3 70B, Qwen 3). Compatible OpenAI.",
    requiresKey: true,
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: [
      { id: "llama-3.3-70b-versatile", displayName: "Llama 3.3 70B Versatile" },
      { id: "qwen/qwen3-32b", displayName: "Qwen 3 32B" },
      { id: "llama-3.1-8b-instant", displayName: "Llama 3.1 8B Instant" },
    ],
    signupUrl: "https://console.groq.com/keys",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (Modèles gratuits :free & payants)",
    badge: "Multi-modèles",
    description:
      "Un seul compte donnant accès aux modèles gratuits (:free) et aux meilleurs modèles du marché.",
    requiresKey: true,
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/free",
    suggestedModels: [
      { id: "openrouter/free", displayName: "Routeur automatique gratuit (:free)" },
      { id: "meta-llama/llama-3.3-70b-instruct:free", displayName: "Llama 3.3 70B (Gratuit)" },
      { id: "mistralai/mistral-small-3.1-24b-instruct:free", displayName: "Mistral Small 3.1 (Gratuit)" },
      { id: "qwen/qwen3-32b:free", displayName: "Qwen 3 32B (Gratuit)" },
    ],
    signupUrl: "https://openrouter.ai/keys",
  },
  mistral: {
    id: "mistral",
    label: "Mistral AI (Français — Offre gratuite)",
    badge: "FR",
    description: "Excellent en français, plan gratuit La Plateforme (Experiment).",
    requiresKey: true,
    defaultBaseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    suggestedModels: [
      { id: "mistral-small-latest", displayName: "Mistral Small Latest" },
      { id: "mistral-medium-latest", displayName: "Mistral Medium Latest" },
      { id: "mistral-large-latest", displayName: "Mistral Large Latest" },
    ],
    signupUrl: "https://console.mistral.ai/api-keys/",
  },
  ollama: {
    id: "ollama",
    label: "Ollama / LM Studio (100 % Local — Sans clé)",
    badge: "Local",
    description:
      "Exécute un LLM sur ton PC, Mac ou NAS sans clé API ni envoi cloud (ex. http://192.168.x.x:11434/v1).",
    requiresKey: false,
    defaultBaseUrl: "http://host.docker.internal:11434/v1",
    defaultModel: "llama3.2",
    suggestedModels: [
      { id: "llama3.2", displayName: "Llama 3.2" },
      { id: "qwen2.5:7b", displayName: "Qwen 2.5 7B" },
      { id: "mistral", displayName: "Mistral 7B" },
    ],
  },
  openai: {
    id: "openai",
    label: "OpenAI (GPT-4o / GPT-4.1)",
    badge: "API",
    description: "API officielle OpenAI.",
    requiresKey: true,
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    suggestedModels: [
      { id: "gpt-4o-mini", displayName: "GPT-4o Mini" },
      { id: "gpt-4.1-mini", displayName: "GPT-4.1 Mini" },
      { id: "gpt-4.1", displayName: "GPT-4.1" },
    ],
    signupUrl: "https://platform.openai.com/api-keys",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    badge: "API",
    description: "API officielle Claude (Haiku / Sonnet).",
    requiresKey: true,
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-3-5-haiku-latest",
    suggestedModels: [
      { id: "claude-3-5-haiku-latest", displayName: "Claude 3.5 Haiku" },
      { id: "claude-sonnet-4-20250514", displayName: "Claude Sonnet 4" },
    ],
    signupUrl: "https://console.anthropic.com/settings/keys",
  },
  custom: {
    id: "custom",
    label: "Endpoint compatible OpenAI personnalisé",
    badge: "Custom",
    description: "Tout fournisseur compatible /v1/chat/completions (DeepSeek, Together, vLLM...).",
    requiresKey: false,
    defaultBaseUrl: "",
    defaultModel: "",
    suggestedModels: [],
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini (Optionnel)",
    badge: "Legacy",
    description: "API Google Gemini directe (si une clé valide est configurée).",
    requiresKey: true,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: AUTO_MODEL,
    suggestedModels: [{ id: AUTO_MODEL, displayName: "Auto (bascule intelligente)" }],
  },
  manual: {
    id: "manual",
    label: "Mode Briefing sans clé API (Copier → ChatGPT / Claude / Gemini Web)",
    badge: "0 € / Sans clé",
    description:
      "Génère ton contexte sportif complet en 1 clic pour le coller dans l'app web de ton choix, puis colle la réponse ici pour enregistrer et importer les séances proposées.",
    requiresKey: false,
    defaultBaseUrl: "",
    defaultModel: "manual-briefing",
    suggestedModels: [{ id: "manual-briefing", displayName: "Briefing prêt à copier" }],
  },
};

export interface EffectiveAiConfig {
  provider: AiProviderId;
  apiKey: string | null;
  apiKeySource: "db" | "env" | "none";
  baseUrl: string;
  model: string;
}

const REQUEST_TIMEOUT_MS = 60_000;

function readEnvKeyForProvider(provider: AiProviderId): string | null {
  const map: Partial<Record<AiProviderId, string | undefined>> = {
    groq: process.env.GROQ_API_KEY,
    openrouter: process.env.OPENROUTER_API_KEY,
    mistral: process.env.MISTRAL_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    anthropic: process.env.ANTHROPIC_API_KEY,
    custom: process.env.AI_CUSTOM_API_KEY,
  };
  if (provider === "gemini") return resolveGeminiEnvKey();
  const raw = (map[provider] ?? "").trim().replace(/^["']|["']$/g, "");
  return raw.length >= 6 ? raw : null;
}

export function maskSecret(secret: string | null): string | null {
  if (!secret) return null;
  if (secret.length <= 8) return "••••••••";
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

export async function getEffectiveAiConfig(): Promise<EffectiveAiConfig> {
  ensureExtendedTables();
  const rows = await db.select().from(aiSettings).where(eq(aiSettings.id, 1)).limit(1);
  const row = rows[0];

  let provider: AiProviderId = (row?.provider as AiProviderId) ?? "manual";
  if (!AI_PROVIDER_PRESETS[provider]) {
    provider = "manual";
  }

  // Auto-détection intelligente si encore en "manual" sans config DB mais une clé alternative existe en env
  if (provider === "manual" && !row?.apiKey && !row?.baseUrl) {
    const autoEnvOrder: AiProviderId[] = ["groq", "openrouter", "mistral", "openai", "anthropic"];
    for (const candidate of autoEnvOrder) {
      if (readEnvKeyForProvider(candidate)) {
        provider = candidate;
        break;
      }
    }
    if (provider === "manual" && process.env.OLLAMA_BASE_URL) {
      provider = "ollama";
    }
  }

  const preset = AI_PROVIDER_PRESETS[provider];
  const dbKey = row?.apiKey?.trim() || null;
  const envKey = readEnvKeyForProvider(provider);
  const apiKey = dbKey ?? envKey ?? null;
  const apiKeySource: EffectiveAiConfig["apiKeySource"] = dbKey
    ? "db"
    : envKey
    ? "env"
    : "none";

  const baseUrl =
    (row?.baseUrl?.trim() ||
      (provider === "ollama" ? process.env.OLLAMA_BASE_URL?.trim() : "") ||
      preset.defaultBaseUrl)
      .replace(/\/+$/, "");

  const model = row?.model?.trim() || preset.defaultModel;

  return {
    provider,
    apiKey,
    apiKeySource,
    baseUrl,
    model,
  };
}

export async function saveAiConfig(input: {
  provider: AiProviderId;
  apiKey?: string | null;
  clearApiKey?: boolean;
  baseUrl?: string | null;
  model?: string | null;
}): Promise<EffectiveAiConfig> {
  ensureExtendedTables();
  const existing = await db.select().from(aiSettings).where(eq(aiSettings.id, 1)).limit(1);
  const prev = existing[0];

  const provider: AiProviderId = AI_PROVIDER_PRESETS[input.provider]
    ? input.provider
    : "manual";
  const preset = AI_PROVIDER_PRESETS[provider];

  let nextApiKey = prev?.apiKey ?? null;
  if (input.clearApiKey) {
    nextApiKey = null;
  } else if (typeof input.apiKey === "string" && input.apiKey.trim().length > 0) {
    nextApiKey = input.apiKey.trim();
  }

  // Si l'utilisateur change de provider sans fournir de nouvelle clé et sans garder la même base,
  // ne pas réutiliser accidentellement la clé d'un autre fournisseur (sauf si explicitement saisie)
  if (prev && prev.provider !== provider && !input.apiKey?.trim() && !input.clearApiKey) {
    nextApiKey = null;
  }

  const nextBaseUrl =
    typeof input.baseUrl === "string" && input.baseUrl.trim().length > 0
      ? input.baseUrl.trim().replace(/\/+$/, "")
      : preset.defaultBaseUrl || null;

  const nextModel =
    typeof input.model === "string" && input.model.trim().length > 0
      ? input.model.trim()
      : preset.defaultModel || null;

  await db
    .insert(aiSettings)
    .values({
      id: 1,
      provider,
      apiKey: nextApiKey,
      baseUrl: nextBaseUrl,
      model: nextModel,
      updatedAt: new Date().toISOString(),
    })
    .onConflictDoUpdate({
      target: aiSettings.id,
      set: {
        provider,
        apiKey: nextApiKey,
        baseUrl: nextBaseUrl,
        model: nextModel,
        updatedAt: new Date().toISOString(),
      },
    });

  return getEffectiveAiConfig();
}

export async function listModelsForCurrentProvider(): Promise<{
  provider: AiProviderId;
  models: Array<{ id: string; displayName: string }>;
  warning?: string;
}> {
  const cfg = await getEffectiveAiConfig();
  const preset = AI_PROVIDER_PRESETS[cfg.provider];

  if (cfg.provider === "manual") {
    return { provider: cfg.provider, models: preset.suggestedModels };
  }

  if (cfg.provider === "gemini") {
    if (!cfg.apiKey) {
      return {
        provider: cfg.provider,
        models: preset.suggestedModels,
        warning: "Aucune clé Gemini configurée.",
      };
    }
    const discovered = await discoverGeminiModels(cfg.apiKey, { textOnly: true });
    return {
      provider: cfg.provider,
      models: discovered.models.length > 0 ? discovered.models : preset.suggestedModels,
      warning: discovered.error,
    };
  }

  if (cfg.provider === "anthropic") {
    return { provider: cfg.provider, models: preset.suggestedModels };
  }

  // OpenAI-compatible & Ollama
  if (!cfg.baseUrl || (preset.requiresKey && !cfg.apiKey)) {
    return { provider: cfg.provider, models: preset.suggestedModels };
  }

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    if (cfg.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://plansport.local";
      headers["X-Title"] = "PlanSport";
    }

    const res = await fetch(`${cfg.baseUrl}/models`, {
      headers,
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        provider: cfg.provider,
        models: preset.suggestedModels,
        warning: `Liste dynamique indisponible (HTTP ${res.status}) : modèles recommandés affichés.`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{ id?: string; name?: string }>;
      models?: Array<{ name?: string; model?: string }>;
    };

    const rawList = (json.data ?? [])
      .map((m) => ({
        id: (m.id ?? "").trim(),
        displayName: (m.name ?? m.id ?? "").trim(),
      }))
      .filter((m) => Boolean(m.id));

    if (rawList.length === 0) {
      return { provider: cfg.provider, models: preset.suggestedModels };
    }

    // Pour OpenRouter, mettre en avant les modèles gratuits (:free) + suggestions
    let sorted = rawList;
    if (cfg.provider === "openrouter") {
      const freeOnly = rawList.filter((m) => m.id.endsWith(":free")).slice(0, 25);
      const merged = [...preset.suggestedModels];
      for (const m of freeOnly) {
        if (!merged.some((x) => x.id === m.id)) merged.push(m);
      }
      sorted = merged;
    } else if (cfg.provider === "groq") {
      sorted = rawList
        .filter((m) => !/whisper|tts|guard|prompt-guard/i.test(m.id))
        .slice(0, 30);
    } else {
      sorted = rawList.slice(0, 40);
    }

    return {
      provider: cfg.provider,
      models: sorted.length > 0 ? sorted : preset.suggestedModels,
    };
  } catch (err) {
    return {
      provider: cfg.provider,
      models: preset.suggestedModels,
      warning: `Impossible de lister les modèles (${err instanceof Error ? err.message : "réseau"}).`,
    };
  }
}

export type CoachReplyOutcome =
  | { ok: true; text: string; providerUsed: AiProviderId; modelUsed: string }
  | { ok: false; httpStatus: number; error: string };

export async function generateCoachReply(params: {
  systemInstruction: string;
  turns: ChatTurn[];
  overrideModel?: string | null;
}): Promise<CoachReplyOutcome> {
  const cfg = await getEffectiveAiConfig();
  const preset = AI_PROVIDER_PRESETS[cfg.provider];
  const model = (params.overrideModel?.trim() || cfg.model || preset.defaultModel).trim();

  if (cfg.provider === "manual") {
    return {
      ok: false,
      httpStatus: 400,
      error:
        "Le Coach IA est en mode « Briefing sans clé API ». Utilisez le bouton « Copier le briefing » ou configurez un fournisseur (Groq gratuit, Mistral, OpenRouter ou Ollama local).",
    };
  }

  if (cfg.provider === "gemini") {
    if (!cfg.apiKey) {
      return {
        ok: false,
        httpStatus: 400,
        error: "Clé API Gemini absente. Choisissez Groq (gratuit), Mistral, OpenRouter, Ollama ou le mode Briefing sans clé.",
      };
    }
    const res = await generateGeminiFallback({
      apiKey: cfg.apiKey,
      systemInstruction: params.systemInstruction,
      turns: params.turns,
      preferredModel: model,
    });
    if (res.ok) {
      return { ok: true, text: res.text, providerUsed: "gemini", modelUsed: res.modelUsed };
    }
    return { ok: false, httpStatus: res.httpStatus, error: res.error };
  }

  if (preset.requiresKey && !cfg.apiKey) {
    return {
      ok: false,
      httpStatus: 400,
      error: `Clé API manquante pour ${preset.label}. Ouvrez « Configurer IA » ci-dessus pour renseigner votre clé (ou basculez en mode Briefing sans clé).`,
    };
  }

  if (!cfg.baseUrl) {
    return {
      ok: false,
      httpStatus: 400,
      error: "URL de base de l'API non configurée.",
    };
  }

  // Anthropic Messages API
  if (cfg.provider === "anthropic") {
    try {
      const response = await fetch(`${cfg.baseUrl}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey ?? "",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: params.systemInstruction,
          messages: params.turns.map((t) => ({
            role: t.role === "model" ? "assistant" : "user",
            content: t.text,
          })),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const raw = await response.text();
      let data: {
        content?: Array<{ type?: string; text?: string }>;
        error?: { message?: string };
      } | null = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }

      if (!response.ok) {
        return {
          ok: false,
          httpStatus: response.status,
          error: sanitizeSecrets(
            data?.error?.message ?? `Erreur Anthropic HTTP ${response.status}`,
            cfg.apiKey ?? ""
          ),
        };
      }

      const text = (data?.content ?? [])
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text ?? "")
        .join("")
        .trim();

      if (!text) {
        return { ok: false, httpStatus: 502, error: "Réponse Anthropic vide." };
      }

      return { ok: true, text, providerUsed: "anthropic", modelUsed: model };
    } catch (err) {
      return {
        ok: false,
        httpStatus: 502,
        error: `Erreur réseau Anthropic : ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // Standard OpenAI-compatible Chat Completions (Groq, OpenRouter, Mistral, Ollama, OpenAI, Custom)
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }
    if (cfg.provider === "openrouter") {
      headers["HTTP-Referer"] = "https://plansport.local";
      headers["X-Title"] = "PlanSport";
    }

    const messages = [
      { role: "system", content: params.systemInstruction },
      ...params.turns.map((t) => ({
        role: t.role === "model" ? "assistant" : "user",
        content: t.text,
      })),
    ];

    const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.6,
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const raw = await response.text();
    let data: {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string } | string;
      message?: string;
    } | null = null;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }

    if (!response.ok) {
      const errDetail =
        typeof data?.error === "string"
          ? data.error
          : data?.error?.message ?? data?.message ?? raw.slice(0, 260);
      return {
        ok: false,
        httpStatus: response.status,
        error: sanitizeSecrets(
          `Erreur ${preset.label} (HTTP ${response.status}) : ${errDetail}`,
          cfg.apiKey ?? ""
        ),
      };
    }

    const text = (data?.choices?.[0]?.message?.content ?? "").trim();
    if (!text) {
      return {
        ok: false,
        httpStatus: 502,
        error: `Réponse vide retournée par ${preset.label} (${model}).`,
      };
    }

    return { ok: true, text, providerUsed: cfg.provider, modelUsed: model };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const hint =
      cfg.provider === "ollama"
        ? " Vérifiez qu'Ollama est lancé et accessible depuis Docker (ex. OLLAMA_HOST=0.0.0.0)."
        : "";
    return {
      ok: false,
      httpStatus: 502,
      error: sanitizeSecrets(`Erreur réseau (${preset.label}) : ${msg}.${hint}`, cfg.apiKey ?? ""),
    };
  }
}
