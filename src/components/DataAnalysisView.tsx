"use client";

import { useState, useEffect, useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from "recharts";
import {
  BrainCircuit,
  Sparkles,
  Activity,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Gauge,
  BookOpen,
  Send,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import type { AnalyticsSummary } from "@/lib/analytics";
import type { UserSettingsData } from "@/lib/types";
import { useIsDarkTheme } from "./ThemeToggle";

interface DataAnalysisViewProps {
  analytics: AnalyticsSummary;
  settings: UserSettingsData;
}

export function DataAnalysisView({ analytics, settings }: DataAnalysisViewProps) {
  const isDark = useIsDarkTheme();
  const [mounted, setMounted] = useState(false);

  // Simulateur d'affûtage
  const [taperDays, setTaperDays] = useState(12);
  const [volumeReductionPct, setVolumeReductionPct] = useState(50);

  // État Gemini AI
  const [customQuestion, setCustomQuestion] = useState("");
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [aiModelUsed, setAiModelUsed] = useState<string | null>(null);
  const [aiEndpointUsed, setAiEndpointUsed] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showReferenceSection, setShowReferenceSection] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const taperSimulation = useMemo(() => {
    let simCtl = analytics.latestPmc.ctl;
    let simAtl = analytics.latestPmc.atl;
    const baselineDailyTss = Math.max(20, analytics.latestPmc.ctl);
    const targetFloorFraction = 1 - volumeReductionPct / 100;

    const points: Array<{
      dayLabel: string;
      ctl: number;
      atl: number;
      tsb: number;
    }> = [];

    for (let d = 1; d <= taperDays; d++) {
      const decayFactor =
        targetFloorFraction +
        (1 - targetFloorFraction) * Math.exp((-2.5 * d) / Math.max(1, taperDays));
      const dailyTss = Math.round(baselineDailyTss * decayFactor);
      const tsb = Math.round((simCtl - simAtl) * 10) / 10;

      simCtl = simCtl + (dailyTss - simCtl) / 42;
      simAtl = simAtl + (dailyTss - simAtl) / 7;

      points.push({
        dayLabel: `J-${taperDays - d}`,
        ctl: Math.round(simCtl * 10) / 10,
        atl: Math.round(simAtl * 10) / 10,
        tsb,
      });
    }

    const raceDay = points[points.length - 1] ?? {
      dayLabel: "J-0",
      ctl: simCtl,
      atl: simAtl,
      tsb: Math.round((simCtl - simAtl) * 10) / 10,
    };

    return { raceDay };
  }, [analytics.latestPmc, taperDays, volumeReductionPct]);

  const runGeminiAnalysis = async (promptType: string, questionOverride?: string) => {
    setIsAnalyzing(true);
    setAiError(null);

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptType,
          customQuestion: questionOverride ?? "",
          analytics,
          settings,
        }),
      });

      const rawText = await res.text();
      let data: {
        ok?: boolean;
        modelUsed?: string;
        endpointUsed?: string;
        analysis?: string;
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

      if (!res.ok || !data.ok) {
        setAiError(
          data.error ?? `Impossible de joindre l'API Gemini (HTTP ${res.status}).`
        );
      } else {
        setAiResponse(data.analysis ?? null);
        setAiModelUsed(data.modelUsed ?? null);
        setAiEndpointUsed(data.endpointUsed ?? null);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Erreur réseau lors de l'appel Gemini.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const { latestPmc, vector3d, monotony, decouplingHistory, interferenceAlerts } = analytics;

  return (
    <div className="space-y-5">
      {/* 1. Coach Gemini */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Analyse IA avec Gemini
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Synthèse basée sur vos séances réelles, votre forme et la charge des 3 axes
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => void runGeminiAnalysis("global")}
            className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-400 disabled:opacity-50 dark:text-slate-950"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Bilan global
          </button>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => void runGeminiAnalysis("interference")}
            className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            Fatigue &amp; interférences
          </button>

          <button
            type="button"
            disabled={isAnalyzing}
            onClick={() => void runGeminiAnalysis("tapering")}
            className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <Gauge className="h-3.5 w-3.5 text-emerald-500" />
            Plan d&apos;affûtage
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (customQuestion.trim()) {
              void runGeminiAnalysis("custom", customQuestion);
            }
          }}
          className="mt-3 flex gap-2"
        >
          <input
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder="Posez une question sur votre charge ou votre récupération..."
            className="min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={isAnalyzing || !customQuestion.trim()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40 dark:bg-sky-500/20 dark:text-sky-300 dark:hover:bg-sky-500/30"
          >
            {isAnalyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Envoyer</span>
          </button>
        </form>

        {isAnalyzing && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-slate-700 dark:text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
            <span>Analyse en cours...</span>
          </div>
        )}

        {aiError && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-800 dark:text-rose-200">
            <div className="font-semibold">Erreur API Gemini :</div>
            <pre className="mt-1 overflow-x-auto font-sans whitespace-pre-wrap break-words">
              {aiError}
            </pre>
          </div>
        )}

        {aiResponse && !isAnalyzing && (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950/80 dark:text-slate-200">
            {aiModelUsed && (
              <div className="mb-2 text-[10px] text-slate-400">
                Modèle utilisé : {aiModelUsed}
                {aiEndpointUsed ? ` (${aiEndpointUsed})` : ""}
              </div>
            )}
            {aiResponse}
          </div>
        )}
      </section>

      {/* 2. Indicateurs clés : Forme, Fatigue, Fraîcheur, Régularité */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Condition (CTL)</p>
          <p className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {latestPmc.ctl}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">Moyenne pondérée 42j (EWMA)</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Fatigue (ATL)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {latestPmc.atl}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Moyenne 7j • Ratio aigu/chronique : {latestPmc.acwr}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Fraîcheur (TSB)</p>
          <p
            className={`mt-1 text-2xl font-bold ${
              latestPmc.tsb >= 5
                ? "text-emerald-600 dark:text-emerald-400"
                : latestPmc.tsb < -20
                ? "text-amber-600 dark:text-amber-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {latestPmc.tsb > 0 ? `+${latestPmc.tsb}` : latestPmc.tsb}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">CTL - ATL • Repère course : +10 à +20</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Monotonie (7j)
          </p>
          <p
            className={`mt-1 text-2xl font-bold ${
              monotony.status === "high_risk"
                ? "text-rose-600 dark:text-rose-400"
                : monotony.status === "moderate"
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {monotony.monotony}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Foster μ/σ (alerte &gt; 2.0) • Contrainte : {monotony.strain}
          </p>
        </div>
      </section>

      {/* 3. Graphique d'évolution (42 jours) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Évolution de la forme et de la fatigue (42 jours)
          </h3>
          <p className="text-[10px] text-slate-400">
            Modèle impulsion-réponse (Banister) : CTL (τ=42j), ATL (τ=7j), TSB et charge quotidienne
          </p>
        </div>

        <div className="h-64 w-full min-w-0">
          {mounted && (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={analytics.pmcSeries}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#1e293b" : "#e2e8f0"} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: isDark ? "#94a3b8" : "#475569", fontSize: 10 }}
                  minTickGap={22}
                />
                <YAxis tick={{ fill: isDark ? "#94a3b8" : "#475569", fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? "#0f172a" : "#ffffff",
                    borderColor: isDark ? "#334155" : "#cbd5e1",
                    color: isDark ? "#f8fafc" : "#0f172a",
                    borderRadius: "0.75rem",
                    fontSize: "11px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <ReferenceLine y={0} stroke={isDark ? "#475569" : "#94a3b8"} strokeDasharray="3 3" />
                <Bar
                  dataKey="tss"
                  name="Charge jour"
                  fill={isDark ? "#334155" : "#cbd5e1"}
                  radius={[2, 2, 0, 0]}
                />
                <Line
                  type="monotone"
                  dataKey="ctl"
                  name="Condition (CTL)"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="atl"
                  name="Fatigue (ATL)"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="tsb"
                  name="Fraîcheur (TSB)"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* 4. Les 3 axes de charge (avec descriptif clair pour chaque axe) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-4 flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-500" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Répartition de la charge sur 7 jours (3 axes)
            </h3>
            <p className="text-[10px] text-slate-400">
              Distinction entre effort cardiovasculaire, chocs/tissus et intensité musculaire
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {/* Axe 1 */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
                  1. Axe métabolique
                </span>
                <span className="text-[10px] text-slate-400">Cardio &amp; effort</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                Mesure la fatigue physiologique globale liée à la fréquence cardiaque, à la durée et
                à l&apos;effort ressenti.
              </p>
            </div>

            <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Charge cardiaque <span className="text-[10px] text-slate-400">(TRIMP)</span>
                </span>
                <strong className="text-slate-900 dark:text-white">{vector3d.weeklyTrimp}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Effort perçu <span className="text-[10px] text-slate-400">(sRPE)</span>
                </span>
                <strong className="text-slate-900 dark:text-white">{vector3d.weeklySrpe}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[10px] text-slate-400">Moy. hebdo 28j (TRIMP)</span>
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  {vector3d.avg28dWeeklyTrimp}
                </span>
              </div>
            </div>
          </div>

          {/* Axe 2 */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  2. Axe mécanique
                </span>
                <span className="text-[10px] text-slate-400">Chocs, muscles &amp; tendons</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                Reflète l&apos;usure physique des articulations, tendons et fibres musculaires due
                aux impacts de course, au dénivelé et aux charges.
              </p>
            </div>

            <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500">Distance course</span>
                <strong className="text-slate-900 dark:text-white">
                  {vector3d.weeklyRunKm} km{" "}
                  <span className="text-[10px] font-normal text-slate-400">
                    (28j: {vector3d.avg28dWeeklyRunKm})
                  </span>
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Dénivelé positif</span>
                <strong className="text-slate-900 dark:text-white">
                  {vector3d.weeklyElevationGainM} m
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tonnage musculation</span>
                <strong className="text-slate-900 dark:text-white">
                  {vector3d.weeklyStrengthTonnageKg} kg
                </strong>
              </div>
            </div>
          </div>

          {/* Axe 3 */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  3. Axe neuromusculaire
                </span>
                <span className="text-[10px] text-slate-400">Vitesse &amp; intensité</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                Cible les efforts soutenus à haute intensité et le recrutement nerveux rapide (allures
                vives, seuils, charges lourdes).
              </p>
            </div>

            <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Haute intensité <span className="text-[10px] text-slate-400">(&gt;CP/CS)</span>
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {vector3d.weeklyHighIntensityMin} min
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Séries lourdes <span className="text-[10px] text-slate-400">(&le;6 reps)</span>
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {vector3d.weeklyHeavyStrengthSets}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[10px] text-slate-400">Total TSS 7j</span>
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  {vector3d.weeklyTss}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Découplage aérobie & Interférences */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Découplage aérobie (stabilité d&apos;effort)
              </h3>
              <p className="text-[10px] text-slate-400">
                Dérive du ratio allure/puissance sur FC entre 1re et 2e moitié (&lt; 5% = bon)
              </p>
            </div>
          </div>

          {decouplingHistory.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-800">
              Aucune sortie d&apos;endurance (&ge; 30 min avec données FC + allure/puissance)
              disponible.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[10px] text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5 pr-2">Séance</th>
                    <th className="py-1.5 px-2">EF₁ → EF₂</th>
                    <th className="py-1.5 pl-2 text-right">Dérive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {decouplingHistory.slice(0, 5).map((item) => (
                    <tr key={item.workoutId}>
                      <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                        <div>{item.title}</div>
                        <div className="text-[10px] text-slate-400">
                          {item.date} • {item.durationMin} min
                        </div>
                      </td>
                      <td className="py-2 px-2 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.efFirstHalf} → {item.efSecondHalf}
                      </td>
                      <td className="py-2 pl-2 text-right font-bold">
                        <span
                          className={
                            item.decouplingPercent <= 5
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400"
                          }
                        >
                          {item.decouplingPercent > 0
                            ? `+${item.decouplingPercent}%`
                            : `${item.decouplingPercent}%`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Proximité endurance intense &amp; musculation
              </h3>
              <p className="text-[10px] text-slate-400">
                Effet d&apos;interférence (AMPK vs mTORC1) sur une fenêtre de ±7 jours
              </p>
            </div>
          </div>

          {interferenceAlerts.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <strong>Aucun conflit détecté.</strong> Vos séances intenses et de renforcement sont
                suffisamment espacées.
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {interferenceAlerts.map((alert, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200"
                >
                  <div className="font-semibold">
                    {alert.workoutA} ({alert.dateA}) ↔ {alert.workoutB} ({alert.dateB})
                  </div>
                  <p className="mt-1 text-[11px] opacity-90">{alert.recommendation}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 6. Simulateur d'affûtage */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-emerald-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Simulateur d&apos;affûtage (tapering)
              </h3>
              <p className="text-[10px] text-slate-400">
                Protocole Bosquet et al. : baisse exponentielle du volume (41–60% sur 8–14j) en
                gardant l&apos;intensité
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs">
            Jour J estimé :{" "}
            <strong className="text-emerald-700 dark:text-emerald-300">
              TSB{" "}
              {taperSimulation.raceDay.tsb > 0
                ? `+${taperSimulation.raceDay.tsb}`
                : taperSimulation.raceDay.tsb}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Durée</span>
              <strong>{taperDays} jours</strong>
            </label>
            <input
              type="range"
              min={7}
              max={16}
              value={taperDays}
              onChange={(e) => setTaperDays(Number(e.target.value))}
              className="w-full accent-sky-500"
            />
          </div>

          <div>
            <label className="mb-1 flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Réduction du volume</span>
              <strong>-{volumeReductionPct}%</strong>
            </label>
            <input
              type="range"
              min={30}
              max={65}
              value={volumeReductionPct}
              onChange={(e) => setVolumeReductionPct(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
        </div>
      </section>

      {/* 7. Référentiel & limites (replié par défaut pour garder une page lisible) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <button
          type="button"
          onClick={() => setShowReferenceSection((prev) => !prev)}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-sky-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Modèles par discipline &amp; limites méthodologiques
              </h3>
              <p className="text-[10px] text-slate-400">
                CP/W&apos;, CS/D&apos;, CSS/SWOLF, Force-Vitesse et points de vigilance
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">
            {showReferenceSection ? "Masquer" : "Voir"}
          </span>
        </button>

        {showReferenceSection && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-slate-200 text-[10px] text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-2">Discipline</th>
                    <th className="py-2 px-2">Modèle</th>
                    <th className="py-2 pl-2">Équation / repère</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Cyclisme</td>
                    <td className="py-2 px-2">Puissance critique &amp; W&apos;bal</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500">P(t) = CP + W&apos;/t</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Course à pied</td>
                    <td className="py-2 px-2">Vitesse critique &amp; NGP</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500">v(t) = CS + D&apos;/t</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Natation</td>
                    <td className="py-2 px-2">CSS &amp; SWOLF</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500">
                      CSS = (D₂ - D₁)/(t₂ - t₁)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Musculation</td>
                    <td className="py-2 px-2">Force-Vitesse &amp; VBT</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500">
                      F(v) = F₀(1 - v/v₀)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-2.5 text-[11px] text-slate-600 md:grid-cols-3 dark:text-slate-400">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <strong className="text-slate-900 dark:text-white">Stress mécanique :</strong> le TSS
                ignore les impacts excentriques de course et les micro-lésions tendineuses.
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <strong className="text-slate-900 dark:text-white">Durabilité :</strong> les tests
                à frais surestiment la tenue en fin d&apos;effort long (après accumulation de kJ).
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <strong className="text-slate-900 dark:text-white">Capteurs :</strong> surveiller le
                cadence lock au poignet et la dérive barométrique.
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}