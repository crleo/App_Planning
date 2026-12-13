"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Flag,
  Upload,
  Mountain,
  Timer,
  Flame,
  Droplets,
  Zap,
  Utensils,
  Save,
  Trash2,
  Copy,
  Check,
  Sparkles,
  Footprints,
  Bike,
  TrendingUp,
  Info,
  FolderOpen,
  Loader2,
  Printer,
  Link2,
} from "lucide-react";
import type { AnalyticsSummary } from "@/lib/analytics";
import type { UserSettingsData } from "@/lib/types";
import {
  buildNutritionProposals,
  computeRacePlan,
  estimateRealisticTimeSec,
  formatClockColon,
  formatClockHMS,
  formatPaceMinSec,
  getRecommendedCarbsRange,
  parseRaceGpx,
  type NutritionConfig,
  type PacingStrategy,
  type ParsedRaceCourse,
  type RaceKmPlanRow,
  type RaceSport,
  type SavedRacePlanRecord,
} from "@/lib/race-planner";
import { useIsDarkTheme } from "./ThemeToggle";

interface RacePlanViewProps {
  analytics: AnalyticsSummary;
  settings: UserSettingsData;
}

const DEFAULT_NUTRITION: NutritionConfig = {
  carbsPerHourG: 60,
  gelCarbsG: 25,
  drinkCarbsPerFlaskG: 30,
  solidCarbsG: 0,
  intakeIntervalMin: 25,
  preset: "mixed_drink_gels",
  fluidMlPerHour: 550,
};

function difficultyStyle(diff: RaceKmPlanRow["difficulty"]): string {
  switch (diff) {
    case "descente":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
    case "plat":
      return "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300";
    case "faux_plat":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
    case "montee":
      return "bg-orange-500/15 text-orange-700 dark:text-orange-300";
    case "raide":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300";
  }
}

function feasibilityStyle(level: "comfort" | "realistic" | "ambitious" | "extreme"): string {
  switch (level) {
    case "comfort":
      return "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200";
    case "realistic":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200";
    case "ambitious":
      return "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200";
    case "extreme":
      return "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200";
  }
}

export function RacePlanView({ analytics, settings }: RacePlanViewProps) {
  const isDark = useIsDarkTheme();
  const [mounted, setMounted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Parcours actif & paramètres
  const [course, setCourse] = useState<ParsedRaceCourse | null>(null);
  const [raceName, setRaceName] = useState("");
  const [raceDate, setRaceDate] = useState("");
  const [sport, setSport] = useState<RaceSport>("run");
  const [targetTimeSec, setTargetTimeSec] = useState<number>(5400);
  const [pacingStrategy, setPacingStrategy] = useState<PacingStrategy>("even_effort");
  const [nutritionConfig, setNutritionConfig] = useState<NutritionConfig>(DEFAULT_NUTRITION);
  const [trainingPlanId, setTrainingPlanId] = useState<number | null>(null);
  const [availableTrainingPlans, setAvailableTrainingPlans] = useState<
    Array<{ id: number; name: string; targetRaceName: string; targetRaceDate: string }>
  >([]);

  // UI & persistance
  const [isDragging, setIsDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedRacePlanRecord[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [onlyKeyKms, setOnlyKeyKms] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchSavedPlans = useCallback(async () => {
    setLoadingPlans(true);
    try {
      const res = await fetch("/api/race-plans", { cache: "no-store" });
      const data = (await res.json()) as { ok?: boolean; plans?: SavedRacePlanRecord[] };
      if (data.ok && Array.isArray(data.plans)) {
        setSavedPlans(data.plans);
      }
    } catch {
      // silencieux si hors-ligne
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  useEffect(() => {
    void fetchSavedPlans();
    fetch("/api/plans", { cache: "no-store" })
      .then((r) => r.json())
      .then(
        (d: {
          plans?: Array<{
            id: number;
            name: string;
            targetRaceName: string;
            targetRaceDate: string;
          }>;
        }) => {
          if (Array.isArray(d.plans)) setAvailableTrainingPlans(d.plans);
        }
      )
      .catch(() => {});
  }, [fetchSavedPlans]);

  const loadGpxFile = async (file: File) => {
    setParseError(null);
    setSaveFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseRaceGpx(text, file.name);
      const realisticSec = estimateRealisticTimeSec(
        parsed,
        parsed.sport,
        settings,
        analytics.latestPmc.ctl
      );
      const roundedRealistic = Math.round(realisticSec / 10) * 10;
      const recCarbs = getRecommendedCarbsRange(roundedRealistic);
      const proposals = buildNutritionProposals(
        roundedRealistic,
        recCarbs.defaultTarget,
        parsed.sport
      );
      const bestProposal = proposals.find((p) => p.recommended) ?? proposals[1];

      setCourse(parsed);
      setRaceName(parsed.name);
      setSport(parsed.sport);
      setTargetTimeSec(roundedRealistic);
      setPacingStrategy("even_effort");
      setNutritionConfig(bestProposal.config);
      setOnlyKeyKms(parsed.segments.length > 60);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Impossible de lire ce fichier GPX."
      );
    }
  };

  const handleSportChange = (nextSport: RaceSport) => {
    setSport(nextSport);
    if (course) {
      const realisticSec = estimateRealisticTimeSec(
        course,
        nextSport,
        settings,
        analytics.latestPmc.ctl
      );
      setTargetTimeSec(Math.round(realisticSec / 10) * 10);
    }
  };

  const handleLoadSavedPlan = (plan: SavedRacePlanRecord) => {
    setParseError(null);
    setSaveFeedback(null);
    setCourse(plan.courseJson);
    setRaceName(plan.name);
    setRaceDate(plan.raceDate ?? "");
    setSport(plan.sport);
    setTargetTimeSec(plan.targetTimeSec);
    setPacingStrategy(plan.pacingStrategy);
    setNutritionConfig(plan.nutritionJson);
    setTrainingPlanId(plan.trainingPlanId ?? null);
    setOnlyKeyKms(plan.courseJson.segments.length > 60);
  };

  const handleSavePlan = async () => {
    if (!course) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const res = await fetch("/api/race-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: raceName.trim() || course.name,
          raceDate: raceDate || null,
          sport,
          targetTimeSec,
          pacingStrategy,
          courseJson: course,
          nutritionJson: nutritionConfig,
          trainingPlanId,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSaveFeedback(data.error ?? "Erreur lors de l'enregistrement.");
      } else {
        setSaveFeedback("Plan de course enregistré.");
        await fetchSavedPlans();
      }
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : "Erreur réseau.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async (id: number) => {
    if (!window.confirm("Supprimer ce plan de course enregistré ?")) return;
    try {
      await fetch(`/api/race-plans/${id}`, { method: "DELETE" });
      setSavedPlans((prev) => prev.filter((p) => p.id !== id));
    } catch {
      // ignore
    }
  };

  // Calcul complet du plan de course & nutrition
  const plan = useMemo(() => {
    if (!course) return null;
    return computeRacePlan({
      course,
      sport,
      targetTimeSec,
      pacingStrategy,
      settings,
      ctl: analytics.latestPmc.ctl,
      nutritionConfig,
    });
  }, [course, sport, targetTimeSec, pacingStrategy, settings, analytics.latestPmc.ctl, nutritionConfig]);

  // Décomposition H / M / S pour les champs d'édition temps cible
  const targetH = Math.floor(targetTimeSec / 3600);
  const targetM = Math.floor((targetTimeSec % 3600) / 60);
  const targetS = targetTimeSec % 60;

  const updateHMS = (h: number, m: number, s: number) => {
    const safeH = Math.max(0, Math.min(99, Number.isFinite(h) ? h : 0));
    const safeM = Math.max(0, Math.min(59, Number.isFinite(m) ? m : 0));
    const safeS = Math.max(0, Math.min(59, Number.isFinite(s) ? s : 0));
    const total = safeH * 3600 + safeM * 60 + safeS;
    if (total >= 60) setTargetTimeSec(total);
  };

  const handleCopyMemo = async () => {
    if (!course || !plan) return;
    const lines = [
      `🏁 PLAN DE COURSE : ${raceName || course.name}`,
      `Parcours : ${course.totalDistanceKm} km • +${course.totalGainM}m / -${course.totalLossM}m`,
      `Objectif : ${formatClockHMS(plan.targetTimeSec)} (${
        sport === "run"
          ? `${formatPaceMinSec(plan.avgPaceSecPerKm)} /km`
          : `${plan.avgSpeedKmh} km/h`
      })`,
      `Nutrition : ${plan.nutrition.actualCarbsPerHourG} g/h (total ${plan.nutrition.totalCarbsG} g) — ${plan.nutrition.gelCount} gel(s), ${plan.nutrition.flaskCount} flasque(s), ${plan.nutrition.solidCount} solide(s)`,
      "",
      "--- PASSAGES KM PAR KM ---",
      ...plan.kmRows.map((r) => {
        const paceStr =
          sport === "run" ? `${formatPaceMinSec(r.targetPaceSecPerKm)}/km` : `${r.targetSpeedKmh} km/h`;
        const nutri =
          r.nutritionEvents.length > 0
            ? ` | 🍬 ${r.nutritionEvents.map((e) => `${e.label} (${e.carbsG}g)`).join(", ")}`
            : "";
        return `Km ${r.kmIndex} (${r.gradePct >= 0 ? `+${r.gradePct}` : r.gradePct}%) : ${paceStr} → ${formatClockColon(
          r.cumulativeTimeSec
        )}${nutri}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 2000);
    } catch {
      // fallback silencieux
    }
  };

  const displayedRows = useMemo(() => {
    if (!plan) return [];
    if (!onlyKeyKms) return plan.kmRows;
    return plan.kmRows.filter(
      (r, idx) =>
        idx === 0 ||
        idx === plan.kmRows.length - 1 ||
        r.kmIndex % 5 === 0 ||
        r.nutritionEvents.length > 0 ||
        r.waypointNames.length > 0
    );
  }, [plan, onlyKeyKms]);

  return (
    <div className="space-y-5">
      {/* 1. En-tête + Import GPX + Plans enregistrés */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm print:hidden sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Flag className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Plan de course &amp; Nutrition
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Importez un parcours .gpx pour générer vos allures km par km et votre stratégie
                glucidique
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-950/70">
              Allure seuil :{" "}
              <strong className="text-slate-800 dark:text-slate-100">
                {formatPaceMinSec(settings.thresholdPaceSecPerKm)} /km
              </strong>
            </span>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-950/70">
              FTP : <strong className="text-slate-800 dark:text-slate-100">{settings.ftpWatts} W</strong>
            </span>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-800 dark:bg-slate-950/70">
              CTL : <strong className="text-slate-800 dark:text-slate-100">{analytics.latestPmc.ctl}</strong>
            </span>
          </div>
        </div>

        {/* Zone dépôt GPX */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void loadGpxFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${
            isDragging
              ? "border-sky-500 bg-sky-500/10"
              : "border-slate-300 bg-slate-50/70 hover:border-sky-500/60 hover:bg-sky-500/5 dark:border-slate-700 dark:bg-slate-950/60"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void loadGpxFile(file);
              e.target.value = "";
            }}
          />
          <Upload className="h-6 w-6 text-sky-500" />
          <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {course
              ? "Importer un autre parcours .gpx"
              : "Glissez-déposez votre fichier .gpx ici ou cliquez pour choisir"}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Compatible Strava, Komoot, OpenRunner, Trace de Trail, Garmin, Coros (trace ou route)
          </p>
        </div>

        {parseError && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200">
            {parseError}
          </div>
        )}

        {/* Plans de course enregistrés */}
        {(loadingPlans || savedPlans.length > 0) && (
          <div className="mt-4 border-t border-slate-200 pt-3.5 dark:border-slate-800">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <FolderOpen className="h-3.5 w-3.5 text-sky-500" />
              <span>Plans de course enregistrés ({savedPlans.length})</span>
            </div>

            {loadingPlans ? (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Chargement…
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {savedPlans.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/70"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSavedPlan(p)}
                      className="min-w-0 flex-1 text-left transition hover:text-sky-600 dark:hover:text-sky-300"
                    >
                      <div className="truncate font-semibold text-slate-900 dark:text-white">
                        {p.name}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {p.courseJson.totalDistanceKm} km • +{p.courseJson.totalGainM}m • Cible{" "}
                        <strong>{formatClockHMS(p.targetTimeSec)}</strong> •{" "}
                        {p.nutritionJson.carbsPerHourG} g/h
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePlan(p.id)}
                      aria-label={`Supprimer ${p.name}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Suite affichée dès qu'un parcours GPX est chargé */}
      {course && plan && (
        <>
          {/* 2. Identité du parcours + Résumé GPX + Profil Altimétrique */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-end gap-2.5">
                <div className="min-w-[200px] flex-1">
                  <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Nom de la course
                  </label>
                  <input
                    type="text"
                    value={raceName}
                    onChange={(e) => setRaceName(e.target.value)}
                    className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Date (optionnel)
                  </label>
                  <input
                    type="date"
                    value={raceDate}
                    onChange={(e) => setRaceDate(e.target.value)}
                    className="min-h-[38px] rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                {availableTrainingPlans.length > 0 && (
                  <div className="print:hidden">
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Link2 className="h-3 w-3" /> Plan lié
                    </label>
                    <select
                      value={trainingPlanId ?? ""}
                      onChange={(e) => {
                        const nextId = e.target.value ? Number(e.target.value) : null;
                        setTrainingPlanId(nextId);
                        const found = availableTrainingPlans.find((tp) => tp.id === nextId);
                        if (found && !raceDate) setRaceDate(found.targetRaceDate);
                      }}
                      className="min-h-[38px] max-w-[190px] rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="">Aucun plan lié</option>
                      {availableTrainingPlans.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.targetRaceName} ({tp.targetRaceDate})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Discipline
                  </label>
                  <div className="inline-flex rounded-xl border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => handleSportChange("run")}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition ${
                        sport === "run"
                          ? "bg-sky-500 text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <Footprints className="h-3.5 w-3.5" />
                      Course / Trail
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSportChange("bike")}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition ${
                        sport === "bike"
                          ? "bg-sky-500 text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <Bike className="h-3.5 w-3.5" />
                      Vélo
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimer / Bracelet
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyMemo()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {copiedMemo ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Copié !
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copier mémo
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePlan()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-400 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Enregistrer
                </button>
              </div>
            </div>

            {saveFeedback && (
              <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {saveFeedback}
              </p>
            )}

            {/* KPIs parcours GPX */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Distance
                </span>
                <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                  {course.totalDistanceKm} km
                </p>
                <p className="text-[10px] text-slate-400">
                  ≈ {plan.equivalentFlatKm} km-effort
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Dénivelé + / -
                </span>
                <p className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  +{course.totalGainM} m
                </p>
                <p className="text-[10px] text-slate-400">-{course.totalLossM} m</p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Altitude
                </span>
                <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
                  {course.hasElevation ? `${course.maxElevationM} m` : "—"}
                </p>
                <p className="text-[10px] text-slate-400">
                  {course.hasElevation ? `Min ${course.minElevationM} m` : "Sans altitude GPX"}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Chrono cible
                </span>
                <p className="mt-0.5 text-lg font-bold text-sky-600 dark:text-sky-400">
                  {formatClockHMS(plan.targetTimeSec)}
                </p>
                <p className="text-[10px] text-slate-400">
                  {sport === "run"
                    ? `${formatPaceMinSec(plan.avgPaceSecPerKm)} /km moy.`
                    : `${plan.avgSpeedKmh} km/h moy.`}
                </p>
              </div>

              <div className="col-span-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 sm:col-span-1 dark:border-slate-800 dark:bg-slate-950/70">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Glucides totaux
                </span>
                <p className="mt-0.5 text-lg font-bold text-amber-600 dark:text-amber-400">
                  {plan.nutrition.totalCarbsG} g
                </p>
                <p className="text-[10px] text-slate-400">
                  ≈ {plan.nutrition.actualCarbsPerHourG} g/h • {(plan.nutrition.totalFluidMl / 1000).toFixed(1)} L
                </p>
              </div>
            </div>

            {/* Graphique profil altimétrique */}
            {course.hasElevation && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <Mountain className="h-3.5 w-3.5 text-emerald-500" />
                    Profil altimétrique du parcours
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {course.pointCount.toLocaleString("fr-FR")} points GPS analysés
                  </span>
                </div>
                <div className="h-44 w-full min-w-0">
                  {mounted && (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={course.profile}
                        margin={{ top: 6, right: 10, left: -18, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="raceEleGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={isDark ? "#10b981" : "#0d9468"} stopOpacity={0.34} />
                            <stop offset="95%" stopColor={isDark ? "#3b82f6" : "#0e5fa8"} stopOpacity={0.04} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={isDark ? "#283546" : "#e2e8f0"}
                        />
                        <XAxis
                          dataKey="km"
                          tickFormatter={(v) => `${v}km`}
                          tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                          minTickGap={24}
                        />
                        <YAxis
                          domain={["dataMin - 15", "dataMax + 15"]}
                          tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                        />
                        <Tooltip
                          formatter={(val, name) =>
                            name === "elevationM" ? [`${val} m`, "Altitude"] : [`${val}%`, "Pente"]
                          }
                          labelFormatter={(km) => `Km ${km}`}
                          contentStyle={{
                            backgroundColor: isDark ? "#18212C" : "#ffffff",
                            borderColor: isDark ? "#283546" : "#e2e8f0",
                            color: isDark ? "#f1f5f9" : "#0f172a",
                            borderRadius: "0.75rem",
                            fontSize: "12px",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="elevationM"
                          stroke={isDark ? "#10b981" : "#0d9468"}
                          strokeWidth={2}
                          fill="url(#raceEleGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 3. Grille : Objectif de performance + Plan Nutrition */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* 3A. Objectif de performance & Stratégie d'allure */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="mb-3 flex items-center gap-2">
                <Timer className="h-4 w-4 text-sky-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    1. Performance cible &amp; stratégie d&apos;allure
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Propositions calibrées sur votre niveau actuel ou temps libre
                  </p>
                </div>
              </div>

              {/* 3 objectifs suggérés selon le niveau */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {plan.suggestions.map((s) => {
                  const isSelected = Math.abs(targetTimeSec - s.targetTimeSec) <= 15;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setTargetTimeSec(s.targetTimeSec)}
                      className={`flex flex-col rounded-xl border p-2.5 text-left transition ${
                        isSelected
                          ? "border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/30"
                          : "border-slate-200 bg-slate-50/80 hover:border-sky-500/40 dark:border-slate-800 dark:bg-slate-950/70"
                      }`}
                    >
                      <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                        {s.label}
                      </span>
                      <span className="mt-1 text-base font-bold text-sky-600 dark:text-sky-400">
                        {formatClockHMS(s.targetTimeSec)}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {sport === "run"
                          ? `${formatPaceMinSec(s.avgPaceSecPerKm)} /km`
                          : `${s.avgSpeedKmh.toFixed(1)} km/h`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Réglage précis H / M / S */}
              <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Temps cible personnalisé
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTargetTimeSec((t) => Math.max(60, t - 60))}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      -1 min
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetTimeSec((t) => t + 60)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      +1 min
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Heures</label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={targetH}
                      onChange={(e) => updateHMS(Number(e.target.value), targetM, targetS)}
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Minutes</label>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={targetM}
                      onChange={(e) => updateHMS(targetH, Number(e.target.value), targetS)}
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400">Secondes</label>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={targetS}
                      onChange={(e) => updateHMS(targetH, targetM, Number(e.target.value))}
                      className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Évaluation faisabilité */}
              <div
                className={`mt-3 rounded-xl border p-3 text-xs ${feasibilityStyle(
                  plan.feasibility.level
                )}`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Faisabilité : {plan.feasibility.label}
                  </span>
                  <span>Indice {plan.feasibility.ratioPct}%</span>
                </div>
                <p className="mt-1 text-[11px] opacity-90">{plan.feasibility.explanation}</p>
              </div>

              {/* Stratégie de gestion d'allure */}
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Gestion d&apos;allure (Pacing)
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    {
                      id: "even_effort" as const,
                      title: "Effort constant",
                      desc: "Adapte l'allure au dénivelé (GAP)",
                    },
                    {
                      id: "negative_split" as const,
                      title: "Negative split",
                      desc: "Départ prudent, accélération 2e moitié",
                    },
                    {
                      id: "conservative_finish" as const,
                      title: "Fin prudente",
                      desc: "Anticipe la fatigue sur effort long",
                    },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPacingStrategy(st.id)}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        pacingStrategy === st.id
                          ? "border-sky-500 bg-sky-500/10"
                          : "border-slate-200 bg-slate-50/80 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/70"
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {st.title}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {st.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* 3B. Plan de nutrition à l'effort */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="mb-3 flex items-center gap-2">
                <Utensils className="h-4 w-4 text-amber-500" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    2. Nutrition à l&apos;effort &amp; répartition
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {plan.nutrition.recommendedRangeGPerHour.label}
                  </p>
                </div>
              </div>

              {/* Cible glucides / heure */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Cible glucides par heure
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={120}
                      step={5}
                      value={nutritionConfig.carbsPerHourG}
                      onChange={(e) =>
                        setNutritionConfig((prev) => ({
                          ...prev,
                          carbsPerHourG: Math.max(0, Math.min(120, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-sm font-bold text-amber-600 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-400"
                    />
                    <span className="text-xs font-semibold text-slate-500">g/h</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={5}
                  value={nutritionConfig.carbsPerHourG}
                  onChange={(e) =>
                    setNutritionConfig((prev) => ({
                      ...prev,
                      carbsPerHourG: Number(e.target.value),
                    }))
                  }
                  className="mt-2 w-full accent-amber-500"
                />
                <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                  <span>0 g/h</span>
                  <span>40 g/h</span>
                  <span>60 g/h</span>
                  <span>90 g/h</span>
                  <span>120 g/h</span>
                </div>
              </div>

              {/* Propositions de stratégies nutritionnelles */}
              <div className="mt-3">
                <div className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span>Propositions de stratégies</span>
                </div>
                <div className="space-y-1.5">
                  {plan.nutritionProposals.map((prop) => {
                    const isSelected = nutritionConfig.preset === prop.id;
                    return (
                      <button
                        key={prop.id}
                        type="button"
                        onClick={() => setNutritionConfig(prop.config)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                          isSelected
                            ? "border-amber-500 bg-amber-500/10"
                            : "border-slate-200 bg-slate-50/70 hover:border-amber-500/40 dark:border-slate-800 dark:bg-slate-950/70"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                            <span>{prop.title}</span>
                            {prop.recommended && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                                Recommandé
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {prop.subtitle}
                          </p>
                        </div>
                        <span className="shrink-0 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {prop.config.gelCarbsG}g gel
                          {prop.config.drinkCarbsPerFlaskG > 0
                            ? ` • ${prop.config.drinkCarbsPerFlaskG}g boisson`
                            : ""}
                          {prop.config.solidCarbsG > 0 ? ` • ${prop.config.solidCarbsG}g solide` : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Paramètres fins des produits */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Gel (g)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={nutritionConfig.gelCarbsG}
                    onChange={(e) =>
                      setNutritionConfig((prev) => ({
                        ...prev,
                        gelCarbsG: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Boisson / 500ml (g)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={nutritionConfig.drinkCarbsPerFlaskG}
                    onChange={(e) =>
                      setNutritionConfig((prev) => ({
                        ...prev,
                        drinkCarbsPerFlaskG: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Solide / barre (g)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={nutritionConfig.solidCarbsG}
                    onChange={(e) =>
                      setNutritionConfig((prev) => ({
                        ...prev,
                        solidCarbsG: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    Eau (ml/h)
                  </label>
                  <input
                    type="number"
                    min={250}
                    max={1200}
                    step={50}
                    value={nutritionConfig.fluidMlPerHour}
                    onChange={(e) =>
                      setNutritionConfig((prev) => ({
                        ...prev,
                        fluidMlPerHour: Math.max(250, Number(e.target.value) || 500),
                      }))
                    }
                    className="mt-0.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              {/* Checklist ravitaillement à emporter */}
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5 text-center">
                <div>
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Zap className="h-3 w-3 text-amber-500" />
                    Gels
                  </div>
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    {plan.nutrition.gelCount}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Droplets className="h-3 w-3 text-sky-500" />
                    Flasques 500ml
                  </div>
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    {plan.nutrition.flaskCount}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <Flame className="h-3 w-3 text-emerald-500" />
                    Solides
                  </div>
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    {plan.nutrition.solidCount}
                  </div>
                </div>
              </div>

              {/* Conseils */}
              <div className="mt-3 space-y-1">
                {plan.nutrition.advice.map((tip, i) => (
                  <p
                    key={i}
                    className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300"
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
                    <span>{tip}</span>
                  </p>
                ))}
              </div>
            </section>
          </div>

          {/* 4. Chronologie dédiée des prises nutritionnelles */}
          {plan.nutrition.events.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Chronologie des prises nutritionnelles ({plan.nutrition.events.length} prises •{" "}
                  {plan.nutrition.totalCarbsG} g)
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Rythme effectif : <strong>{plan.nutrition.actualCarbsPerHourG} g/h</strong>
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {plan.nutrition.events.map((ev) => (
                  <div
                    key={ev.index}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                      ev.itemType === "gel"
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                        : ev.itemType === "drink"
                        ? "border-sky-500/40 bg-sky-500/10 text-sky-900 dark:text-sky-200"
                        : "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
                    }`}
                  >
                    <span className="rounded-md bg-white/70 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-900 dark:bg-slate-900/80 dark:text-white">
                      {formatClockHMS(ev.timeSec)}
                    </span>
                    <div>
                      <div className="font-semibold">
                        Km {ev.km} • {ev.label}
                      </div>
                      <div className="text-[10px] opacity-80">
                        +{ev.carbsG} g (cumul {ev.cumulativeCarbsG} g)
                        {ev.note ? ` • ${ev.note}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 5. Tableau Plan de course kilomètre par kilomètre */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900/90">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Plan de course kilomètre par kilomètre ({plan.kmRows.length} tronçons)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Allures ajustées à la pente, passages chrono cumulés et prises nutritionnelles
                </p>
              </div>

              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setOnlyKeyKms(false)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    !onlyKeyKms
                      ? "bg-sky-500 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Tous les km ({plan.kmRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyKeyKms(true)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    onlyKeyKms
                      ? "bg-sky-500 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Km clés &amp; ravitos
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Km</th>
                    <th className="px-3 py-2.5">Relief &amp; Pente</th>
                    <th className="px-3 py-2.5">
                      {sport === "run" ? "Allure cible" : "Vitesse cible"}
                    </th>
                    <th className="px-3 py-2.5">Temps km</th>
                    <th className="px-3 py-2.5">Passage cumulé</th>
                    <th className="px-3 py-2.5">Zone / FC</th>
                    <th className="px-3 py-2.5">Nutrition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {displayedRows.map((row) => (
                    <tr
                      key={row.kmIndex}
                      className={`transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                        row.nutritionEvents.length > 0 ? "bg-amber-500/[0.04]" : ""
                      }`}
                    >
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        <div>
                          Km {row.kmIndex}
                          {row.distanceKm < 0.98 && (
                            <span className="ml-1 text-[10px] font-normal text-slate-400">
                              ({row.distanceKm} km)
                            </span>
                          )}
                        </div>
                        {row.waypointNames.length > 0 && (
                          <div className="mt-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-400">
                            📍 {row.waypointNames.join(", ")}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${difficultyStyle(
                              row.difficulty
                            )}`}
                          >
                            {row.gradePct > 0 ? `+${row.gradePct}%` : `${row.gradePct}%`}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            +{row.gainM}m / -{row.lossM}m
                          </span>
                        </div>
                      </td>

                      <td className="px-3 py-2.5 font-mono text-sm font-bold text-sky-600 dark:text-sky-400">
                        {sport === "run"
                          ? `${formatPaceMinSec(row.targetPaceSecPerKm)} /km`
                          : `${row.targetSpeedKmh.toFixed(1)} km/h`}
                      </td>

                      <td className="px-3 py-2.5 font-mono text-slate-700 dark:text-slate-200">
                        {formatClockHMS(row.segmentTimeSec)}
                      </td>

                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                        {formatClockColon(row.cumulativeTimeSec)}
                      </td>

                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-700 dark:text-slate-200">
                          {row.effortZone}
                        </div>
                        <div className="text-[10px] text-slate-400">{row.estimatedHrRange}</div>
                      </td>

                      <td className="px-3 py-2.5">
                        {row.nutritionEvents.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {row.nutritionEvents.map((ev) => (
                              <span
                                key={ev.index}
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                  ev.itemType === "gel"
                                    ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                    : ev.itemType === "drink"
                                    ? "bg-sky-500/15 text-sky-800 dark:text-sky-300"
                                    : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                                }`}
                              >
                                {ev.itemType === "gel"
                                  ? "⚡"
                                  : ev.itemType === "drink"
                                  ? "🥤"
                                  : "🍫"}{" "}
                                {ev.carbsG}g
                                <span className="opacity-75">({ev.cumulativeCarbsG}g)</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
