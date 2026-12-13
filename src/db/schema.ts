import {
  sqliteTable,
  uniqueIndex,
  index,
  integer,
  text,
  real,
} from "drizzle-orm/sqlite-core";
import type {
  NutritionExtraMetActivity,
  NutritionIntakeEntry,
  SportType,
  StreamPoint,
  WorkoutPrecomputedAnalytics,
  WorkoutRecord,
  WorkoutStep,
} from "@/lib/types";
import type {
  BiologicalSex,
  DejPhysioConstants,
  PosturalProfile,
} from "@/lib/nutrition/dej-engine";
import type { WorkoutNutritionOverride } from "@/lib/nutrition/workout-mapper";
import type {
  NutritionConfig,
  PacingStrategy,
  ParsedRaceCourse,
  RaceSport,
} from "@/lib/race-planner";
import type { AthleteZonesConfig } from "@/lib/zones";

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
  recentRaceDistanceM: integer("recent_race_distance_m"),
  recentRaceTimeSec: integer("recent_race_time_sec"),
  zonesJson: text("zones_json", { mode: "json" }).$type<AthleteZonesConfig>(),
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
    analyticsJson: text("analytics_json", { mode: "json" }).$type<
      WorkoutPrecomputedAnalytics
    >(),
    sourcePlanId: integer("source_plan_id"),
    createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
  },
  (table) => [
    uniqueIndex("workouts_file_hash_unique").on(table.fileHash),
    index("idx_workouts_date").on(table.date),
  ]
);

export const workoutStreams = sqliteTable(
  "workout_streams",
  {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    pointsJson: text("points_json", { mode: "json" })
      .$type<StreamPoint[]>()
      .notNull(),
  },
  (table) => [index("idx_workout_streams_workout_id").on(table.workoutId)]
);

export const planBlocks = sqliteTable(
  "plan_blocks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    planId: integer("plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    focus: text("focus").default("custom").notNull(),
    startDate: text("start_date").notNull(),
    weeksCount: integer("weeks_count").default(4).notNull(),
    color: text("color").default("#0ea5e9").notNull(),
    notes: text("notes"),
    sortOrder: integer("sort_order").default(0).notNull(),
  },
  (table) => [index("idx_plan_blocks_plan_id").on(table.planId)]
);

export const planWorkouts = sqliteTable(
  "plan_workouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    planId: integer("plan_id")
      .notNull()
      .references(() => trainingPlans.id, { onDelete: "cascade" }),
    blockId: integer("block_id"),
    scheduledDate: text("scheduled_date").notNull(),
    sport: text("sport").$type<SportType>().notNull(),
    title: text("title").notNull(),
    description: text("description"),
    plannedDurationSec: integer("planned_duration_sec").default(0).notNull(),
    plannedDistanceM: real("planned_distance_m").default(0).notNull(),
    estimatedTss: real("estimated_tss").default(0).notNull(),
    structureJson: text("structure_json"),
    linkedWorkoutId: integer("linked_workout_id"),
  },
  (table) => [index("idx_plan_workouts_plan_date").on(table.planId, table.scheduledDate)]
);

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
  trainingPlanId: integer("training_plan_id"),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
});

export type AiProviderId =
  | "groq"
  | "openrouter"
  | "mistral"
  | "openai"
  | "ollama"
  | "anthropic"
  | "gemini"
  | "custom"
  | "manual";

export const aiSettings = sqliteTable("ai_settings", {
  id: integer("id").primaryKey().notNull(),
  provider: text("provider").$type<AiProviderId>().default("manual").notNull(),
  apiKey: text("api_key"),
  baseUrl: text("base_url"),
  model: text("model"),
  updatedAt: text("updated_at").default("CURRENT_TIMESTAMP").notNull(),
});

export const aiConversations = sqliteTable("ai_conversations", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  title: text("title").notNull(),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
  updatedAt: text("updated_at").default("CURRENT_TIMESTAMP").notNull(),
});

export const aiMessages = sqliteTable(
  "ai_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "model">().notNull(),
    text: text("text").notNull(),
    providerUsed: text("provider_used"),
    modelUsed: text("model_used"),
    createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
  },
  (table) => [index("idx_ai_messages_conversation_id").on(table.conversationId)]
);

export const dailyWellness = sqliteTable("daily_wellness", {
  date: text("date").primaryKey().notNull(),
  restingHr: integer("resting_hr"),
  hrvMs: real("hrv_ms"),
  sleepHours: real("sleep_hours"),
  sleepQuality: integer("sleep_quality"),
  energyScore: integer("energy_score"),
  sorenessScore: integer("soreness_score"),
  weightKg: real("weight_kg"),
  notes: text("notes"),
  updatedAt: text("updated_at").default("CURRENT_TIMESTAMP").notNull(),
});

export const workoutTemplates = sqliteTable("workout_templates", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  title: text("title").notNull(),
  sport: text("sport").$type<SportType>().notNull(),
  description: text("description"),
  plannedDurationSec: integer("planned_duration_sec"),
  plannedDistanceM: real("planned_distance_m"),
  plannedTss: real("planned_tss"),
  structureJson: text("structure_json", { mode: "json" }).$type<WorkoutStep[]>(),
  strengthJson: text("strength_json", { mode: "json" }).$type<
    WorkoutRecord["strengthJson"]
  >(),
  createdAt: text("created_at").default("CURRENT_TIMESTAMP").notNull(),
});

export const thresholdHistory = sqliteTable("threshold_history", {
  id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
  recordedAt: text("recorded_at").notNull(),
  ftpWatts: integer("ftp_watts").notNull(),
  lthrBpm: integer("lthr_bpm").notNull(),
  maxHrBpm: integer("max_hr_bpm").notNull(),
  restingHrBpm: integer("resting_hr_bpm").notNull(),
  thresholdPaceSecPerKm: integer("threshold_pace_sec_per_km").notNull(),
  swimCssSecPer100m: integer("swim_css_sec_per_100m").notNull(),
  weightKg: real("weight_kg").notNull(),
  source: text("source").default("manual").notNull(),
  notes: text("notes"),
});

export const nutritionSettings = sqliteTable("nutrition_settings", {
  id: integer("id").primaryKey().notNull(),
  sex: text("sex").$type<BiologicalSex>().default("homme").notNull(),
  birthDate: text("birth_date").default("1990-01-01").notNull(),
  heightCm: real("height_cm").default(175).notNull(),
  posturalProfile: text("postural_profile")
    .$type<PosturalProfile>()
    .default("sédentaire")
    .notNull(),
  defaultDailySteps: integer("default_daily_steps").default(0).notNull(),
  autoDeductSportSteps: integer("auto_deduct_sport_steps", { mode: "boolean" })
    .default(true)
    .notNull(),
  defaultTargetDeltaKcal: real("default_target_delta_kcal").default(0).notNull(),
  constantsJson: text("constants_json", { mode: "json" }).$type<
    Partial<DejPhysioConstants>
  >(),
  updatedAt: text("updated_at").default("CURRENT_TIMESTAMP").notNull(),
});

export const dailyNutrition = sqliteTable("daily_nutrition", {
  date: text("date").primaryKey().notNull(),
  steps: integer("steps"),
  deductSportSteps: integer("deduct_sport_steps", { mode: "boolean" }),
  posturalProfileOverride: text("postural_profile_override").$type<PosturalProfile>(),
  targetDeltaKcalOverride: real("target_delta_kcal_override"),
  tefModeOverride: text("tef_mode_override")
    .$type<"auto" | "fixed_point" | "actual_grams">()
    .default("auto")
    .notNull(),
  proteinG: real("protein_g"),
  carbsMealG: real("carbs_meal_g"),
  carbsEffortG: real("carbs_effort_g"),
  fatG: real("fat_g"),
  directKcal: real("direct_kcal"),
  intakeEntriesJson: text("intake_entries_json", { mode: "json" }).$type<
    NutritionIntakeEntry[]
  >(),
  extraActivitiesJson: text("extra_activities_json", { mode: "json" }).$type<
    NutritionExtraMetActivity[]
  >(),
  workoutOverridesJson: text("workout_overrides_json", { mode: "json" }).$type<
    Record<string, WorkoutNutritionOverride>
  >(),
  notes: text("notes"),
  updatedAt: text("updated_at").default("CURRENT_TIMESTAMP").notNull(),
});

export type WorkoutRow = typeof workouts.$inferSelect;
export type ExerciseRow = typeof exercises.$inferSelect;
export type UserSettingsRow = typeof userSettings.$inferSelect;
export type TrainingPlanRow = typeof trainingPlans.$inferSelect;
export type PlanWorkoutRow = typeof planWorkouts.$inferSelect;
export type RacePlanRow = typeof racePlans.$inferSelect;
export type AiSettingsRow = typeof aiSettings.$inferSelect;
export type AiConversationRow = typeof aiConversations.$inferSelect;
export type AiMessageRow = typeof aiMessages.$inferSelect;
export type DailyWellnessRow = typeof dailyWellness.$inferSelect;
export type WorkoutTemplateRow = typeof workoutTemplates.$inferSelect;
export type ThresholdHistoryRow = typeof thresholdHistory.$inferSelect;
export type NutritionSettingsRow = typeof nutritionSettings.$inferSelect;
export type DailyNutritionRow = typeof dailyNutrition.$inferSelect;