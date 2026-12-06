"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CalendarCheck, Loader2 } from "lucide-react";
import type {
  DailyWellnessData,
  StreamPoint,
  ThresholdHistoryData,
  UpcomingRaceGoal,
  UserSettingsData,
  WorkoutRecord,
  WorkoutTemplateData,
} from "@/lib/types";
import type { AnalyticsSummary } from "@/lib/analytics";
import type { PersonalRecordsSummary } from "@/lib/records";
import { addDaysISO, formatPace, getMondayOfWeek } from "@/lib/date-utils";
import {
  DesktopSidebar,
  MobileBottomNav,
  MobileSubTabBar,
  MobileTopBar,
  type AppTab,
} from "./HeaderBar";
import { ImportDropzone } from "./ImportDropzone";
import { WeeklyCalendar } from "./WeeklyCalendar";
import { VolumeStackedChart } from "./VolumeStackedChart";
import { DataAnalysisView } from "./DataAnalysisView";
import { AiBriefingExportView } from "./AiBriefingExportView";
import { RacePlanView } from "./RacePlanView";
import { WorkoutDetailModal } from "./WorkoutDetailModal";
import { WorkoutFormModal, type ExerciseLibraryItem } from "./WorkoutFormModal";
import { SettingsModal } from "./SettingsModal";
import PlansPreparationView from "./PlansPreparationView";
import WeeklyVolumeHistory from "./WeeklyVolumeHistory";

interface DashboardClientProps {
  initialTab?: AppTab;
  mondayStr: string;
  weekDates: string[];
  todayStr: string;
  workouts: WorkoutRecord[];
  streamsByWorkoutId: Record<number, StreamPoint[]>;
  analytics: AnalyticsSummary;
  recordsSummary: PersonalRecordsSummary;
  settings: UserSettingsData;
  exercisesLibrary: ExerciseLibraryItem[];
  templates: WorkoutTemplateData[];
  wellnessHistory: DailyWellnessData[];
  thresholdHistory: ThresholdHistoryData[];
  upcomingGoals: UpcomingRaceGoal[];
}

function formatShortFr(isoDate: string): string {
  const [, m, d] = isoDate.split("-");
  return `${d}/${m}`;
}

export function DashboardClient({
  initialTab = "calendar",
  mondayStr,
  weekDates,
  todayStr,
  workouts,
  streamsByWorkoutId,
  analytics,
  recordsSummary,
  settings,
  exercisesLibrary,
  templates,
  wellnessHistory,
  thresholdHistory,
  upcomingGoals,
}: DashboardClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<AppTab>(initialTab);
  const [showImport, setShowImport] = useState(false);
  const [selectedWorkout, setSelectedWorkout] = useState<WorkoutRecord | null>(null);
  const [newWorkoutDate, setNewWorkoutDate] = useState<string | null>(null);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutRecord | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  // Synchroniser l'URL sans rechargement complet lorsqu'on change d'onglet
  const handleTabChange = (nextTab: AppTab) => {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", nextTab);
      window.history.replaceState(null, "", url.toString());
    }
  };

  // Fermer les modales si la semaine change
  useEffect(() => {
    setSelectedWorkout(null);
  }, [mondayStr]);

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

  const todayWellness = useMemo(
    () => wellnessHistory.find((e) => e.date === todayStr) ?? null,
    [wellnessHistory, todayStr]
  );

  const prevMonday = addDaysISO(mondayStr, -7);
  const nextMonday = addDaysISO(mondayStr, 7);
  const currentMonday = getMondayOfWeek(todayStr);
  const sundayStr = weekDates[6];

  const buildWeekHref = (targetMonday: string, targetTab: AppTab = activeTab) =>
    `/?week=${targetMonday}&tab=${targetTab}`;

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetMonday: string,
    targetTab: AppTab = activeTab
  ) => {
    e.preventDefault();
    startTransition(() => {
      router.push(buildWeekHref(targetMonday, targetTab));
    });
  };

  const handlePlanValidated = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  const navProps = {
    activeTab,
    onTabChange: handleTabChange,
    onOpenNewWorkout: () => {
      setEditingWorkout(null);
      setNewWorkoutDate(todayStr);
    },
    onOpenSettings: () => setShowSettings(true),
    onToggleImport: () => setShowImport((prev) => !prev),
    showImport,
  };

  return (
    <div className="min-h-screen bg-[#f2f3f5] transition-colors md:flex dark:bg-[#181a1f]">
      <DesktopSidebar {...navProps} />

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <MobileTopBar
          onOpenNewWorkout={navProps.onOpenNewWorkout}
          onOpenSettings={navProps.onOpenSettings}
          onToggleImport={navProps.onToggleImport}
          showImport={showImport}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] print:p-0 sm:px-5 md:px-6 md:py-5 md:pb-8">
          {showImport && <ImportDropzone onClose={() => setShowImport(false)} />}

          {/* Sous-onglets mobile pour Prépa (Plans/Course) et Suivi (Analyse/Volume) */}
          <MobileSubTabBar activeTab={activeTab} onTabChange={handleTabChange} />

          {/* Barre de navigation hebdomadaire (façon Nolio) */}
          {(activeTab === "calendar" || activeTab === "volume") && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xs transition-colors print:hidden sm:px-4 sm:py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start">
                <Link
                  href={buildWeekHref(prevMonday)}
                  onClick={(e) => handleLinkClick(e, prevMonday)}
                  className="inline-flex min-h-[38px] min-w-[38px] touch-manipulation select-none items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-slate-600 transition active:scale-95 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950/75 dark:text-slate-300 dark:hover:text-white"
                  aria-label="Semaine précédente"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>

                <Link
                  href={buildWeekHref(currentMonday)}
                  onClick={(e) => handleLinkClick(e, currentMonday)}
                  className="inline-flex min-h-[38px] flex-1 touch-manipulation select-none items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 transition active:scale-95 hover:border-[#1e3a5f]/40 hover:text-[#1e3a5f] sm:flex-initial dark:border-slate-700 dark:bg-slate-950/75 dark:text-slate-200 dark:hover:text-[#a8c3df]"
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1e3a5f] dark:text-[#86aad0]" />
                  ) : (
                    <CalendarCheck className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-[#86aad0]" />
                  )}
                  <span>Aujourd&apos;hui</span>
                </Link>

                <Link
                  href={buildWeekHref(nextMonday)}
                  onClick={(e) => handleLinkClick(e, nextMonday)}
                  className="inline-flex min-h-[38px] min-w-[38px] touch-manipulation select-none items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-slate-600 transition active:scale-95 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950/75 dark:text-slate-300 dark:hover:text-white"
                  aria-label="Semaine suivante"
                >
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="flex w-full items-center justify-between text-xs sm:w-auto sm:gap-4 sm:text-sm">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Sem. du{" "}
                  <span className="text-[#1e3a5f] dark:text-[#a8c3df]">{formatShortFr(mondayStr)}</span>{" "}
                  au{" "}
                  <span className="text-[#1e3a5f] dark:text-[#a8c3df]">{formatShortFr(sundayStr)}</span>
                  <span className="ml-1 text-xs font-normal text-slate-400 dark:text-slate-500">
                    ({mondayStr.slice(0, 4)})
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  title="Modifier mes seuils LT1/LT2 & 3 zones"
                  className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-500 transition hover:border-[#1e3a5f]/40 hover:text-slate-800 sm:inline-flex dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <span>
                    LT2 <strong className="font-mono text-slate-800 dark:text-slate-200">{formatPace(settings.thresholdPaceSecPerKm)}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">•</span>
                  <span>
                    FCmax <strong className="font-mono text-slate-800 dark:text-slate-200">{settings.maxHrBpm}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">•</span>
                  <span>
                    FTP <strong className="font-mono text-slate-800 dark:text-slate-200">{settings.ftpWatts}W</strong>
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Vue active */}
          <div className={isPending ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {activeTab === "calendar" && (
              <WeeklyCalendar
                mondayStr={mondayStr}
                weekDates={weekDates}
                todayStr={todayStr}
                workouts={safeWorkouts}
                settings={settings}
                todayWellness={todayWellness}
                defaultWeightKg={settings.weightKg}
                upcomingGoals={upcomingGoals}
                onNavigateTab={(t) => handleTabChange(t)}
                onSelectWorkout={(w) => setSelectedWorkout(w)}
                onAddWorkoutOnDate={(dateStr) => {
                  setEditingWorkout(null);
                  setNewWorkoutDate(dateStr);
                }}
              />
            )}

            {activeTab === "plans" && (
              <PlansPreparationView onPlanValidated={handlePlanValidated} settings={settings} />
            )}

            {activeTab === "race" && <RacePlanView analytics={analytics} settings={settings} />}

            {activeTab === "volume" && (
              <div className="space-y-6">
                <VolumeStackedChart weekDates={weekDates} workouts={safeWorkouts} />
                <WeeklyVolumeHistory
                  onSelectWeek={(weekStartISO) => {
                    startTransition(() => {
                      router.push(buildWeekHref(weekStartISO, "volume"));
                    });
                  }}
                />
              </div>
            )}

            {activeTab === "analytics" && (
              <DataAnalysisView
                analytics={analytics}
                settings={settings}
                wellnessHistory={wellnessHistory}
                recordsSummary={recordsSummary}
                onOpenCoach={() => handleTabChange("coach")}
              />
            )}

            {activeTab === "coach" && <AiBriefingExportView mondayStr={mondayStr} />}
          </div>
        </main>
      </div>

      <MobileBottomNav activeTab={activeTab} onTabChange={handleTabChange} />

      {/* Modale détail séance */}
      {selectedWorkout && (
        <WorkoutDetailModal
          workout={selectedWorkout}
          streams={streamsByWorkoutId[selectedWorkout.id] ?? []}
          weekWorkouts={safeWorkouts}
          settings={settings}
          onEdit={(w) => {
            setSelectedWorkout(null);
            setEditingWorkout(w);
            setNewWorkoutDate(w.date);
          }}
          onClose={() => setSelectedWorkout(null)}
        />
      )}

      {/* Modale création / édition séance */}
      {(newWorkoutDate || editingWorkout) && (
        <WorkoutFormModal
          initialDate={editingWorkout?.date ?? newWorkoutDate ?? todayStr}
          editingWorkout={editingWorkout}
          exercisesLibrary={exercisesLibrary}
          templates={templates}
          settings={settings}
          onClose={() => {
            setNewWorkoutDate(null);
            setEditingWorkout(null);
          }}
        />
      )}

      {/* Modale paramètres physiologiques, historique & sauvegardes */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          thresholdHistory={thresholdHistory}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
