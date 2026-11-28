import { sqliteTable, AnySQLiteColumn, uniqueIndex, integer, text, real, foreignKey } from "drizzle-orm/sqlite-core"
  import { sql } from "drizzle-orm"

export const exercises = sqliteTable("exercises", {
	id: integer().primaryKey({ autoIncrement: true }).notNull(),
	name: text().notNull(),
	discipline: text().notNull(),
	muscleGroup: text("muscle_group").notNull(),
	defaultSets: integer("default_sets").default(3).notNull(),
	defaultReps: text("default_reps").default("10").notNull(),
	notes: text(),
},
(table) => [
	uniqueIndex("exercises_name_unique").on(table.name),
]);

export const userSettings = sqliteTable("user_settings", {
	id: integer().primaryKey().notNull(),
	ftpWatts: integer("ftp_watts").default(260).notNull(),
	lthrBpm: integer("lthr_bpm").default(172).notNull(),
	maxHrBpm: integer("max_hr_bpm").default(192).notNull(),
	restingHrBpm: integer("resting_hr_bpm").default(48).notNull(),
	thresholdPaceSecPerKm: integer("threshold_pace_sec_per_km").default(255).notNull(),
	swimCssSecPer100M: integer("swim_css_sec_per_100m").default(105).notNull(),
	weightKg: real("weight_kg").default(70).notNull(),
});

export const workoutStreams = sqliteTable("workout_streams", {
	id: integer().primaryKey({ autoIncrement: true }).notNull(),
	workoutId: integer("workout_id").notNull().references(() => workouts.id, { onDelete: "cascade" } ),
	pointsJson: text("points_json").notNull(),
});

export const workouts = sqliteTable("workouts", {
	id: integer().primaryKey({ autoIncrement: true }).notNull(),
	title: text().notNull(),
	sport: text().notNull(),
	date: text().notNull(),
	status: text().default("planned").notNull(),
	source: text().default("manual").notNull(),
	fileHash: text("file_hash"),
	description: text(),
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
	tss: real(),
	intensityFactor: real("intensity_factor"),
	rpe: integer(),
	feelingNotes: text("feeling_notes"),
	structureJson: text("structure_json"),
	strengthJson: text("strength_json"),
	createdAt: text("created_at").notNull(),
},
(table) => [
	uniqueIndex("workouts_file_hash_unique").on(table.fileHash),
]);

