import {
  sqliteTable,
  uniqueIndex,
  integer,
  text,
  real,
} from "drizzle-orm/sqlite-core";
import type {
  SportType,
  StreamPoint,
  WorkoutRecord,
  WorkoutStep,
} from "@/lib/types";
import type {
  NutritionConfig,
  PacingStrategy,
  ParsedRaceCourse,
  RaceSport,
} from "@/lib/race-planner";

export const exercises = sqliteTable(
  "exercises",
  {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    name: text("name").notNull(),
    discipline: text("discipline")
      .$type<"strength" | "mobility">()
      .notNull(),
    muscleGroup: text("muscle_group").notNull(),
    defaultSets: integer("default_sets").default(3).notNull(),
    defaultReps: text("default_reps").default("10").notNull(),
    notes: text("notes"),
  },
  (table) => [uniqueIndex("exercises_name_unique").on(table.name)]
);

export const userSettings = sqliteTable("user_settings", {
  id: integer("id").primaryKey().notNull(),
  ftpWatts: integer("ftp_watts").default(260).notNull(),
  lthrBpm: integer("lthr_bpm").default(172).notNull(),
  maxHrBpm: integer("max_hr_bpm").default(192).notNull(),
  restingHrBpm: integer("resting_hr_bpm").default(48).notNull(),
  thresholdPaceSecPerKm: integer("threshold_pace_sec_per_km")
    .default(255)
    .notNull(),
  swimCssSecPer100m: integer("swim_css_sec_per_100m").default(105).notNull(),
  weightKg: real("weight_kg").default(70).notNull(),
});

export const trainingPlans = sqliteTable("training_plans", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  targetRaceName: text("target_race_name").notNull(),
  targetRaceDate: text("target_race_date").notNull(),
  status: text("status", { enum: ["standby", "validated", "archived"] })
    .default("standby")
    .notNull(),
  validatedAt: text("validated_at"),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
  updatedAt: text("updated_at").default("CURRENT_TIMESTAMP").notNull(),
});

export const workouts = sqliteTable(
  "workouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    title: text("title").notNull(),
    sport: text("sport").$type<SportType>().notNull(),
    date: text("date").notNull(),
    status: text("status")
      .$type<WorkoutRecord["status"]>()
      .default("planned")
      .notNull(),
    source: text("source")
      .$type<WorkoutRecord["source"]>()
      .default("manual")
      .notNull(),
    fileHash: text("file_hash"),
    description: text("description"),
    plannedDurationSec: integer("planned_duration_sec"),
    plannedDistanceM: real("planned_distance_m"),
    plannedTss: real("planned_tss"),
    actualDurationSec: integer("actual_duration_sec"),
    actualDistanceM: real("actual_distance_m"),
    elevationGainM: real("elevation_gain_m"),
    avgHr: integer("avg_hr"),
    maxHr: integer("max_hr"),
    avgPower: integer("avg_power"),
    normalizedPower: integer("normalized_power"),
    avgPaceSecPerKm: real("avg_pace_sec_per_km"),
    tss: real("tss"),
    intensityFactor: real("intensity_factor"),
    rpe: integer("rpe"),
    feelingNotes: text("feeling_notes"),
    structureJson: text("structure_json", { mode: "json" }).$type<
      WorkoutStep[]
    >(),
    strengthJson: text("strength_json", { mode: "json" }).$type<
      WorkoutRecord["strengthJson"]
    >(),
    sourcePlanId: integer("source_plan_id"),
    createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
  },
  (table) => [uniqueIndex("workouts_file_hash_unique").on(table.fileHash)]
);

export const workoutStreams = sqliteTable("workout_streams", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  workoutId: integer("workout_id")
    .notNull()
    .references(() => workouts.id, { onDelete: "cascade" }),
  pointsJson: text("points_json", { mode: "json" })
    .$type<StreamPoint[]>()
    .notNull(),
});

export const planWorkouts = sqliteTable("plan_workouts", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  planId: integer("plan_id")
    .notNull()
    .references(() => trainingPlans.id, { onDelete: "cascade" }),
  scheduledDate: text("scheduled_date").notNull(),
  sport: text("sport").$type<SportType>().notNull(),
  title: text("title").notNull(),
  description: text("description"),
  plannedDurationSec: integer("planned_duration_sec").default(0).notNull(),
  plannedDistanceM: real("planned_distance_m").default(0).notNull(),
  estimatedTss: real("estimated_tss").default(0).notNull(),
  structureJson: text("structure_json"),
  linkedWorkoutId: integer("linked_workout_id"),
});

export const racePlans = sqliteTable("race_plans", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  name: text("name").notNull(),
  raceDate: text("race_date"),
  sport: text("sport").$type<RaceSport>().default("run").notNull(),
  targetTimeSec: integer("target_time_sec").notNull(),
  pacingStrategy: text("pacing_strategy")
    .$type<PacingStrategy>()
    .default("even_effort")
    .notNull(),
  courseJson: text("course_json", { mode: "json" }).$type<ParsedRaceCourse>().notNull(),
  nutritionJson: text("nutrition_json", { mode: "json" }).$type<NutritionConfig>().notNull(),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
});

export type GearCategory = "running_shoes" | "bike" | "wetsuit" | "other";
export type GearStatus = "active" | "retired";

export const gear = sqliteTable("gear", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  name: text("name").notNull(),
  category: text("category").$type<GearCategory>().default("running_shoes").notNull(),
  brand: text("brand"),
  distanceKm: real("distance_km").default(0).notNull(),
  maxDistanceKm: real("max_distance_km"),
  status: text("status").$type<GearStatus>().default("active").notNull(),
  purchaseDate: text("purchase_date"),
  retiredAt: text("retired_at"),
  notes: text("notes"),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
});

export type WorkoutRow = typeof workouts.$inferSelect;
export type ExerciseRow = typeof exercises.$inferSelect;
export type UserSettingsRow = typeof userSettings.$inferSelect;
export type TrainingPlanRow = typeof trainingPlans.$inferSelect;
export type PlanWorkoutRow = typeof planWorkouts.$inferSelect;
export type RacePlanRow = typeof racePlans.$inferSelect;
export type GearRow = typeof gear.$inferSelect;