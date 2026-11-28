import { Encoder, Profile } from "@garmin/fitsdk";
import type { SportType, UserSettingsData, WorkoutStep } from "@/lib/types";

type FitFieldValue = string | number | Date | boolean | number[] | undefined;
type FitEncoderMesg = Parameters<Encoder["onMesg"]>[1];

function writeFitMessage(
  encoder: Encoder,
  mesgNum: number,
  payload: Record<string, FitFieldValue>
): void {
  encoder.onMesg(mesgNum, payload as unknown as FitEncoderMesg);
}

function mapSportToFit(sport: SportType): string {
  switch (sport) {
    case "run":
      return "running";
    case "bike":
      return "cycling";
    case "swim":
      return "swimming";
    case "strength":
      return "training";
    case "mobility":
      return "fitnessEquipment";
    default:
      return "generic";
  }
}

function mapIntensityToFit(type: WorkoutStep["type"]): string {
  switch (type) {
    case "warmup":
      return "warmup";
    case "cooldown":
      return "cooldown";
    case "recovery":
      return "rest";
    case "active":
    default:
      return "active";
  }
}

interface FlatFitStep {
  wktStepName: string;
  durationType: string;
  durationValue: number;
  targetType: string;
  targetValue: number;
  customTargetValueLow: number;
  customTargetValueHigh: number;
  intensity: string;
}

/**
 * Convertit les cibles métier en valeurs FIT standard :
 * - Puissance FIT = Watts + 1000
 * - Fréquence cardiaque FIT = bpm + 100
 * - Allure FIT = vitesse en mm/s (1000 / secPerKm * 1000)
 */
function buildTargetFields(
  step: WorkoutStep,
  settings: UserSettingsData
): {
  targetType: string;
  targetValue: number;
  customTargetValueLow: number;
  customTargetValueHigh: number;
} {
  if (step.targetType === "power" && step.targetMin !== undefined) {
    const rawMin =
      step.targetUnit === "percent_ftp"
        ? Math.round((step.targetMin / 100) * settings.ftpWatts)
        : Math.round(step.targetMin);
    const rawMax =
      step.targetMax !== undefined
        ? step.targetUnit === "percent_ftp"
          ? Math.round((step.targetMax / 100) * settings.ftpWatts)
          : Math.round(step.targetMax)
        : rawMin + 15;

    return {
      targetType: "power",
      targetValue: 0,
      customTargetValueLow: Math.max(0, rawMin) + 1000,
      customTargetValueHigh: Math.max(0, rawMax) + 1000,
    };
  }

  if (step.targetType === "hr" && step.targetMin !== undefined) {
    const rawMin = Math.round(step.targetMin);
    const rawMax = step.targetMax !== undefined ? Math.round(step.targetMax) : rawMin + 5;
    return {
      targetType: "heartRate",
      targetValue: 0,
      customTargetValueLow: Math.max(30, rawMin) + 100,
      customTargetValueHigh: Math.max(30, rawMax) + 100,
    };
  }

  if (step.targetType === "pace" && step.targetMin !== undefined && step.targetMin > 0) {
    const fastSecPerKm = step.targetMin;
    const slowSecPerKm = step.targetMax && step.targetMax > 0 ? step.targetMax : fastSecPerKm + 10;

    const highSpeedMmPerSec = Math.round((1000 / fastSecPerKm) * 1000);
    const lowSpeedMmPerSec = Math.round((1000 / slowSecPerKm) * 1000);

    return {
      targetType: "speed",
      targetValue: 0,
      customTargetValueLow: Math.min(lowSpeedMmPerSec, highSpeedMmPerSec),
      customTargetValueHigh: Math.max(lowSpeedMmPerSec, highSpeedMmPerSec),
    };
  }

  return {
    targetType: "open",
    targetValue: 0,
    customTargetValueLow: 0,
    customTargetValueHigh: 0,
  };
}

function flattenStepsForFit(steps: WorkoutStep[], settings: UserSettingsData): FlatFitStep[] {
  const flat: FlatFitStep[] = [];

  for (const step of steps) {
    if (step.type === "repeat" && step.steps && step.steps.length > 0) {
      const startIndex = flat.length;
      for (const child of step.steps) {
        const subFlattened = flattenStepsForFit([child], settings);
        flat.push(...subFlattened);
      }
      const repeatCount = Math.max(2, step.repeatCount ?? 2);
      flat.push({
        wktStepName: step.label || `Répéter ${repeatCount}x`,
        durationType: "repeatUntilStepsCmplt",
        durationValue: startIndex,
        targetType: "open",
        targetValue: repeatCount,
        customTargetValueLow: 0,
        customTargetValueHigh: 0,
        intensity: "active",
      });
      continue;
    }

    let durationType = "open";
    let durationValue = 0;

    if (step.durationType === "time" && step.durationValue > 0) {
      durationType = "time";
      durationValue = Math.round(step.durationValue * 1000);
    } else if (step.durationType === "distance" && step.durationValue > 0) {
      durationType = "distance";
      durationValue = Math.round(step.durationValue * 100);
    }

    const targets = buildTargetFields(step, settings);

    flat.push({
      wktStepName: (step.label || step.type).slice(0, 24),
      durationType,
      durationValue,
      targetType: targets.targetType,
      targetValue: targets.targetValue,
      customTargetValueLow: targets.customTargetValueLow,
      customTargetValueHigh: targets.customTargetValueHigh,
      intensity: mapIntensityToFit(step.type),
    });
  }

  return flat;
}

export function encodeWorkoutToFit(params: {
  title: string;
  sport: SportType;
  steps: WorkoutStep[];
  settings: UserSettingsData;
}): Uint8Array {
  const { title, sport, steps, settings } = params;
  const encoder = new Encoder();

  const effectiveSteps: WorkoutStep[] =
    steps.length > 0
      ? steps
      : [
          {
            id: "default-1",
            type: "active",
            label: title.slice(0, 24),
            durationType: "open",
            durationValue: 0,
            targetType: "open",
          },
        ];

  const flatSteps = flattenStepsForFit(effectiveSteps, settings);

  // 1. Message FILE_ID obligatoire (type = workout)
  writeFitMessage(encoder, Profile.MesgNum.FILE_ID, {
    type: "workout",
    manufacturer: "development",
    product: 1,
    serialNumber: 202601,
    timeCreated: new Date(),
  });

  // 2. Message WORKOUT
  writeFitMessage(encoder, Profile.MesgNum.WORKOUT, {
    wktName: title.slice(0, 32),
    sport: mapSportToFit(sport),
    numValidSteps: flatSteps.length,
  });

  // 3. Messages WORKOUT_STEP
  flatSteps.forEach((step, index) => {
    writeFitMessage(encoder, Profile.MesgNum.WORKOUT_STEP, {
      messageIndex: index,
      wktStepName: step.wktStepName,
      durationType: step.durationType,
      durationValue: step.durationValue,
      targetType: step.targetType,
      targetValue: step.targetValue,
      customTargetValueLow: step.customTargetValueLow,
      customTargetValueHigh: step.customTargetValueHigh,
      intensity: step.intensity,
    });
  });

  return encoder.close();
}