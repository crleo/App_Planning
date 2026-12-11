"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  Check,
  ClipboardCopy,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { createPlannedWorkoutAction } from "@/actions/workout-actions";
import { formatDistanceKm, formatDuration, toISODateLocal } from "@/lib/date-utils";
import type {
  SportType,
  StrengthBlockItem,
  SuggestedWorkoutPayload,
  WorkoutStep,
} from "@/lib/types";
import type { ExportScope, PromptPresetId } from "@/lib/ai-markdown-export";

const SCOPE_OPTIONS: Array<{ id: ExportScope; label: string; hint: string }> = [
  { id: "last_7d", label: "7 derniers jours", hint: "Semaine glissante" },
  { id: "prev_week", label: "Semaine dernière", hint: "Lun → Dim écoulé" },
  { id: "current_week", label: "Semaine affichée", hint: "Semaine du planning" },
  { id: "last_14d", label: "14 derniers jours", hint: "2 semaines" },
  { id: "last_28d", label: "28 derniers jours", hint: "Bloc 4 semaines" },
];

const PRESET_OPTIONS: Array<{ id: PromptPresetId; label: string; desc: string }> = [
  { id: "weekly_review", label: "Bilan hebdo complet", desc: "Volume, PMC, 3 zones, RPE & 3 conseils" },
  { id: "next_week_adjust", label: "Adapter la suite", desc: "Vérifier et ajuster la semaine à venir" },
  { id: "fatigue_recovery", label: "Audit fatigue / récup", desc: "Découplage, monotonie, sommeil, FC repos" },
  { id: "nutrition_reds", label: "Audit Nutrition & RED-S", desc: "DEJ nette, apports G/L/P & disponibilité énergétique" },
  { id: "zones_polarization", label: "Zones & polarisation", desc: "Équilibre <LT1 / LT1–LT2 / >LT2 sur 4 sem." },
  { id: "race_taper", label: "Affûtage & course", desc: "Protocole pré-course & allures VDOT" },
  { id: "custom", label: "Question libre", desc: "Uniquement ta question ci-dessous" },
];

const VALID_SPORTS: SportType[] = ["run", "bike", "swim", "strength", "mobility"];

function extractWorkoutBlocks(rawText: string): SuggestedWorkoutPayload[] {
  const results: SuggestedWorkoutPayload[] = [];
  const regex = /```plansport-workout\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawText)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as Partial<SuggestedWorkoutPayload>;
      if (parsed && typeof parsed.title === "string" && parsed.title.trim()) {
        const sport: SportType =
          parsed.sport && VALID_SPORTS.includes(parsed.sport) ? parsed.sport : "run";
        results.push({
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
      // ignorer bloc invalide
    }
  }
  return results;
}

interface ExportStats {
  startDate: string;
  endDate: string;
  periodLabel: string;
  completedCount: number;
  plannedCount: number;
  totalDurationSec: number;
  totalDistanceM: number;
  totalTss: number;
  charCount: number;
  approxTokens: number;
}

export function AiBriefingExportView({ mondayStr }: { mondayStr: string }) {
  const router = useRouter();
  const todayStr = toISODateLocal(new Date());

  const [scope, setScope] = useState<ExportScope>("last_7d");
  const [preset, setPreset] = useState<PromptPresetId>("weekly_review");
  const [customQuestion, setCustomQuestion] = useState("");

  const [includeProfileZones, setIncludeProfileZones] = useState(true);
  const [includePmcLoad, setIncludePmcLoad] = useState(true);
  const [includeZones4w, setIncludeZones4w] = useState(true);
  const [includeWorkoutStructures, setIncludeWorkoutStructures] = useState(true);
  const [includeWellness, setIncludeWellness] = useState(true);
  const [includeNutrition, setIncludeNutrition] = useState(true);
  const [includeUpcoming, setIncludeUpcoming] = useState(true);
  const [includeObjectives, setIncludeObjectives] = useState(true);
  const [includeJsonWorkoutInstruction, setIncludeJsonWorkoutInstruction] = useState(true);

  const [markdown, setMarkdown] = useState("");
  const [filename, setFilename] = useState(`plansport-semaine-${todayStr}.md`);
  const [stats, setStats] = useState<ExportStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // Import optionnel d'une séance proposée par l'IA externe
  const [pastedReply, setPastedReply] = useState("");
  const [importDate, setImportDate] = useState(todayStr);
  const [importedIdx, setImportedIdx] = useState<number[]>([]);
  const [importingIdx, setImportingIdx] = useState<number | null>(null);

  const generateReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/ai/export-markdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          referenceMonday: mondayStr,
          preset,
          customQuestion,
          includeProfileZones,
          includePmcLoad,
          includeZones4w,
          includeWorkoutStructures,
          includeWellness,
          includeNutrition,
          includeUpcoming,
          includeObjectives,
          includeJsonWorkoutInstruction,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        markdown?: string;
        filename?: string;
        stats?: ExportStats;
      };
      if (data.ok && typeof data.markdown === "string") {
        setMarkdown(data.markdown);
        if (data.filename) setFilename(data.filename);
        if (data.stats) setStats(data.stats);
      }
    } finally {
      setLoading(false);
    }
  }, [
    scope,
    mondayStr,
    preset,
    customQuestion,
    includeProfileZones,
    includePmcLoad,
    includeZones4w,
    includeWorkoutStructures,
    includeWellness,
    includeNutrition,
    includeUpcoming,
    includeObjectives,
    includeJsonWorkoutInstruction,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void generateReport();
    }, 180);
    return () => clearTimeout(timer);
  }, [generateReport]);

  const handleCopy = async () => {
    if (!markdown) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    if (!markdown) return;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const detectedWorkouts = extractWorkoutBlocks(pastedReply);

  const handleImportWorkout = async (w: SuggestedWorkoutPayload, idx: number) => {
    setImportingIdx(idx);
    try {
      await createPlannedWorkoutAction({
        title: w.title,
        sport: w.sport,
        date: w.date || importDate,
        description: w.description ?? null,
        manualDurationMin: w.estimatedDurationMin ?? null,
        manualTss: w.estimatedTss ?? null,
        structureJson: w.steps && w.steps.length > 0 ? w.steps : null,
        strengthJson: w.strength && w.strength.length > 0 ? w.strength : null,
      });
      setImportedIdx((prev) => [...prev, idx]);
      router.refresh();
    } finally {
      setImportingIdx(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* En-tête sobre style Nolio */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Export Markdown pour IA externe
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Générez un résumé complet (.md) de votre dernière semaine pour questionner ChatGPT,
                Claude, Gemini ou Mistral — sans aucune clé API.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={loading || !markdown}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:border-sky-500 hover:text-sky-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Copié !
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-4 w-4" />
                  Copier le Markdown
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={loading || !markdown}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-600 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Télécharger ({filename})
            </button>
          </div>
        </div>

        {/* KPIs de la période générée */}
        {stats && (
          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-5 dark:border-slate-800">
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950/70">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Séances</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                {stats.completedCount} faites / {stats.completedCount + stats.plannedCount}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950/70">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Volume</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                {formatDuration(stats.totalDurationSec)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950/70">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Distance</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                {formatDistanceKm(stats.totalDistanceM)}
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950/70">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Charge</div>
              <div className="mt-0.5 text-sm font-bold text-orange-600 dark:text-orange-400">
                {stats.totalTss} TSS
              </div>
            </div>
            <div className="col-span-2 rounded-lg bg-slate-50 px-3 py-2 sm:col-span-1 dark:bg-slate-950/70">
              <div className="text-[10px] uppercase tracking-wide text-slate-500">Taille</div>
              <div className="mt-0.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                ~{stats.approxTokens.toLocaleString("fr-FR")} tokens
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Colonne gauche : Paramètres du rapport */}
        <div className="space-y-4 lg:col-span-4">
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Configuration de l&apos;export
            </h3>

            {/* Période */}
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Période résumée
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {SCOPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScope(opt.id)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                      scope === opt.id
                        ? "border-sky-500 bg-sky-500 font-semibold text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-500/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className={`text-[10px] ${scope === opt.id ? "text-white/80" : "text-slate-400"}`}>
                      {opt.hint}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Type de question */}
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Angle d&apos;analyse intégré
              </label>
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as PromptPresetId)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {PRESET_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.desc}
                  </option>
                ))}
              </select>
            </div>

            {/* Question personnalisée */}
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Question personnalisée (optionnel)
              </label>
              <textarea
                rows={3}
                value={customQuestion}
                onChange={(e) => setCustomQuestion(e.target.value)}
                placeholder="Ex : J'ai senti les mollets tendus jeudi, dois-je remplacer le 1000m de mardi par du vélo Z1 ?"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            {/* Sections incluses */}
            <div>
              <span className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Sections incluses dans le .md
              </span>
              <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                {[
                  { label: "Profil, VDOT & 3 zones (LT1/LT2)", val: includeProfileZones, set: setIncludeProfileZones },
                  { label: "État de forme PMC & monotonie", val: includePmcLoad, set: setIncludePmcLoad },
                  { label: "Distribution 3 zones & historique 4 sem.", val: includeZones4w, set: setIncludeZones4w },
                  { label: "Détail des blocs & exercices muscu", val: includeWorkoutStructures, set: setIncludeWorkoutStructures },
                  { label: "Journal de récupération matinal", val: includeWellness, set: setIncludeWellness },
                  { label: "Suivi nutritionnel, DEJ & bilan RED-S", val: includeNutrition, set: setIncludeNutrition },
                  { label: "Séances planifiées à venir (14j)", val: includeUpcoming, set: setIncludeUpcoming },
                  { label: "Objectifs & plans de course", val: includeObjectives, set: setIncludeObjectives },
                  { label: "Instruction bloc JSON import séance", val: includeJsonWorkoutInstruction, set: setIncludeJsonWorkoutInstruction },
                ].map((item) => (
                  <label key={item.label} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={item.val}
                      onChange={(e) => item.set(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-sky-600"
                    />
                    <span className="text-[11px]">{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* Bonus : Importer une séance JSON proposée par l'IA externe */}
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Importer une séance de l&apos;IA
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Collez la réponse de votre IA externe si elle contient un bloc{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px] dark:bg-slate-800">
                ```plansport-workout
              </code>{" "}
              pour l&apos;ajouter au planning en 1 clic.
            </p>
            <textarea
              rows={3}
              value={pastedReply}
              onChange={(e) => {
                setPastedReply(e.target.value);
                setImportedIdx([]);
              }}
              placeholder="Collez la réponse ici..."
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            {detectedWorkouts.length > 0 && (
              <div className="space-y-2">
                {detectedWorkouts.map((w, idx) => {
                  const isDone = importedIdx.includes(idx);
                  return (
                    <div
                      key={`${w.title}-${idx}`}
                      className="rounded-lg border border-emerald-500/35 bg-emerald-500/8 p-2.5 text-xs dark:bg-emerald-500/15"
                    >
                      <div className="font-semibold text-slate-900 dark:text-white">
                        [{w.sport.toUpperCase()}] {w.title}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value={w.date || importDate}
                          onChange={(e) => setImportDate(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          disabled={isDone || importingIdx === idx}
                          onClick={() => void handleImportWorkout(w, idx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          {isDone ? "Ajoutée ✓" : "Ajouter au planning"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Colonne droite : Aperçu complet du fichier Markdown */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                {filename}
              </span>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500 dark:text-sky-400" />}
            </div>
            <button
              type="button"
              onClick={() => void generateReport()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              Actualiser
            </button>
          </div>
          <div className="flex-1 overflow-auto p-4">
            <pre className="max-h-[680px] overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {markdown || "Génération du rapport Markdown en cours..."}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
