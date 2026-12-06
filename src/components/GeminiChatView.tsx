"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  CalendarPlus,
  Check,
  ClipboardCopy,
  Cpu,
  ExternalLink,
  Gauge,
  KeyRound,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import type { AnalyticsSummary } from "@/lib/analytics";
import type {
  SportType,
  StrengthBlockItem,
  SuggestedWorkoutPayload,
  UserSettingsData,
  WorkoutStep,
} from "@/lib/types";
import type { AiProviderId } from "@/db/schema";
import { createPlannedWorkoutAction } from "@/actions/workout-actions";
import { toISODateLocal } from "@/lib/date-utils";

type ChatRole = "user" | "model";

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: number;
  providerUsed?: string | null;
  modelUsed?: string | null;
  isError?: boolean;
}

interface ConversationSummary {
  id: number;
  title: string;
  updatedAt: string;
}

interface ModelOption {
  id: string;
  displayName: string;
}

interface ProviderPresetClient {
  id: AiProviderId;
  label: string;
  badge: string;
  description: string;
  requiresKey: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: ModelOption[];
  signupUrl?: string;
}

interface AiConfigClient {
  provider: AiProviderId;
  hasKey: boolean;
  keyPreview: string | null;
  apiKeySource: "db" | "env" | "none";
  baseUrl: string;
  model: string;
}

interface GeminiChatViewProps {
  analytics: AnalyticsSummary;
  settings: UserSettingsData;
}

const QUICK_PROMPTS = [
  {
    label: "Bilan complet",
    icon: Sparkles,
    text: "Fais un bilan chiffré de ma charge actuelle (PMC, 3 axes, zones TID 7j/28j, récupération et ressenti) et propose 2-3 ajustements concrets.",
  },
  {
    label: "Propose ma prochaine séance",
    icon: CalendarPlus,
    text: "En tenant compte de ma fatigue actuelle, de mes dernières séances et de mon planning à venir, propose-moi la meilleure séance pour demain avec un bloc structuré ajoutable au planning.",
  },
  {
    label: "Fatigue & interférences",
    icon: AlertTriangle,
    text: "Fais un audit de ma récupération (sommeil, FC repos, monotonie de Foster, découplage aérobie) et des risques d'interférence entre endurance et musculation.",
  },
  {
    label: "Plan d'affûtage",
    icon: Gauge,
    text: "Propose un protocole d'affûtage sur 10–12 jours adapté à mon CTL, ATL, TSB et à ma prochaine course.",
  },
] as const;

const VALID_SPORTS: SportType[] = ["run", "bike", "swim", "strength", "mobility"];

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/* ------------------------------------------------------------------ */
/* Extraction des blocs ```plansport-workout { ... } ```               */
/* ------------------------------------------------------------------ */

function extractWorkoutBlocks(rawText: string): {
  cleanText: string;
  workouts: SuggestedWorkoutPayload[];
} {
  const workouts: SuggestedWorkoutPayload[] = [];
  const regex = /```plansport-workout\s*([\s\S]*?)```/gi;
  const cleanText = rawText
    .replace(regex, (_full, jsonChunk: string) => {
      try {
        const parsed = JSON.parse(jsonChunk.trim()) as Partial<SuggestedWorkoutPayload>;
        if (parsed && typeof parsed.title === "string" && parsed.title.trim()) {
          const sport: SportType =
            parsed.sport && VALID_SPORTS.includes(parsed.sport) ? parsed.sport : "run";
          workouts.push({
            title: parsed.title.trim(),
            sport,
            date:
              typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
                ? parsed.date
                : undefined,
            description: typeof parsed.description === "string" ? parsed.description : null,
            estimatedDurationMin:
              typeof parsed.estimatedDurationMin === "number" ? parsed.estimatedDurationMin : null,
            estimatedTss: typeof parsed.estimatedTss === "number" ? parsed.estimatedTss : null,
            steps: Array.isArray(parsed.steps) ? (parsed.steps as WorkoutStep[]) : null,
            strength: Array.isArray(parsed.strength)
              ? (parsed.strength as StrengthBlockItem[])
              : null,
          });
        }
      } catch {
        // JSON mal formé : on ignore silencieusement
      }
      return "";
    })
    .trim();

  return { cleanText, workouts };
}

function SuggestedWorkoutCard({
  payload,
  defaultDate,
}: {
  payload: SuggestedWorkoutPayload;
  defaultDate: string;
}) {
  const router = useRouter();
  const [date, setDate] = useState(payload.date || defaultDate);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);

  const handleAdd = async () => {
    setAdding(true);
    try {
      await createPlannedWorkoutAction({
        title: payload.title,
        sport: payload.sport,
        date,
        description: payload.description ?? null,
        manualDurationMin: payload.estimatedDurationMin ?? null,
        manualTss: payload.estimatedTss ?? null,
        structureJson: payload.steps && payload.steps.length > 0 ? payload.steps : null,
        strengthJson: payload.strength && payload.strength.length > 0 ? payload.strength : null,
      });
      setAdded(true);
      router.refresh();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="mt-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
            {payload.sport}
          </span>
          <span className="font-bold text-slate-900 dark:text-white">{payload.title}</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          {payload.estimatedDurationMin ? <span>~{payload.estimatedDurationMin} min</span> : null}
          {payload.estimatedTss ? <span>• ~{payload.estimatedTss} TSS</span> : null}
        </div>
      </div>

      {payload.description && (
        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
          {payload.description}
        </p>
      )}

      {payload.steps && payload.steps.length > 0 && (
        <p className="mt-1 text-[10px] text-emerald-700 dark:text-emerald-300">
          {payload.steps.length} bloc(s) structuré(s) prêt(s) pour export Coros .FIT
        </p>
      )}
      {payload.strength && payload.strength.length > 0 && (
        <p className="mt-1 text-[10px] text-emerald-700 dark:text-emerald-300">
          {payload.strength.length} exercice(s) de renforcement / mobilité
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          disabled={added}
          className="rounded-lg border border-emerald-500/40 bg-white px-2 py-1 text-[11px] text-slate-900 dark:bg-slate-900 dark:text-white"
        />
        <button
          type="button"
          disabled={adding || added}
          onClick={() => void handleAdd()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-70"
        >
          {added ? (
            <>
              <Check className="h-3.5 w-3.5" />
              Ajoutée au planning !
            </>
          ) : adding ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Ajout...
            </>
          ) : (
            <>
              <CalendarPlus className="h-3.5 w-3.5" />
              Ajouter au planning
            </>
          )}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rendu Markdown léger et sûr (aucun HTML injecté)                    */
/* ------------------------------------------------------------------ */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px] dark:bg-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

interface ListBuffer {
  ordered: boolean;
  items: string[];
}

function MarkdownLite({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  const state: { list: ListBuffer | null } = { list: null };

  const flushList = () => {
    const list = state.list;
    if (!list) return;
    const key = `list-${blocks.length}`;
    const items = list.items.map((item, idx) => (
      <li key={`${key}-${idx}`}>{renderInline(item, `${key}-${idx}`)}</li>
    ));
    blocks.push(
      list.ordered ? (
        <ol key={key} className="ml-4 list-decimal space-y-1">
          {items}
        </ol>
      ) : (
        <ul key={key} className="ml-4 list-disc space-y-1">
          {items}
        </ul>
      )
    );
    state.list = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trimEnd();
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);

    if (heading) {
      flushList();
      blocks.push(
        <p key={`h-${idx}`} className="mt-1 text-[13px] font-bold text-slate-900 dark:text-white">
          {renderInline(heading[2], `h-${idx}`)}
        </p>
      );
    } else if (bullet) {
      if (!state.list || state.list.ordered) {
        flushList();
        state.list = { ordered: false, items: [] };
      }
      state.list.items.push(bullet[1]);
    } else if (ordered) {
      if (!state.list || !state.list.ordered) {
        flushList();
        state.list = { ordered: true, items: [] };
      }
      state.list.items.push(ordered[1]);
    } else if (/^\s*\|?\s*:?-{3,}/.test(line) && line.includes("-")) {
      // séparateur tableau ignoré
    } else if (line.trim().startsWith("|")) {
      flushList();
      const cells = line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => c.trim());
      blocks.push(
        <div
          key={`t-${idx}`}
          className="grid gap-2 border-b border-slate-200/70 py-1 text-[11px] dark:border-slate-800"
          style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}
        >
          {cells.map((cell, cIdx) => (
            <span key={cIdx}>{renderInline(cell, `t-${idx}-${cIdx}`)}</span>
          ))}
        </div>
      );
    } else if (!line.trim()) {
      flushList();
    } else {
      flushList();
      blocks.push(<p key={`p-${idx}`}>{renderInline(line, `p-${idx}`)}</p>);
    }
  });

  flushList();
  return <div className="space-y-2">{blocks}</div>;
}

/* ------------------------------------------------------------------ */
/* Vue Coach IA Multi-Fournisseurs + Persistance SQLite                */
/* ------------------------------------------------------------------ */

export function GeminiChatView({ analytics: _analytics, settings: _settings }: GeminiChatViewProps) {
  const todayStr = toISODateLocal(new Date());

  // Configuration IA
  const [config, setConfig] = useState<AiConfigClient | null>(null);
  const [presets, setPresets] = useState<ProviderPresetClient[]>([]);
  const [showConfig, setShowConfig] = useState(false);
  const [cfgProvider, setCfgProvider] = useState<AiProviderId>("groq");
  const [cfgApiKey, setCfgApiKey] = useState("");
  const [cfgBaseUrl, setCfgBaseUrl] = useState("");
  const [cfgModel, setCfgModel] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedMsg, setConfigSavedMsg] = useState<string | null>(null);

  // Modèles & Conversations SQLite
  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [modelsLoading, setModelsLoading] = useState(false);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);

  // Mode Briefing sans clé API
  const [copyingBriefing, setCopyingBriefing] = useState(false);
  const [briefingCopied, setBriefingCopied] = useState(false);
  const [showManualImport, setShowManualImport] = useState(false);
  const [manualReplyPaste, setManualReplyPaste] = useState("");
  const [savingManualReply, setSavingManualReply] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const loadModels = useCallback(async () => {
    setModelsLoading(true);
    try {
      const res = await fetch("/api/ai/models", { cache: "no-store" });
      const data = (await res.json()) as { models?: ModelOption[] };
      setModels(data.models ?? []);
    } catch {
      // ignore
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/config", { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        config?: AiConfigClient;
        presets?: ProviderPresetClient[];
      };
      if (data.ok && data.config) {
        setConfig(data.config);
        setCfgProvider(data.config.provider);
        setCfgBaseUrl(data.config.baseUrl);
        setCfgModel(data.config.model);
        setSelectedModel(data.config.model);
      }
      if (data.presets) setPresets(data.presets);
    } catch {
      // ignore
    }
  }, []);

  const loadConversations = useCallback(async (selectLatest = false) => {
    try {
      const res = await fetch("/api/ai/conversations", { cache: "no-store" });
      const data = (await res.json()) as { ok?: boolean; conversations?: ConversationSummary[] };
      if (data.ok && Array.isArray(data.conversations)) {
        setConversations(data.conversations);
        if (selectLatest && data.conversations.length > 0) {
          const latestId = data.conversations[0].id;
          setActiveConvId(latestId);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const loadConversationMessages = useCallback(async (convId: number) => {
    try {
      const res = await fetch(`/api/ai/conversations/${convId}`, { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        messages?: Array<{
          id: number;
          role: ChatRole;
          text: string;
          providerUsed?: string | null;
          modelUsed?: string | null;
          createdAt: string;
        }>;
      };
      if (data.ok && Array.isArray(data.messages)) {
        setMessages(
          data.messages.map((m) => ({
            id: String(m.id),
            role: m.role,
            text: m.text,
            providerUsed: m.providerUsed,
            modelUsed: m.modelUsed,
            createdAt: Date.parse(m.createdAt) || Date.now(),
          }))
        );
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadConfig().then(() => loadModels());
    void loadConversations(true);
  }, [loadConfig, loadModels, loadConversations]);

  useEffect(() => {
    if (activeConvId !== null) {
      void loadConversationMessages(activeConvId);
    } else {
      setMessages([]);
    }
  }, [activeConvId, loadConversationMessages]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, isSending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const activePreset = presets.find((p) => p.id === cfgProvider);
  const isManualMode = (config?.provider ?? "manual") === "manual";

  const handleSelectProvider = (nextProvider: AiProviderId) => {
    setCfgProvider(nextProvider);
    const p = presets.find((x) => x.id === nextProvider);
    if (p) {
      setCfgBaseUrl(p.defaultBaseUrl);
      setCfgModel(p.defaultModel);
      setCfgApiKey("");
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigSavedMsg(null);
    try {
      const res = await fetch("/api/ai/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: cfgProvider,
          apiKey: cfgApiKey.trim() || undefined,
          baseUrl: cfgBaseUrl.trim() || undefined,
          model: cfgModel.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; config?: AiConfigClient; error?: string };
      if (data.ok && data.config) {
        setConfig(data.config);
        setSelectedModel(data.config.model);
        setCfgApiKey("");
        setConfigSavedMsg("Configuration enregistrée.");
        await loadModels();
        setTimeout(() => {
          setConfigSavedMsg(null);
          setShowConfig(false);
        }, 700);
      } else {
        setConfigSavedMsg(data.error ?? "Erreur d'enregistrement.");
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCopyBriefing = async (questionText?: string) => {
    setCopyingBriefing(true);
    setBriefingCopied(false);
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: questionText ?? input }),
      });
      const data = (await res.json()) as { ok?: boolean; prompt?: string };
      if (data.ok && data.prompt) {
        await navigator.clipboard.writeText(data.prompt);
        setBriefingCopied(true);
        setTimeout(() => setBriefingCopied(false), 3000);
      }
    } finally {
      setCopyingBriefing(false);
    }
  };

  const handleSaveManualReply = async () => {
    const pasted = manualReplyPaste.trim();
    if (!pasted) return;
    setSavingManualReply(true);
    try {
      let convId = activeConvId;
      if (!convId) {
        const resNew = await fetch("/api/ai/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: input.trim().slice(0, 50) || "Briefing externe importé",
          }),
        });
        const created = (await resNew.json()) as { conversation?: ConversationSummary };
        convId = created.conversation?.id ?? null;
      }
      if (!convId) return;

      await fetch(`/api/ai/conversations/${convId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userText: input.trim() || "Briefing envoyé au coach externe",
          modelText: pasted,
        }),
      });

      setManualReplyPaste("");
      setInput("");
      setShowManualImport(false);
      await loadConversations(false);
      setActiveConvId(convId);
      await loadConversationMessages(convId);
    } finally {
      setSavingManualReply(false);
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    if (isManualMode) {
      setInput(trimmed);
      await handleCopyBriefing(trimmed);
      setShowManualImport(true);
      return;
    }

    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      text: trimmed,
      createdAt: Date.now(),
    };
    const history = [...messages.filter((m) => !m.isError), userMessage];

    setMessages(history);
    setInput("");
    setIsSending(true);

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: activeConvId,
          model: selectedModel || undefined,
          messages: history.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        conversationId?: number;
        analysis?: string;
        providerUsed?: string;
        modelUsed?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.analysis) {
        setMessages((prev) => [
          ...prev,
          {
            id: createId(),
            role: "model",
            text: data.error ?? `Erreur serveur (HTTP ${res.status}).`,
            createdAt: Date.now(),
            isError: true,
          },
        ]);
      } else {
        if (data.conversationId && data.conversationId !== activeConvId) {
          setActiveConvId(data.conversationId);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: createId(),
            role: "model",
            text: data.analysis ?? "",
            createdAt: Date.now(),
            providerUsed: data.providerUsed ?? null,
            modelUsed: data.modelUsed ?? null,
          },
        ]);
        void loadConversations(false);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createId(),
          role: "model",
          text: err instanceof Error ? err.message : "Erreur réseau lors de l'appel IA.",
          createdAt: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleDeleteConversation = async () => {
    if (!activeConvId) return;
    if (!window.confirm("Supprimer cette conversation ?")) return;
    await fetch(`/api/ai/conversations/${activeConvId}`, { method: "DELETE" });
    const remaining = conversations.filter((c) => c.id !== activeConvId);
    setConversations(remaining);
    setActiveConvId(remaining[0]?.id ?? null);
  };

  const currentProviderMeta = presets.find((p) => p.id === config?.provider);

  return (
    <section className="flex h-[calc(100dvh_-_9.75rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] min-h-[460px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:h-[calc(100dvh_-_3.25rem)] dark:border-slate-800 dark:bg-slate-900/90">
      {/* En-tête du Coach IA */}
      <div className="space-y-2 border-b border-slate-200 px-3 py-2.5 sm:px-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Coach IA</h2>
                <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                  {currentProviderMeta?.badge ?? "Multi-IA"} •{" "}
                  {config?.provider === "manual"
                    ? "Sans clé"
                    : config?.provider?.toUpperCase() ?? "INIT"}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Contexte complet (PMC, TID, 15 séances, RPE, récupération) • Synchronisé PC/iPhone
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Sélecteur de conversation SQLite */}
            <select
              value={activeConvId ?? ""}
              onChange={(e) => setActiveConvId(e.target.value ? Number(e.target.value) : null)}
              className="max-w-[165px] rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              aria-label="Conversations"
            >
              <option value="">+ Nouvelle discussion</option>
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
              title="Nouvelle discussion"
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
            </button>

            {activeConvId !== null && (
              <button
                type="button"
                onClick={() => void handleDeleteConversation()}
                title="Supprimer cette discussion"
                className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-500 hover:border-rose-400 hover:text-rose-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowConfig((p) => !p)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition ${
                showConfig
                  ? "border-sky-500 bg-sky-500 text-white"
                  : "border-slate-300 bg-slate-50 text-slate-700 hover:border-sky-500/50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Configurer IA</span>
            </button>
          </div>
        </div>

        {/* Barre secondaire : modèle rapide ou actions Mode Sans Clé */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!isManualMode ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950">
                <Cpu className="h-3.5 w-3.5 text-slate-500" />
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="max-w-[230px] bg-transparent text-xs font-medium text-slate-800 outline-none dark:text-slate-100"
                >
                  {selectedModel && !models.some((m) => m.id === selectedModel) && (
                    <option value={selectedModel}>{selectedModel}</option>
                  )}
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName !== m.id ? `${m.displayName} (${m.id})` : m.id}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => void loadModels()}
                disabled={modelsLoading}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-sky-600 dark:border-slate-700 dark:text-slate-300"
                title="Actualiser les modèles"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${modelsLoading ? "animate-spin" : ""}`} />
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-amber-700 dark:text-amber-300">
              Mode sans clé API actif : copiez votre briefing vers ChatGPT / Claude / Gemini Web, ou
              cliquez <strong>Configurer IA</strong> pour activer Groq (gratuit), Mistral, OpenRouter
              ou Ollama local.
            </span>
          )}

          <button
            type="button"
            disabled={copyingBriefing}
            onClick={() => void handleCopyBriefing()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
          >
            {briefingCopied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Briefing copié !
              </>
            ) : (
              <>
                <ClipboardCopy className="h-3.5 w-3.5" />
                Copier le briefing complet
              </>
            )}
          </button>
        </div>

        {/* Panneau de configuration multi-fournisseurs (sans redémarrer Docker) */}
        {showConfig && (
          <form
            onSubmit={(e) => void handleSaveConfig(e)}
            className="space-y-3 rounded-xl border border-sky-500/40 bg-slate-50 p-3.5 text-xs dark:bg-slate-950/90"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">
                Choisir le moteur IA (enregistré localement dans SQLite)
              </span>
              {activePreset?.signupUrl && (
                <a
                  href={activePreset.signupUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Obtenir une clé {cfgProvider.toUpperCase()}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                  Fournisseur IA
                </label>
                <select
                  value={cfgProvider}
                  onChange={(e) => handleSelectProvider(e.target.value as AiProviderId)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                {activePreset && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {activePreset.description}
                  </p>
                )}
              </div>

              {cfgProvider !== "manual" && (
                <>
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <KeyRound className="h-3 w-3" />
                      Clé API {activePreset?.requiresKey ? "*" : "(optionnelle)"}
                    </label>
                    <input
                      type="password"
                      value={cfgApiKey}
                      onChange={(e) => setCfgApiKey(e.target.value)}
                      placeholder={
                        config?.provider === cfgProvider && config?.hasKey
                          ? `Déjà configurée (${config.keyPreview ?? "masquée"}) — laisser vide pour conserver`
                          : "Coller votre clé API ici..."
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                      Modèle par défaut
                    </label>
                    <input
                      type="text"
                      value={cfgModel}
                      onChange={(e) => setCfgModel(e.target.value)}
                      placeholder={activePreset?.defaultModel || "ex. llama-3.3-70b-versatile"}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  {(cfgProvider === "ollama" || cfgProvider === "custom") && (
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                        URL du serveur compatible OpenAI
                      </label>
                      <input
                        type="text"
                        value={cfgBaseUrl}
                        onChange={(e) => setCfgBaseUrl(e.target.value)}
                        placeholder="http://192.168.1.20:11434/v1"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                {configSavedMsg ?? ""}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfig(false)}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="rounded-xl bg-sky-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
                >
                  {savingConfig ? "Enregistrement..." : "Activer ce moteur"}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Zone d'import d'une réponse externe (Mode Sans Clé) */}
        {showManualImport && (
          <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                Coller la réponse de ChatGPT / Claude / Gemini Web (détecte les séances à ajouter)
              </span>
              <button
                type="button"
                onClick={() => setShowManualImport(false)}
                className="text-[11px] text-slate-500 hover:text-slate-800"
              >
                Fermer
              </button>
            </div>
            <textarea
              rows={3}
              value={manualReplyPaste}
              onChange={(e) => setManualReplyPaste(e.target.value)}
              placeholder="Collez ici la réponse de votre IA externe..."
              className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingManualReply || !manualReplyPaste.trim()}
                onClick={() => void handleSaveManualReply()}
                className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {savingManualReply ? "Import..." : "Enregistrer dans la conversation"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Fil de discussion */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-4 sm:px-4">
        {messages.length === 0 && !isSending && (
          <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Posez votre question au Coach IA
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Inclut automatiquement : PMC, zones TID, 15 dernières séances (RPE &amp; notes),
                semaine à venir, journal de récupération, alertes matériel et objectifs de course.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_PROMPTS.map((prompt) => {
                const Icon = prompt.icon;
                return (
                  <button
                    key={prompt.label}
                    type="button"
                    onClick={() => void sendMessage(prompt.text)}
                    className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-sky-300"
                  >
                    <Icon className="h-3.5 w-3.5 text-sky-500" />
                    {prompt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === "user";
          const parsed = !isUser && !message.isError ? extractWorkoutBlocks(message.text) : null;

          return (
            <div
              key={message.id}
              className={`flex items-end gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}
            >
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  isUser
                    ? "bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
                    : message.isError
                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    : "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                }`}
              >
                {isUser ? (
                  <User className="h-3.5 w-3.5" />
                ) : message.isError ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <Bot className="h-3.5 w-3.5" />
                )}
              </div>

              <div className="max-w-[88%] sm:max-w-[78%]">
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed sm:text-[13px] ${
                    isUser
                      ? "rounded-br-md bg-sky-500 whitespace-pre-wrap text-white dark:text-slate-950"
                      : message.isError
                      ? "rounded-bl-md border border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200"
                      : "rounded-bl-md border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-200"
                  }`}
                >
                  {isUser ? (
                    message.text
                  ) : message.isError ? (
                    <>
                      <div className="mb-1 font-semibold">Erreur Coach IA</div>
                      <p className="whitespace-pre-wrap text-[11px]">{message.text}</p>
                    </>
                  ) : (
                    <>
                      {parsed?.cleanText && <MarkdownLite text={parsed.cleanText} />}
                      {parsed?.workouts.map((w, wIdx) => (
                        <SuggestedWorkoutCard
                          key={`${message.id}-w-${wIdx}`}
                          payload={w}
                          defaultDate={todayStr}
                        />
                      ))}
                    </>
                  )}
                </div>

                <div
                  className={`mt-1 flex flex-wrap items-center gap-2 px-1 text-[10px] text-slate-400 ${
                    isUser ? "justify-end" : "justify-start"
                  }`}
                >
                  <span>{formatTime(message.createdAt)}</span>
                  {message.modelUsed && (
                    <span>
                      • {message.providerUsed ? `${message.providerUsed} / ` : ""}
                      {message.modelUsed}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isSending && (
          <div className="flex items-end gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Bot className="h-3.5 w-3.5" />
            </div>
            <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
              <span>Le coach analyse vos données…</span>
            </div>
          </div>
        )}
      </div>

      {/* Zone de saisie */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex items-end gap-2 border-t border-slate-200 px-3 py-2.5 sm:px-4 dark:border-slate-800"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void sendMessage(input);
            }
          }}
          rows={1}
          placeholder={
            isManualMode
              ? "Écrivez votre question puis cliquez Copier pour la coller dans ChatGPT / Claude..."
              : "Écrivez votre question (Entrée pour envoyer, Maj+Entrée saut de ligne)…"
          }
          className="max-h-36 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />
        {isManualMode && (
          <button
            type="button"
            onClick={() => setShowManualImport((p) => !p)}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            Importer réponse
          </button>
        )}
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          aria-label={isManualMode ? "Copier le briefing" : "Envoyer"}
          className="inline-flex min-h-[42px] min-w-[42px] touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white transition hover:bg-sky-400 disabled:opacity-40 dark:text-slate-950"
        >
          {isSending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isManualMode ? (
            <ClipboardCopy className="h-4 w-4" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">{isManualMode ? "Copier" : "Envoyer"}</span>
        </button>
      </form>
    </section>
  );
}
