"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Plus, Trash2 } from "lucide-react";
import type {
  SportType,
  StrengthBlockItem,
  WorkoutStep,
} from "@/lib/types";
import { createPlannedWorkoutAction } from "@/actions/workout-actions";
import { WorkoutStructureBuilder } from "./WorkoutStructureBuilder";

export interface ExerciseLibraryItem {
  id: number;
  name: string;
  discipline: "strength" | "mobility";
  muscleGroup: string;
  defaultSets: number;
  defaultReps: string;
  notes: string | null;
}

interface WorkoutFormModalProps {
  initialDate: string;
  exercisesLibrary: ExerciseLibraryItem[];
  onClose: () => void;
}

export function WorkoutFormModal({
  initialDate,
  exercisesLibrary,
  onClose,
}: WorkoutFormModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [sport, setSport] = useState<SportType>("run");
  const [date, setDate] = useState(initialDate);
  const [description, setDescription] = useState("");
  const [manualDurationMin, setManualDurationMin] = useState("");
  const [manualTss, setManualTss] = useState("");
  const [steps, setSteps] = useState<WorkoutStep[]>([]);
  const [strengthBlocks, setStrengthBlocks] = useState<StrengthBlockItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isStrengthOrMobility = sport === "strength" || sport === "mobility";

  const addStrengthExercise = (ex?: ExerciseLibraryItem) => {
    setStrengthBlocks((prev) => [
      ...prev,
      {
        id: `str-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        exerciseName: ex ? ex.name : "Nouvel exercice",
        category: ex ? ex.muscleGroup : "Général",
        sets: ex ? ex.defaultSets : 3,
        reps: ex ? ex.defaultReps : "10",
        loadKg: null,
        restSec: 90,
        notes: ex?.notes ?? null,
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await createPlannedWorkoutAction({
        title: title.trim() || `Séance ${sport}`,
        sport,
        date,
        description: description.trim() || null,
        manualDurationMin: manualDurationMin ? Number(manualDurationMin) : null,
        manualTss: manualTss ? Number(manualTss) : null,
        structureJson: !isStrengthOrMobility && steps.length > 0 ? steps : null,
        strengthJson: isStrengthOrMobility && strengthBlocks.length > 0 ? strengthBlocks : null,
      });
      router.refresh();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
      <div className="max-h-full w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Planifier une nouvelle séance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Construisez vos blocs et répétitions structurées (compatible export .FIT Coros)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Titre de la séance *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: 3 × (10min @ 3:55/km / récup 2min)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Discipline
              </label>
              <select
                value={sport}
                onChange={(e) => setSport(e.target.value as SportType)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="run">Course à pied</option>
                <option value="bike">Vélo</option>
                <option value="swim">Natation</option>
                <option value="strength">Musculation</option>
                <option value="mobility">Mobilité</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {!isStrengthOrMobility ? (
            <WorkoutStructureBuilder
              sport={sport}
              steps={steps}
              onChange={setSteps}
              onSuggestTitle={(suggested) => {
                if (!title.trim()) setTitle(suggested);
              }}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-purple-600 dark:text-purple-400">
                  Exercices ({sport === "strength" ? "Musculation" : "Mobilité"})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    onChange={(e) => {
                      const found = exercisesLibrary.find((ex) => ex.id === Number(e.target.value));
                      if (found) addStrengthExercise(found);
                      e.target.value = "";
                    }}
                    defaultValue=""
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="" disabled>
                      + Depuis la bibliothèque...
                    </option>
                    {exercisesLibrary
                      .filter((ex) => ex.discipline === sport)
                      .map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.name} ({ex.muscleGroup})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => addStrengthExercise()}
                    className="inline-flex items-center gap-1 rounded-lg bg-purple-500/20 px-2.5 py-1 text-xs font-medium text-purple-700 hover:bg-purple-500/30 dark:text-purple-300"
                  >
                    <Plus className="h-3.5 w-3.5" /> Exercice libre
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {strengthBlocks.map((item, idx) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-1 items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs sm:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <input
                      type="text"
                      value={item.exerciseName}
                      onChange={(e) =>
                        setStrengthBlocks((prev) =>
                          prev.map((b, i) =>
                            i === idx ? { ...b, exerciseName: e.target.value } : b
                          )
                        )
                      }
                      className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={item.sets}
                      onChange={(e) =>
                        setStrengthBlocks((prev) =>
                          prev.map((b, i) =>
                            i === idx ? { ...b, sets: Number(e.target.value) } : b
                          )
                        )
                      }
                      placeholder="Séries"
                      className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      type="text"
                      value={item.reps}
                      onChange={(e) =>
                        setStrengthBlocks((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, reps: e.target.value } : b))
                        )
                      }
                      placeholder="Reps"
                      className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      type="number"
                      value={item.loadKg ?? ""}
                      onChange={(e) =>
                        setStrengthBlocks((prev) =>
                          prev.map((b, i) =>
                            i === idx
                              ? { ...b, loadKg: e.target.value ? Number(e.target.value) : null }
                              : b
                          )
                        )
                      }
                      placeholder="Charge (kg)"
                      className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setStrengthBlocks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 text-rose-500 hover:text-rose-600 dark:text-rose-400 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Consignes / Notes de séance
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Objectif physiologique, cadence, hydratation..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Forcer durée (min)
              </label>
              <input
                type="number"
                min={1}
                placeholder="Auto si blocs"
                value={manualDurationMin}
                onChange={(e) => setManualDurationMin(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Forcer TSS cible
              </label>
              <input
                type="number"
                min={1}
                placeholder="Auto si blocs"
                value={manualTss}
                onChange={(e) => setManualTss(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-sky-500 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-400 disabled:opacity-50 dark:text-slate-950"
            >
              {isSubmitting ? "Création..." : "Ajouter au planning"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}