export type SportType = "run" | "bike" | "swim" | "strength" | "mobility";

export type WorkoutStatus = "planned" | "completed";

export type StepType = "warmup" | "active" | "recovery" | "cooldown" | "repeat";

export type StepDurationType = "time" | "distance" | "open";

export type StepTargetType = "pace" | "power" | "hr" | "open";

export type StepTargetUnit = "sec_per_km" | "watts" | "percent_ftp" | "bpm";

export type ZoneId = "Z1" | "Z2" | "Z3";

export interface WorkoutStep {
  id: string;
  type: StepType;
  label?: string;
  repeatCount?: number;
  steps?: WorkoutStep[];
  durationType: StepDurationType;
  durationValue: number; // secondes si time, mètres si distance, 0 si open
  targetType: StepTargetType;
  targetZone?: ZoneId;
  targetMin?: number;
  targetMax?: number;
  targetUnit?: StepTargetUnit;
  notes?: string;
}

export interface StrengthBlockItem {
  id: string;
  exerciseName: string;
  category: string;
  sets: number;
  reps: string;
  loadKg: number | null;
  restSec: number;
  notes: string | null;
}

export interface StreamPoint {
  t: number; // secondes depuis le départ
  hr: number | null;
  power: number | null;
  paceSecPerKm: number | null;
  speedMps: number | null;
  elevationM: number | null;
  cadence: number | null;
}

export interface UserSettingsData {
  id: number;
  ftpWatts: number;
  lthrBpm: number;
  maxHrBpm: number;
  restingHrBpm: number;
  thresholdPaceSecPerKm: number; // ex. 255 = 4:15/km (LT2)
  swimCssSecPer100m: number; // ex. 105 = 1:45/100m
  weightKg: number;
  recentRaceDistanceM?: number | null; // ex. 10000 (10 km)
  recentRaceTimeSec?: number | null; // ex. 2400 (40:00)
  zonesJson?: import("./zones").AthleteZonesConfig | null;
}

export interface WorkoutSessionPrs {
  runBest5kSec?: number | null;
  runBest10kSec?: number | null;
  runBest20mSpeedMps?: number | null;
  bikeBest20mWatts?: number | null;
  maxHrClean?: number | null;
  avgCadence?: number | null;
}

export interface WorkoutPrecomputedAnalytics {
  version: number;
  zoneSec: [number, number, number];
  usedStream: boolean;
  trimp: number;
  decoupling?: {
    efFirstHalf: number;
    efSecondHalf: number;
    decouplingPercent: number;
    metricBasis: "Puissance/FC" | "Vitesse/FC";
  } | null;
  sessionPrs: WorkoutSessionPrs;
  thresholdsSig: string;
  computedAt: string;
}

export interface WorkoutRecord {
  id: number;
  title: string;
  sport: SportType;
  date: string; // YYYY-MM-DD
  status: WorkoutStatus;
  source: string;
  fileHash: string | null;
  description: string | null;
  plannedDurationSec: number | null;
  plannedDistanceM: number | null;
  plannedTss: number | null;
  actualDurationSec: number | null;
  actualDistanceM: number | null;
  elevationGainM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgPower: number | null;
  normalizedPower: number | null;
  avgPaceSecPerKm: number | null;
  tss: number | null;
  intensityFactor: number | null;
  rpe: number | null;
  feelingNotes: string | null;
  structureJson: WorkoutStep[] | null;
  strengthJson: StrengthBlockItem[] | null;
  analyticsJson?: WorkoutPrecomputedAnalytics | null;
  sourcePlanId?: number | null;
  createdAt: string;
}

export interface DailyWellnessData {
  date: string;
  restingHr: number | null;
  hrvMs: number | null;
  sleepHours: number | null;
  sleepQuality: number | null;
  energyScore: number | null;
  sorenessScore: number | null;
  weightKg: number | null;
  notes: string | null;
  updatedAt: string;
}

export interface WorkoutTemplateData {
  id: number;
  title: string;
  sport: SportType;
  description: string | null;
  plannedDurationSec: number | null;
  plannedDistanceM: number | null;
  plannedTss: number | null;
  structureJson: WorkoutStep[] | null;
  strengthJson: StrengthBlockItem[] | null;
  createdAt: string;
}

export interface ThresholdHistoryData {
  id: number;
  recordedAt: string;
  ftpWatts: number;
  lthrBpm: number;
  maxHrBpm: number;
  restingHrBpm: number;
  thresholdPaceSecPerKm: number;
  swimCssSecPer100m: number;
  weightKg: number;
  source: string;
  notes: string | null;
}

export interface UpcomingRaceGoal {
  source: "training_plan" | "race_plan";
  id: number;
  name: string;
  date: string;
  daysLeft: number;
  sport?: SportType | null;
  targetTimeSec?: number | null;
  linkedRacePlanId?: number | null;
}

export interface SuggestedWorkoutPayload {
  title: string;
  sport: SportType;
  date?: string;
  description?: string | null;
  estimatedDurationMin?: number | null;
  estimatedTss?: number | null;
  steps?: WorkoutStep[] | null;
  strength?: StrengthBlockItem[] | null;
}

export interface NutritionIntakeEntry {
  id: string;
  label: string;
  proteinG: number;
  carbsMealG: number;
  carbsEffortG: number;
  fatG: number;
  /** Optionnel : calories directes saisies sans décomposition macro (kcal) */
  directKcal?: number;
  createdAt: string;
}

export interface NutritionExtraMetActivity {
  id: string;
  category: string;
  activityLabel: string;
  met: number;
  hours: number;
  minutes: number;
}

export interface NutritionSettingsData {
  id: number;
  sex: import("./nutrition/dej-engine").BiologicalSex;
  birthDate: string; // YYYY-MM-DD
  heightCm: number;
  posturalProfile: import("./nutrition/dej-engine").PosturalProfile;
  defaultDailySteps: number;
  autoDeductSportSteps: boolean;
  defaultTargetDeltaKcal: number;
  constantsJson?: Partial<import("./nutrition/dej-engine").DejPhysioConstants> | null;
  updatedAt: string;
}

export interface DailyNutritionData {
  date: string; // YYYY-MM-DD
  steps: number | null;
  deductSportSteps: boolean | null;
  posturalProfileOverride: import("./nutrition/dej-engine").PosturalProfile | null;
  targetDeltaKcalOverride: number | null;
  tefModeOverride: "auto" | "fixed_point" | "actual_grams";
  proteinG: number | null;
  carbsMealG: number | null;
  carbsEffortG: number | null;
  fatG: number | null;
  directKcal: number | null;
  intakeEntriesJson: NutritionIntakeEntry[] | null;
  extraActivitiesJson: NutritionExtraMetActivity[] | null;
  workoutOverridesJson: Record<
    string,
    import("./nutrition/workout-mapper").WorkoutNutritionOverride
  > | null;
  notes: string | null;
  updatedAt: string;
}

export interface AuthUserInfo {
  id: number;
  email: string;
  name: string;
  role: "owner" | "athlete";
}

export interface NutritionFavoriteData {
  id: number;
  label: string;
  proteinG: number;
  carbsMealG: number;
  carbsEffortG: number;
  fatG: number;
  directKcal: number;
  createdAt: string;
}