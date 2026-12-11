import { and, desc, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  dailyNutrition,
  dailyWellness,
  exercises,
  racePlans,
  thresholdHistory,
  trainingPlans,
  workouts,
  workoutStreams,
  workoutTemplates,
} from "@/db/schema";
import { getNutritionSettings, getUserSettings } from "@/actions/workout-actions";
import { addDaysISO, getMondayOfWeek, getWeekDates, toISODateLocal } from "@/lib/date-utils";
import { buildAnalyticsSummary } from "@/lib/analytics";
import { computePersonalRecordsAndSuggestions } from "@/lib/records";
import type { StreamPoint, UpcomingRaceGoal } from "@/lib/types";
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
  const params = await searchParams;
  const todayStr = toISODateLocal(new Date());
  const mondayStr = getMondayOfWeek(params.week);
  const weekDates = getWeekDates(mondayStr);
  const sundayStr = weekDates[6];
  const ninetyDaysAgoStr = addDaysISO(todayStr, -90);
  const fortyTwoDaysAgoStr = addDaysISO(todayStr, -42);
  const sevenDaysAheadStr = addDaysISO(todayStr, 7);

  const initialTab: AppTab =
    params.tab && VALID_TABS.includes(params.tab as AppTab)
      ? (params.tab as AppTab)
      : "calendar";

  const nutriFromStr = mondayStr < fortyTwoDaysAgoStr ? mondayStr : fortyTwoDaysAgoStr;
  const nutriToStr = sundayStr > sevenDaysAheadStr ? sundayStr : sevenDaysAheadStr;

  const [
    settings,
    nutriSettings,
    weekWorkouts,
    workouts90d,
    allExercises,
    templates,
    wellnessHistory,
    dailyNutritionHistory,
    thresholdRows,
    planRows,
    racePlanRows,
  ] = await Promise.all([
    getUserSettings(),
    getNutritionSettings(),
    db
      .select()
      .from(workouts)
      .where(and(gte(workouts.date, mondayStr), lte(workouts.date, sundayStr))),
    db
      .select()
      .from(workouts)
      .where(and(gte(workouts.date, ninetyDaysAgoStr), lte(workouts.date, sevenDaysAheadStr))),
    db.select().from(exercises),
    db.select().from(workoutTemplates).orderBy(desc(workoutTemplates.id)),
    db
      .select()
      .from(dailyWellness)
      .where(gte(dailyWellness.date, nutriFromStr))
      .orderBy(desc(dailyWellness.date)),
    db
      .select()
      .from(dailyNutrition)
      .where(and(gte(dailyNutrition.date, nutriFromStr), lte(dailyNutrition.date, nutriToStr)))
      .orderBy(desc(dailyNutrition.date)),
    db.select().from(thresholdHistory).orderBy(desc(thresholdHistory.id)).limit(20),
    db.select().from(trainingPlans),
    db.select().from(racePlans),
  ]);

  // Charger les streams côté serveur pour analytics + PRs (60 dernières séances endurance)
  const recentEnduranceIds = [...workouts90d]
    .filter(
      (w) =>
        w.status === "completed" &&
        (w.sport === "run" || w.sport === "bike" || w.sport === "swim")
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60)
    .map((w) => w.id);

  const weekWorkoutIdSet = new Set(weekWorkouts.map((w) => w.id));
  const uniqueStreamIds = Array.from(new Set([...weekWorkoutIdSet, ...recentEnduranceIds]));

  const allStreamsByWorkoutId: Record<number, StreamPoint[]> = {};
  const weekStreamsByWorkoutId: Record<number, StreamPoint[]> = {};

  if (uniqueStreamIds.length > 0) {
    const streamRows = await db
      .select()
      .from(workoutStreams)
      .where(inArray(workoutStreams.workoutId, uniqueStreamIds));

    for (const row of streamRows) {
      allStreamsByWorkoutId[row.workoutId] = row.pointsJson;
      // N'envoyer au client que les streams de la semaine affichée (gain perf NAS / iPhone 4G)
      if (weekWorkoutIdSet.has(row.workoutId)) {
        weekStreamsByWorkoutId[row.workoutId] = row.pointsJson;
      }
    }
  }

  const analytics = buildAnalyticsSummary({
    todayStr,
    workouts90d,
    streamsByWorkoutId: allStreamsByWorkoutId,
    settings,
  });

  const recordsSummary = computePersonalRecordsAndSuggestions({
    workouts: workouts90d,
    streamsByWorkoutId: allStreamsByWorkoutId,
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

  // Fusion sans doublon des séances 90j + semaine affichée pour le moteur nutrition
  const nutritionWorkoutsMap = new Map<number, (typeof weekWorkouts)[number]>();
  for (const w of workouts90d) nutritionWorkoutsMap.set(w.id, w);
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
      initialTab={initialTab}
      mondayStr={mondayStr}
      weekDates={weekDates}
      todayStr={todayStr}
      workouts={weekWorkouts}
      nutritionWorkouts={nutritionWorkouts}
      streamsByWorkoutId={weekStreamsByWorkoutId}
      analytics={analytics}
      recordsSummary={recordsSummary}
      settings={settings}
      nutritionSettings={nutriSettings}
      dailyNutritionHistory={dailyNutritionHistory}
      racePlanSummaries={racePlanSummaries}
      exercisesLibrary={allExercises}
      templates={templates}
      wellnessHistory={wellnessHistory}
      thresholdHistory={thresholdRows}
      upcomingGoals={upcomingGoals}
    />
  );
}
