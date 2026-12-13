"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Download,
  Trash2,
  CheckCircle2,
  Clock,
  Save,
  Calendar,
  Activity,
  Pencil,
  Copy,
  ArrowRight,
  GitMerge,
  BookmarkPlus,
  Flame,
  Zap,
  BarChart3,
  Layers,
  LayoutGrid,
  HeartPulse,
} from "lucide-react";
import type {
  NutritionSettingsData,
  StreamPoint,
  UserSettingsData,
  WorkoutRecord,
  WorkoutStatus,
  WorkoutStep,
} from "@/lib/types";
import { computeWorkoutFuelingRecommendation } from "@/lib/nutrition/peri-workout";
import { formatDistanceKm, formatDuration, formatPace } from "@/lib/date-utils";
import {
  computeStepsZoneDistribution,
  getRpeMeta,
  inferStepZone,
  resolveAthleteZones,
  RPE_SCALE,
  ZONE_STYLES,
} from "@/lib/zones";
import {
  deleteWorkoutAction,
  duplicateWorkoutAction,
  mergePlannedWithCompletedAction,
  shiftWorkoutDateAction,
  updateWorkoutFeedbackAction,
} from "@/actions/workout-actions";
import { WorkoutStreamChart } from "./WorkoutStreamChart";
import { CollapsibleDetail, InfoTooltip } from "./ui/Disclosure";

type DrawerTab = "summary" | "charts" | "structure" | "fueling";

interface WorkoutDetailModalProps {
  workout: WorkoutRecord;
  streams: StreamPoint[];
  weekWorkouts?: WorkoutRecord[];
  settings?: UserSettingsData;
  nutritionSettings?: NutritionSettingsData;
  onEdit?: (workout: WorkoutRecord) => void;
  onClose: () => void;
}

const SPORT_LABELS: Record<WorkoutRecord["sport"], string> = {
  run: "Course",
  bike: "Vélo",
  swim: "Natation",
  strength: "Musculation",
  mobility: "Mobilité",
};

function formatStepTarget(step: WorkoutStep): string {
  if (step.targetType === "open" || step.targetMin === undefined) return "Libre";
  if (step.targetType === "pace") {
    const minStr = formatPace(step.targetMin);
    const maxStr = step.targetMax ? ` – ${formatPace(step.targetMax)}` : "";
    return `${minStr}${maxStr}`;
  }
  if (step.targetType === "power") {
    const unit = step.targetUnit === "percent_ftp" ? "% FTP" : "W";
    const maxStr = step.targetMax ? `–${step.targetMax}` : "";
    return `${step.targetMin}${maxStr} ${unit}`;
  }
  if (step.targetType === "hr") {
    const maxStr = step.targetMax ? `–${step.targetMax}` : "";
    return `${step.targetMin}${maxStr} bpm`;
  }
  return "Libre";
}

function formatStepDuration(step: WorkoutStep): string {
  if (step.durationType === "time") return formatDuration(step.durationValue);
  if (step.durationType === "distance") {
    return step.durationValue >= 1000
      ? `${(step.durationValue / 1000).toFixed(2)} km`
      : `${step.durationValue} m`;
  }
  return "Libre";
}

function compliancePct(actual: number | null, planned: number | null): number | null {
  if (!actual || !planned || planned <= 0) return null;
  return Math.round((actual / planned) * 100);
}

export function WorkoutDetailModal({
  workout,
  streams: initialStreams,
  weekWorkouts = [],
  settings,
  nutritionSettings,
  onEdit,
  onClose,
}: WorkoutDetailModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DrawerTab>("summary");
  const [rpe, setRpe] = useState<number | null>(workout.rpe ?? null);
  const [avgHrInput, setAvgHrInput] = useState<string>(workout.avgHr ? String(workout.avgHr) : "");
  const [maxHrInput, setMaxHrInput] = useState<string>(workout.maxHr ? String(workout.maxHr) : "");
  const [feelingNotes, setFeelingNotes] = useState<string>(workout.feelingNotes ?? "");
  const [status, setStatus] = useState<WorkoutStatus>(workout.status);
  const [date, setDate] = useState<string>(workout.date);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [templateSaved, setTemplateSaved] = useState(false);
  const [streams, setStreams] = useState<StreamPoint[]>(initialStreams);
  const [loadingStreams, setLoadingStreams] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState<string>("");

  // Fermeture au clavier (Échap)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const athleteZones = useMemo(() => resolveAthleteZones(settings), [settings]);
  const structureZoneDist = useMemo(
    () =>
      workout.structureJson && workout.structureJson.length > 0
        ? computeStepsZoneDistribution(workout.structureJson, workout.sport, athleteZones)
        : null,
    [workout.structureJson, workout.sport, athleteZones]
  );

  const realizedZoneBreakdown = useMemo(() => {
    const zSec = workout.analyticsJson?.zoneSec;
    if (!zSec) return null;
    const total = zSec[0] + zSec[1] + zSec[2];
    if (total <= 60) return null;
    const keys: Array<"Z1" | "Z2" | "Z3"> = ["Z1", "Z2", "Z3"];
    return keys.map((z, idx) => ({
      zone: z,
      minutes: Math.round(zSec[idx] / 60),
      percent: Math.round((zSec[idx] / total) * 100),
      color: ZONE_STYLES[z].darkHex,
      label: ZONE_STYLES[z].shortLabel,
    }));
  }, [workout.analyticsJson]);

  const fuelingRec = useMemo(
    () =>
      settings && (workout.actualDurationSec || workout.plannedDurationSec)
        ? computeWorkoutFuelingRecommendation(workout, settings, nutritionSettings)
        : null,
    [workout, settings, nutritionSettings]
  );

  // Chargement à la demande des streams si non préchargés
  useEffect(() => {
    setStreams(initialStreams);
    if (initialStreams.length > 0 || workout.status !== "completed") return;
    let cancelled = false;
    setLoadingStreams(true);
    fetch(`/api/workouts/${workout.id}/streams?maxPoints=450`)
      .then((r) => r.json())
      .then((d: { ok?: boolean; streams?: StreamPoint[] }) => {
        if (!cancelled && d.ok && Array.isArray(d.streams) && d.streams.length > 0) {
          setStreams(d.streams);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingStreams(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workout.id, workout.status, initialStreams]);

  const isDone = status === "completed";
  const displayDuration = isDone
    ? workout.actualDurationSec || workout.plannedDurationSec
    : workout.plannedDurationSec;
  const displayDistance = isDone
    ? workout.actualDistanceM || workout.plannedDistanceM
    : workout.plannedDistanceM;
  const displayTss = isDone ? workout.tss || workout.plannedTss : workout.plannedTss;

  const hasPlannedAndActual =
    workout.status === "completed" &&
    Boolean(workout.plannedDurationSec || workout.plannedTss) &&
    Boolean(workout.actualDurationSec || workout.tss);
  const durPct = compliancePct(workout.actualDurationSec, workout.plannedDurationSec);
  const tssPct = compliancePct(workout.tss, workout.plannedTss);

  const hasStructure = Boolean(
    (workout.structureJson && workout.structureJson.length > 0) ||
      (workout.strengthJson && workout.strengthJson.length > 0)
  );

  const mergeCandidates = weekWorkouts.filter((other) => {
    if (other.id === workout.id) return false;
    if (other.sport !== workout.sport) return false;
    if (workout.status === "completed") {
      return other.status === "planned";
    }
    return other.status === "completed" && !other.plannedDurationSec && !other.plannedTss;
  });

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateWorkoutFeedbackAction({
        id: workout.id,
        rpe,
        feelingNotes: feelingNotes || null,
        status,
        date,
        avgHr: avgHrInput ? Number(avgHrInput) : null,
        maxHr: maxHrInput ? Number(maxHrInput) : null,
      });
      router.refresh();
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicate = async () => {
    setActionBusy("duplicate");
    try {
      await duplicateWorkoutAction({ id: workout.id });
      router.refresh();
      onClose();
    } finally {
      setActionBusy(null);
    }
  };

  const handleShiftNextDay = async () => {
    setActionBusy("shift");
    try {
      await shiftWorkoutDateAction(workout.id, 1);
      router.refresh();
      onClose();
    } finally {
      setActionBusy(null);
    }
  };

  const handleSaveAsTemplate = async () => {
    setActionBusy("template");
    try {
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: workout.title,
          sport: workout.sport,
          description: workout.description,
          plannedDurationSec: workout.plannedDurationSec || workout.actualDurationSec || null,
          plannedDistanceM: workout.plannedDistanceM || workout.actualDistanceM || null,
          plannedTss: workout.plannedTss || workout.tss || null,
          structureJson: workout.structureJson,
          strengthJson: workout.strengthJson,
        }),
      });
      if (res.ok) {
        setTemplateSaved(true);
        router.refresh();
      }
    } finally {
      setActionBusy(null);
    }
  };

  const handleMerge = async () => {
    const targetId = Number(mergeTargetId);
    if (!targetId) return;
    setActionBusy("merge");
    try {
      await mergePlannedWithCompletedAction(
        workout.status === "completed"
          ? { plannedId: targetId, completedId: workout.id }
          : { plannedId: workout.id, completedId: targetId }
      );
      router.refresh();
      onClose();
    } finally {
      setActionBusy(null);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Supprimer définitivement « ${workout.title} » ?`)) return;
    setIsDeleting(true);
    try {
      await deleteWorkoutAction(workout.id);
      router.refresh();
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  const tabs: Array<{
    id: DrawerTab;
    label: string;
    shortLabel: string;
    Icon: typeof LayoutGrid;
    hasIndicator?: boolean;
  }> = [
    { id: "summary", label: "Résumé", shortLabel: "Résumé", Icon: LayoutGrid },
    {
      id: "charts",
      label: "Graphiques",
      shortLabel: "Courbes",
      Icon: BarChart3,
      hasIndicator: streams.length > 0,
    },
    {
      id: "structure",
      label: "Structure",
      shortLabel: "Structure",
      Icon: Layers,
      hasIndicator: hasStructure,
    },
    {
      id: "fueling",
      label: "Ravitaillement & Ressenti",
      shortLabel: "Ravito & RPE",
      Icon: HeartPulse,
    },
  ];

  const zoneSummaryBar =
    realizedZoneBreakdown ??
    (structureZoneDist && structureZoneDist.totalSeconds > 0
      ? structureZoneDist.zones
          .filter((z) => z.seconds > 0)
          .map((z) => ({
            zone: z.zone,
            minutes: Math.round(z.minutes),
            percent: z.percent,
            color: ZONE_STYLES[z.zone].darkHex,
            label: ZONE_STYLES[z.zone].shortLabel,
          }))
      : null);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Détail de la séance ${workout.title}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-drawer-in flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* EN-TÊTE FIXE DU DRAWER */}
        <header className="shrink-0 border-b border-slate-200/90 px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-0 sm:px-6 dark:border-slate-800">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  {SPORT_LABELS[workout.sport] ?? workout.sport}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                    status === "completed"
                      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-950 dark:text-slate-400"
                  }`}
                >
                  {status === "completed" ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Réalisée
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5" /> Planifiée
                    </>
                  )}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {date.slice(8, 10)}/{date.slice(5, 7)}/{date.slice(0, 4)}
                </span>
              </div>

              <h2 className="mt-2 truncate text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {workout.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le panneau"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Barre d'actions compactes */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(workout)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-400/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-sky-300"
              >
                <Pencil className="h-3.5 w-3.5" />
                Modifier
              </button>
            )}
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => void handleDuplicate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
            >
              <Copy className="h-3.5 w-3.5" />
              Dupliquer
            </button>
            <button
              type="button"
              disabled={actionBusy !== null}
              onClick={() => void handleShiftNextDay()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              +1j
            </button>
            <button
              type="button"
              disabled={actionBusy !== null || templateSaved}
              onClick={() => void handleSaveAsTemplate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-600 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {templateSaved ? "Modèle ✓" : "Modèle"}
            </button>
            <a
              href={`/api/workouts/${workout.id}/export-fit`}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-400/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
            >
              <Download className="h-3.5 w-3.5" />
              .FIT
            </a>
          </div>

          {/* 4 ONGLETS DU DRAWER */}
          <nav className="-mb-px mt-4 flex gap-1 overflow-x-auto" aria-label="Sections de la séance">
            {tabs.map((tab) => {
              const Icon = tab.Icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                    isActive
                      ? "border-sky-500 text-sky-600 dark:border-sky-400 dark:text-sky-300"
                      : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  {tab.hasIndicator && (
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400" />
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        {/* CONTENU DÉFILANT SELON L'ONGLET */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {/* ==================== ONGLET 1 : RÉSUMÉ ==================== */}
          {activeTab === "summary" && (
            <div className="space-y-5">
              {/* 4 KPIs principaux (chiffres tabulaires géants) */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Durée</p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100">
                    {formatDuration(displayDuration)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Distance</p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100">
                    {formatDistanceKm(displayDistance)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Charge</p>
                  <p className="mt-1 font-mono text-xl font-bold text-sky-600 dark:text-sky-400">
                    {displayTss ? `${Math.round(displayTss)}` : "—"}
                    {displayTss ? (
                      <span className="ml-1 text-xs font-medium text-slate-400">TSS</span>
                    ) : null}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {workout.sport === "bike" ? "Puissance NP" : "Allure moy."}
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100">
                    {workout.sport === "bike"
                      ? workout.normalizedPower
                        ? `${workout.normalizedPower} W`
                        : workout.avgPower
                        ? `${workout.avgPower} W`
                        : "—"
                      : formatPace(workout.avgPaceSecPerKm)}
                  </p>
                </div>
              </div>

              {/* Métriques secondaires compactes */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Dénivelé D+</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {workout.elevationGainM ? `${Math.round(workout.elevationGainM)} m` : "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <p className="text-xs text-slate-500 dark:text-slate-400">FC Moy / Max</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {workout.avgHr ? `${workout.avgHr}` : "—"}
                    {workout.maxHr ? ` / ${workout.maxHr}` : ""}
                    {workout.avgHr ? <span className="ml-1 text-xs text-slate-400">bpm</span> : null}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <p className="text-xs text-slate-500 dark:text-slate-400">IF / Coût net</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {workout.intensityFactor ? `${workout.intensityFactor}` : "—"}
                    {fuelingRec && fuelingRec.netSportKcal > 0
                      ? ` · ${fuelingRec.netSportKcal} kcal`
                      : ""}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <p className="text-xs text-slate-500 dark:text-slate-400">RPE / Découplage</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {rpe ? `${rpe}/10` : "—"}
                    {workout.analyticsJson?.decoupling
                      ? ` · ${workout.analyticsJson.decoupling.decouplingPercent.toFixed(1)}%`
                      : ""}
                  </p>
                </div>
              </div>

              {/* Répartition visuelle des 3 zones */}
              {zoneSummaryBar && zoneSummaryBar.length > 0 && (
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Répartition 3 zones
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {realizedZoneBreakdown ? "Réalisé" : "Planifié"}
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    {zoneSummaryBar.map((z) => (
                      <div
                        key={z.zone}
                        style={{ width: `${z.percent}%`, backgroundColor: z.color }}
                        title={`${z.label} : ${z.minutes} min (${z.percent}%)`}
                      />
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {zoneSummaryBar.map((z) => (
                      <div key={z.zone} className="flex items-center gap-2 text-xs">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: z.color }}
                        />
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {z.zone}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {z.percent}% · {z.minutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Observance Prévu vs Réalisé */}
              {hasPlannedAndActual && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-4">
                  <p className="mb-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Observance Prévu vs Réalisé
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {workout.plannedDurationSec ? (
                      <div className="text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Durée</span>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {formatDuration(workout.actualDurationSec)} /{" "}
                          {formatDuration(workout.plannedDurationSec)}
                          {durPct !== null ? ` (${durPct}%)` : ""}
                        </p>
                      </div>
                    ) : null}
                    {workout.plannedTss ? (
                      <div className="text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Charge</span>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {Math.round(workout.tss ?? 0)} / {Math.round(workout.plannedTss)} TSS
                          {tssPct !== null ? ` (${tssPct}%)` : ""}
                        </p>
                      </div>
                    ) : null}
                    {workout.plannedDistanceM && workout.actualDistanceM ? (
                      <div className="text-xs">
                        <span className="text-slate-500 dark:text-slate-400">Distance</span>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {formatDistanceKm(workout.actualDistanceM)} /{" "}
                          {formatDistanceKm(workout.plannedDistanceM)}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              {/* Description / consigne en divulgation sobre */}
              {workout.description && (
                <CollapsibleDetail title="Consignes & description" defaultOpen={workout.description.length <= 160}>
                  <p className="whitespace-pre-line leading-relaxed">{workout.description}</p>
                </CollapsibleDetail>
              )}

              {/* Rapprochement manuel si doublon Planifié / Réalisé */}
              {mergeCandidates.length > 0 && !hasPlannedAndActual && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-sky-400/35 bg-sky-500/8 p-3.5 text-xs">
                  <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                    <GitMerge className="h-4 w-4 shrink-0 text-sky-500 dark:text-sky-400" />
                    <span>Rapprocher d&apos;une séance de la semaine</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={mergeTargetId}
                      onChange={(e) => setMergeTargetId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">Choisir...</option>
                      {mergeCandidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.date.slice(8, 10)}/{c.date.slice(5, 7)} — {c.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!mergeTargetId || actionBusy !== null}
                      onClick={() => void handleMerge()}
                      className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-50 dark:bg-sky-400 dark:text-slate-950"
                    >
                      Fusionner
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== ONGLET 2 : GRAPHIQUES ==================== */}
          {activeTab === "charts" && (
            <div className="space-y-4">
              {loadingStreams ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  Chargement des courbes 1 Hz...
                </div>
              ) : streams.length > 0 ? (
                <WorkoutStreamChart
                  streams={streams}
                  sport={workout.sport}
                  settings={settings}
                />
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                  <BarChart3 className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                    Aucune courbe enregistrée
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Importez un fichier .FIT/.GPX ou synchronisez Strava pour analyser FC, allure, puissance et dénivelé.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ==================== ONGLET 3 : STRUCTURE ==================== */}
          {activeTab === "structure" && (
            <div className="space-y-4">
              {workout.structureJson && workout.structureJson.length > 0 ? (
                <>
                  {structureZoneDist && structureZoneDist.totalSeconds > 0 && (
                    <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        {structureZoneDist.zones.map(
                          (z) =>
                            z.percent > 0 && (
                              <div
                                key={z.zone}
                                style={{
                                  width: `${z.percent}%`,
                                  backgroundColor: ZONE_STYLES[z.zone].darkHex,
                                }}
                                title={`${z.label} : ${Math.round(z.minutes)} min (${z.percent}%)`}
                              />
                            )
                        )}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-3 text-xs">
                        {structureZoneDist.zones
                          .filter((z) => z.seconds > 0)
                          .map((z) => (
                            <span
                              key={z.zone}
                              className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200"
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: ZONE_STYLES[z.zone].darkHex }}
                              />
                              <span className="font-mono">
                                {z.zone} · {Math.round(z.minutes)}m ({z.percent}%)
                              </span>
                            </span>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {workout.structureJson.map((step, idx) => {
                      const stZone =
                        step.type !== "repeat"
                          ? inferStepZone(step, workout.sport, athleteZones)
                          : null;
                      const stStyle = stZone ? ZONE_STYLES[stZone] : null;
                      return (
                        <div
                          key={step.id || idx}
                          className={`rounded-xl border bg-slate-50/70 p-3.5 text-xs dark:bg-slate-950 ${
                            stStyle
                              ? `border-l-4 ${stStyle.borderLeftClass} border-slate-200 dark:border-slate-800`
                              : "border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          {step.type === "repeat" && step.steps ? (
                            <div>
                              <div className="mb-2.5 font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                                {step.repeatCount ?? 2} × Bloc répétition
                              </div>
                              <div className="space-y-2 border-l-2 border-slate-300 pl-3 dark:border-slate-700">
                                {step.steps.map((sub, subIdx) => {
                                  const subZ = inferStepZone(sub, workout.sport, athleteZones);
                                  const subStyle = ZONE_STYLES[subZ];
                                  return (
                                    <div
                                      key={sub.id || subIdx}
                                      className="flex flex-wrap items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2">
                                        <span
                                          className={`rounded border px-1.5 py-0.5 font-mono text-xs font-bold ${subStyle.badgeClass}`}
                                        >
                                          {subZ}
                                        </span>
                                        <span className="font-medium capitalize text-slate-900 dark:text-slate-100">
                                          {sub.label || sub.type}
                                        </span>
                                      </div>
                                      <span className="font-mono text-slate-600 dark:text-slate-300">
                                        {formatStepDuration(sub)} ·{" "}
                                        <strong className="text-slate-900 dark:text-white">
                                          {formatStepTarget(sub)}
                                        </strong>
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                {stStyle && (
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-mono text-xs font-bold ${stStyle.badgeClass}`}
                                  >
                                    {stZone}
                                  </span>
                                )}
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {step.label || step.type}
                                </span>
                              </div>
                              <div className="font-mono text-slate-600 dark:text-slate-300">
                                {formatStepDuration(step)} ·{" "}
                                <strong className="text-slate-900 dark:text-white">
                                  {formatStepTarget(step)}
                                </strong>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : workout.strengthJson && workout.strengthJson.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3 font-semibold">Exercice</th>
                        <th className="py-2 px-2 font-semibold">Séries</th>
                        <th className="py-2 px-2 font-semibold">Reps</th>
                        <th className="py-2 px-2 font-semibold">Charge</th>
                        <th className="py-2 pl-2 font-semibold">Repos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {workout.strengthJson.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                            {item.exerciseName}
                          </td>
                          <td className="py-2.5 px-2 font-mono text-slate-700 dark:text-slate-300">
                            {item.sets}
                          </td>
                          <td className="py-2.5 px-2 font-mono text-slate-700 dark:text-slate-300">
                            {item.reps}
                          </td>
                          <td className="py-2.5 px-2 font-mono font-semibold text-sky-600 dark:text-sky-400">
                            {item.loadKg !== null ? `${item.loadKg} kg` : "PDC"}
                          </td>
                          <td className="py-2.5 pl-2 font-mono text-slate-500 dark:text-slate-400">
                            {item.restSec}s
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                  <Activity className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                    Séance libre (sans blocs structurés)
                  </p>
                  {onEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(workout)}
                      className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-400/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                    >
                      Ajouter une structure
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== ONGLET 4 : RAVITAILLEMENT & RESSENTI ==================== */}
          {activeTab === "fueling" && (
            <div className="space-y-5">
              {/* Protocole Péri-Entraînement épuré */}
              {fuelingRec && fuelingRec.durationMin > 0 && (
                <section className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Flame className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Ravitaillement
                      </h3>
                      <InfoTooltip label="Détail du calcul péri-entraînement">
                        Calculé selon la durée ({fuelingRec.durationMin} min), la discipline et le coût net estimé par le moteur DEJ v4.2.
                      </InfoTooltip>
                    </div>
                    <span className="rounded-md bg-sky-500/12 px-2 py-0.5 font-mono text-xs font-bold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                      ~{fuelingRec.netSportKcal} kcal net
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Avant (-2h)</p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                        {fuelingRec.preCarbsG > 0 ? `${fuelingRec.preCarbsG} g G` : "Standard"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <p className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                        <Zap className="h-3.5 w-3.5 text-orange-400" /> Pendant
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                        {fuelingRec.intraTotalCarbsG > 0
                          ? `${fuelingRec.intraCarbsPerHourG} g/h`
                          : "Eau / Électro."}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {fuelingRec.intraTotalCarbsG > 0
                          ? `${fuelingRec.intraTotalCarbsG}g · ${fuelingRec.hydrationMlPerHour}ml/h`
                          : `${fuelingRec.hydrationMlPerHour} ml/h`}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Récup (+30m)</p>
                      <p className="mt-1 font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                        {fuelingRec.postCarbsG}g G + {fuelingRec.postProteinG}g P
                      </p>
                    </div>
                  </div>

                  <CollapsibleDetail title="Voir le protocole terrain" summary={fuelingRec.equivalentsLabel}>
                    <p className="leading-relaxed">{fuelingRec.protocolSummary}</p>
                  </CollapsibleDetail>
                </section>
              )}

              {/* Formulaire Ressenti, RPE & Paramètres */}
              <section className="space-y-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Ressenti &amp; Données
                  </h3>
                  {rpe && displayDuration ? (
                    <span className="rounded-md bg-sky-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                      sRPE {Math.round(rpe * (displayDuration / 60))} UA
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <Calendar className="h-3.5 w-3.5" /> Date
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                      Statut
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as WorkoutStatus)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="planned">Planifiée</option>
                      <option value="completed">Réalisée</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                      FC Moyenne (bpm)
                    </label>
                    <input
                      type="number"
                      min={40}
                      max={220}
                      placeholder="152"
                      value={avgHrInput}
                      onChange={(e) => setAvgHrInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                      FC Max (bpm)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={230}
                      placeholder="178"
                      value={maxHrInput}
                      onChange={(e) => setMaxHrInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {/* Sélecteur RPE 1–10 */}
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      RPE (1–10)
                    </span>
                    <span className="font-mono text-slate-700 dark:text-slate-200">
                      {rpe ? `${rpe}/10 · ${getRpeMeta(rpe)?.label}` : "—"}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                    {RPE_SCALE.map((item) => {
                      const active = rpe === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          title={`${item.value}/10 — ${item.label}`}
                          onClick={() => setRpe(active ? null : item.value)}
                          className={`rounded-lg border py-2 font-mono text-xs font-bold transition active:scale-95 ${
                            active
                              ? item.activeClass
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          }`}
                        >
                          {item.value}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                    Notes de sensations
                  </label>
                  <textarea
                    rows={3}
                    value={feelingNotes}
                    onChange={(e) => setFeelingNotes(e.target.value)}
                    placeholder="Sensations, jambes, dérive cardiaque..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </section>
            </div>
          )}
        </div>

        {/* PIED DE PAGE FIXE DU DRAWER */}
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200/90 bg-white px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/8 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Supprimer
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
            >
              <Save className="h-3.5 w-3.5" />
              {isSaving ? "Enregistrement..." : "Enregistrer"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
