"use client";

import { useEffect, useState } from "react";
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

interface WorkoutDetailModalProps {
  workout: WorkoutRecord;
  streams: StreamPoint[];
  weekWorkouts?: WorkoutRecord[];
  settings?: UserSettingsData;
  nutritionSettings?: NutritionSettingsData;
  onEdit?: (workout: WorkoutRecord) => void;
  onClose: () => void;
}

function formatStepTarget(step: WorkoutStep): string {
  if (step.targetType === "open" || step.targetMin === undefined) return "Libre";
  if (step.targetType === "pace") {
    const minStr = formatPace(step.targetMin);
    const maxStr = step.targetMax ? ` - ${formatPace(step.targetMax)}` : "";
    return `${minStr}${maxStr}`;
  }
  if (step.targetType === "power") {
    const unit = step.targetUnit === "percent_ftp" ? "% FTP" : "W";
    const maxStr = step.targetMax ? `-${step.targetMax}` : "";
    return `${step.targetMin}${maxStr} ${unit}`;
  }
  if (step.targetType === "hr") {
    const maxStr = step.targetMax ? `-${step.targetMax}` : "";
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
  return "Durée libre";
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
  const [mergeTargetId, setMergeTargetId] = useState<string>("");

  const athleteZones = resolveAthleteZones(settings);
  const structureZoneDist =
    workout.structureJson && workout.structureJson.length > 0
      ? computeStepsZoneDistribution(workout.structureJson, workout.sport, athleteZones)
      : null;
  const fuelingRec =
    settings && (workout.actualDurationSec || workout.plannedDurationSec)
      ? computeWorkoutFuelingRecommendation(workout, settings, nutritionSettings)
      : null;

  // Chargement à la demande des streams si non préchargés
  useEffect(() => {
    setStreams(initialStreams);
    if (initialStreams.length > 0 || workout.status !== "completed") return;
    let cancelled = false;
    fetch(`/api/workouts/${workout.id}/streams?maxPoints=450`)
      .then((r) => r.json())
      .then((d: { ok?: boolean; streams?: StreamPoint[] }) => {
        if (!cancelled && d.ok && Array.isArray(d.streams) && d.streams.length > 0) {
          setStreams(d.streams);
        }
      })
      .catch(() => {});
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

  // Comparaison Prévu vs Réalisé
  const hasPlannedAndActual =
    workout.status === "completed" &&
    Boolean(workout.plannedDurationSec || workout.plannedTss) &&
    Boolean(workout.actualDurationSec || workout.tss);
  const durPct = compliancePct(workout.actualDurationSec, workout.plannedDurationSec);
  const tssPct = compliancePct(workout.tss, workout.plannedTss);

  // Candidats de fusion manuelle (Planifié <-> Réalisé sur la semaine affichée)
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
      <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        {/* Header modale */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-semibold uppercase text-sky-700 dark:text-sky-300">
                {workout.sport}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                  status === "completed"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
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
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Source : {workout.source}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
              {workout.title}
            </h2>
            {workout.description && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {workout.description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Actions rapides (Modifier, Dupliquer, Décaler +1j, Modèle) */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(workout)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-sky-300"
            >
              <Pencil className="h-3.5 w-3.5" />
              Modifier la séance
            </button>
          )}
          <button
            type="button"
            disabled={actionBusy !== null}
            onClick={() => void handleDuplicate()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <Copy className="h-3.5 w-3.5" />
            Dupliquer (+1j)
          </button>
          <button
            type="button"
            disabled={actionBusy !== null}
            onClick={() => void handleShiftNextDay()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            Décaler à demain
          </button>
          <button
            type="button"
            disabled={actionBusy !== null || templateSaved}
            onClick={() => void handleSaveAsTemplate()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-500/50 hover:text-emerald-600 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            {templateSaved ? "Modèle enregistré ✓" : "Sauver en modèle"}
          </button>
        </div>

        {/* Bandeau Observance : Prévu vs Réalisé */}
        {hasPlannedAndActual && (
          <div className="mt-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
            <div className="mb-1.5 font-semibold text-emerald-800 dark:text-emerald-200">
              Comparaison Prévu vs Réalisé
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] text-emerald-900 dark:text-emerald-100">
              {workout.plannedDurationSec ? (
                <span>
                  Durée : <strong>{formatDuration(workout.actualDurationSec)}</strong> /{" "}
                  {formatDuration(workout.plannedDurationSec)} prévus
                  {durPct !== null ? ` (${durPct}%)` : ""}
                </span>
              ) : null}
              {workout.plannedTss ? (
                <span>
                  Charge : <strong>{Math.round(workout.tss ?? 0)} TSS</strong> /{" "}
                  {Math.round(workout.plannedTss)} prévus
                  {tssPct !== null ? ` (${tssPct}%)` : ""}
                </span>
              ) : null}
              {workout.plannedDistanceM && workout.actualDistanceM ? (
                <span>
                  Distance : <strong>{formatDistanceKm(workout.actualDistanceM)}</strong> /{" "}
                  {formatDistanceKm(workout.plannedDistanceM)} prévus
                </span>
              ) : null}
            </div>
          </div>
        )}

        {/* Rapprochement manuel si doublon Planifié / Réalisé présent cette semaine */}
        {mergeCandidates.length > 0 && !hasPlannedAndActual && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/35 bg-sky-500/10 p-3 text-xs">
            <div className="flex items-center gap-2 text-sky-900 dark:text-sky-100">
              <GitMerge className="h-4 w-4 shrink-0 text-sky-500" />
              <span>
                {workout.status === "completed"
                  ? "Rapprocher cette activité d'une séance planifiée :"
                  : "Rapprocher cette séance planifiée d'une activité importée :"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                className="rounded-lg border border-sky-500/40 bg-white px-2.5 py-1 text-xs text-slate-900 dark:bg-slate-900 dark:text-white"
              >
                <option value="">Choisir une séance...</option>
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
                className="rounded-lg bg-sky-500 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
              >
                Fusionner
              </button>
            </div>
          </div>
        )}

        {/* Grille métriques */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Durée</p>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
              {formatDuration(displayDuration)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Distance</p>
            <p className="mt-0.5 text-base font-bold text-sky-600 dark:text-sky-400">
              {formatDistanceKm(displayDistance)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Dénivelé (D+)</p>
            <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400">
              {workout.elevationGainM ? `${Math.round(workout.elevationGainM)} m` : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Charge (TSS / IF)</p>
            <p className="mt-0.5 text-base font-bold text-amber-600 dark:text-amber-400">
              {displayTss ? `${Math.round(displayTss)} TSS` : "—"}
              {workout.intensityFactor ? ` (${workout.intensityFactor})` : ""}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Allure Moyenne</p>
            <p className="mt-0.5 text-base font-bold text-slate-800 dark:text-slate-100">
              {formatPace(workout.avgPaceSecPerKm)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">FC Moy / Max</p>
            <p className="mt-0.5 text-base font-bold text-rose-600 dark:text-rose-400">
              {workout.avgHr ? `${workout.avgHr} bpm` : "—"}
              {workout.maxHr ? ` / ${workout.maxHr}` : ""}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Puissance Moy</p>
            <p className="mt-0.5 text-base font-bold text-amber-600 dark:text-amber-300">
              {workout.avgPower ? `${workout.avgPower} W` : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Normalized Power (NP)</p>
            <p className="mt-0.5 text-base font-bold text-amber-600 dark:text-amber-300">
              {workout.normalizedPower ? `${workout.normalizedPower} W` : "—"}
            </p>
          </div>
        </div>

        {/* Coût énergétique net & Protocole de ravitaillement (Péri-Entraînement) */}
        {fuelingRec && fuelingRec.durationMin > 0 && (
          <div className="mt-4 rounded-xl border border-orange-500/30 bg-orange-500/[0.05] p-3.5 text-xs dark:border-orange-500/30 dark:bg-orange-500/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Flame className="h-4 w-4 text-orange-500" />
                Coût énergétique &amp; Ravitaillement (Péri-Entraînement)
              </h4>
              <span className="rounded-md bg-orange-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-orange-700 dark:text-orange-300">
                ~{fuelingRec.netSportKcal} kcal net
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              {fuelingRec.protocolSummary}
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900/90">
                <p className="text-[10px] font-semibold uppercase text-slate-400">
                  Avant (-2 à 3h)
                </p>
                <p className="mt-0.5 font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {fuelingRec.preCarbsG > 0 ? `~${fuelingRec.preCarbsG} g glucides` : "Repas habituel"}
                </p>
                <p className="text-[10px] text-slate-400">Index glycémique modéré, peu de fibres</p>
              </div>
              <div className="rounded-lg border border-orange-500/25 bg-white/90 px-2.5 py-2 dark:border-orange-500/30 dark:bg-slate-900/90">
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-orange-600 dark:text-orange-400">
                  <Zap className="h-3 w-3" /> Pendant l&apos;effort
                </p>
                <p className="mt-0.5 font-mono text-xs font-bold text-orange-700 dark:text-orange-300">
                  {fuelingRec.intraTotalCarbsG > 0
                    ? `${fuelingRec.intraCarbsPerHourG} g/h • ${fuelingRec.intraTotalCarbsG} g total`
                    : "0 g/h (eau / électrolytes)"}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {fuelingRec.equivalentsLabel} • {fuelingRec.hydrationMlPerHour} ml/h
                </p>
              </div>
              <div className="rounded-lg border border-emerald-500/25 bg-white/90 px-2.5 py-2 dark:border-emerald-500/30 dark:bg-slate-900/90">
                <p className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                  Récupération (+30–45 min)
                </p>
                <p className="mt-0.5 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {fuelingRec.postCarbsG} g G + {fuelingRec.postProteinG} g P
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Resynthèse glycogène &amp; fibres
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Structure en blocs (Endurance) avec code couleur par zones */}
        {workout.structureJson && workout.structureJson.length > 0 && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              <Activity className="h-4 w-4" />
              Structure de la séance (par zones)
            </h4>

            {structureZoneDist && structureZoneDist.totalSeconds > 0 && (
              <div className="mb-3 space-y-1.5">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  {structureZoneDist.zones.map(
                    (z) =>
                      z.percent > 0 && (
                        <div
                          key={z.zone}
                          style={{ width: `${z.percent}%`, backgroundColor: z.color }}
                          title={`${z.label} : ${Math.round(z.minutes)} min (${z.percent}%)`}
                        />
                      )
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-[10px]">
                  {structureZoneDist.zones
                    .filter((z) => z.seconds > 0)
                    .map((z) => (
                      <span
                        key={z.zone}
                        className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: z.color }}
                        />
                        {z.zone} : {Math.round(z.minutes)} min ({z.percent}%)
                      </span>
                    ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {workout.structureJson.map((step, idx) => {
                const stZone =
                  step.type !== "repeat" ? inferStepZone(step, workout.sport, athleteZones) : null;
                const stStyle = stZone ? ZONE_STYLES[stZone] : null;
                return (
                  <div
                    key={step.id || idx}
                    className={`rounded-lg border bg-white p-3 text-xs dark:bg-slate-900/90 ${
                      stStyle
                        ? `border-l-4 ${stStyle.borderLeftClass} border-slate-200 dark:border-slate-800`
                        : "border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    {step.type === "repeat" && step.steps ? (
                      <div>
                        <div className="mb-2 font-semibold text-amber-600 dark:text-amber-300">
                          Bloc Répétition : {step.repeatCount ?? 2}x
                        </div>
                        <div className="space-y-1.5 border-l-2 border-amber-500/50 pl-3">
                          {step.steps.map((sub, subIdx) => {
                            const subZ = inferStepZone(sub, workout.sport, athleteZones);
                            const subStyle = ZONE_STYLES[subZ];
                            return (
                              <div
                                key={sub.id || subIdx}
                                className="flex flex-wrap items-center justify-between gap-2 text-slate-800 dark:text-slate-200"
                              >
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${subStyle.badgeClass}`}
                                  >
                                    {subZ}
                                  </span>
                                  <span className="font-medium capitalize">
                                    {sub.label || sub.type}
                                  </span>
                                </div>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {formatStepDuration(sub)} @{" "}
                                  <strong className="text-sky-600 dark:text-sky-300">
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
                        <div className="flex items-center gap-1.5">
                          {stStyle && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${stStyle.badgeClass}`}
                            >
                              {stZone}
                            </span>
                          )}
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {step.label || step.type}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300">
                          {formatStepDuration(step)} @{" "}
                          <strong className="text-sky-600 dark:text-sky-300">
                            {formatStepTarget(step)}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Blocs Musculation / Mobilité */}
        {workout.strengthJson && workout.strengthJson.length > 0 && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400">
              Exercices &amp; Charges
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Exercice</th>
                    <th className="py-2 px-3">Séries</th>
                    <th className="py-2 px-3">Répétitions</th>
                    <th className="py-2 px-3">Charge</th>
                    <th className="py-2 pl-3">Repos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {workout.strengthJson.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                        {item.exerciseName}
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{item.sets}</td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300">{item.reps}</td>
                      <td className="py-2 px-3 text-amber-600 dark:text-amber-300">
                        {item.loadKg !== null ? `${item.loadKg} kg` : "Poids du corps"}
                      </td>
                      <td className="py-2 pl-3 text-slate-500 dark:text-slate-400">
                        {item.restSec}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Graphique Recharts des séries temporelles */}
        {streams.length > 0 && (
          <div className="mt-5">
            <WorkoutStreamChart
              streams={streams}
              sport={workout.sport}
              settings={settings}
            />
          </div>
        )}

        {/* Formulaire Données Physiologiques, Statut & Ressenti (RPE Borg CR-10) */}
        <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Données physiologiques &amp; Ressenti (RPE)
            </h4>
            {rpe && displayDuration ? (
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                Charge interne sRPE : {Math.round(rpe * (displayDuration / 60))} UA
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <Calendar className="h-3.5 w-3.5" /> Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                Statut
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as WorkoutStatus)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                placeholder="ex. 152"
                value={avgHrInput}
                onChange={(e) => setAvgHrInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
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
                placeholder="ex. 178"
                value={maxHrInput}
                onChange={(e) => setMaxHrInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Sélecteur visuel RPE Borg CR-10 */}
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                RPE — Perception de l&apos;effort (Borg CR-10)
              </label>
              {rpe ? (
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {rpe}/10 • {getRpeMeta(rpe)?.label}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">Non renseigné</span>
              )}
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
                    className={`rounded-xl border py-2 text-xs font-bold transition active:scale-95 ${
                      active
                        ? item.activeClass
                        : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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
              Notes de ressenti &amp; sensations
            </label>
            <textarea
              rows={2}
              value={feelingNotes}
              onChange={(e) => setFeelingNotes(e.target.value)}
              placeholder="Ex: Bonnes sensations sur les blocs au seuil, jambes lourdes, dérive cardiaque faible..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Barre d'actions bas de modale */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/workouts/${workout.id}/export-fit`}
              download
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-500/25 dark:text-sky-300"
            >
              <Download className="h-4 w-4" />
              Exporter vers Coros (.fit)
            </a>

            <button
              type="button"
              disabled={isDeleting}
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer
            </button>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {isSaving ? "Enregistrement..." : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  );
}
