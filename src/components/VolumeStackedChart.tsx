"use client";

import { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import type { SportType, WorkoutRecord } from "@/lib/types";
import { useIsDarkTheme } from "./ThemeToggle";

interface VolumeStackedChartProps {
  weekDates: string[];
  workouts: WorkoutRecord[];
}

type VolumeMetricMode = "hours" | "km" | "elevation" | "tss";

const DAY_LABELS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const SPORTS: Array<{ key: SportType; label: string; color: string; darkColor: string }> = [
  { key: "run", label: "Course", color: "#1b365d", darkColor: "#7fa3c9" },
  { key: "bike", label: "Vélo", color: "#4a6f96", darkColor: "#4f78a2" },
  { key: "swim", label: "Natation", color: "#64748b", darkColor: "#7b8494" },
  { key: "strength", label: "Muscu", color: "#94a3b8", darkColor: "#9da5b4" },
  { key: "mobility", label: "Mobilité", color: "#cbd5e1", darkColor: "#505868" },
];

export function VolumeStackedChart({ weekDates, workouts }: VolumeStackedChartProps) {
  const [mounted, setMounted] = useState(false);
  const [metric, setMetric] = useState<VolumeMetricMode>("hours");
  const isDark = useIsDarkTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const getEffectiveDurationSec = (w: WorkoutRecord) =>
    w.status === "completed" ? w.actualDurationSec ?? 0 : w.plannedDurationSec ?? 0;
  const getEffectiveDistanceM = (w: WorkoutRecord) =>
    w.status === "completed" ? w.actualDistanceM ?? 0 : w.plannedDistanceM ?? 0;
  const getEffectiveElevationM = (w: WorkoutRecord) =>
    w.status === "completed" ? w.elevationGainM ?? 0 : 0;
  const getEffectiveTss = (w: WorkoutRecord) =>
    w.status === "completed" ? w.tss ?? 0 : w.plannedTss ?? 0;

  const totalHours = workouts.reduce((sum, w) => sum + getEffectiveDurationSec(w), 0) / 3600;
  const totalKm = workouts.reduce((sum, w) => sum + getEffectiveDistanceM(w), 0) / 1000;
  const totalElevation = workouts.reduce((sum, w) => sum + getEffectiveElevationM(w), 0);
  const totalTss = workouts.reduce((sum, w) => sum + getEffectiveTss(w), 0);

  const dailyData = weekDates.map((dateStr, idx) => {
    const dayWorkouts = workouts.filter((w) => w.date === dateStr);
    const row: Record<string, string | number> = {
      day: `${DAY_LABELS[idx].slice(0, 3)} ${dateStr.slice(8, 10)}`,
    };

    for (const sp of SPORTS) {
      const spWorkouts = dayWorkouts.filter((w) => w.sport === sp.key);
      let val = 0;
      if (metric === "hours") {
        val =
          Math.round(
            (spWorkouts.reduce((acc, w) => acc + getEffectiveDurationSec(w), 0) / 3600) * 100
          ) / 100;
      } else if (metric === "km") {
        val =
          Math.round(
            (spWorkouts.reduce((acc, w) => acc + getEffectiveDistanceM(w), 0) / 1000) * 100
          ) / 100;
      } else if (metric === "elevation") {
        val = Math.round(spWorkouts.reduce((acc, w) => acc + getEffectiveElevationM(w), 0));
      } else {
        val = Math.round(spWorkouts.reduce((acc, w) => acc + getEffectiveTss(w), 0));
      }
      row[sp.key] = val;
    }

    return row;
  });

  const disciplineSummary = SPORTS.map((sp) => {
    const list = workouts.filter((w) => w.sport === sp.key);
    return {
      ...sp,
      sessions: list.length,
      completedCount: list.filter((w) => w.status === "completed").length,
      hours: list.reduce((a, w) => a + getEffectiveDurationSec(w), 0) / 3600,
      km: list.reduce((a, w) => a + getEffectiveDistanceM(w), 0) / 1000,
      elevation: list.reduce((a, w) => a + getEffectiveElevationM(w), 0),
      tss: list.reduce((a, w) => a + getEffectiveTss(w), 0),
    };
  });

  return (
    <div className="space-y-6">
      {/* Cartes KPI de la semaine */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs text-slate-500 dark:text-slate-400">Volume Horaire</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {totalHours.toFixed(1)} h
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs text-slate-500 dark:text-slate-400">Distance Totale</p>
          <p className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {totalKm.toFixed(1)} km
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs text-slate-500 dark:text-slate-400">Dénivelé Positif (D+)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {Math.round(totalElevation)} m
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
          <p className="text-xs text-slate-500 dark:text-slate-400">Charge Hebdomadaire</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {Math.round(totalTss)} TSS
          </p>
        </div>
      </div>

      {/* Graphique empilé Recharts */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Répartition Quotidienne par Discipline
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cumul des séances réalisées et planifiées de la semaine
            </p>
          </div>

          <div className="flex flex-wrap rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200 dark:bg-slate-950 dark:ring-slate-800">
            {(
              [
                { id: "hours", label: "Heures" },
                { id: "km", label: "Kilomètres" },
                { id: "elevation", label: "D+ (m)" },
                { id: "tss", label: "Charge (TSS)" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setMetric(btn.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  metric === btn.id
                    ? "bg-[#1e3a5f] text-white dark:bg-[#2a4d75]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-72 w-full min-w-0">
          {mounted && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#313642" : "#e2e6ec"} />
                <XAxis dataKey="day" tick={{ fill: isDark ? "#a5aebe" : "#5c6470", fontSize: 12 }} />
                <YAxis tick={{ fill: isDark ? "#a5aebe" : "#5c6470", fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? "#22262e" : "#ffffff",
                    borderColor: isDark ? "#424959" : "#dce0e6",
                    color: isDark ? "#f2f4f8" : "#171a21",
                    borderRadius: "0.5rem",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                {SPORTS.map((sp) => (
                  <Bar
                    key={sp.key}
                    dataKey={sp.key}
                    name={sp.label}
                    stackId="volume"
                    fill={isDark ? sp.darkColor : sp.color}
                    radius={[2, 2, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Tableau récapitulatif par discipline */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-100/80 text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Discipline</th>
                <th className="px-4 py-3 font-semibold">Séances (Faites / Total)</th>
                <th className="px-4 py-3 font-semibold">Durée</th>
                <th className="px-4 py-3 font-semibold">Distance</th>
                <th className="px-4 py-3 font-semibold">D+</th>
                <th className="px-4 py-3 font-semibold">TSS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {disciplineSummary.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: isDark ? row.darkColor : row.color }}
                      />
                      {row.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {row.completedCount} / {row.sessions}
                  </td>
                  <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                    {row.hours.toFixed(1)} h
                  </td>
                  <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                    {row.km.toFixed(1)} km
                  </td>
                  <td className="px-4 py-3 text-slate-800 dark:text-slate-200">
                    {Math.round(row.elevation)} m
                  </td>
                  <td className="px-4 py-3 font-semibold text-amber-600 dark:text-amber-300">
                    {Math.round(row.tss)} TSS
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}