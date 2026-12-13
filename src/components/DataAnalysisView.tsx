"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Line,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ReferenceArea,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  BookOpen,
  FileText,
  ArrowRight,
  Layers,
  Trophy,
  HeartPulse,
  Sparkles,
  Dumbbell,
  Mountain,
  ExternalLink,
  ShieldAlert,
} from "lucide-react";
import type { AnalyticsSummary, TidProfileType } from "@/lib/analytics";
import type {
  DailyNutritionData,
  DailyWellnessData,
  NutritionSettingsData,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";
import type { PersonalRecordsSummary, ThresholdSuggestion } from "@/lib/records";
import { computeRedsCrossRadar } from "@/lib/nutrition/reds-radar";
import { updateUserSettingsAction } from "@/actions/workout-actions";
import { buildDefaultAthleteZones, getRpeMeta, ZONE_STYLES } from "@/lib/zones";
import { useIsDarkTheme } from "./ThemeToggle";
import { CollapsibleDetail, InfoTooltip } from "./ui/Disclosure";

interface DataAnalysisViewProps {
  analytics: AnalyticsSummary;
  settings?: UserSettingsData;
  wellnessHistory?: DailyWellnessData[];
  recordsSummary?: PersonalRecordsSummary;
  dailyNutritionHistory?: DailyNutritionData[];
  nutritionSettings?: NutritionSettingsData;
  nutritionWorkouts?: WorkoutRecord[];
  todayStr?: string;
  onOpenCoach?: () => void;
  onSelectWorkoutId?: (workoutId: number) => void;
}

const TID_BADGE_STYLES: Record<TidProfileType, string> = {
  polarized_strict:
    "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  polarized: "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  pyramidal: "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  threshold: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  high_intensity: "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  base_endurance: "border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
  insufficient_data:
    "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

function formatMinutesCompact(min: number): string {
  const total = Math.round(min);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

export function DataAnalysisView({
  analytics,
  settings,
  wellnessHistory = [],
  recordsSummary,
  dailyNutritionHistory = [],
  nutritionSettings,
  nutritionWorkouts = [],
  todayStr,
  onOpenCoach,
  onSelectWorkoutId,
}: DataAnalysisViewProps) {
  const router = useRouter();
  const isDark = useIsDarkTheme();
  const [mounted, setMounted] = useState(false);
  const [showReferenceSection, setShowReferenceSection] = useState(false);
  const [pmcRange, setPmcRange] = useState<42 | 90 | 180 | 365>(42);
  const [showPmcProjection, setShowPmcProjection] = useState(true);
  const [sportFilter, setSportFilter] = useState<"all" | "run" | "bike" | "swim">("all");
  const [zoneWindow, setZoneWindow] = useState<"7d" | "28d" | "90d">("28d");
  const [zoneMetric, setZoneMetric] = useState<"load" | "time">("load");
  const [weekly4wMode, setWeekly4wMode] = useState<"pct" | "min" | "tss">("pct");
  const [applyingSuggestionId, setApplyingSuggestionId] = useState<string | null>(null);

  const redsRadar = useMemo(() => {
    if (!settings || !nutritionSettings || !todayStr) return null;
    return computeRedsCrossRadar({
      todayStr,
      workoutsHistory: nutritionWorkouts,
      dailyNutritionHistory,
      wellnessHistory,
      userSettings: settings,
      nutritionSettings,
      pmcHistory: analytics.pmcHistoryFull ?? analytics.pmcSeries,
    });
  }, [
    settings,
    nutritionSettings,
    todayStr,
    nutritionWorkouts,
    dailyNutritionHistory,
    wellnessHistory,
    analytics.pmcHistoryFull,
    analytics.pmcSeries,
  ]);

  const handleApplySuggestion = async (s: ThresholdSuggestion) => {
    if (!settings) return;
    setApplyingSuggestionId(s.id);
    try {
      const nextFtp = s.id === "ftp" ? s.suggestedNumeric : settings.ftpWatts;
      const nextMaxHr = s.id === "max_hr" ? s.suggestedNumeric : settings.maxHrBpm;
      const nextThresholdPace =
        s.id === "threshold_pace" ? s.suggestedNumeric : settings.thresholdPaceSecPerKm;

      // Recalculer automatiquement les 3 zones sur les nouveaux seuils pour éviter des zones figées
      const nextZones = buildDefaultAthleteZones({
        ftpWatts: nextFtp,
        lthrBpm: settings.lthrBpm,
        maxHrBpm: nextMaxHr,
        restingHrBpm: settings.restingHrBpm,
        thresholdPaceSecPerKm: nextThresholdPace,
      });

      await updateUserSettingsAction({
        ftpWatts: nextFtp,
        lthrBpm: settings.lthrBpm,
        maxHrBpm: nextMaxHr,
        restingHrBpm: settings.restingHrBpm,
        thresholdPaceSecPerKm: nextThresholdPace,
        swimCssSecPer100m: settings.swimCssSecPer100m,
        weightKg: settings.weightKg,
        zonesJson: nextZones,
        notes: `Réévaluation auto : ${s.label} (${s.currentLabel} → ${s.suggestedLabel})`,
      });
      router.refresh();
    } finally {
      setApplyingSuggestionId(null);
    }
  };

  const recentWellnessAsc = useMemo(
    () =>
      [...wellnessHistory]
        .slice(0, 21)
        .reverse()
        .map((w) => ({
          ...w,
          shortDate: `${w.date.slice(8, 10)}/${w.date.slice(5, 7)}`,
        })),
    [wellnessHistory]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    latestPmc,
    vector3d,
    monotony,
    decouplingHistory,
    interferenceAlerts,
    zoneDistributions,
    zoneDistributionsBySport,
    weeklyZoneHistory4w,
    rpeSummary,
  } = analytics;

  const pmcChartData = useMemo(() => {
    const full = analytics.pmcHistoryFull ?? analytics.pmcSeries;
    const hist = full.filter((p) => !p.isProjected);
    const proj = full.filter((p) => p.isProjected);
    const slicedHist = hist.slice(-pmcRange);
    return showPmcProjection ? [...slicedHist, ...proj] : slicedHist;
  }, [analytics.pmcHistoryFull, analytics.pmcSeries, pmcRange, showPmcProjection]);

  const activeZones =
    sportFilter !== "all" && zoneDistributionsBySport?.[sportFilter]
      ? zoneDistributionsBySport[sportFilter]![zoneWindow]
      : zoneDistributions[zoneWindow];

  const filteredDecoupling = useMemo(
    () =>
      sportFilter === "all"
        ? decouplingHistory
        : decouplingHistory.filter((d) => d.sport === sportFilter),
    [decouplingHistory, sportFilter]
  );

  const filteredRpeEntries = useMemo(
    () =>
      sportFilter === "all"
        ? rpeSummary.recentEntries
        : rpeSummary.recentEntries.filter((e) => e.sport === sportFilter),
    [rpeSummary.recentEntries, sportFilter]
  );

  const filteredRecords = useMemo(() => {
    if (!recordsSummary) return [];
    if (sportFilter === "all") return recordsSummary.records;
    return recordsSummary.records.filter(
      (r) => r.category === sportFilter || r.category === "general"
    );
  }, [recordsSummary, sportFilter]);

  return (
    <div className="space-y-5">
      {/* 1. Accès rapide à l'Export Markdown pour IA externe */}
      {onOpenCoach && (
        <button
          type="button"
          onClick={onOpenCoach}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 text-left transition hover:border-sky-400/50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-400/50"
        >
          <span className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 text-sky-600 dark:border-slate-800 dark:bg-slate-950 dark:text-sky-400">
              <FileText className="h-4 w-4" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                Export Markdown IA (.md)
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Synthèse prête pour ChatGPT, Claude ou Gemini
              </span>
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
      )}

      {/* 2. Indicateurs clés : Forme, Fatigue, Fraîcheur, Monotonie */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Condition (CTL)</p>
            <InfoTooltip label="Définition CTL">
              Moyenne exponentielle pondérée sur 42 jours (EWMA). Reflète le niveau de fond aérobie.
            </InfoTooltip>
          </div>
          <p className="mt-1.5 font-mono text-3xl font-bold tracking-tight text-sky-600 dark:text-sky-400">
            {latestPmc.ctl}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-400">42j EWMA</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Fatigue (ATL)</p>
            <InfoTooltip label="Définition ATL & ACWR">
              Charge aiguë sur 7 jours. Un ratio ACWR (ATL/CTL) &gt; 1.35 signale un pic de charge rapide.
            </InfoTooltip>
          </div>
          <p className="mt-1.5 font-mono text-3xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
            {latestPmc.atl}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-400">ACWR {latestPmc.acwr}</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Fraîcheur (TSB)</p>
            <InfoTooltip label="Définition TSB">
              TSB = CTL − ATL. Zone de pic de forme course entre +10 et +20 ; fatigue prononcée sous −20.
            </InfoTooltip>
          </div>
          <p
            className={`mt-1.5 font-mono text-3xl font-bold tracking-tight ${
              latestPmc.tsb >= 5
                ? "text-emerald-600 dark:text-emerald-400"
                : latestPmc.tsb < -20
                ? "text-amber-600 dark:text-amber-400"
                : "text-slate-900 dark:text-slate-100"
            }`}
          >
            {latestPmc.tsb > 0 ? `+${latestPmc.tsb}` : latestPmc.tsb}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-400">Course +10/+20</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Monotonie (7j)</p>
            <InfoTooltip label="Définition Monotonie Foster">
              Ratio μ/σ des charges quotidiennes sur 7j (seuil d&apos;alerte &gt; 2.0). Contrainte = charge × monotonie.
            </InfoTooltip>
          </div>
          <p
            className={`mt-1.5 font-mono text-3xl font-bold tracking-tight ${
              monotony.status === "high_risk"
                ? "text-rose-600 dark:text-rose-400"
                : monotony.status === "moderate"
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {monotony.monotony}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-400">Strain {monotony.strain}</p>
        </div>
      </section>

      {/* 3. Graphique d'évolution PMC */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Forme &amp; Fatigue (PMC)
            </h3>
            <InfoTooltip label="À propos du modèle PMC" align="left">
              Modèle Banister (EWMA exacte) : CTL, ATL et TSB sur l&apos;axe gauche, charge quotidienne TSS sur l&apos;axe droit.
            </InfoTooltip>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              {(
                [
                  { v: 42, l: "42j" },
                  { v: 90, l: "90j" },
                  { v: 180, l: "6m" },
                  { v: 365, l: "1an" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setPmcRange(opt.v)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    pmcRange === opt.v
                      ? "bg-sky-500 text-white dark:bg-sky-400 dark:text-slate-950"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowPmcProjection((v) => !v)}
              className={`rounded-xl border px-2.5 py-1 text-xs font-medium transition ${
                showPmcProjection
                  ? "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:border-sky-400/40 dark:text-sky-300"
                  : "border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
              }`}
            >
              +14j prévus
            </button>
          </div>
        </div>

        <div className="h-64 w-full min-w-0">
          {mounted && (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={pmcChartData}
                margin={{ top: 8, right: 6, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#283546" : "#e2e8f0"} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                  minTickGap={pmcRange > 90 ? 32 : 22}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: isDark ? "#8295ab" : "#64748b", fontSize: 12 }}
                  width={36}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? "#18212C" : "#ffffff",
                    borderColor: isDark ? "#283546" : "#e2e8f0",
                    color: isDark ? "#f1f5f9" : "#0f172a",
                    borderRadius: "0.75rem",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                {/* Bande de fraîcheur optimale course (TSB +5 à +25) */}
                <ReferenceArea
                  yAxisId="left"
                  y1={5}
                  y2={25}
                  fill={isDark ? "#10b981" : "#10b981"}
                  fillOpacity={0.07}
                />
                <ReferenceLine
                  yAxisId="left"
                  y={0}
                  stroke={isDark ? "#526c85" : "#94a3b8"}
                  strokeDasharray="3 3"
                />
                {showPmcProjection && (
                  <ReferenceLine
                    x={latestPmc.shortDate}
                    yAxisId="left"
                    stroke={isDark ? "#38bdf8" : "#0284c7"}
                    strokeDasharray="4 4"
                    label={{
                      value: "Auj.",
                      position: "top",
                      fill: isDark ? "#38bdf8" : "#0284c7",
                      fontSize: 10,
                    }}
                  />
                )}
                <Bar
                  yAxisId="right"
                  dataKey="tss"
                  name="TSS réalisé"
                  fill={isDark ? "#263c52" : "#c5d6e6"}
                  radius={[2, 2, 0, 0]}
                  barSize={pmcRange > 90 ? 4 : 8}
                />
                {showPmcProjection && (
                  <Bar
                    yAxisId="right"
                    dataKey="plannedTss"
                    name="TSS prévu"
                    fill={isDark ? "#0ea5e9" : "#38bdf8"}
                    fillOpacity={0.45}
                    radius={[2, 2, 0, 0]}
                    barSize={pmcRange > 90 ? 4 : 8}
                  />
                )}
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="ctl"
                  name="Condition (CTL)"
                  stroke={isDark ? "#3b82f6" : "#0e5fa8"}
                  strokeWidth={2.2}
                  dot={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="atl"
                  name="Fatigue (ATL)"
                  stroke={isDark ? "#ff7849" : "#f25c2a"}
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="tsb"
                  name="Fraîcheur (TSB)"
                  stroke={isDark ? "#10b981" : "#0d9468"}
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* 3a. Charge vectorielle 3D (7 jours vs moyenne hebdomadaire 28 jours) + Filtre discipline */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Charge 3D (7 derniers jours vs moy. hebdo 28 j)
            </h3>
            <p className="text-[10px] text-slate-400">
              Métabolique (TRIMP / TSS) • Mécanique (km CAP, D+, tonnage) • Neuromusculaire (Z3 &gt; LT2)
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950/70">
            {(
              [
                { id: "all", label: "Tous sports" },
                { id: "run", label: "Course" },
                { id: "bike", label: "Vélo" },
                { id: "swim", label: "Natation" },
              ] as const
            ).map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setSportFilter(sp.id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  sportFilter === sp.id
                    ? "bg-sky-500 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <span className="text-[10px] font-semibold uppercase text-slate-500">TRIMP (7j)</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-rose-600 dark:text-rose-400">
              {vector3d.weeklyTrimp}
            </p>
            <span className="text-[10px] text-slate-400">
              Moy. 28j : {vector3d.avg28dWeeklyTrimp} • TSS {vector3d.weeklyTss}
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <span className="text-[10px] font-semibold uppercase text-slate-500">Volume CAP (7j)</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-sky-600 dark:text-sky-400">
              {vector3d.weeklyRunKm} km
            </p>
            <span className="text-[10px] text-slate-400">
              Moy. 28j : {vector3d.avg28dWeeklyRunKm} km/sem
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500">
              <Mountain className="h-3 w-3 text-emerald-500" /> Dénivelé D+ (7j)
            </span>
            <p className="mt-0.5 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
              +{vector3d.weeklyElevationGainM} m
            </p>
            <span className="text-[10px] text-slate-400">Charge excentrique cumulée</span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <span className="text-[10px] font-semibold uppercase text-slate-500">Temps Z3 (&gt; LT2)</span>
            <p className="mt-0.5 font-mono text-lg font-bold text-amber-600 dark:text-amber-400">
              {vector3d.weeklyHighIntensityMin} min
            </p>
            <span className="text-[10px] text-slate-400">Haute intensité réelle (7j)</span>
          </div>

          <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-1 dark:border-slate-800 dark:bg-slate-950/70">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500">
              <Dumbbell className="h-3 w-3 text-violet-500" /> Force (7j)
            </span>
            <p className="mt-0.5 font-mono text-lg font-bold text-violet-600 dark:text-violet-400">
              {vector3d.weeklyStrengthTonnageKg > 0
                ? `${(vector3d.weeklyStrengthTonnageKg / 1000).toFixed(1)} t`
                : "0 kg"}
            </p>
            <span className="text-[10px] text-slate-400">
              {vector3d.weeklyHeavyStrengthSets} série{vector3d.weeklyHeavyStrengthSets > 1 ? "s" : ""} lourde{vector3d.weeklyHeavyStrengthSets > 1 ? "s" : ""} (≤ 6 reps)
            </span>
          </div>
        </div>
      </section>

      {/* 3b. Répartition de la charge par zones d'entraînement & Analyse rapide (TID) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Répartition de la charge par zones d&apos;entraînement
              </h3>
              <p className="text-[10px] text-slate-400">
                {activeZones.sessionsCount} séance{activeZones.sessionsCount > 1 ? "s" : ""}{" "}
                d&apos;endurance • {formatMinutesCompact(activeZones.totalMinutes)} •{" "}
                {activeZones.totalTss} TSS
                {activeZones.streamBasedCount > 0
                  ? ` (${activeZones.streamBasedCount} analysée${activeZones.streamBasedCount > 1 ? "s" : ""} point par point)`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950/70">
              {(["7d", "28d", "90d"] as const).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setZoneWindow(win)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    zoneWindow === win
                      ? "bg-sky-500 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {win === "7d" ? "7j" : win === "28d" ? "28j" : "90j"}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950/70">
              <button
                type="button"
                onClick={() => setZoneMetric("load")}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  zoneMetric === "load"
                    ? "bg-slate-800 text-white dark:bg-slate-700"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                Charge (TSS)
              </button>
              <button
                type="button"
                onClick={() => setZoneMetric("time")}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  zoneMetric === "time"
                    ? "bg-slate-800 text-white dark:bg-slate-700"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                Temps
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Diagramme en barres 3 zones (< LT1, LT1–LT2, > LT2) */}
          <div className="h-56 w-full min-w-0 lg:col-span-7">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activeZones.zones}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#283546" : "#e2e8f0"} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                  />
                  <YAxis
                    unit="%"
                    domain={[0, 100]}
                    tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? "#18212C" : "#ffffff",
                      borderColor: isDark ? "#283546" : "#e2e8f0",
                      color: isDark ? "#f1f5f9" : "#0f172a",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                    formatter={(value, _name, item) => {
                      const bucket = item?.payload as
                        | { minutes: number; tss: number; timePercent: number; loadPercent: number }
                        | undefined;
                      if (!bucket) return [`${value}%`, ""];
                      if (zoneMetric === "load") {
                        return [
                          `${bucket.loadPercent}% (${bucket.tss} TSS • ${formatMinutesCompact(bucket.minutes)})`,
                          "Charge",
                        ];
                      }
                      return [
                        `${bucket.timePercent}% (${formatMinutesCompact(bucket.minutes)} • ${bucket.tss} TSS)`,
                        "Temps",
                      ];
                    }}
                  />
                  <Bar
                    dataKey={zoneMetric === "load" ? "loadPercent" : "timePercent"}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={72}
                  >
                    {activeZones.zones.map((z) => (
                      <Cell key={z.zone} fill={isDark ? z.darkColor : z.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Analyse rapide TID (Pyramidal / Polarisé / Polarisé strict / Seuil...) */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Analyse rapide (TID)
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TID_BADGE_STYLES[activeZones.profile]}`}
                >
                  {activeZones.profileLabel}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {activeZones.profileDescription}
              </p>
            </div>

            {/* Barre 3 zones physiologiques (Seiler) */}
            <div className="space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Modèle 3 zones ({zoneMetric === "load" ? "Charge" : "Temps"})</span>
                {activeZones.polarizationIndex !== null && (
                  <span className="font-mono text-[10px]">
                    Indice PI :{" "}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {activeZones.polarizationIndex}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  style={{
                    width: `${zoneMetric === "load" ? activeZones.lowLoadPct : activeZones.lowPct}%`,
                    backgroundColor: isDark ? ZONE_STYLES.Z1.darkHex : ZONE_STYLES.Z1.hex,
                  }}
                  className="transition-all"
                  title="Z1 (< LT1) — Endurance"
                />
                <div
                  style={{
                    width: `${zoneMetric === "load" ? activeZones.moderateLoadPct : activeZones.moderatePct}%`,
                    backgroundColor: isDark ? ZONE_STYLES.Z2.darkHex : ZONE_STYLES.Z2.hex,
                  }}
                  className="transition-all"
                  title="Z2 (LT1–LT2) — Modérée / Tempo"
                />
                <div
                  style={{
                    width: `${zoneMetric === "load" ? activeZones.highLoadPct : activeZones.highPct}%`,
                    backgroundColor: isDark ? ZONE_STYLES.Z3.darkHex : ZONE_STYLES.Z3.hex,
                  }}
                  className="transition-all"
                  title="Z3 (> LT2) — Haute intensité"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded-lg bg-white/90 px-2 py-1.5 dark:bg-slate-900/80">
                  <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {zoneMetric === "load" ? activeZones.lowLoadPct : activeZones.lowPct}%
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Z1 (&lt; LT1)</div>
                </div>
                <div className="rounded-lg bg-white/90 px-2 py-1.5 dark:bg-slate-900/80">
                  <div className="font-mono font-bold text-sky-600 dark:text-sky-300">
                    {zoneMetric === "load" ? activeZones.moderateLoadPct : activeZones.moderatePct}%
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Z2 (LT1–LT2)</div>
                </div>
                <div className="rounded-lg bg-white/90 px-2 py-1.5 dark:bg-slate-900/80">
                  <div className="font-mono font-bold text-orange-600 dark:text-orange-400">
                    {zoneMetric === "load" ? activeZones.highLoadPct : activeZones.highPct}%
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Z3 (&gt; LT2)</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3c. Distribution des 3 zones sur les 4 dernières semaines (semaine par semaine) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Distribution des 3 zones sur les 4 dernières semaines
              </h3>
              <p className="text-[10px] text-slate-400">
                Évolution hebdomadaire Z1 (&lt; LT1) / Z2 (LT1–LT2) / Z3 (&gt; LT2) calibrée sur vos seuils
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-950/70">
            {(
              [
                { id: "pct", label: "% Temps" },
                { id: "min", label: "Minutes" },
                { id: "tss", label: "TSS" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWeekly4wMode(opt.id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  weekly4wMode === opt.id
                    ? "bg-sky-500 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-56 w-full min-w-0">
          {mounted && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weeklyZoneHistory4w}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#283546" : "#e2e8f0"} />
                <XAxis
                  dataKey="weekLabel"
                  tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                />
                <YAxis
                  unit={weekly4wMode === "pct" ? "%" : ""}
                  domain={weekly4wMode === "pct" ? [0, 100] : undefined}
                  tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? "#18212C" : "#ffffff",
                    borderColor: isDark ? "#283546" : "#e2e8f0",
                    color: isDark ? "#f1f5f9" : "#0f172a",
                    borderRadius: "0.75rem",
                    fontSize: "12px",
                  }}
                  formatter={(val, name) => [
                    weekly4wMode === "pct"
                      ? `${val}%`
                      : weekly4wMode === "min"
                      ? formatMinutesCompact(Number(val) || 0)
                      : `${val} TSS`,
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z1Pct" : weekly4wMode === "min" ? "z1Min" : "z1Tss"}
                  name="Z1 (< LT1)"
                  stackId="z4w"
                  fill={isDark ? ZONE_STYLES.Z1.darkHex : ZONE_STYLES.Z1.hex}
                />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z2Pct" : weekly4wMode === "min" ? "z2Min" : "z2Tss"}
                  name="Z2 (LT1–LT2)"
                  stackId="z4w"
                  fill={isDark ? ZONE_STYLES.Z2.darkHex : ZONE_STYLES.Z2.hex}
                />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z3Pct" : weekly4wMode === "min" ? "z3Min" : "z3Tss"}
                  name="Z3 (> LT2)"
                  stackId="z4w"
                  fill={isDark ? ZONE_STYLES.Z3.darkHex : ZONE_STYLES.Z3.hex}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Tableau synthétique 4 semaines (3 zones) */}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-slate-200 text-[10px] text-slate-400 dark:border-slate-800">
              <tr>
                <th className="py-1.5 pr-2">Semaine</th>
                <th className="py-1.5 px-2">Total</th>
                <th className="py-1.5 px-2 text-emerald-600 dark:text-emerald-400">Z1 (&lt; LT1)</th>
                <th className="py-1.5 px-2 text-sky-600 dark:text-sky-300">Z2 (LT1–LT2)</th>
                <th className="py-1.5 pl-2 text-orange-600 dark:text-orange-400">Z3 (&gt; LT2)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {weeklyZoneHistory4w.map((wk) => (
                <tr key={wk.weekStart}>
                  <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-100">
                    {wk.weekLabel}
                  </td>
                  <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300">
                    {formatMinutesCompact(wk.totalMinutes)} • {wk.totalTss} TSS
                  </td>
                  <td className="py-1.5 px-2 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {wk.z1Min}m ({wk.z1Pct}%)
                  </td>
                  <td className="py-1.5 px-2 font-mono font-semibold text-sky-600 dark:text-sky-300">
                    {wk.z2Min}m ({wk.z2Pct}%)
                  </td>
                  <td className="py-1.5 pl-2 font-mono font-semibold text-orange-600 dark:text-orange-400">
                    {wk.z3Min}m ({wk.z3Pct}%)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3d. Données physiologiques & Ressenti (RPE / sRPE) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Données physiologiques &amp; Ressenti (RPE / sRPE)
              </h3>
              <p className="text-[10px] text-slate-400">
                Charge interne subjective (Foster sRPE = RPE × min) et ressenti des dernières séances
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-950/70">
              RPE moy. 7j :{" "}
              <strong className="text-amber-600 dark:text-amber-400">
                {rpeSummary.avgRpe7d !== null ? `${rpeSummary.avgRpe7d}/10` : "—"}
              </strong>
            </span>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-950/70">
              sRPE 7j :{" "}
              <strong className="text-slate-900 dark:text-white">{rpeSummary.weeklySrpe} UA</strong>{" "}
              <span className="text-[10px] text-slate-400">
                (moy. 28j : {rpeSummary.avg28dWeeklySrpe})
              </span>
            </span>
          </div>
        </div>

        {rpeSummary.recentEntries.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700">
            Renseignez votre RPE (1–10) et vos sensations dans le détail de vos séances pour
            croiser charge interne et données physiologiques.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[10px] text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-1.5 pr-2">Séance</th>
                  <th className="py-1.5 px-2">RPE</th>
                  <th className="py-1.5 px-2">sRPE</th>
                  <th className="py-1.5 px-2">FC moy</th>
                  <th className="py-1.5 px-2">TSS</th>
                  <th className="py-1.5 pl-2">Ressenti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {filteredRpeEntries.slice(0, 10).map((entry) => {
                  const meta = getRpeMeta(entry.rpe);
                  return (
                    <tr
                      key={entry.workoutId}
                      onClick={() => onSelectWorkoutId?.(entry.workoutId)}
                      className={
                        onSelectWorkoutId
                          ? "cursor-pointer transition hover:bg-sky-50/70 dark:hover:bg-sky-950/30"
                          : ""
                      }
                    >
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                          <span>{entry.title}</span>
                          {onSelectWorkoutId && (
                            <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {entry.date} • {entry.durationMin} min
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        {entry.rpe ? (
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              meta?.badgeClass ?? ""
                            }`}
                          >
                            {entry.rpe}/10
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {entry.sRpe > 0 ? `${entry.sRpe} UA` : "—"}
                      </td>
                      <td className="py-2 px-2 text-rose-600 dark:text-rose-400">
                        {entry.avgHr ? `${entry.avgHr} bpm` : "—"}
                      </td>
                      <td className="py-2 px-2 font-semibold text-amber-600 dark:text-amber-400">
                        {entry.tss ?? "—"}
                      </td>
                      <td className="py-2 pl-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.feelingNotes ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. Découplage aérobie & Interférences */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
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

          {filteredDecoupling.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700">
              Aucune sortie d&apos;endurance continue (&ge; 30 min hors fractionné avec données FC + allure/puissance)
              disponible{sportFilter !== "all" ? " dans cette discipline" : ""}.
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
                  {filteredDecoupling.slice(0, 8).map((item) => (
                    <tr
                      key={item.workoutId}
                      onClick={() => onSelectWorkoutId?.(item.workoutId)}
                      className={
                        onSelectWorkoutId
                          ? "cursor-pointer transition hover:bg-sky-50/70 dark:hover:bg-sky-950/30"
                          : ""
                      }
                    >
                      <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                        <div className="flex items-center gap-1">
                          <span>{item.title}</span>
                          {onSelectWorkoutId && (
                            <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {item.date} • {item.durationMin} min •{" "}
                          <span className="font-medium text-sky-600 dark:text-sky-400">
                            {item.metricBasis}
                          </span>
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

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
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

      {/* 4b. Records automatiques (saison) & Alertes réévaluation de seuils */}
      {recordsSummary && (filteredRecords.length > 0 || recordsSummary.suggestions.length > 0) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="mb-3 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Records de la saison &amp; Progression des seuils
              </h3>
              <p className="text-[10px] text-slate-400">
                Détection automatique depuis vos séances pré-analysées (cliquez pour ouvrir la séance)
              </p>
            </div>
          </div>

          {recordsSummary.suggestions.length > 0 && (
            <div className="mb-4 space-y-2">
              {recordsSummary.suggestions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    <div>
                      <div className="font-bold text-emerald-900 dark:text-emerald-200">
                        {s.label} : {s.currentLabel} → {s.suggestedLabel}
                      </div>
                      <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90">
                        {s.reason}
                      </p>
                    </div>
                  </div>
                  {settings && (
                    <button
                      type="button"
                      disabled={applyingSuggestionId === s.id}
                      onClick={() => void handleApplySuggestion(s)}
                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {applyingSuggestionId === s.id ? "Mise à jour..." : "Appliquer ce seuil"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {filteredRecords.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredRecords.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onSelectWorkoutId?.(rec.workoutId)}
                  className="group rounded-xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-sky-500/50 hover:bg-sky-50/40 dark:border-slate-800 dark:bg-slate-950/70 dark:hover:border-sky-500/40 dark:hover:bg-sky-950/25"
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{rec.label}</p>
                    <ExternalLink className="h-3 w-3 shrink-0 text-slate-400 transition group-hover:text-sky-500" />
                  </div>
                  <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    {rec.valueLabel}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    {rec.date} • {rec.workoutTitle}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 4b-bis. Radar croisé RED-S, Charge & Récupération (Sport ↔ Nutrition) */}
      {redsRadar && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldAlert
                className={`h-4 w-4 shrink-0 ${
                  redsRadar.riskLevel === "alert"
                    ? "text-rose-500"
                    : redsRadar.riskLevel === "vigilance"
                    ? "text-amber-500"
                    : "text-emerald-500"
                }`}
              />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Radar RED-S &amp; Récupération
              </h3>
              <InfoTooltip label="Synthèse RED-S" align="left">
                {redsRadar.summaryText}
              </InfoTooltip>
            </div>

            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                redsRadar.riskLevel === "alert"
                  ? "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300"
                  : redsRadar.riskLevel === "vigilance"
                  ? "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                  : redsRadar.riskLevel === "optimal"
                  ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
              }`}
            >
              {redsRadar.riskLabel}
            </span>
          </div>

          {/* 4 KPIs croisés (grands chiffres tabulaires) */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">Dispo. Énergétique</p>
              <p
                className={`mt-1 font-mono text-xl font-bold ${
                  redsRadar.avgEa7d !== null && redsRadar.avgEa7d < 30
                    ? "text-rose-600 dark:text-rose-400"
                    : redsRadar.avgEa7d !== null && redsRadar.avgEa7d < 38
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {redsRadar.avgEa7d !== null ? `${redsRadar.avgEa7d}` : "—"}
                {redsRadar.avgEa7d !== null && (
                  <span className="ml-1 text-xs font-normal text-slate-400">kcal/kg</span>
                )}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">Seuil &gt; 30</p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">Bilan moy. 7j</p>
              <p
                className={`mt-1 font-mono text-xl font-bold ${
                  redsRadar.avgBalance7d !== null && redsRadar.avgBalance7d < -400
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-slate-900 dark:text-slate-100"
                }`}
              >
                {redsRadar.avgBalance7d !== null
                  ? `${redsRadar.avgBalance7d >= 0 ? "+" : ""}${redsRadar.avgBalance7d}`
                  : "—"}
                {redsRadar.avgBalance7d !== null && (
                  <span className="ml-1 text-xs font-normal text-slate-400">kcal</span>
                )}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {redsRadar.loggedDays7d}/7j saisis
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">TSB / ACWR</p>
              <p className="mt-1 font-mono text-xl font-bold text-sky-600 dark:text-sky-400">
                {redsRadar.latestTsb !== null ? redsRadar.latestTsb : "—"}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                ACWR {redsRadar.latestAcwr !== null ? redsRadar.latestAcwr.toFixed(2) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs text-slate-500 dark:text-slate-400">Sommeil · HRV</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100">
                {redsRadar.avgSleep7d !== null ? `${redsRadar.avgSleep7d}h` : "—"}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {redsRadar.avgHrv7d !== null
                  ? `HRV ${redsRadar.avgHrv7d} ms`
                  : redsRadar.avgRhr7d !== null
                  ? `FC ${redsRadar.avgRhr7d} bpm`
                  : "Check-in"}
              </p>
            </div>
          </div>

          {/* Signaux croisés en divulgation progressive */}
          {redsRadar.signals.length > 0 && (
            <div className="mb-4">
              <CollapsibleDetail
                title={`${redsRadar.signals.length} signal${redsRadar.signals.length > 1 ? "x" : ""} détecté${redsRadar.signals.length > 1 ? "s" : ""}`}
                defaultOpen={redsRadar.riskLevel === "alert"}
              >
                <div className="space-y-2">
                  {redsRadar.signals.map((sig, i) => (
                    <div
                      key={i}
                      className={`rounded-lg border p-2.5 text-xs ${
                        sig.severity === "danger"
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-900 dark:text-rose-200"
                          : "border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                      }`}
                    >
                      <p className="font-semibold">{sig.title}</p>
                      <p className="mt-0.5 opacity-90">{sig.detail}</p>
                    </div>
                  ))}
                </div>
              </CollapsibleDetail>
            </div>
          )}

          {/* Graphique combiné 14j : Bilan calorique vs TSB */}
          {mounted && redsRadar.loggedDays14d >= 1 && (
            <div className="h-52 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={redsRadar.dailySeries}
                  margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#283546" : "#e2e8f0"} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                  />
                  <YAxis
                    yAxisId="kcal"
                    tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                    unit=" kcal"
                    width={62}
                  />
                  <YAxis
                    yAxisId="tsb"
                    orientation="right"
                    tick={{ fill: "#38bdf8", fontSize: 12 }}
                    width={38}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? "#18212C" : "#ffffff",
                      borderColor: isDark ? "#283546" : "#e2e8f0",
                      color: isDark ? "#f1f5f9" : "#0f172a",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <ReferenceLine yAxisId="kcal" y={0} stroke={isDark ? "#4b5e75" : "#94a3b8"} />
                  <ReferenceLine
                    yAxisId="kcal"
                    y={-400}
                    stroke="#f43f5e"
                    strokeDasharray="4 4"
                  />
                  <Bar
                    yAxisId="kcal"
                    dataKey="energyBalanceKcal"
                    name="Bilan kcal (EI − DEJ)"
                    barSize={16}
                    radius={[4, 4, 0, 0]}
                  >
                    {redsRadar.dailySeries.map((pt) => (
                      <Cell
                        key={pt.date}
                        fill={
                          pt.energyBalanceKcal === null
                            ? "transparent"
                            : pt.energyBalanceKcal < -400
                            ? "#f43f5e"
                            : pt.energyBalanceKcal < -150
                            ? "#f59e0b"
                            : "#10b981"
                        }
                      />
                    ))}
                  </Bar>
                  <Line
                    yAxisId="tsb"
                    type="monotone"
                    dataKey="tsb"
                    name="Forme (TSB)"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {/* 4c. Suivi de la récupération (Journal quotidien) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-3 flex items-center gap-2">
          <HeartPulse className="h-4 w-4 text-rose-500" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Suivi de la récupération (Check-in matinal)
            </h3>
            <p className="text-[10px] text-slate-400">
              Sommeil, FC repos, HRV, énergie &amp; courbatures saisis depuis le Planning
            </p>
          </div>
        </div>

        {recentWellnessAsc.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700">
            Aucun check-in de récupération enregistré pour l&apos;instant. Remplissez la barre « Check-in
            récupération » en haut du Calendrier (10 secondes par matin) pour suivre vos tendances et
            enrichir l&apos;export Markdown IA.
          </p>
        ) : (
          <div className="space-y-4">
            {recentWellnessAsc.length >= 2 && mounted && (
              <div className="h-48 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={recentWellnessAsc}
                    margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#283546" : "#e2e8f0"} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 12]}
                      tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? "#18212C" : "#ffffff",
                        borderColor: isDark ? "#283546" : "#e2e8f0",
                        color: isDark ? "#f1f5f9" : "#0f172a",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar
                      yAxisId="right"
                      dataKey="sleepHours"
                      name="Sommeil (h)"
                      fill={isDark ? "#234361" : "#b8d4ee"}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="restingHr"
                      name="FC repos (bpm)"
                      stroke={isDark ? "#ff7849" : "#f25c2a"}
                      strokeWidth={2}
                      connectNulls
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="hrvMs"
                      name="HRV (ms)"
                      stroke={isDark ? "#10b981" : "#0d9468"}
                      strokeWidth={2}
                      connectNulls
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[10px] text-slate-400 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5 pr-2">Date</th>
                    <th className="py-1.5 px-2">Sommeil</th>
                    <th className="py-1.5 px-2">FC repos</th>
                    <th className="py-1.5 px-2">HRV</th>
                    <th className="py-1.5 px-2">Énergie</th>
                    <th className="py-1.5 px-2">Douleurs</th>
                    <th className="py-1.5 pl-2">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {wellnessHistory.slice(0, 7).map((w) => (
                    <tr key={w.date}>
                      <td className="py-1.5 pr-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {w.date}
                      </td>
                      <td className="py-1.5 px-2 font-medium text-indigo-600 dark:text-indigo-300">
                        {w.sleepHours != null ? `${w.sleepHours}h` : "—"}
                      </td>
                      <td className="py-1.5 px-2 text-rose-600 dark:text-rose-400">
                        {w.restingHr != null ? `${w.restingHr} bpm` : "—"}
                      </td>
                      <td className="py-1.5 px-2 text-emerald-600 dark:text-emerald-400">
                        {w.hrvMs != null ? `${w.hrvMs} ms` : "—"}
                      </td>
                      <td className="py-1.5 px-2">{w.energyScore != null ? `${w.energyScore}/5` : "—"}</td>
                      <td className="py-1.5 px-2">
                        {w.sorenessScore != null ? `${w.sorenessScore}/5` : "—"}
                      </td>
                      <td className="py-1.5 pl-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {w.notes ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 5. Référentiel & limites (replié par défaut pour garder une page lisible) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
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
                    <td className="py-2 pl-2 text-[10px] text-slate-500 dark:text-slate-400">
                      P(t) = CP + W&apos;/t
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Course à pied</td>
                    <td className="py-2 px-2">Vitesse critique &amp; NGP</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500 dark:text-slate-400">
                      v(t) = CS + D&apos;/t
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Natation</td>
                    <td className="py-2 px-2">CSS &amp; SWOLF</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500 dark:text-slate-400">
                      CSS = (D₂ - D₁)/(t₂ - t₁)
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-semibold">Musculation</td>
                    <td className="py-2 px-2">Force-Vitesse &amp; VBT</td>
                    <td className="py-2 pl-2 text-[10px] text-slate-500 dark:text-slate-400">
                      F(v) = F₀(1 - v/v₀)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-2.5 text-[11px] text-slate-600 md:grid-cols-3 dark:text-slate-300">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/80">
                <strong className="text-slate-900 dark:text-white">Stress mécanique :</strong> le TSS
                ignore les impacts excentriques de course et les micro-lésions tendineuses.
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/80">
                <strong className="text-slate-900 dark:text-white">Durabilité :</strong> les tests
                à frais surestiment la tenue en fin d&apos;effort long (après accumulation de kJ).
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/80">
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
