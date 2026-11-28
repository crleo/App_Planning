import { relations } from "drizzle-orm/relations";
import { workouts, workoutStreams } from "./schema";

export const workoutStreamsRelations = relations(workoutStreams, ({one}) => ({
	workout: one(workouts, {
		fields: [workoutStreams.workoutId],
		references: [workouts.id]
	}),
}));

export const workoutsRelations = relations(workouts, ({many}) => ({
	workoutStreams: many(workoutStreams),
}));