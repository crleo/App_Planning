"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CalendarCheck, Loader2 } from "lucide-react";
import type { StreamPoint, UserSettingsData, WorkoutRecord } from "@/lib/types";
import type { AnalyticsSummary } from "@/lib/analytics";
import { addDaysISO, getMondayOfWeek } from "@/lib/date-utils";
import {
  DesktopSidebar,
  MobileBottomNav,
  MobileTopBar,
  type AppTab,
} from "./HeaderBar";
import { ImportDropzone } from "./ImportDropzone";
import { WeeklyCalendar } from "./WeeklyCalendar";
import { VolumeStackedChart } from "./VolumeStackedChart";
import { DataAnalysisView } from "./DataAnalysisView";
import { GeminiChatView } from "./GeminiChatView";
import { RacePlanView } from "./RacePlanView";
import { GearView } from "./GearView";
import { WorkoutDetailModal } from "./WorkoutDetailModal";
import { WorkoutFormModal, type ExerciseLibraryItem } from "./WorkoutFormModal";
import { SettingsModal } from "./SettingsModal";
import PlansPreparationView from "./PlansPreparationView";
import WeeklyVolumeHistory from "./WeeklyVolumeHistory";

interface DashboardClientProps {
  mondayStr: string;
  weekDates: string[];
  todayStr: string;
  workouts: WorkoutRecord[];
  streamsByWorkoutId: Record<number, StreamPoint[]>;
  analytics: AnalyticsSummary;
  settings: UserSettingsData;
  exercisesLibrary: ExerciseLibraryItem[];
}

function formatShortFr(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return `${d}/${m}`;
}

export function DashboardClient({
  mondayStr,
  weekDates,
  todayStr,
  workouts,
  streamsByWorkoutId,
  analytics,
  settings,
  exercisesLibrary,
}: DashboardClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<AppTab>("calendar");
  const [showImport, setShowImport] = useState(false);
  const [selectedWorkout, setSelectedWorkout] = useState<WorkoutRecord | null>(null);
  const [newWorkoutDate, setNewWorkoutDate] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const safeWorkouts = useMemo(
    () =>
      workouts.map((w) => ({
        ...w,
        plannedDurationSec: w.plannedDurationSec ?? 0,
        actualDurationSec: w.actualDurationSec ?? 0,
        plannedDistanceM: w.plannedDistanceM ?? 0,
        actualDistanceM: w.actualDistanceM ?? 0,
        plannedTss: w.plannedTss ?? 0,
        tss: w.tss ?? 0,
        elevationGainM: w.elevationGainM ?? 0,
      })),
    [workouts]
  );

  const prevMonday = addDaysISO(mondayStr, -7);
  const nextMonday = addDaysISO(mondayStr, 7);
  const currentMonday = getMondayOfWeek(todayStr);
  const sundayStr = weekDates[6];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, targetMonday: string) => {
    e.preventDefault();
    startTransition(() => {
      router.push(`/?week=${targetMonday}`);
    });
  };

  const handlePlanValidated = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  const navProps = {
    activeTab,
    onTabChange: setActiveTab,
    onOpenNewWorkout: () => setNewWorkoutDate(todayStr),
    onOpenSettings: () => setShowSettings(true),
    onToggleImport: () => setShowImport((prev) => !prev),
    showImport,
  };

  return (
    <div className="min-h-screen bg-slate-50 transition-colors md:flex dark:bg-[#2b2e35]">
      {/* Barre latérale gauche sur ordinateur */}
      <DesktopSidebar {...navProps} />

      {/* Colonne principale */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* En-tête compact en haut sur mobile */}
        <MobileTopBar
          onOpenNewWorkout={navProps.onOpenNewWorkout}
          onOpenSettings={navProps.onOpenSettings}
          onToggleImport={navProps.onToggleImport}
          showImport={showImport}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-5 md:px-6 md:py-6 md:pb-8">
          {showImport && <ImportDropzone onClose={() => setShowImport(false)} />}

          {/* Barre de navigation hebdomadaire (affichée sur Planning et Volume) */}
          {(activeTab === "calendar" || activeTab === "volume") && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm transition-colors sm:px-4 sm:py-3 dark:border-slate-800 dark:bg-slate-900/90">
              <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
                <Link
                  href={`/?week=${prevMonday}`}
                  onClick={(e) => handleLinkClick(e, prevMonday)}
                  className="inline-flex min-h-[44px] min-w-[44px] touch-manipulation select-none items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-700 transition active:scale-95 hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950/75 dark:text-slate-200 dark:hover:text-white"
                  aria-label="Semaine précédente"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Link>

                <Link
                  href={`/?week=${currentMonday}`}
                  onClick={(e) => handleLinkClick(e, currentMonday)}
                  className="inline-flex min-h-[44px] flex-1 touch-manipulation select-none items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition active:scale-95 hover:border-sky-500/50 hover:text-sky-600 sm:flex-initial dark:border-slate-700 dark:bg-slate-950/75 dark:text-slate-200 dark:hover:text-sky-300"
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin text-sky-500 dark:text-sky-400" />
                  ) : (
                    <CalendarCheck className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                  )}
                  <span>Aujourd&apos;hui</span>
                </Link>

                <Link
                  href={`/?week=${nextMonday}`}
                  onClick={(e) => handleLinkClick(e, nextMonday)}
                  className="inline-flex min-h-[44px] min-w-[44px] touch-manipulation select-none items-center justify-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-700 transition active:scale-95 hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950/75 dark:text-slate-200 dark:hover:text-white"
                  aria-label="Semaine suivante"
                >
                  <ChevronRight className="h-5 w-5" />
                </Link>
              </div>

              <div className="flex w-full items-center justify-between text-xs sm:w-auto sm:gap-4 sm:text-sm">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Sem. du{" "}
                  <span className="text-sky-600 dark:text-sky-400">{formatShortFr(mondayStr)}</span> au{" "}
                  <span className="text-sky-600 dark:text-sky-400">{formatShortFr(sundayStr)}</span>
                  <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({mondayStr.slice(0, 4)})
                  </span>
                </span>

                <span className="text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                  FTP{" "}
                  <strong className="text-slate-800 dark:text-slate-200">{settings.ftpWatts}W</strong>{" "}
                  • LTHR{" "}
                  <strong className="text-slate-800 dark:text-slate-200">{settings.lthrBpm}</strong>
                </span>
              </div>
            </div>
          )}

          {/* Vue active */}
          <div className={isPending ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {activeTab === "calendar" && (
              <WeeklyCalendar
                weekDates={weekDates}
                todayStr={todayStr}
                workouts={safeWorkouts}
                onSelectWorkout={(w) => setSelectedWorkout(w)}
                onAddWorkoutOnDate={(dateStr) => setNewWorkoutDate(dateStr)}
              />
            )}

            {activeTab === "plans" && (
              <PlansPreparationView onPlanValidated={handlePlanValidated} />
            )}

            {activeTab === "race" && <RacePlanView analytics={analytics} settings={settings} />}

            {activeTab === "volume" && (
              <div className="space-y-6">
                <VolumeStackedChart weekDates={weekDates} workouts={safeWorkouts} />
                <WeeklyVolumeHistory
                  onSelectWeek={(weekStartISO) => {
                    startTransition(() => {
                      router.push(`/?week=${weekStartISO}`);
                    });
                  }}
                />
              </div>
            )}

            {activeTab === "analytics" && (
              <DataAnalysisView
                analytics={analytics}
                settings={settings}
                onOpenCoach={() => setActiveTab("coach")}
              />
            )}

            {activeTab === "gear" && <GearView />}

            {activeTab === "coach" && <GeminiChatView analytics={analytics} settings={settings} />}
          </div>
        </main>
      </div>

      {/* Barre d'onglets fixe en bas sur mobile / iPhone */}
      <MobileBottomNav activeTab={activeTab} onTabChange={setActiveTab} />

      {/* Modale détail séance */}
      {selectedWorkout && (
        <WorkoutDetailModal
          workout={selectedWorkout}
          streams={streamsByWorkoutId[selectedWorkout.id] ?? []}
          onClose={() => setSelectedWorkout(null)}
        />
      )}

      {/* Modale création séance */}
      {newWorkoutDate && (
        <WorkoutFormModal
          initialDate={newWorkoutDate}
          exercisesLibrary={exercisesLibrary}
          onClose={() => setNewWorkoutDate(null)}
        />
      )}

      {/* Modale paramètres physiologiques */}
      {showSettings && (
        <SettingsModal settings={settings} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
