"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Footprints,
  Bike,
  Waves,
  Dumbbell,
  Sparkles,
  CheckCircle2,
  Clock,
  Plus,
  Flame,
  Mountain,
  Route,
  Timer,
  CopyPlus,
  Flag,
  ArrowRight,
} from "lucide-react";
import type {
  DailyWellnessData,
  SportType,
  UpcomingRaceGoal,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";
import { addDaysISO, formatDistanceKm, formatDuration } from "@/lib/date-utils";
import {
  computeStepsZoneDistribution,
  getRpeMeta,
  resolveAthleteZones,
} from "@/lib/zones";
import { duplicateWeekAction } from "@/actions/workout-actions";
import { WellnessCheckinCard } from "./WellnessCheckinCard";

export interface DayNutritionBadgeSummary {
  dejKcal: number;
  hasLoggedIntake: boolean;
  energyBalanceKcal: number;
}

interface WeeklyCalendarProps {
  mondayStr: string;
  weekDates: string[];
  todayStr: string;
  workouts: WorkoutRecord[];
  settings?: UserSettingsData;
  todayWellness?: DailyWellnessData | null;
  defaultWeightKg?: number;
  todaySteps?: number | null;
  defaultDailySteps?: number;
  nutritionByDate?: Record<string, DayNutritionBadgeSummary>;
  onOpenNutritionOnDate?: (dateStr: string) => void;
  upcomingGoals?: UpcomingRaceGoal[];
  onNavigateTab?: (tab: "plans" | "race") => void;
  onSelectWorkout: (workout: WorkoutRecord) => void;
  onAddWorkoutOnDate: (dateStr: string) => void;
}

const DAY_NAMES_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const DAY_NAMES_FULL = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const SPORT_META: Record<
  SportType,
  {
    label: string;
    badgeClass: string;
    borderClass: string;
    dotClass: string;
    Icon: typeof Footprints;
  }
> = {
  run: {
    label: "Course",
    badgeClass: "bg-sky-500/12 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
    borderClass: "border-l-sky-500 dark:border-l-sky-400",
    dotClass: "bg-sky-500 dark:bg-sky-400",
    Icon: Footprints,
  },
  bike: {
    label: "Vélo",
    badgeClass: "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    borderClass: "border-l-emerald-500 dark:border-l-emerald-400",
    dotClass: "bg-emerald-500 dark:bg-emerald-400",
    Icon: Bike,
  },
  swim: {
    label: "Natation",
    badgeClass: "bg-cyan-500/12 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300",
    borderClass: "border-l-cyan-500 dark:border-l-cyan-400",
    dotClass: "bg-cyan-500 dark:bg-cyan-400",
    Icon: Waves,
  },
  strength: {
    label: "Muscu",
    badgeClass: "bg-orange-500/14 text-orange-700 dark:bg-orange-500/22 dark:text-orange-300",
    borderClass: "border-l-orange-500 dark:border-l-orange-400",
    dotClass: "bg-orange-500 dark:bg-orange-400",
    Icon: Dumbbell,
  },
  mobility: {
    label: "Mobilité",
    badgeClass: "bg-teal-500/12 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
    borderClass: "border-l-teal-500 dark:border-l-teal-400",
    dotClass: "bg-teal-500 dark:bg-teal-400",
    Icon: Sparkles,
  },
};

export function WeeklyCalendar({
  mondayStr,
  weekDates,
  todayStr,
  workouts,
  settings,
  todayWellness = null,
  defaultWeightKg,
  todaySteps = null,
  defaultDailySteps = 0,
  nutritionByDate,
  onOpenNutritionOnDate,
  upcomingGoals = [],
  onNavigateTab,
  onSelectWorkout,
  onAddWorkoutOnDate,
}: WeeklyCalendarProps) {
  const router = useRouter();
  const [copyingWeek, setCopyingWeek] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const athleteZones = useMemo(() => resolveAthleteZones(settings), [settings]);

  const nextGoal = upcomingGoals[0] ?? null;

  // Bilan hebdomadaire agrégé (Réalisé vs Prévu sans double comptage)
  const weeklySummary = useMemo(() => {
    let totalDurationSec = 0;
    let completedDurationSec = 0;
    let plannedDurationSec = 0;
    let totalDistanceM = 0;
    let totalElevationM = 0;
    let totalTss = 0;
    let completedTss = 0;
    let plannedTss = 0;
    let completedCount = 0;

    const bySport: Partial<
      Record<SportType, { durationSec: number; distanceM: number; count: number }>
    > = {};

    for (const w of workouts) {
      const isDone = w.status === "completed";
      const dur = isDone
        ? w.actualDurationSec || w.plannedDurationSec || 0
        : w.plannedDurationSec || 0;
      const dist = isDone
        ? w.actualDistanceM || w.plannedDistanceM || 0
        : w.plannedDistanceM || 0;
      const tss = isDone ? w.tss || w.plannedTss || 0 : w.plannedTss || 0;

      totalDurationSec += dur;
      plannedDurationSec += w.plannedDurationSec || 0;
      plannedTss += w.plannedTss || 0;

      if (isDone) {
        completedDurationSec += dur;
        completedTss += tss;
        completedCount += 1;
      }
      totalDistanceM += dist;
      totalElevationM += w.elevationGainM || 0;
      totalTss += tss;

      const entry = bySport[w.sport] ?? { durationSec: 0, distanceM: 0, count: 0 };
      entry.durationSec += dur;
      entry.distanceM += dist;
      entry.count += 1;
      bySport[w.sport] = entry;
    }

    const totalCount = workouts.length;
    const completionPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      totalDurationSec,
      completedDurationSec,
      plannedDurationSec,
      totalDistanceM,
      totalElevationM,
      totalTss: Math.round(totalTss),
      completedTss: Math.round(completedTss),
      plannedTss: Math.round(plannedTss),
      completedCount,
      totalCount,
      completionPct,
      sportEntries: (
        Object.entries(bySport) as Array<
          [SportType, { durationSec: number; distanceM: number; count: number }]
        >
      ).sort((a, b) => b[1].durationSec - a[1].durationSec),
    };
  }, [workouts]);

  const scrollToDay = (dateStr: string) => {
    const el = document.getElementById(`day-${dateStr}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleDuplicateWeek = async () => {
    if (workouts.length === 0) return;
    const nextMonday = addDaysISO(mondayStr, 7);
    if (
      !window.confirm(
        `Copier les ${workouts.length} séance(s) de cette semaine vers la semaine du ${nextMonday.slice(
          8,
          10
        )}/${nextMonday.slice(5, 7)} (en statut Planifiée) ?`
      )
    ) {
      return;
    }
    setCopyingWeek(true);
    setCopyFeedback(null);
    try {
      const res = await duplicateWeekAction({
        sourceMonday: mondayStr,
        targetMonday: nextMonday,
      });
      setCopyFeedback(`${res.copiedCount} séance(s) copiée(s) vers la semaine suivante.`);
      router.refresh();
      setTimeout(() => setCopyFeedback(null), 4000);
    } finally {
      setCopyingWeek(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Bandeau compte à rebours J-XX prochain objectif */}
      {nextGoal && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 border-l-4 border-l-orange-500 bg-white px-4 py-2.5 shadow-xs dark:border-slate-800 dark:border-l-orange-400 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/12 text-orange-600 dark:bg-orange-500/20 dark:text-orange-400">
              <Flag className="h-4 w-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-orange-500 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  {nextGoal.daysLeft === 0 ? "JOUR J" : `J-${nextGoal.daysLeft}`}
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {nextGoal.name}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  ({nextGoal.date.slice(8, 10)}/{nextGoal.date.slice(5, 7)}/{nextGoal.date.slice(0, 4)})
                </span>
              </div>
              {upcomingGoals.length > 1 && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  +{upcomingGoals.length - 1} autre(s) objectif(s) planifié(s)
                </p>
              )}
            </div>
          </div>

          {onNavigateTab && (
            <button
              type="button"
              onClick={() =>
                onNavigateTab(
                  nextGoal.source === "race_plan" || nextGoal.linkedRacePlanId ? "race" : "plans"
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-orange-500/35 bg-orange-500/10 px-3 py-1.5 text-[11px] font-semibold text-orange-700 transition hover:bg-orange-500 hover:text-white dark:text-orange-300 dark:hover:text-white"
            >
              <span>
                {nextGoal.source === "race_plan" || nextGoal.linkedRacePlanId
                  ? "Plan de course"
                  : "Voir le plan"}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Bilan hebdomadaire en haut du Planning */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition-colors sm:p-4 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Bilan de la semaine
            </h2>
            {workouts.length > 0 && (
              <button
                type="button"
                disabled={copyingWeek}
                onClick={() => void handleDuplicateWeek()}
                title="Copier toutes les séances de cette semaine vers la semaine suivante"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 transition hover:border-sky-500/50 hover:text-sky-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
              >
                <CopyPlus className="h-3 w-3" />
                <span>{copyingWeek ? "Copie..." : "Copier → S+1"}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {weeklySummary.completedCount} / {weeklySummary.totalCount} séance
              {weeklySummary.totalCount > 1 ? "s" : ""} validée
              {weeklySummary.completedCount > 1 ? "s" : ""}
            </span>
            {weeklySummary.totalCount > 0 && (
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${weeklySummary.completionPct}%` }}
                />
              </div>
            )}
          </div>
        </div>

        {copyFeedback && (
          <div className="mb-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            {copyFeedback}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Timer className="h-3.5 w-3.5 text-sky-500" />
              <span>Durée</span>
            </div>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
              {weeklySummary.totalDurationSec > 0
                ? formatDuration(weeklySummary.totalDurationSec)
                : "0 min"}
            </p>
            {weeklySummary.completedDurationSec > 0 &&
              weeklySummary.plannedDurationSec > 0 && (
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  {formatDuration(weeklySummary.completedDurationSec)} fait /{" "}
                  {formatDuration(weeklySummary.plannedDurationSec)} prévu
                </p>
              )}
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Route className="h-3.5 w-3.5 text-emerald-500" />
              <span>Distance</span>
            </div>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
              {weeklySummary.totalDistanceM > 0
                ? formatDistanceKm(weeklySummary.totalDistanceM)
                : "0 km"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Mountain className="h-3.5 w-3.5 text-amber-500" />
              <span>Dénivelé D+</span>
            </div>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
              {Math.round(weeklySummary.totalElevationM)} m
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Flame className="h-3.5 w-3.5 text-rose-500" />
              <span>Charge (TSS)</span>
            </div>
            <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
              {weeklySummary.totalTss}
            </p>
            {weeklySummary.completedTss > 0 && weeklySummary.plannedTss > 0 && (
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                {weeklySummary.completedTss} fait / {weeklySummary.plannedTss} prévu
              </p>
            )}
          </div>
        </div>

        {weeklySummary.sportEntries.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
            {weeklySummary.sportEntries.map(([sport, stats]) => {
              const meta = SPORT_META[sport] ?? SPORT_META.run;
              const Icon = meta.Icon;
              return (
                <span
                  key={sport}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium ${meta.badgeClass}`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{meta.label}</span>
                  <span className="opacity-80">
                    • {stats.durationSec > 0 ? formatDuration(stats.durationSec) : `${stats.count}×`}
                    {stats.distanceM > 0 ? ` (${formatDistanceKm(stats.distanceM)})` : ""}
                  </span>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* Check-in récupération du jour (collapsible, 10s sur iPhone) */}
      <WellnessCheckinCard
        todayStr={todayStr}
        todayEntry={todayWellness}
        defaultWeightKg={defaultWeightKg}
        todaySteps={todaySteps}
        defaultDailySteps={defaultDailySteps}
      />

      {/* VUE MOBILE / iPHONE : Raccourci jours + Agenda hebdomadaire vertical */}
      <div className="space-y-3 md:hidden">
        <div className="grid grid-cols-7 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          {weekDates.map((dateStr, idx) => {
            const dayWorkouts = workouts.filter((w) => w.date === dateStr);
            const isToday = dateStr === todayStr;
            const dayNumber = dateStr.slice(8, 10);
            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => scrollToDay(dateStr)}
                className={`flex flex-col items-center justify-center rounded-xl py-1.5 transition active:scale-95 ${
                  isToday
                    ? "bg-sky-500 text-white shadow-sm"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span
                  className={`text-[10px] font-medium ${
                    isToday ? "text-white/90" : "text-slate-400"
                  }`}
                >
                  {DAY_NAMES_SHORT[idx][0]}
                </span>
                <span className="text-xs font-bold">{dayNumber}</span>
                <div className="mt-0.5 flex h-1.5 items-center gap-0.5">
                  {dayWorkouts.slice(0, 3).map((w) => {
                    const meta = SPORT_META[w.sport] ?? SPORT_META.run;
                    return (
                      <span
                        key={w.id}
                        className={`h-1.5 w-1.5 rounded-full ${
                          isToday ? "bg-white" : meta.dotClass
                        }`}
                      />
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5">
          {weekDates.map((dateStr, idx) => {
            const dayWorkouts = workouts.filter((w) => w.date === dateStr);
            const isToday = dateStr === todayStr;
            const dayNumber = dateStr.slice(8, 10);
            const monthNumber = dateStr.slice(5, 7);
            const dayTss = dayWorkouts.reduce(
              (sum, w) =>
                sum +
                (w.status === "completed" ? w.tss || w.plannedTss || 0 : w.plannedTss || 0),
              0
            );

            return (
              <section
                id={`day-${dateStr}`}
                key={dateStr}
                className={`scroll-mt-16 rounded-2xl border p-3 transition ${
                  isToday
                    ? "border-sky-500/70 bg-white shadow-md shadow-sky-500/10 dark:border-sky-400/70 dark:bg-slate-900"
                    : "border-slate-200 bg-white/90 dark:border-slate-800 dark:bg-slate-900/85"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold ${
                        isToday
                          ? "bg-sky-500 text-white"
                          : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {dayNumber}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {DAY_NAMES_FULL[idx]}
                        </h3>
                        {isToday && (
                          <span className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300">
                            Aujourd&apos;hui
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {dayNumber}/{monthNumber}
                        {dayTss > 0 ? ` • ${Math.round(dayTss)} TSS` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {nutritionByDate?.[dateStr] && onOpenNutritionOnDate && (
                      <button
                        type="button"
                        onClick={() => onOpenNutritionOnDate(dateStr)}
                        title="Ouvrir le suivi nutritionnel & DEJ de ce jour"
                        className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl border px-2.5 py-1 font-mono text-[11px] font-bold transition active:scale-95 ${
                          nutritionByDate[dateStr].hasLoggedIntake
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-300"
                        }`}
                      >
                        <Flame className="h-3 w-3 text-orange-500" />
                        <span>{Math.round(nutritionByDate[dateStr].dejKcal)} kcal</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddWorkoutOnDate(dateStr)}
                      aria-label={`Planifier une séance le ${DAY_NAMES_FULL[idx]} ${dayNumber}/${monthNumber}`}
                      className="inline-flex min-h-[36px] min-w-[36px] touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition active:scale-95 hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-300"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {dayWorkouts.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onAddWorkoutOnDate(dateStr)}
                    className="mt-2.5 flex w-full items-center justify-between rounded-xl border border-dashed border-slate-300/80 px-3 py-2 text-xs text-slate-400 transition active:scale-[0.99] hover:border-slate-400 hover:text-slate-600 dark:border-slate-700/80 dark:text-slate-500 dark:hover:border-slate-600 dark:hover:text-slate-300"
                  >
                    <span>Repos</span>
                    <span>+ Ajouter une séance</span>
                  </button>
                ) : (
                  <div className="mt-2.5 flex flex-col gap-2">
                    {dayWorkouts.map((w) => {
                      const meta = SPORT_META[w.sport] ?? SPORT_META.run;
                      const Icon = meta.Icon;
                      const isDone = w.status === "completed";
                      const dur = isDone
                        ? w.actualDurationSec || w.plannedDurationSec
                        : w.plannedDurationSec;
                      const dist = isDone
                        ? w.actualDistanceM || w.plannedDistanceM
                        : w.plannedDistanceM;
                      const tss = isDone ? w.tss || w.plannedTss : w.plannedTss;
                      const isMatched =
                        isDone &&
                        Boolean(w.plannedDurationSec && w.plannedDurationSec > 0) &&
                        Boolean(w.actualDurationSec && w.actualDurationSec > 0);
                      const pct =
                        isMatched && w.plannedDurationSec
                          ? Math.round(((w.actualDurationSec ?? 0) / w.plannedDurationSec) * 100)
                          : null;

                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => onSelectWorkout(w)}
                          className={`group flex flex-col rounded-xl border border-slate-200 border-l-4 ${meta.borderClass} bg-slate-50 p-3 text-left transition active:scale-[0.99] hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-950/75 dark:hover:border-slate-700`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                            >
                              <Icon className="h-3 w-3" />
                              {meta.label}
                            </span>
                            {isDone ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {pct !== null ? `Réalisée (${pct}%)` : "Réalisée"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
                                <Clock className="h-3.5 w-3.5" />
                                Planifiée
                              </span>
                            )}
                          </div>

                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {w.title}
                          </p>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            {dur ? <span>{formatDuration(dur)}</span> : null}
                            {dist && dist > 0 ? <span>• {formatDistanceKm(dist)}</span> : null}
                            {tss ? (
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                • {Math.round(tss)} TSS
                              </span>
                            ) : null}
                            {w.rpe ? (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  getRpeMeta(w.rpe)?.badgeClass ?? ""
                                }`}
                              >
                                RPE {w.rpe}
                              </span>
                            ) : null}
                          </div>

                          {w.structureJson && w.structureJson.length > 0 && (() => {
                            const distZ = computeStepsZoneDistribution(
                              w.structureJson,
                              w.sport,
                              athleteZones
                            );
                            return (
                              <div className="mt-2 space-y-1">
                                {distZ.totalSeconds > 0 && (
                                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                    {distZ.zones.map(
                                      (z) =>
                                        z.percent > 0 && (
                                          <div
                                            key={z.zone}
                                            style={{
                                              width: `${z.percent}%`,
                                              backgroundColor: z.color,
                                            }}
                                          />
                                        )
                                    )}
                                  </div>
                                )}
                                <span className="inline-block rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-slate-800 dark:text-sky-300">
                                  {w.structureJson.length} bloc(s) structuré(s)
                                </span>
                              </div>
                            );
                          })()}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* VUE ORDINATEUR (md+) : Grille horizontale 7 colonnes */}
      <div className="hidden gap-3 md:grid md:grid-cols-7">
        {weekDates.map((dateStr, idx) => {
          const dayWorkouts = workouts.filter((w) => w.date === dateStr);
          const isToday = dateStr === todayStr;
          const dayNumber = dateStr.slice(8, 10);
          const monthNumber = dateStr.slice(5, 7);

          const dayTss = dayWorkouts.reduce(
            (sum, w) =>
              sum + (w.status === "completed" ? w.tss || w.plannedTss || 0 : w.plannedTss || 0),
            0
          );

          return (
            <div
              key={dateStr}
              className={`flex min-h-[260px] min-w-0 flex-col rounded-2xl border p-2.5 transition ${
                isToday
                  ? "border-sky-500/70 bg-white shadow-md shadow-sky-500/10 dark:border-sky-400/70 dark:bg-slate-900"
                  : "border-slate-200 bg-white/80 dark:border-slate-800 dark:bg-slate-900/75"
              }`}
            >
              <div className="mb-2 border-b border-slate-200/80 pb-2 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {DAY_NAMES_SHORT[idx]}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${
                        isToday
                          ? "bg-sky-500 text-white"
                          : "text-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {dayNumber}/{monthNumber}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {dayTss > 0 && (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {Math.round(dayTss)} TSS
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onAddWorkoutOnDate(dateStr)}
                      title="Planifier une séance ce jour"
                      className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-sky-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {nutritionByDate?.[dateStr] && onOpenNutritionOnDate && (
                  <button
                    type="button"
                    onClick={() => onOpenNutritionOnDate(dateStr)}
                    title="Ouvrir Nutrition & DEJ pour ce jour"
                    className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                      nutritionByDate[dateStr].hasLoggedIntake
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-slate-200/80 bg-slate-50/70 text-slate-500 hover:border-sky-400/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Flame className="h-2.5 w-2.5 text-orange-500" />
                      DEJ
                    </span>
                    <span className="font-mono font-bold">
                      {Math.round(nutritionByDate[dateStr].dejKcal)} kcal
                    </span>
                  </button>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-2">
                {dayWorkouts.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onAddWorkoutOnDate(dateStr)}
                    className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300/80 p-3 text-xs text-slate-400 transition hover:border-slate-400 hover:text-slate-600 dark:border-slate-700/80 dark:text-slate-500 dark:hover:border-slate-600 dark:hover:text-slate-300"
                  >
                    + Ajouter
                  </button>
                ) : (
                  dayWorkouts.map((w) => {
                    const meta = SPORT_META[w.sport] ?? SPORT_META.run;
                    const Icon = meta.Icon;
                    const isDone = w.status === "completed";
                    const dur = isDone
                      ? w.actualDurationSec || w.plannedDurationSec
                      : w.plannedDurationSec;
                    const dist = isDone
                      ? w.actualDistanceM || w.plannedDistanceM
                      : w.plannedDistanceM;
                    const tss = isDone ? w.tss || w.plannedTss : w.plannedTss;
                    const isMatched =
                      isDone &&
                      Boolean(w.plannedDurationSec && w.plannedDurationSec > 0) &&
                      Boolean(w.actualDurationSec && w.actualDurationSec > 0);
                    const pct =
                      isMatched && w.plannedDurationSec
                        ? Math.round(((w.actualDurationSec ?? 0) / w.plannedDurationSec) * 100)
                        : null;

                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onSelectWorkout(w)}
                        className={`group flex flex-col rounded-xl border border-slate-200 border-l-4 ${meta.borderClass} bg-slate-50 p-2.5 text-left transition hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-950/75 dark:hover:border-slate-600 dark:hover:bg-slate-900`}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-1">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            <Icon className="h-3 w-3" />
                            {meta.label}
                          </span>
                          <div className="flex items-center gap-1">
                            {pct !== null && (
                              <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                                {pct}%
                              </span>
                            )}
                            {isDone ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-400" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                            )}
                          </div>
                        </div>

                        <p className="line-clamp-2 text-xs font-semibold text-slate-900 group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-300">
                          {w.title}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {dur ? <span>{formatDuration(dur)}</span> : null}
                          {dist && dist > 0 ? <span>• {formatDistanceKm(dist)}</span> : null}
                          {tss ? (
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              • {Math.round(tss)} TSS
                            </span>
                          ) : null}
                          {w.rpe ? (
                            <span
                              className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                                getRpeMeta(w.rpe)?.badgeClass ?? ""
                              }`}
                            >
                              RPE {w.rpe}
                            </span>
                          ) : null}
                        </div>

                        {w.structureJson && w.structureJson.length > 0 && (() => {
                          const distZ = computeStepsZoneDistribution(
                            w.structureJson,
                            w.sport,
                            athleteZones
                          );
                          return (
                            <div className="mt-1.5 w-full space-y-1">
                              {distZ.totalSeconds > 0 && (
                                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                  {distZ.zones.map(
                                    (z) =>
                                      z.percent > 0 && (
                                        <div
                                          key={z.zone}
                                          style={{
                                            width: `${z.percent}%`,
                                            backgroundColor: z.color,
                                          }}
                                        />
                                      )
                                  )}
                                </div>
                              )}
                              <span className="inline-block rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-slate-800/90 dark:text-sky-300">
                                {w.structureJson.length} bloc(s)
                              </span>
                            </div>
                          );
                        })()}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
