"use client";

import React, { useEffect, useState } from "react";
import { WeeklyVolumeSummary, SportType } from "@/lib/physiology/plannerEngine";

interface WeeklyVolumeHistoryProps {
  initialWeeks?: WeeklyVolumeSummary[];
  onSelectWeek?: (weekStartISO: string) => void;
}

const SPORT_META: Record<
  SportType,
  { label: string; colorClass: string }
> = {
  run: { label: "Course à pied", colorClass: "bg-[#1b365d] dark:bg-[#7fa3c9]" },
  bike: { label: "Cyclisme", colorClass: "bg-[#4a6f96] dark:bg-[#4f78a2]" },
  swim: { label: "Natation", colorClass: "bg-slate-500 dark:bg-slate-500" },
  strength: { label: "Musculation", colorClass: "bg-slate-400 dark:bg-slate-600" },
  mobility: { label: "Mobilité", colorClass: "bg-slate-300 dark:bg-slate-700" },
};

const SPORTS_ORDER: SportType[] = ["bike", "run", "swim", "strength", "mobility"];

function formatDurationHours(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

function formatShortWeekLabel(isoMonday: string): string {
  const [, m, d] = isoMonday.split("-");
  return `${d}/${m}`;
}

export default function WeeklyVolumeHistory({
  initialWeeks,
  onSelectWeek,
}: WeeklyVolumeHistoryProps) {
  const [weeks, setWeeks] = useState<WeeklyVolumeSummary[]>(initialWeeks || []);
  const [metric, setMetric] = useState<"duration" | "tss" | "distance">("duration");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(!initialWeeks);

  useEffect(() => {
    if (initialWeeks) {
      setWeeks(initialWeeks);
      setSelectedIndex(initialWeeks.length > 0 ? initialWeeks.length - 1 : null);
      return;
    }

    let cancelled = false;
    async function fetchWeeks() {
      try {
        const res = await fetch("/api/plans");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.weeklyVolumes)) {
          setWeeks(data.weeklyVolumes);
          setSelectedIndex(
            data.weeklyVolumes.length > 0 ? data.weeklyVolumes.length - 1 : null
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchWeeks();
    return () => {
      cancelled = true;
    };
  }, [initialWeeks]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 animate-pulse h-56" />
    );
  }

  if (weeks.length === 0) return null;

  const getWeekTotal = (w: WeeklyVolumeSummary): number => {
    if (metric === "duration") return w.totalDurationSec / 3600;
    if (metric === "tss") return w.totalTss;
    return w.totalDistanceM / 1000;
  };

  const getSportValue = (w: WeeklyVolumeSummary, sport: SportType): number => {
    if (metric === "duration") return w.bySportDurationSec[sport] / 3600;
    if (metric === "tss") return w.bySportTss[sport];
    return w.bySportDistanceM[sport] / 1000;
  };

  const maxVal = Math.max(1, ...weeks.map(getWeekTotal));
  const activeWeek =
    selectedIndex !== null && weeks[selectedIndex]
      ? weeks[selectedIndex]
      : weeks[weeks.length - 1];

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Volume hebdomadaire (12 dernières semaines)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Répartition multisport et contrôle de la progressivité de charge
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 self-start">
          {(
            [
              { id: "duration", label: "Heures" },
              { id: "tss", label: "TSS" },
              { id: "distance", label: "Distance" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMetric(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition ${
                metric === tab.id
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-1.5 sm:gap-2.5 items-end h-40 pt-4 pb-1 border-b border-slate-100 dark:border-slate-800">
        {weeks.map((w, idx) => {
          const total = getWeekTotal(w);
          const heightPct = Math.min(100, Math.round((total / maxVal) * 100));
          const isSelected = activeWeek.weekStart === w.weekStart;
          const isHighRamp = w.rampRatePct !== null && w.rampRatePct > 15;

          return (
            <button
              key={w.weekStart}
              type="button"
              onClick={() => {
                setSelectedIndex(idx);
                if (onSelectWeek) onSelectWeek(w.weekStart);
              }}
              className={`group flex flex-col items-center h-full justify-end focus:outline-none rounded-md p-0.5 transition ${
                isSelected ? "bg-slate-100/80 dark:bg-slate-800/80" : ""
              }`}
            >
              <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1 truncate max-w-full">
                {total > 0
                  ? metric === "duration"
                    ? `${total.toFixed(1)}h`
                    : metric === "tss"
                    ? `${Math.round(total)}`
                    : `${Math.round(total)}k`
                  : "-"}
              </span>

              <div
                style={{ height: `${Math.max(total > 0 ? 6 : 2, heightPct)}%` }}
                className={`w-full max-w-[28px] rounded-t-md overflow-hidden flex flex-col-reverse transition-all ${
                  isSelected
                    ? "ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900"
                    : "opacity-90 group-hover:opacity-100"
                }`}
              >
                {total === 0 ? (
                  <div className="w-full h-full bg-slate-200 dark:bg-slate-800" />
                ) : (
                  SPORTS_ORDER.map((sport) => {
                    const val = getSportValue(w, sport);
                    if (val <= 0) return null;
                    const segPct = (val / total) * 100;
                    return (
                      <div
                        key={sport}
                        style={{ height: `${segPct}%` }}
                        className={`w-full ${SPORT_META[sport].colorClass}`}
                      />
                    );
                  })
                )}
              </div>

              <div className="mt-1.5 flex flex-col items-center">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  {formatShortWeekLabel(w.weekStart)}
                </span>
                {isHighRamp && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-0.5"
                    title={`Hausse de volume : +${w.rampRatePct}% vs S-1`}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {activeWeek && (
        <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Semaine du {formatShortWeekLabel(activeWeek.weekStart)} :
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              <strong>{formatDurationHours(activeWeek.totalDurationSec)}</strong> ({activeWeek.sessionCount} séances)
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              <strong>{Math.round(activeWeek.totalTss)}</strong> TSS
            </span>
            {activeWeek.rampRatePct !== null && (
              <span
                className={`px-2 py-0.5 rounded-full font-medium ${
                  activeWeek.rampRatePct > 15
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {activeWeek.rampRatePct >= 0
                  ? `+${activeWeek.rampRatePct}%`
                  : `${activeWeek.rampRatePct}%`}{" "}
                vs S-1
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {SPORTS_ORDER.map((sport) => (
              <div
                key={sport}
                className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400"
              >
                <span className={`w-2.5 h-2.5 rounded-sm ${SPORT_META[sport].colorClass}`} />
                <span>
                  {SPORT_META[sport].label} ({formatDurationHours(activeWeek.bySportDurationSec[sport])})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}