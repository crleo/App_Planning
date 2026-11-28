-- Current sql file was generated after introspecting the database
-- If you want to run this migration please uncomment this code before executing migrations
/*
CREATE TABLE `exercises` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`discipline` text NOT NULL,
	`muscle_group` text NOT NULL,
	`default_sets` integer DEFAULT 3 NOT NULL,
	`default_reps` text DEFAULT '10' NOT NULL,
	`notes` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exercises_name_unique` ON `exercises` (`name`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`ftp_watts` integer DEFAULT 260 NOT NULL,
	`lthr_bpm` integer DEFAULT 172 NOT NULL,
	`max_hr_bpm` integer DEFAULT 192 NOT NULL,
	`resting_hr_bpm` integer DEFAULT 48 NOT NULL,
	`threshold_pace_sec_per_km` integer DEFAULT 255 NOT NULL,
	`swim_css_sec_per_100m` integer DEFAULT 105 NOT NULL,
	`weight_kg` real DEFAULT 70 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `workout_streams` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workout_id` integer NOT NULL,
	`points_json` text NOT NULL,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `workouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`sport` text NOT NULL,
	`date` text NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`file_hash` text,
	`description` text,
	`planned_duration_sec` integer,
	`planned_distance_m` real,
	`planned_tss` real,
	`actual_duration_sec` integer,
	`actual_distance_m` real,
	`elevation_gain_m` real,
	`avg_hr` integer,
	`max_hr` integer,
	`avg_power` integer,
	`normalized_power` integer,
	`avg_pace_sec_per_km` real,
	`tss` real,
	`intensity_factor` real,
	`rpe` integer,
	`feeling_notes` text,
	`structure_json` text,
	`strength_json` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workouts_file_hash_unique` ON `workouts` (`file_hash`);
*/