"use client";

import { useMemo, useState } from "react";
import { Search, X, Plus, Flame } from "lucide-react";
import {
  COMPENDIUM_CATEGORIES,
  searchCompendiumActivities,
  type CompendiumActivity,
} from "@/lib/nutrition/compendium";
import type { NutritionExtraMetActivity } from "@/lib/types";

interface CompendiumPickerModalProps {
  weightKg: number;
  mbHourlyKcal: number;
  onAdd: (activity: NutritionExtraMetActivity) => void;
  onClose: () => void;
}

export function CompendiumPickerModal({
  weightKg,
  mbHourlyKcal,
  onAdd,
  onClose,
}: CompendiumPickerModalProps) {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedActivity, setSelectedActivity] =
    useState<CompendiumActivity | null>(null);
  const [hours, setHours] = useState("0");
  const [minutes, setMinutes] = useState("45");

  const results = useMemo(
    () => searchCompendiumActivities(query, selectedCategory, 100),
    [query, selectedCategory]
  );

  const durationH = Math.max(
    0,
    (Number(hours) || 0) + (Number(minutes) || 0) / 60
  );

  const previewNetKcal = useMemo(() => {
    if (!selectedActivity || durationH <= 0) return 0;
    const gross = selectedActivity.met * weightKg * durationH;
    return Math.max(0, gross - mbHourlyKcal * durationH);
  }, [selectedActivity, durationH, weightKg, mbHourlyKcal]);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedActivity || durationH <= 0) return;
    onAdd({
      id: `met-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: selectedActivity.category,
      activityLabel: selectedActivity.label,
      met: selectedActivity.met,
      hours: Math.max(0, Math.floor(Number(hours) || 0)),
      minutes: Math.max(0, Math.round(Number(minutes) || 0)),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Référentiel Compendium 2011 (513 activités)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Dépense calculée en NET (Brut MET − MB horaire × durée)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="flex min-h-0 flex-1 flex-col">
          {/* Filtres recherche + catégorie */}
          <div className="space-y-2.5 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
              <div className="relative sm:col-span-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher (ex. randonnée, tennis, crawl, ski, yoga...)"
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div className="sm:col-span-2">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="all">Toutes les catégories (18)</option>
                  {COMPENDIUM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Liste des activités */}
          <div className="min-h-[220px] flex-1 overflow-y-auto divide-y divide-slate-100 px-2 py-1 dark:divide-slate-800/70">
            {results.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Aucune activité trouvée pour « {query} ».
              </div>
            ) : (
              results.map((act) => {
                const isSelected =
                  selectedActivity?.code === act.code &&
                  selectedActivity?.label === act.label;
                return (
                  <button
                    key={`${act.code}-${act.label}`}
                    type="button"
                    onClick={() => setSelectedActivity(act)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                      isSelected
                        ? "bg-sky-500/12 text-sky-900 ring-1 ring-sky-500/40 dark:bg-sky-500/20 dark:text-white"
                        : "hover:bg-slate-100 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {act.label}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {act.category} • Code {act.code}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      {act.met} MET
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Pied : Durée + Aperçu NET + Validation */}
          <div className="space-y-3 border-t border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Durée :
                </span>
                <div className="inline-flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <span className="text-xs text-slate-500">h</span>
                </div>
                <div className="inline-flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={59}
                    step={5}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <span className="text-xs text-slate-500">min</span>
                </div>
              </div>

              {selectedActivity && (
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/12 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <Flame className="h-3.5 w-3.5" />
                  <span>+{Math.round(previewNetKcal)} kcal net</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={!selectedActivity || durationH <= 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-sky-500 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter l&apos;activité
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
