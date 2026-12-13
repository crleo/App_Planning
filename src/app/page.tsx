import { redirect } from "next/navigation";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  dailyNutrition,
  dailyWellness,
  exercises,
  nutritionFavorites,
  racePlans,
  thresholdHistory,
  trainingPlans,
  workouts,
  workoutTemplates,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getNutritionSettings, getUserSettings } from "@/actions/workout-actions";
import { addDaysISO, getMondayOfWeek, getWeekDates, toISODateLocal } from "@/lib/date-utils";
import { buildAnalyticsSummary } from "@/lib/analytics";
import { computePersonalRecordsAndSuggestions } from "@/lib/records";
import { ensureWorkoutsAnalyticsPrecomputed } from "@/lib/workout-analytics-backfill";
import type { UpcomingRaceGoal, WorkoutRecord } from "@/lib/types";
import type { AppTab } from "@/components/HeaderBar";
import type { RacePlanNutritionSummary } from "@/components/NutritionView";
import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

const VALID_TABS: AppTab[] = [
  "calendar",
  "plans",
  "race",
  "nutrition",
  "volume",
  "analytics",
  "coach",
];

interface HomePageProps {
  searchParams: Promise<{ week?: string; tab?: string }>;
}

function diffDays(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export default async function HomePage({ searchParams }: HomePageProps) {
  ensureExtendedTables();
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    redirect("/login");
  }
  const userId = currentUser.id;
  const params = await searchParams;
  const todayStr = toISODateLocal(new Date());
  const mondayStr = getMondayOfWeek(params.week);
  const weekDates = getWeekDates(mondayStr);
  const sundayStr = weekDates[6];
  const historyStartStr = addDaysISO(todayStr, -400);
  const fortyTwoDaysAgoStr = addDaysISO(todayStr, -42);
  const fourteenDaysAheadStr = addDaysISO(todayStr, 14);

  const initialTab: AppTab =
    params.tab && VALID_TABS.includes(params.tab as AppTab)
      ? (params.tab as AppTab)
      : "calendar";

  const nutriFromStr = mondayStr < fortyTwoDaysAgoStr ? mondayStr : fortyTwoDaysAgoStr;
  const nutriToStr = sundayStr > fourteenDaysAheadStr ? sundayStr : fourteenDaysAheadStr;

  const [
    settings,
    nutriSettings,
    weekWorkouts,
    rawWorkoutsHistory,
    allExercises,
    templates,
    wellnessHistory,
    dailyNutritionHistory,
    thresholdRows,
    planRows,
    racePlanRows,
    favoriteRows,
  ] = await Promise.all([
    getUserSettings(userId),
    getNutritionSettings(userId),
    db
      .select()
      .from(workouts)
      .where(
        and(
          eq(workouts.userId, userId),
          gte(workouts.date, mondayStr),
          lte(workouts.date, sundayStr)
        )
      ),
    db
      .select()
      .from(workouts)
      .where(
        and(
          eq(workouts.userId, userId),
          gte(workouts.date, historyStartStr),
          lte(workouts.date, fourteenDaysAheadStr)
        )
      ),
    db.select().from(exercises),
    db
      .select()
      .from(workoutTemplates)
      .where(eq(workoutTemplates.userId, userId))
      .orderBy(desc(workoutTemplates.id)),
    db
      .select()
      .from(dailyWellness)
      .where(and(eq(dailyWellness.userId, userId), gte(dailyWellness.date, nutriFromStr)))
      .orderBy(desc(dailyWellness.date)),
    db
      .select()
      .from(dailyNutrition)
      .where(
        and(
          eq(dailyNutrition.userId, userId),
          gte(dailyNutrition.date, nutriFromStr),
          lte(dailyNutrition.date, nutriToStr)
        )
      )
      .orderBy(desc(dailyNutrition.date)),
    db
      .select()
      .from(thresholdHistory)
      .where(eq(thresholdHistory.userId, userId))
      .orderBy(desc(thresholdHistory.id))
      .limit(50),
    db.select().from(trainingPlans).where(eq(trainingPlans.userId, userId)),
    db.select().from(racePlans).where(eq(racePlans.userId, userId)),
    db
      .select()
      .from(nutritionFavorites)
      .where(eq(nutritionFavorites.userId, userId))
      .orderBy(desc(nutritionFavorites.id)),
  ]);

  // Pré-calcul / backfill paresseux : 0 stream chargé au SSR dès que les séances sont à jour !
  const workoutsHistory = await ensureWorkoutsAnalyticsPrecomputed(
    rawWorkoutsHistory,
    settings,
    thresholdRows
  );

  const analytics = buildAnalyticsSummary({
    todayStr,
    workouts90d: workoutsHistory,
    streamsByWorkoutId: {},
    settings,
    thresholdHistory: thresholdRows,
  });

  const recordsSummary = computePersonalRecordsAndSuggestions({
    workouts: workoutsHistory,
    streamsByWorkoutId: {},
    settings,
  });

  // Objectifs / courses à venir (compte à rebours J-XX)
  const linkedByTrainingPlan = new Map<number, number>();
  for (const rp of racePlanRows) {
    if (rp.trainingPlanId) {
      linkedByTrainingPlan.set(rp.trainingPlanId, rp.id);
    }
  }

  const upcomingGoals: UpcomingRaceGoal[] = [];
  for (const tp of planRows) {
    if (tp.status === "archived") continue;
    const daysLeft = diffDays(todayStr, tp.targetRaceDate);
    if (daysLeft >= 0) {
      upcomingGoals.push({
        source: "training_plan",
        id: tp.id,
        name: tp.targetRaceName || tp.name,
        date: tp.targetRaceDate,
        daysLeft,
        linkedRacePlanId: linkedByTrainingPlan.get(tp.id) ?? null,
      });
    }
  }
  for (const rp of racePlanRows) {
    if (!rp.raceDate) continue;
    if (rp.trainingPlanId && upcomingGoals.some((g) => g.source === "training_plan" && g.id === rp.trainingPlanId)) {
      continue;
    }
    const daysLeft = diffDays(todayStr, rp.raceDate);
    if (daysLeft >= 0) {
      upcomingGoals.push({
        source: "race_plan",
        id: rp.id,
        name: rp.name,
        date: rp.raceDate,
        daysLeft,
        sport: rp.sport,
        targetTimeSec: rp.targetTimeSec,
      });
    }
  }
  upcomingGoals.sort((a, b) => a.daysLeft - b.daysLeft);

  // Fusion sans doublon des séances (fenêtre nutrition 90j + semaine affichée) pour le moteur nutrition
  const ninetyDaysAgoStr = addDaysISO(todayStr, -90);
  const nutritionWorkoutsMap = new Map<number, WorkoutRecord>();
  for (const w of workoutsHistory) {
    if (w.date >= ninetyDaysAgoStr) nutritionWorkoutsMap.set(w.id, w);
  }
  for (const w of weekWorkouts) nutritionWorkoutsMap.set(w.id, w);
  const nutritionWorkouts = Array.from(nutritionWorkoutsMap.values());

  const racePlanSummaries: RacePlanNutritionSummary[] = racePlanRows.map((rp) => ({
    id: rp.id,
    name: rp.name,
    raceDate: rp.raceDate,
    targetTimeSec: rp.targetTimeSec,
    carbsPerHourG: rp.nutritionJson?.carbsPerHourG ?? 60,
  }));

  return (
    <DashboardClient
      currentUser={currentUser}
      initialTab={initialTab}
      mondayStr={mondayStr}
      weekDates={weekDates}
      todayStr={todayStr}
      workouts={weekWorkouts}
      nutritionWorkouts={nutritionWorkouts}
      streamsByWorkoutId={{}}
      analytics={analytics}
      recordsSummary={recordsSummary}
      settings={settings}
      nutritionSettings={nutriSettings}
      dailyNutritionHistory={dailyNutritionHistory}
      nutritionFavorites={favoriteRows}
      racePlanSummaries={racePlanSummaries}
      exercisesLibrary={allExercises}
      templates={templates}
      wellnessHistory={wellnessHistory}
      thresholdHistory={thresholdRows}
      upcomingGoals={upcomingGoals}
    />
  );
}
