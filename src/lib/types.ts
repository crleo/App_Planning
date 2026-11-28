export type SportType = "run" | "bike" | "swim" | "strength" | "mobility";

export type WorkoutStatus = "planned" | "completed";

export type StepType = "warmup" | "active" | "recovery" | "cooldown" | "repeat";

export type StepDurationType = "time" | "distance" | "open";

export type StepTargetType = "pace" | "power" | "hr" | "open";

export type StepTargetUnit = "sec_per_km" | "watts" | "percent_ftp" | "bpm";

export interface WorkoutStep {
  id: string;
  type: StepType;
  label?: string;
  repeatCount?: number;
  steps?: WorkoutStep[];
  durationType: StepDurationType;
  durationValue: number; // secondes si time, mètres si distance, 0 si open
  targetType: StepTargetType;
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
  thresholdPaceSecPerKm: number; // ex. 255 = 4:15/km
  swimCssSecPer100m: number; // ex. 105 = 1:45/100m
  weightKg: number;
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
  createdAt: string;
}