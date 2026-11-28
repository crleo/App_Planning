"use client";

import {
  Footprints,
  Bike,
  Waves,
  Dumbbell,
  Sparkles,
  CheckCircle2,
  Clock,
  Plus,
} from "lucide-react";
import type { SportType, WorkoutRecord } from "@/lib/types";
import { formatDistanceKm, formatDuration } from "@/lib/date-utils";

interface WeeklyCalendarProps {
  weekDates: string[];
  todayStr: string;
  workouts: WorkoutRecord[];
  onSelectWorkout: (workout: WorkoutRecord) => void;
  onAddWorkoutOnDate: (dateStr: string) => void;
}

const DAY_NAMES = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

const SPORT_META: Record<
  SportType,
  { label: string; badgeClass: string; borderClass: string; Icon: typeof Footprints }
> = {
  run: {
    label: "Course",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    borderClass: "border-l-sky-500 dark:border-l-sky-400",
    Icon: Footprints,
  },
  bike: {
    label: "Vélo",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    borderClass: "border-l-amber-500 dark:border-l-amber-400",
    Icon: Bike,
  },
  swim: {
    label: "Natation",
    badgeClass: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
    borderClass: "border-l-cyan-500 dark:border-l-cyan-400",
    Icon: Waves,
  },
  strength: {
    label: "Muscu",
    badgeClass: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
    borderClass: "border-l-purple-500 dark:border-l-purple-400",
    Icon: Dumbbell,
  },
  mobility: {
    label: "Mobilité",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    borderClass: "border-l-emerald-500 dark:border-l-emerald-400",
    Icon: Sparkles,
  },
};

export function WeeklyCalendar({
  weekDates,
  todayStr,
  workouts,
  onSelectWorkout,
  onAddWorkoutOnDate,
}: WeeklyCalendarProps) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
      {weekDates.map((dateStr, idx) => {
        const dayWorkouts = workouts.filter((w) => w.date === dateStr);
        const isToday = dateStr === todayStr;
        const dayNumber = dateStr.slice(8, 10);
        const monthNumber = dateStr.slice(5, 7);

        const dayTss = dayWorkouts.reduce(
          (sum, w) => sum + (w.status === "completed" ? w.tss ?? 0 : w.plannedTss ?? 0),
          0
        );

        return (
          <div
            key={dateStr}
            className={`flex min-h-[140px] flex-col rounded-2xl border p-2.5 transition md:min-h-[260px] ${
              isToday
                ? "border-sky-500/70 bg-white shadow-md shadow-sky-500/10 dark:border-sky-500/60 dark:bg-slate-900/90 dark:shadow-sky-950/20"
                : "border-slate-200 bg-white/80 dark:border-slate-800/90 dark:bg-slate-900/50"
            }`}
          >
            {/* En-tête jour */}
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-200/80 pb-2 dark:border-slate-800/80">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {DAY_NAMES[idx]}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${
                    isToday
                      ? "bg-sky-500 text-white dark:text-slate-950"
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

            {/* Liste des séances du jour */}
            <div className="flex flex-1 flex-col gap-2">
              {dayWorkouts.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onAddWorkoutOnDate(dateStr)}
                  className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300/80 p-3 text-xs text-slate-400 transition hover:border-slate-400 hover:text-slate-600 dark:border-slate-800/80 dark:text-slate-600 dark:hover:border-slate-700 dark:hover:text-slate-400"
                >
                  + Ajouter
                </button>
              ) : (
                dayWorkouts.map((w) => {
                  const meta = SPORT_META[w.sport] ?? SPORT_META.run;
                  const Icon = meta.Icon;
                  const isDone = w.status === "completed";
                  const dur = isDone ? w.actualDurationSec : w.plannedDurationSec;
                  const dist = isDone ? w.actualDistanceM : w.plannedDistanceM;
                  const tss = isDone ? w.tss : w.plannedTss;

                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onSelectWorkout(w)}
                      className={`group flex flex-col rounded-xl border border-slate-200 border-l-4 ${meta.borderClass} bg-slate-50 p-2.5 text-left transition hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-950/80 dark:hover:border-slate-600 dark:hover:bg-slate-900`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                        >
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        {isDone ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-400" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                        )}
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
                      </div>

                      {w.structureJson && w.structureJson.length > 0 && (
                        <span className="mt-1.5 inline-block rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-slate-800/90 dark:text-sky-300">
                          {w.structureJson.length} bloc(s) structuré(s)
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}