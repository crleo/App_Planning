"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CalendarCheck, Loader2 } from "lucide-react";
import type {
  AuthUserInfo,
  DailyNutritionData,
  DailyWellnessData,
  NutritionFavoriteData,
  NutritionSettingsData,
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
import { resolveDayNutrition } from "@/lib/nutrition/daily-resolver";
import {
  DesktopSidebar,
  MobileBottomNav,
  MobileSubTabBar,
  MobileTopBar,
  type AppTab,
} from "./HeaderBar";
import { ImportDropzone } from "./ImportDropzone";
import { WeeklyCalendar, type DayNutritionBadgeSummary } from "./WeeklyCalendar";
import { VolumeStackedChart } from "./VolumeStackedChart";
import { DataAnalysisView } from "./DataAnalysisView";
import { AiBriefingExportView } from "./AiBriefingExportView";
import { RacePlanView } from "./RacePlanView";
import {
  NutritionView,
  type RacePlanNutritionSummary,
} from "./NutritionView";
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
  nutritionWorkouts: WorkoutRecord[];
  streamsByWorkoutId: Record<number, StreamPoint[]>;
  analytics: AnalyticsSummary;
  recordsSummary: PersonalRecordsSummary;
  settings: UserSettingsData;
  nutritionSettings: NutritionSettingsData;
  dailyNutritionHistory: DailyNutritionData[];
  racePlanSummaries: RacePlanNutritionSummary[];
  exercisesLibrary: ExerciseLibraryItem[];
  templates: WorkoutTemplateData[];
  wellnessHistory: DailyWellnessData[];
  thresholdHistory: ThresholdHistoryData[];
  upcomingGoals: UpcomingRaceGoal[];
  currentUser?: AuthUserInfo | null;
  nutritionFavorites?: NutritionFavoriteData[];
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
  nutritionWorkouts,
  streamsByWorkoutId,
  analytics,
  recordsSummary,
  settings,
  nutritionSettings,
  dailyNutritionHistory,
  racePlanSummaries,
  exercisesLibrary,
  templates,
  wellnessHistory,
  thresholdHistory,
  upcomingGoals,
  currentUser = null,
  nutritionFavorites = [],
}: DashboardClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<AppTab>(initialTab);
  const [showImport, setShowImport] = useState(false);
  const [selectedWorkout, setSelectedWorkout] = useState<WorkoutRecord | null>(null);
  const [newWorkoutDate, setNewWorkoutDate] = useState<string | null>(null);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutRecord | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedNutritionDate, setSelectedNutritionDate] = useState<string>(() =>
    weekDates.includes(todayStr) ? todayStr : weekDates[0]
  );

  // Synchroniser l'URL sans rechargement complet lorsqu'on change d'onglet
  const handleTabChange = (nextTab: AppTab) => {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", nextTab);
      window.history.replaceState(null, "", url.toString());
    }
  };

  // Fermer les modales et recaler la date nutrition si la semaine change
  useEffect(() => {
    setSelectedWorkout(null);
    setSelectedNutritionDate((prev) =>
      weekDates.includes(prev)
        ? prev
        : weekDates.includes(todayStr)
        ? todayStr
        : weekDates[0]
    );
  }, [mondayStr, weekDates, todayStr]);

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

  const todayNutrition = useMemo(
    () => dailyNutritionHistory.find((e) => e.date === todayStr) ?? null,
    [dailyNutritionHistory, todayStr]
  );

  const weekNutritionBadges = useMemo(() => {
    const nutriByDate = new Map(dailyNutritionHistory.map((n) => [n.date, n]));
    const badges: Record<string, DayNutritionBadgeSummary> = {};
    for (const d of weekDates) {
      const dayWorkouts = safeWorkouts.filter((w) => w.date === d);
      const resolved = resolveDayNutrition({
        date: d,
        todayStr,
        workoutsOnDate: dayWorkouts,
        userSettings: settings,
        nutritionSettings,
        dailyEntry: nutriByDate.get(d) ?? null,
        wellnessHistory,
      });
      badges[d] = {
        dejKcal: resolved.dej.dejKcal,
        hasLoggedIntake: resolved.hasLoggedIntake,
        energyBalanceKcal: resolved.dej.actualIntakeAudit.energyBalanceKcal,
      };
    }
    return badges;
  }, [
    weekDates,
    safeWorkouts,
    todayStr,
    settings,
    nutritionSettings,
    dailyNutritionHistory,
    wellnessHistory,
  ]);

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

  const handleOpenWorkoutById = async (workoutId: number) => {
    const localMatch =
      safeWorkouts.find((w) => w.id === workoutId) ??
      nutritionWorkouts.find((w) => w.id === workoutId);
    if (localMatch) {
      setSelectedWorkout(localMatch);
      return;
    }
    try {
      const res = await fetch(`/api/workouts/${workoutId}`);
      const data = (await res.json()) as { ok?: boolean; workout?: WorkoutRecord };
      if (res.ok && data.ok && data.workout) {
        setSelectedWorkout(data.workout);
      }
    } catch {
      // ignorer erreur réseau ponctuelle
    }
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
    currentUser,
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] transition-colors md:flex dark:bg-[#10161D]">
      <DesktopSidebar {...navProps} />

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <MobileTopBar
          onOpenNewWorkout={navProps.onOpenNewWorkout}
          onOpenSettings={navProps.onOpenSettings}
          onToggleImport={navProps.onToggleImport}
          showImport={showImport}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] print:p-0 sm:px-5 md:px-6 md:py-6 md:pb-10">
          {showImport && <ImportDropzone onClose={() => setShowImport(false)} />}

          {/* Sous-onglets mobile pour Prépa (Plans/Course) et Suivi (Analyse/Volume) */}
          <MobileSubTabBar activeTab={activeTab} onTabChange={handleTabChange} />

          {/* Barre de navigation hebdomadaire */}
          {(activeTab === "calendar" ||
            activeTab === "volume" ||
            activeTab === "nutrition") && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 transition-colors print:hidden sm:px-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-start">
                <Link
                  href={buildWeekHref(prevMonday)}
                  onClick={(e) => handleLinkClick(e, prevMonday)}
                  className="inline-flex min-h-[36px] min-w-[36px] touch-manipulation select-none items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-slate-600 transition active:scale-95 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
                  aria-label="Semaine précédente"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>

                <Link
                  href={buildWeekHref(currentMonday)}
                  onClick={(e) => handleLinkClick(e, currentMonday)}
                  className="inline-flex min-h-[36px] flex-1 touch-manipulation select-none items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition active:scale-95 hover:border-sky-400/50 hover:text-sky-600 sm:flex-initial dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:text-sky-400"
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500 dark:text-sky-400" />
                  ) : (
                    <CalendarCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  )}
                  <span>Aujourd&apos;hui</span>
                </Link>

                <Link
                  href={buildWeekHref(nextMonday)}
                  onClick={(e) => handleLinkClick(e, nextMonday)}
                  className="inline-flex min-h-[36px] min-w-[36px] touch-manipulation select-none items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-slate-600 transition active:scale-95 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
                  aria-label="Semaine suivante"
                >
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="flex w-full items-center justify-between text-sm sm:w-auto sm:gap-4">
                <span className="font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {formatShortFr(mondayStr)} – {formatShortFr(sundayStr)}
                  <span className="ml-1.5 font-mono text-xs font-normal text-slate-400 dark:text-slate-400">
                    {mondayStr.slice(0, 4)}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  title="Modifier mes seuils LT1/LT2 & 3 zones"
                  className="hidden items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 transition hover:border-sky-400/50 hover:text-slate-900 sm:inline-flex dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:text-white"
                >
                  <span>
                    LT2{" "}
                    <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {formatPace(settings.thresholdPaceSecPerKm)}
                    </strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    FCmax{" "}
                    <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {settings.maxHrBpm}
                    </strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span>
                    FTP{" "}
                    <strong className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {settings.ftpWatts}W
                    </strong>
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
                todaySteps={todayNutrition?.steps ?? null}
                defaultDailySteps={nutritionSettings.defaultDailySteps}
                nutritionByDate={weekNutritionBadges}
                onOpenNutritionOnDate={(dateStr) => {
                  setSelectedNutritionDate(dateStr);
                  handleTabChange("nutrition");
                }}
                upcomingGoals={upcomingGoals}
                onNavigateTab={(t) => handleTabChange(t)}
                onSelectWorkout={(w) => setSelectedWorkout(w)}
                onAddWorkoutOnDate={(dateStr) => {
                  setEditingWorkout(null);
                  setNewWorkoutDate(dateStr);
                }}
              />
            )}

            {activeTab === "nutrition" && (
              <NutritionView
                weekDates={weekDates}
                todayStr={todayStr}
                selectedDate={selectedNutritionDate}
                onSelectDate={setSelectedNutritionDate}
                workoutsHistory={nutritionWorkouts}
                userSettings={settings}
                nutritionSettings={nutritionSettings}
                dailyNutritionHistory={dailyNutritionHistory}
                wellnessHistory={wellnessHistory}
                racePlans={racePlanSummaries}
                initialFavorites={nutritionFavorites}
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
                dailyNutritionHistory={dailyNutritionHistory}
                nutritionSettings={nutritionSettings}
                nutritionWorkouts={nutritionWorkouts}
                todayStr={todayStr}
                onOpenCoach={() => handleTabChange("coach")}
                onSelectWorkoutId={(id) => void handleOpenWorkoutById(id)}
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
          nutritionSettings={nutritionSettings}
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
          currentUser={currentUser}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
