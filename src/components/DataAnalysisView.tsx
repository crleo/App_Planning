"use client";

import { useState, useEffect } from "react";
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
} from "recharts";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  BookOpen,
  Bot,
  ArrowRight,
  Layers,
  Trophy,
  HeartPulse,
  Sparkles,
} from "lucide-react";
import type { AnalyticsSummary, TidProfileType } from "@/lib/analytics";
import type { DailyWellnessData, UserSettingsData } from "@/lib/types";
import type { PersonalRecordsSummary, ThresholdSuggestion } from "@/lib/records";
import { updateUserSettingsAction } from "@/actions/workout-actions";
import { getRpeMeta, ZONE_STYLES } from "@/lib/zones";
import { useIsDarkTheme } from "./ThemeToggle";

interface DataAnalysisViewProps {
  analytics: AnalyticsSummary;
  settings?: UserSettingsData;
  wellnessHistory?: DailyWellnessData[];
  recordsSummary?: PersonalRecordsSummary;
  onOpenCoach?: () => void;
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
  onOpenCoach,
}: DataAnalysisViewProps) {
  const router = useRouter();
  const isDark = useIsDarkTheme();
  const [mounted, setMounted] = useState(false);
  const [showReferenceSection, setShowReferenceSection] = useState(false);
  const [zoneWindow, setZoneWindow] = useState<"7d" | "28d" | "90d">("28d");
  const [zoneMetric, setZoneMetric] = useState<"load" | "time">("load");
  const [weekly4wMode, setWeekly4wMode] = useState<"pct" | "min" | "tss">("pct");
  const [applyingSuggestionId, setApplyingSuggestionId] = useState<string | null>(null);

  const handleApplySuggestion = async (s: ThresholdSuggestion) => {
    if (!settings) return;
    setApplyingSuggestionId(s.id);
    try {
      await updateUserSettingsAction({
        ftpWatts: s.id === "ftp" ? s.suggestedNumeric : settings.ftpWatts,
        lthrBpm: settings.lthrBpm,
        maxHrBpm: s.id === "max_hr" ? s.suggestedNumeric : settings.maxHrBpm,
        restingHrBpm: settings.restingHrBpm,
        thresholdPaceSecPerKm:
          s.id === "threshold_pace" ? s.suggestedNumeric : settings.thresholdPaceSecPerKm,
        swimCssSecPer100m: settings.swimCssSecPer100m,
        weightKg: settings.weightKg,
        notes: `Réévaluation auto : ${s.label} (${s.currentLabel} → ${s.suggestedLabel})`,
      });
      router.refresh();
    } finally {
      setApplyingSuggestionId(null);
    }
  };

  const recentWellnessAsc = [...wellnessHistory]
    .slice(0, 21)
    .reverse()
    .map((w) => ({
      ...w,
      shortDate: `${w.date.slice(8, 10)}/${w.date.slice(5, 7)}`,
    }));

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    latestPmc,
    monotony,
    decouplingHistory,
    interferenceAlerts,
    zoneDistributions,
    weeklyZoneHistory4w,
    rpeSummary,
  } = analytics;
  const activeZones = zoneDistributions[zoneWindow];

  return (
    <div className="space-y-5">
      {/* 1. Accès rapide au Coach IA (onglet dédié) */}
      {onOpenCoach && (
        <button
          type="button"
          onClick={onOpenCoach}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/5 px-4 py-3 text-left transition hover:border-sky-500/60 hover:bg-sky-500/10"
        >
          <span className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Bot className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                Une question sur ces données ?
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Discutez avec le coach IA Gemini et choisissez le modèle dans l&apos;onglet Coach IA
              </span>
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        </button>
      )}

      {/* 2. Indicateurs clés : Forme, Fatigue, Fraîcheur, Régularité */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Condition (CTL)</p>
          <p className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {latestPmc.ctl}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">Moyenne pondérée 42j (EWMA)</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Fatigue (ATL)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {latestPmc.atl}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Moyenne 7j • Ratio aigu/chronique : {latestPmc.acwr}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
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

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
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
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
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
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#494f5c" : "#e2e8f0"} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                  minTickGap={22}
                />
                <YAxis tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? "#353942" : "#ffffff",
                    borderColor: isDark ? "#5f6675" : "#cbd5e1",
                    color: isDark ? "#f6f8fb" : "#0f172a",
                    borderRadius: "0.75rem",
                    fontSize: "11px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <ReferenceLine y={0} stroke={isDark ? "#7c8496" : "#94a3b8"} strokeDasharray="3 3" />
                <Bar
                  dataKey="tss"
                  name="Charge jour"
                  fill={isDark ? "#5f6675" : "#cbd5e1"}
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
          {/* Diagramme en barres Z1 -> Z5 */}
          <div className="h-56 w-full min-w-0 lg:col-span-7">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activeZones.zones}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#494f5c" : "#e2e8f0"} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                  />
                  <YAxis
                    unit="%"
                    domain={[0, 100]}
                    tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? "#353942" : "#ffffff",
                      borderColor: isDark ? "#5f6675" : "#cbd5e1",
                      color: isDark ? "#f6f8fb" : "#0f172a",
                      borderRadius: "0.75rem",
                      fontSize: "11px",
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
                    maxBarSize={48}
                  >
                    {activeZones.zones.map((z) => (
                      <Cell key={z.zone} fill={z.color} />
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
                <span>Répartition 3 zones ({zoneMetric === "load" ? "Charge" : "Temps"})</span>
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
                  }}
                  className="bg-sky-500 transition-all"
                  title="Basse intensité (Z1–Z2)"
                />
                <div
                  style={{
                    width: `${zoneMetric === "load" ? activeZones.moderateLoadPct : activeZones.moderatePct}%`,
                  }}
                  className="bg-emerald-500 transition-all"
                  title="Modérée / Tempo (Z3)"
                />
                <div
                  style={{
                    width: `${zoneMetric === "load" ? activeZones.highLoadPct : activeZones.highPct}%`,
                  }}
                  className="bg-rose-500 transition-all"
                  title="Haute intensité (Z4–Z5)"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded-lg bg-white/80 px-2 py-1.5 dark:bg-slate-900/70">
                  <div className="font-bold text-sky-600 dark:text-sky-400">
                    {zoneMetric === "load" ? activeZones.lowLoadPct : activeZones.lowPct}%
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Basse (Z1–Z2)</div>
                </div>
                <div className="rounded-lg bg-white/80 px-2 py-1.5 dark:bg-slate-900/70">
                  <div className="font-bold text-emerald-600 dark:text-emerald-400">
                    {zoneMetric === "load" ? activeZones.moderateLoadPct : activeZones.moderatePct}%
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Modérée (Z3)</div>
                </div>
                <div className="rounded-lg bg-white/80 px-2 py-1.5 dark:bg-slate-900/70">
                  <div className="font-bold text-rose-600 dark:text-rose-400">
                    {zoneMetric === "load" ? activeZones.highLoadPct : activeZones.highPct}%
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Haute (Z4–Z5)</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3c. Distribution des zones d'entraînement sur les 4 dernières semaines (semaine par semaine) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Distribution des zones sur les 4 dernières semaines
              </h3>
              <p className="text-[10px] text-slate-400">
                Évolution hebdomadaire Z1 → Z5 basée sur les zones personnalisées de votre profil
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
                    ? "bg-sky-500 text-white shadow-sm"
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
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#494f5c" : "#e2e8f0"} />
                <XAxis
                  dataKey="weekLabel"
                  tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                />
                <YAxis
                  unit={weekly4wMode === "pct" ? "%" : ""}
                  domain={weekly4wMode === "pct" ? [0, 100] : undefined}
                  tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? "#353942" : "#ffffff",
                    borderColor: isDark ? "#5f6675" : "#cbd5e1",
                    color: isDark ? "#f6f8fb" : "#0f172a",
                    borderRadius: "0.75rem",
                    fontSize: "11px",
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
                  name="Z1 Récup"
                  stackId="z4w"
                  fill={ZONE_STYLES.Z1.hex}
                />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z2Pct" : weekly4wMode === "min" ? "z2Min" : "z2Tss"}
                  name="Z2 Endur."
                  stackId="z4w"
                  fill={ZONE_STYLES.Z2.hex}
                />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z3Pct" : weekly4wMode === "min" ? "z3Min" : "z3Tss"}
                  name="Z3 Tempo"
                  stackId="z4w"
                  fill={ZONE_STYLES.Z3.hex}
                />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z4Pct" : weekly4wMode === "min" ? "z4Min" : "z4Tss"}
                  name="Z4 Seuil"
                  stackId="z4w"
                  fill={ZONE_STYLES.Z4.hex}
                />
                <Bar
                  dataKey={weekly4wMode === "pct" ? "z5Pct" : weekly4wMode === "min" ? "z5Min" : "z5Tss"}
                  name="Z5 VO2max"
                  stackId="z4w"
                  fill={ZONE_STYLES.Z5.hex}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Tableau synthétique 4 semaines */}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-slate-200 text-[10px] text-slate-400 dark:border-slate-800">
              <tr>
                <th className="py-1.5 pr-2">Semaine</th>
                <th className="py-1.5 px-2">Total</th>
                <th className="py-1.5 px-2 text-slate-500">Z1</th>
                <th className="py-1.5 px-2 text-sky-500">Z2</th>
                <th className="py-1.5 px-2 text-emerald-500">Z3</th>
                <th className="py-1.5 px-2 text-amber-500">Z4</th>
                <th className="py-1.5 pl-2 text-rose-500">Z5</th>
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
                  <td className="py-1.5 px-2 font-mono">{wk.z1Min}m ({wk.z1Pct}%)</td>
                  <td className="py-1.5 px-2 font-mono font-semibold text-sky-600 dark:text-sky-400">
                    {wk.z2Min}m ({wk.z2Pct}%)
                  </td>
                  <td className="py-1.5 px-2 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {wk.z3Min}m ({wk.z3Pct}%)
                  </td>
                  <td className="py-1.5 px-2 font-mono font-semibold text-amber-600 dark:text-amber-400">
                    {wk.z4Min}m ({wk.z4Pct}%)
                  </td>
                  <td className="py-1.5 pl-2 font-mono font-semibold text-rose-600 dark:text-rose-400">
                    {wk.z5Min}m ({wk.z5Pct}%)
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
                {rpeSummary.recentEntries.map((entry) => {
                  const meta = getRpeMeta(entry.rpe);
                  return (
                    <tr key={entry.workoutId}>
                      <td className="py-2 pr-2">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {entry.title}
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

          {decouplingHistory.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-slate-700">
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

      {/* 4b. Records automatiques (90j) & Alertes réévaluation de seuils */}
      {recordsSummary && (recordsSummary.records.length > 0 || recordsSummary.suggestions.length > 0) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="mb-3 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Records récents (90 jours) &amp; Progression des seuils
              </h3>
              <p className="text-[10px] text-slate-400">
                Détection automatique depuis vos séances et streams importés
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

          {recordsSummary.records.length > 0 && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {recordsSummary.records.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70"
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{rec.label}</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    {rec.valueLabel}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-slate-400">
                    {rec.date} • {rec.workoutTitle}
                  </p>
                </div>
              ))}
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
            récupération » en haut de l&apos;onglet Planning (10 secondes par matin) pour suivre vos
            tendances et nourrir le Coach IA.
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
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#494f5c" : "#e2e8f0"} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 12]}
                      tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? "#353942" : "#ffffff",
                        borderColor: isDark ? "#5f6675" : "#cbd5e1",
                        color: isDark ? "#f6f8fb" : "#0f172a",
                        borderRadius: "0.75rem",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      yAxisId="right"
                      dataKey="sleepHours"
                      name="Sommeil (h)"
                      fill="#6366f1"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="restingHr"
                      name="FC repos (bpm)"
                      stroke="#f43f5e"
                      strokeWidth={2}
                      connectNulls
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="hrvMs"
                      name="HRV (ms)"
                      stroke="#10b981"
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
