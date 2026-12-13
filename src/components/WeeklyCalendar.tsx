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
  resolveAthleteZones,
  ZONE_STYLES,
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
    Icon: typeof Footprints;
  }
> = {
  run: { label: "Course", Icon: Footprints },
  bike: { label: "Vélo", Icon: Bike },
  swim: { label: "Natation", Icon: Waves },
  strength: { label: "Muscu", Icon: Dumbbell },
  mobility: { label: "Mobilité", Icon: Sparkles },
};

interface ZoneBarSegment {
  zone: "Z1" | "Z2" | "Z3";
  percent: number;
  color: string;
}

function getWorkoutZoneSegments(
  w: WorkoutRecord,
  athleteZones: ReturnType<typeof resolveAthleteZones>
): ZoneBarSegment[] {
  const zSec = w.analyticsJson?.zoneSec;
  if (w.status === "completed" && zSec && zSec[0] + zSec[1] + zSec[2] > 60) {
    const total = zSec[0] + zSec[1] + zSec[2];
    const zones: Array<"Z1" | "Z2" | "Z3"> = ["Z1", "Z2", "Z3"];
    return zones
      .map((z, idx) => ({
        zone: z,
        percent: Math.round((zSec[idx] / total) * 100),
        color: ZONE_STYLES[z].darkHex,
      }))
      .filter((s) => s.percent > 0);
  }

  if (w.structureJson && w.structureJson.length > 0) {
    const dist = computeStepsZoneDistribution(w.structureJson, w.sport, athleteZones);
    if (dist.totalSeconds > 0) {
      return dist.zones
        .filter((z) => z.percent > 0)
        .map((z) => ({
          zone: z.zone,
          percent: z.percent,
          color: ZONE_STYLES[z.zone].darkHex,
        }));
    }
  }

  return [];
}

function WorkoutCardItem({
  workout,
  athleteZones,
  onSelect,
}: {
  workout: WorkoutRecord;
  athleteZones: ReturnType<typeof resolveAthleteZones>;
  onSelect: () => void;
}) {
  const meta = SPORT_META[workout.sport] ?? SPORT_META.run;
  const Icon = meta.Icon;
  const isDone = workout.status === "completed";
  const dur = isDone
    ? workout.actualDurationSec || workout.plannedDurationSec
    : workout.plannedDurationSec;
  const dist = isDone
    ? workout.actualDistanceM || workout.plannedDistanceM
    : workout.plannedDistanceM;
  const tss = isDone ? workout.tss || workout.plannedTss : workout.plannedTss;
  const zoneSegments = getWorkoutZoneSegments(workout, athleteZones);

  const metricParts: string[] = [];
  if (dur && dur > 0) metricParts.push(formatDuration(dur));
  if (dist && dist > 0) metricParts.push(formatDistanceKm(dist));
  if (tss && tss > 0) metricParts.push(`${Math.round(tss)} TSS`);

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex w-full flex-col gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 text-left transition hover:border-sky-400/60 hover:bg-white active:scale-[0.99] dark:border-slate-800 dark:bg-slate-950 dark:hover:border-sky-400/50 dark:hover:bg-slate-800/70"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Icon className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-300" />
          <span className="truncate">{meta.label}</span>
        </span>
        {isDone ? (
          <CheckCircle2
            className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-400"
            aria-label="Réalisée"
          />
        ) : (
          <Clock
            className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
            aria-label="Planifiée"
          />
        )}
      </div>

      <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900 group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-300">
        {workout.title}
      </p>

      {metricParts.length > 0 && (
        <p className="truncate font-mono text-xs text-slate-600 dark:text-slate-300">
          {metricParts.join(" · ")}
        </p>
      )}

      {zoneSegments.length > 0 && (
        <div
          className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800"
          title={zoneSegments.map((s) => `${s.zone} ${s.percent}%`).join(" · ")}
        >
          {zoneSegments.map((seg) => (
            <div
              key={seg.zone}
              style={{ width: `${seg.percent}%`, backgroundColor: seg.color }}
            />
          ))}
        </div>
      )}
    </button>
  );
}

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

  // Bilan hebdomadaire agrégé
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
      setCopyFeedback(`${res.copiedCount} séance(s) copiée(s) vers S+1.`);
      router.refresh();
      setTimeout(() => setCopyFeedback(null), 4000);
    } finally {
      setCopyingWeek(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Prochain objectif (bandeau éditorial sobre) */}
      {nextGoal && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/12 px-2.5 py-1 font-mono text-xs font-bold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
              <Flag className="h-3.5 w-3.5" />
              {nextGoal.daysLeft === 0 ? "JOUR J" : `J-${nextGoal.daysLeft}`}
            </span>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {nextGoal.name}
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {nextGoal.date.slice(8, 10)}/{nextGoal.date.slice(5, 7)}/{nextGoal.date.slice(0, 4)}
              </span>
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-sky-400/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-sky-300"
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

      {/* Bilan hebdomadaire — Grands chiffres tabulaires */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 transition-colors sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Semaine
            </h2>
            {workouts.length > 0 && (
              <button
                type="button"
                disabled={copyingWeek}
                onClick={() => void handleDuplicateWeek()}
                title="Copier toutes les séances vers la semaine suivante"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-sky-400/50 hover:text-sky-600 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-sky-300"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                <span>{copyingWeek ? "Copie..." : "Copier → S+1"}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {weeklySummary.completedCount}/{weeklySummary.totalCount}
            </span>
            {weeklySummary.totalCount > 0 && (
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${weeklySummary.completionPct}%` }}
                />
              </div>
            )}
          </div>
        </div>

        {copyFeedback && (
          <div className="mb-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {copyFeedback}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Timer className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
              <span>Durée</span>
            </div>
            <p className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              {weeklySummary.totalDurationSec > 0
                ? formatDuration(weeklySummary.totalDurationSec)
                : "0m"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Route className="h-3.5 w-3.5 text-slate-400" />
              <span>Distance</span>
            </div>
            <p className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              {weeklySummary.totalDistanceM > 0
                ? formatDistanceKm(weeklySummary.totalDistanceM)
                : "0 km"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Mountain className="h-3.5 w-3.5 text-slate-400" />
              <span>Dénivelé D+</span>
            </div>
            <p className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              {Math.round(weeklySummary.totalElevationM)} m
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Flame className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
              <span>Charge</span>
            </div>
            <p className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
              {weeklySummary.totalTss}{" "}
              <span className="text-xs font-medium text-slate-400">TSS</span>
            </p>
          </div>
        </div>

        {weeklySummary.sportEntries.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
            {weeklySummary.sportEntries.map(([sport, stats]) => {
              const meta = SPORT_META[sport] ?? SPORT_META.run;
              const Icon = meta.Icon;
              return (
                <span
                  key={sport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                >
                  <Icon className="h-3.5 w-3.5 text-slate-400" />
                  <span>{meta.label}</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {stats.durationSec > 0 ? formatDuration(stats.durationSec) : `${stats.count}×`}
                    {stats.distanceM > 0 ? ` · ${formatDistanceKm(stats.distanceM)}` : ""}
                  </span>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* Check-in récupération du jour */}
      <WellnessCheckinCard
        todayStr={todayStr}
        todayEntry={todayWellness}
        defaultWeightKg={defaultWeightKg}
        todaySteps={todaySteps}
        defaultDailySteps={defaultDailySteps}
      />

      {/* VUE MOBILE / iPHONE */}
      <div className="space-y-3 md:hidden">
        <div className="grid grid-cols-7 gap-1 rounded-2xl border border-slate-200/90 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
          {weekDates.map((dateStr, idx) => {
            const dayWorkouts = workouts.filter((w) => w.date === dateStr);
            const isToday = dateStr === todayStr;
            const dayNumber = dateStr.slice(8, 10);
            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => scrollToDay(dateStr)}
                className={`flex flex-col items-center justify-center rounded-xl py-2 transition active:scale-95 ${
                  isToday
                    ? "bg-sky-500 text-white dark:bg-sky-400 dark:text-slate-950"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span
                  className={`text-xs font-medium ${
                    isToday ? "opacity-85" : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {DAY_NAMES_SHORT[idx][0]}
                </span>
                <span className="font-mono text-xs font-bold">{dayNumber}</span>
                <div className="mt-1 flex h-1.5 items-center gap-0.5">
                  {dayWorkouts.slice(0, 3).map((w) => (
                    <span
                      key={w.id}
                      className={`h-1.5 w-1.5 rounded-full ${
                        isToday
                          ? "bg-current"
                          : w.status === "completed"
                          ? "bg-emerald-500"
                          : "bg-sky-400"
                      }`}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-3">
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
                className={`scroll-mt-16 rounded-2xl border p-3.5 transition ${
                  isToday
                    ? "border-sky-500/60 bg-white dark:border-sky-400/50 dark:bg-slate-900"
                    : "border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                        isToday
                          ? "bg-sky-500 text-white dark:bg-sky-400 dark:text-slate-950"
                          : "bg-slate-100 text-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      }`}
                    >
                      {dayNumber}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {DAY_NAMES_FULL[idx]}
                      </h3>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {dayNumber}/{monthNumber}
                        {dayTss > 0 ? ` · ${Math.round(dayTss)} TSS` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {nutritionByDate?.[dateStr] && onOpenNutritionOnDate && (
                      <button
                        type="button"
                        onClick={() => onOpenNutritionOnDate(dateStr)}
                        title="Ouvrir le suivi nutritionnel"
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold transition active:scale-95 ${
                          nutritionByDate[dateStr].hasLoggedIntake
                            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                        }`}
                      >
                        {Math.round(nutritionByDate[dateStr].dejKcal)} kcal
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddWorkoutOnDate(dateStr)}
                      aria-label={`Ajouter une séance le ${DAY_NAMES_FULL[idx]}`}
                      className="inline-flex min-h-[34px] min-w-[34px] touch-manipulation items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition active:scale-95 hover:border-sky-400/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {dayWorkouts.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onAddWorkoutOnDate(dateStr)}
                    className="mt-3 flex w-full items-center justify-between rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-400 transition hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:text-slate-500 dark:hover:border-slate-700 dark:hover:text-slate-300"
                  >
                    <span>Repos</span>
                    <span>+ Ajouter</span>
                  </button>
                ) : (
                  <div className="mt-3 flex flex-col gap-2">
                    {dayWorkouts.map((w) => (
                      <WorkoutCardItem
                        key={w.id}
                        workout={w}
                        athleteZones={athleteZones}
                        onSelect={() => onSelectWorkout(w)}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {/* VUE ORDINATEUR (md+) : Grille 7 colonnes */}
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
                  ? "border-sky-500/60 bg-white ring-1 ring-sky-500/15 dark:border-sky-400/50 dark:bg-slate-900 dark:ring-sky-400/15"
                  : "border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900"
              }`}
            >
              <div className="mb-2.5 border-b border-slate-200/80 pb-2 dark:border-slate-800">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {DAY_NAMES_SHORT[idx]}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-bold ${
                        isToday
                          ? "bg-sky-500 text-white dark:bg-sky-400 dark:text-slate-950"
                          : "text-slate-800 dark:text-slate-200"
                      }`}
                    >
                      {dayNumber}/{monthNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddWorkoutOnDate(dateStr)}
                    title="Planifier une séance ce jour"
                    className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {(dayTss > 0 || (nutritionByDate?.[dateStr] && onOpenNutritionOnDate)) && (
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    {nutritionByDate?.[dateStr] && onOpenNutritionOnDate ? (
                      <button
                        type="button"
                        onClick={() => onOpenNutritionOnDate(dateStr)}
                        title="Ouvrir Nutrition & DEJ pour ce jour"
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-medium transition ${
                          nutritionByDate[dateStr].hasLoggedIntake
                            ? "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                            : "text-slate-500 hover:bg-slate-100 hover:text-sky-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                        }`}
                      >
                        {Math.round(nutritionByDate[dateStr].dejKcal)}
                        <span className="text-slate-400">kcal</span>
                      </button>
                    ) : (
                      <span />
                    )}
                    {dayTss > 0 && (
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {Math.round(dayTss)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-2">
                {dayWorkouts.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onAddWorkoutOnDate(dateStr)}
                    className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-400 transition hover:border-slate-300 hover:text-slate-600 dark:border-slate-800 dark:text-slate-500 dark:hover:border-slate-700 dark:hover:text-slate-300"
                  >
                    + Ajouter
                  </button>
                ) : (
                  dayWorkouts.map((w) => (
                    <WorkoutCardItem
                      key={w.id}
                      workout={w}
                      athleteZones={athleteZones}
                      onSelect={() => onSelectWorkout(w)}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
