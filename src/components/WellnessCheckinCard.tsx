"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  HeartPulse,
  Moon,
  Zap,
  Activity,
  ChevronDown,
  ChevronUp,
  Check,
  Scale,
  Footprints,
} from "lucide-react";
import type { DailyWellnessData } from "@/lib/types";

interface WellnessCheckinCardProps {
  todayStr: string;
  todayEntry: DailyWellnessData | null;
  defaultWeightKg?: number;
  todaySteps?: number | null;
  defaultDailySteps?: number;
}

function ScorePills({
  label,
  value,
  onChange,
  inverted = false,
}: {
  label: string;
  value: number | null;
  onChange: (next: number) => void;
  inverted?: boolean;
}) {
  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
        {label}
      </span>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => {
          const active = value === n;
          let activeClass = "bg-sky-500 text-white border-sky-500";
          if (active) {
            if (!inverted) {
              activeClass =
                n >= 4
                  ? "bg-emerald-500 text-white border-emerald-500"
                  : n === 3
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-rose-500 text-white border-rose-500";
            } else {
              activeClass =
                n <= 2
                  ? "bg-emerald-500 text-white border-emerald-500"
                  : n === 3
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-rose-500 text-white border-rose-500";
            }
          }
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              className={`flex-1 rounded-lg border py-1.5 text-xs font-bold transition active:scale-95 ${
                active
                  ? activeClass
                  : "border-slate-300 bg-white text-slate-600 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function WellnessCheckinCard({
  todayStr,
  todayEntry,
  defaultWeightKg,
  todaySteps = null,
  defaultDailySteps = 0,
}: WellnessCheckinCardProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const [sleepHours, setSleepHours] = useState(
    todayEntry?.sleepHours != null ? String(todayEntry.sleepHours) : ""
  );
  const [restingHr, setRestingHr] = useState(
    todayEntry?.restingHr != null ? String(todayEntry.restingHr) : ""
  );
  const [hrvMs, setHrvMs] = useState(
    todayEntry?.hrvMs != null ? String(todayEntry.hrvMs) : ""
  );
  const [weightKg, setWeightKg] = useState(
    todayEntry?.weightKg != null
      ? String(todayEntry.weightKg)
      : defaultWeightKg
      ? String(defaultWeightKg)
      : ""
  );
  const [steps, setSteps] = useState(
    todaySteps != null ? String(todaySteps) : ""
  );
  const [sleepQuality, setSleepQuality] = useState<number | null>(
    todayEntry?.sleepQuality ?? null
  );
  const [energyScore, setEnergyScore] = useState<number | null>(
    todayEntry?.energyScore ?? null
  );
  const [sorenessScore, setSorenessScore] = useState<number | null>(
    todayEntry?.sorenessScore ?? null
  );
  const [notes, setNotes] = useState(todayEntry?.notes ?? "");

  const hasEntry = Boolean(
    todaySteps != null ||
      (todayEntry &&
        (todayEntry.sleepHours != null ||
          todayEntry.restingHr != null ||
          todayEntry.energyScore != null ||
          todayEntry.sorenessScore != null))
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedFeedback(false);
    try {
      const res = await fetch("/api/wellness", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: todayStr,
          sleepHours: sleepHours ? Number(sleepHours.replace(",", ".")) : null,
          restingHr: restingHr ? Number(restingHr) : null,
          hrvMs: hrvMs ? Number(hrvMs.replace(",", ".")) : null,
          weightKg: weightKg ? Number(weightKg.replace(",", ".")) : null,
          steps: steps !== "" ? Math.max(0, Math.round(Number(steps))) : null,
          sleepQuality,
          energyScore,
          sorenessScore,
          notes: notes.trim() || null,
        }),
      });
      if (res.ok) {
        setSavedFeedback(true);
        router.refresh();
        setTimeout(() => {
          setSavedFeedback(false);
          setExpanded(false);
        }, 700);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors dark:border-slate-800 dark:bg-slate-900/90">
      <button
        type="button"
        onClick={() => setExpanded((p) => !p)}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left sm:px-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
            <HeartPulse className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Check-in récupération du jour
              </span>
              {hasEntry ? (
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Complété
                </span>
              ) : (
                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  10 sec
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {hasEntry ? (
                <>
                  {todayEntry?.sleepHours != null && (
                    <span className="inline-flex items-center gap-1">
                      <Moon className="h-3 w-3 text-indigo-400" />
                      {todayEntry.sleepHours}h
                    </span>
                  )}
                  {todayEntry?.restingHr != null && (
                    <span className="inline-flex items-center gap-1">
                      <HeartPulse className="h-3 w-3 text-rose-400" />
                      {todayEntry.restingHr} bpm
                    </span>
                  )}
                  {todayEntry?.hrvMs != null && (
                    <span className="inline-flex items-center gap-1">
                      <Activity className="h-3 w-3 text-emerald-400" />
                      HRV {todayEntry.hrvMs} ms
                    </span>
                  )}
                  {todayEntry?.energyScore != null && (
                    <span className="inline-flex items-center gap-1">
                      <Zap className="h-3 w-3 text-amber-400" />
                      Énergie {todayEntry.energyScore}/5
                    </span>
                  )}
                  {todayEntry?.sorenessScore != null && (
                    <span>Douleurs {todayEntry.sorenessScore}/5</span>
                  )}
                  {todaySteps != null && (
                    <span className="inline-flex items-center gap-1">
                      <Footprints className="h-3 w-3 text-teal-400" />
                      {todaySteps.toLocaleString("fr-FR")} pas
                    </span>
                  )}
                </>
              ) : (
                <span>Sommeil, FC repos, HRV, poids, pas &amp; douleurs (Analyse, Nutrition &amp; Coach IA)</span>
              )}
            </div>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
          {expanded ? (
            <>
              Fermer <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              {hasEntry ? "Modifier" : "Saisir"} <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </span>
      </button>

      {expanded && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-3 border-t border-slate-200 px-3.5 py-3.5 sm:px-4 dark:border-slate-800"
        >
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <Moon className="h-3 w-3 text-indigo-500" /> Sommeil (h)
              </label>
              <input
                type="number"
                step="0.25"
                min={0}
                max={16}
                placeholder="ex. 7.5"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <HeartPulse className="h-3 w-3 text-rose-500" /> FC repos (bpm)
              </label>
              <input
                type="number"
                min={30}
                max={110}
                placeholder="ex. 48"
                value={restingHr}
                onChange={(e) => setRestingHr(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <Activity className="h-3 w-3 text-emerald-500" /> HRV (ms)
              </label>
              <input
                type="number"
                step="1"
                min={10}
                max={200}
                placeholder="optionnel"
                value={hrvMs}
                onChange={(e) => setHrvMs(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <Scale className="h-3 w-3 text-sky-500" /> Poids (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min={35}
                max={160}
                placeholder="ex. 70.0"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <Footprints className="h-3 w-3 text-teal-500" /> Pas (NEAT)
              </label>
              <input
                type="number"
                step={500}
                min={0}
                max={100000}
                placeholder={`déf. ${defaultDailySteps}`}
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <ScorePills
              label="Qualité du sommeil (1 mauvais → 5 top)"
              value={sleepQuality}
              onChange={setSleepQuality}
            />
            <ScorePills
              label="Énergie / fraîcheur (1 KO → 5 en forme)"
              value={energyScore}
              onChange={setEnergyScore}
            />
            <ScorePills
              label="Courbatures / douleurs (1 aucune → 5 fortes)"
              value={sorenessScore}
              onChange={setSorenessScore}
              inverted
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Note rapide (jambes lourdes, stress, petite gêne genou...)"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {savedFeedback ? "Enregistré !" : saving ? "..." : "Valider"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
