"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Bot,
  Cpu,
  Gauge,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import type { AnalyticsSummary } from "@/lib/analytics";
import type { UserSettingsData } from "@/lib/types";

type ChatRole = "user" | "model";

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  createdAt: number;
  modelUsed?: string | null;
  endpointUsed?: string | null;
  isError?: boolean;
}

interface ModelOption {
  id: string;
  displayName: string;
}

interface GeminiChatViewProps {
  analytics: AnalyticsSummary;
  settings: UserSettingsData;
}

const AUTO_MODEL = "auto";
const STORAGE_MESSAGES_KEY = "plansport.coach.messages.v1";
const STORAGE_MODEL_KEY = "plansport.coach.model.v1";
const MAX_STORED_MESSAGES = 60;

const QUICK_PROMPTS = [
  {
    label: "Bilan global",
    icon: Sparkles,
    text: "Fais un bilan clair et chiffré de ma charge actuelle (3 axes, CTL/ATL/TSB, découplage aérobie) et donne 2-3 ajustements concrets.",
  },
  {
    label: "Fatigue & interférences",
    icon: AlertTriangle,
    text: "Fais un audit clair de ma récupération, de la monotonie de Foster, du découplage aérobie et des risques d'interférence entre endurance et musculation.",
  },
  {
    label: "Plan d'affûtage",
    icon: Gauge,
    text: "Propose un protocole d'affûtage sur 10–12 jours adapté à mon CTL, ATL et TSB actuels.",
  },
] as const;

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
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
      // Ligne séparatrice de tableau Markdown : ignorée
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
/* Vue Chat                                                            */
/* ------------------------------------------------------------------ */

export function GeminiChatView({ analytics, settings }: GeminiChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [models, setModels] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(AUTO_MODEL);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsWarning, setModelsWarning] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Restauration de la conversation et du modèle choisi (localStorage)
  useEffect(() => {
    try {
      const storedMessages = localStorage.getItem(STORAGE_MESSAGES_KEY);
      if (storedMessages) {
        const parsed = JSON.parse(storedMessages) as ChatMessage[];
        if (Array.isArray(parsed)) setMessages(parsed);
      }
      const storedModel = localStorage.getItem(STORAGE_MODEL_KEY);
      if (storedModel) setSelectedModel(storedModel);
    } catch {
      // stockage corrompu : on repart d'une conversation vide
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_MESSAGES_KEY,
        JSON.stringify(messages.slice(-MAX_STORED_MESSAGES))
      );
    } catch {
      // quota localStorage dépassé : non bloquant
    }
  }, [messages, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_MODEL_KEY, selectedModel);
  }, [selectedModel, hydrated]);

  const loadModels = useCallback(async (forceRefresh = false) => {
    setModelsLoading(true);
    try {
      const res = await fetch(`/api/ai/models${forceRefresh ? "?refresh=1" : ""}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { ok?: boolean; models?: ModelOption[]; error?: string };
      setModels(data.models ?? []);
      setModelsWarning(
        data.ok ? null : `Liste dynamique indisponible (${data.error ?? "erreur inconnue"}) : modèles par défaut affichés.`
      );
    } catch (err) {
      setModelsWarning(
        `Impossible de charger la liste des modèles : ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  // Défilement automatique vers le dernier message
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, isSending]);

  // Hauteur automatique de la zone de saisie
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const requestReply = async (history: ChatMessage[]) => {
    setIsSending(true);
    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModel,
          messages: history
            .filter((m) => !m.isError)
            .map((m) => ({ role: m.role, text: m.text })),
          analytics,
          settings,
        }),
      });

      const rawText = await res.text();
      let data: {
        ok?: boolean;
        analysis?: string;
        modelUsed?: string;
        endpointUsed?: string;
        error?: string;
      } = {};

      if (rawText.trim()) {
        try {
          data = JSON.parse(rawText) as typeof data;
        } catch {
          data = {
            ok: false,
            error: `Réponse serveur invalide (HTTP ${res.status}) : ${rawText.slice(0, 300)}`,
          };
        }
      }

      if (!res.ok || !data.ok || !data.analysis) {
        setMessages((prev) => [
          ...prev,
          {
            id: createId(),
            role: "model",
            text: data.error ?? `Impossible de joindre l'API Gemini (HTTP ${res.status}).`,
            createdAt: Date.now(),
            isError: true,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: createId(),
            role: "model",
            text: data.analysis ?? "",
            createdAt: Date.now(),
            modelUsed: data.modelUsed ?? null,
            endpointUsed: data.endpointUsed ?? null,
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createId(),
          role: "model",
          text: err instanceof Error ? err.message : "Erreur réseau lors de l'appel Gemini.",
          createdAt: Date.now(),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
      textareaRef.current?.focus();
    }
  };

  const sendMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    const userMessage: ChatMessage = {
      id: createId(),
      role: "user",
      text: trimmed,
      createdAt: Date.now(),
    };
    const history = [...messages.filter((m) => !m.isError), userMessage];

    setMessages((prev) => [...prev.filter((m) => !m.isError), userMessage]);
    setInput("");
    void requestReply(history);
  };

  const retryLast = () => {
    if (isSending) return;
    const history = messages.filter((m) => !m.isError);
    if (history.length === 0 || history[history.length - 1].role !== "user") return;
    setMessages(history);
    void requestReply(history);
  };

  const resetConversation = () => {
    if (isSending) return;
    if (messages.length > 0 && !window.confirm("Effacer toute la conversation avec le coach ?")) {
      return;
    }
    setMessages([]);
    setInput("");
  };

  const modelOptions: ModelOption[] = [...models];
  if (
    selectedModel !== AUTO_MODEL &&
    !modelOptions.some((m) => m.id === selectedModel)
  ) {
    modelOptions.unshift({ id: selectedModel, displayName: selectedModel });
  }

  const lastMessage = messages[messages.length - 1];

  return (
    <section className="flex h-[calc(100dvh_-_9.75rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:h-[calc(100dvh_-_3.25rem)] dark:border-slate-800 dark:bg-slate-900/90">
      {/* En-tête du chat */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 sm:px-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Coach IA Gemini</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Basé sur vos séances, votre forme (CTL/ATL/TSB) et vos seuils
            </p>
          </div>
        </div>

        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <label className="flex min-h-[38px] flex-1 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-2.5 sm:flex-initial dark:border-slate-700 dark:bg-slate-950">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="sr-only">Modèle Gemini</span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={isSending}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-xs font-medium text-slate-800 outline-none sm:w-56 dark:text-slate-100"
            >
              <option value={AUTO_MODEL}>Auto (bascule intelligente)</option>
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName !== m.id ? `${m.displayName} — ${m.id}` : m.id}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => void loadModels(true)}
            disabled={modelsLoading}
            title="Recharger la liste des modèles disponibles"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 transition hover:text-sky-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${modelsLoading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={resetConversation}
            disabled={isSending || messages.length === 0}
            title="Nouvelle conversation"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:border-rose-400/60 hover:text-rose-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Nouveau</span>
          </button>
        </div>

        {modelsWarning && (
          <p className="w-full text-[10px] text-amber-600 dark:text-amber-400">{modelsWarning}</p>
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
                Posez votre question au coach
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Vos données de charge des 90 derniers jours sont transmises automatiquement à chaque
                message.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_PROMPTS.map((prompt) => {
                const Icon = prompt.icon;
                return (
                  <button
                    key={prompt.label}
                    type="button"
                    onClick={() => sendMessage(prompt.text)}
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

              <div className={`max-w-[85%] sm:max-w-[75%] ${isUser ? "items-end" : "items-start"}`}>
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
                      <div className="mb-1 font-semibold">Erreur API Gemini</div>
                      <pre className="overflow-x-auto font-sans text-[11px] whitespace-pre-wrap break-words">
                        {message.text}
                      </pre>
                    </>
                  ) : (
                    <MarkdownLite text={message.text} />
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
                      • {message.modelUsed}
                      {message.endpointUsed ? ` (${message.endpointUsed})` : ""}
                    </span>
                  )}
                  {message.isError && message.id === lastMessage?.id && (
                    <button
                      type="button"
                      onClick={retryLast}
                      disabled={isSending}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-sky-600 hover:bg-sky-500/10 disabled:opacity-50 dark:text-sky-400"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Réessayer
                    </button>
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
              <span>
                Le coach réfléchit
                {selectedModel !== AUTO_MODEL ? ` (${selectedModel})` : ""}…
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Zone de saisie */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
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
              sendMessage(input);
            }
          }}
          rows={1}
          placeholder="Écrivez votre question (Entrée pour envoyer, Maj+Entrée pour un saut de ligne)…"
          className="max-h-40 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          aria-label="Envoyer"
          className="inline-flex min-h-[42px] min-w-[42px] touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white transition hover:bg-sky-400 disabled:opacity-40 dark:text-slate-950"
        >
          {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span className="hidden sm:inline">Envoyer</span>
        </button>
      </form>
    </section>
  );
}
