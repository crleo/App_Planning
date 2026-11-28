"use client";

import { useState } from "react";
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
} from "lucide-react";
import type { StreamPoint, WorkoutRecord, WorkoutStatus, WorkoutStep } from "@/lib/types";
import { formatDistanceKm, formatDuration, formatPace } from "@/lib/date-utils";
import {
  deleteWorkoutAction,
  updateWorkoutFeedbackAction,
} from "@/actions/workout-actions";
import { WorkoutStreamChart } from "./WorkoutStreamChart";

interface WorkoutDetailModalProps {
  workout: WorkoutRecord;
  streams: StreamPoint[];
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

export function WorkoutDetailModal({
  workout,
  streams,
  onClose,
}: WorkoutDetailModalProps) {
  const router = useRouter();
  const [rpe, setRpe] = useState<string>(workout.rpe ? String(workout.rpe) : "");
  const [feelingNotes, setFeelingNotes] = useState<string>(workout.feelingNotes ?? "");
  const [status, setStatus] = useState<WorkoutStatus>(workout.status);
  const [date, setDate] = useState<string>(workout.date);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const isDone = status === "completed";
  const displayDuration = isDone
    ? workout.actualDurationSec ?? workout.plannedDurationSec
    : workout.plannedDurationSec;
  const displayDistance = isDone
    ? workout.actualDistanceM ?? workout.plannedDistanceM
    : workout.plannedDistanceM;
  const displayTss = isDone ? workout.tss ?? workout.plannedTss : workout.plannedTss;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateWorkoutFeedbackAction({
        id: workout.id,
        rpe: rpe ? Number(rpe) : null,
        feelingNotes: feelingNotes || null,
        status,
        date,
      });
      router.refresh();
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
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

        {/* Structure en blocs (Endurance) */}
        {workout.structureJson && workout.structureJson.length > 0 && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <h4 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              <Activity className="h-4 w-4" />
              Structure de la séance
            </h4>
            <div className="space-y-2">
              {workout.structureJson.map((step, idx) => (
                <div
                  key={step.id || idx}
                  className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900/90"
                >
                  {step.type === "repeat" && step.steps ? (
                    <div>
                      <div className="mb-2 font-semibold text-amber-600 dark:text-amber-300">
                        Bloc Répétition : {step.repeatCount ?? 2}x
                      </div>
                      <div className="space-y-1.5 border-l-2 border-amber-500/50 pl-3">
                        {step.steps.map((sub, subIdx) => (
                          <div
                            key={sub.id || subIdx}
                            className="flex flex-wrap items-center justify-between gap-2 text-slate-800 dark:text-slate-200"
                          >
                            <span className="font-medium capitalize">
                              {sub.label || sub.type}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {formatStepDuration(sub)} @{" "}
                              <strong className="text-sky-600 dark:text-sky-300">
                                {formatStepTarget(sub)}
                              </strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {step.type}
                        </span>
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
              ))}
            </div>
          </div>
        )}

        {/* Blocs Musculation / Mobilité */}
        {workout.strengthJson && workout.strengthJson.length > 0 && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-purple-600 dark:text-purple-400">
              Exercices & Charges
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
            <WorkoutStreamChart streams={streams} />
          </div>
        )}

        {/* Formulaire Ressenti, Statut & Date */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Suivi, Planification & Ressenti
          </h4>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <Calendar className="h-3.5 w-3.5" /> Date de la séance
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Statut</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as WorkoutStatus)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="planned">Planifiée</option>
                <option value="completed">Réalisée</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                RPE (Effort 1 à 10)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                placeholder="ex. 7"
                value={rpe}
                onChange={(e) => setRpe(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
              Notes de ressenti & sensations
            </label>
            <textarea
              rows={2}
              value={feelingNotes}
              onChange={(e) => setFeelingNotes(e.target.value)}
              placeholder="Ex: Bonnes sensations sur les blocs au seuil, dérive cardiaque faible..."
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-400 disabled:opacity-50 dark:text-slate-950"
          >
            <Save className="h-4 w-4" />
            {isSaving ? "Enregistrement..." : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  );
}