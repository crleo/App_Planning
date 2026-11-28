import { and, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { exercises, workouts, workoutStreams } from "@/db/schema";
import { getUserSettings } from "@/actions/workout-actions";
import { addDaysISO, getMondayOfWeek, getWeekDates, toISODateLocal } from "@/lib/date-utils";
import { buildAnalyticsSummary } from "@/lib/analytics";
import type { StreamPoint } from "@/lib/types";
import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ week?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const todayStr = toISODateLocal(new Date());
  const mondayStr = getMondayOfWeek(params.week);
  const weekDates = getWeekDates(mondayStr);
  const sundayStr = weekDates[6];
  const ninetyDaysAgoStr = addDaysISO(todayStr, -90);
  const sevenDaysAheadStr = addDaysISO(todayStr, 7);

  const [settings, weekWorkouts, workouts90d, allExercises] = await Promise.all([
    getUserSettings(),
    db
      .select()
      .from(workouts)
      .where(and(gte(workouts.date, mondayStr), lte(workouts.date, sundayStr))),
    db
      .select()
      .from(workouts)
      .where(and(gte(workouts.date, ninetyDaysAgoStr), lte(workouts.date, sevenDaysAheadStr))),
    db.select().from(exercises),
  ]);

  // Charger les streams pour la semaine affichée + les 60 dernières séances d'endurance (zones + découplage)
  const recentEnduranceIds = [...workouts90d]
    .filter((w) => w.status === "completed" && (w.sport === "run" || w.sport === "bike" || w.sport === "swim"))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60)
    .map((w) => w.id);

  const uniqueStreamIds = Array.from(
    new Set([...weekWorkouts.map((w) => w.id), ...recentEnduranceIds])
  );

  const streamsByWorkoutId: Record<number, StreamPoint[]> = {};

  if (uniqueStreamIds.length > 0) {
    const streamRows = await db
      .select()
      .from(workoutStreams)
      .where(inArray(workoutStreams.workoutId, uniqueStreamIds));

    for (const row of streamRows) {
      streamsByWorkoutId[row.workoutId] = row.pointsJson;
    }
  }

  const analytics = buildAnalyticsSummary({
    todayStr,
    workouts90d,
    streamsByWorkoutId,
    settings,
  });

  return (
    <DashboardClient
      key={mondayStr}
      mondayStr={mondayStr}
      weekDates={weekDates}
      todayStr={todayStr}
      workouts={weekWorkouts}
      streamsByWorkoutId={streamsByWorkoutId}
      analytics={analytics}
      settings={settings}
      exercisesLibrary={allExercises}
    />
  );
}