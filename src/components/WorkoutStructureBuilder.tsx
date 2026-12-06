"use client";

import React from "react";
import {
  Plus,
  Trash2,
  Repeat,
  Timer,
  Gauge,
  Sparkles,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type {
  SportType,
  StepDurationType,
  StepTargetType,
  StepTargetUnit,
  StepType,
  UserSettingsData,
  WorkoutStep,
  ZoneId,
} from "@/lib/types";
import {
  buildStepTargetFromZone,
  computeStepsZoneDistribution,
  formatZoneRangeLabel,
  inferStepZone,
  resolveAthleteZones,
  ZONE_IDS,
  ZONE_STYLES,
  type AthleteZonesConfig,
} from "@/lib/zones";

export interface PhysiologicalThresholds {
  ftpWatts?: number;
  thresholdPaceSecPerKm?: number;
  lthrBpm?: number;
  maxHrBpm?: number;
  restingHrBpm?: number;
  zonesJson?: AthleteZonesConfig | null;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function formatPaceDisplay(secPerKm?: number): string {
  if (!secPerKm || secPerKm <= 0) return "";
  const mins = Math.floor(secPerKm / 60);
  const secs = Math.round(secPerKm % 60);
  return `${mins}:${String(secs).padStart(2, "0")}/km`;
}

export function formatSpeedKmh(secPerKm?: number): string {
  if (!secPerKm || secPerKm <= 0) return "";
  return `${(3600 / secPerKm).toFixed(1)} km/h`;
}

export function formatDurationDisplay(
  durationType: StepDurationType,
  durationValue: number
): string {
  if (durationType === "open" || durationValue <= 0) return "Libre";
  if (durationType === "distance") {
    return durationValue >= 1000 && durationValue % 1000 === 0
      ? `${durationValue / 1000} km`
      : `${durationValue} m`;
  }
  const mins = Math.floor(durationValue / 60);
  const secs = Math.round(durationValue % 60);
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins}min`;
  return `${mins}'${String(secs).padStart(2, "0")}"`;
}

export function formatStepInlineSummary(step: WorkoutStep): string {
  const dur = formatDurationDisplay(step.durationType, step.durationValue);
  const zPrefix = step.targetZone ? `[${step.targetZone}] ` : "";
  let target = "";
  if (step.targetType === "pace" && step.targetMin && step.targetMin > 0) {
    target = step.targetMax && step.targetMax > step.targetMin
      ? ` @ ${formatPaceDisplay(step.targetMin)}–${formatPaceDisplay(step.targetMax)}`
      : ` @ ${formatPaceDisplay(step.targetMin)}`;
  } else if (step.targetType === "power" && step.targetMin && step.targetMin > 0) {
    target = step.targetMax && step.targetMax > step.targetMin
      ? ` @ ${step.targetMin}–${step.targetMax}W`
      : ` @ ${step.targetMin}W`;
  } else if (step.targetType === "hr" && step.targetMin && step.targetMin > 0) {
    target = step.targetMax && step.targetMax > step.targetMin
      ? ` @ ${step.targetMin}–${step.targetMax} bpm`
      : ` @ ${step.targetMin} bpm`;
  }

  if (step.type === "recovery") {
    return `récup ${dur}${target}`;
  }
  const cleanLabel =
    step.label && !["Fraction", "Fraction rapide", "Bloc actif"].includes(step.label)
      ? `${step.label} `
      : "";
  return `${zPrefix}${cleanLabel}${dur}${target}`;
}

export function formatRepeatFormula(repeatStep: WorkoutStep): string {
  const count = Math.max(2, repeatStep.repeatCount ?? 3);
  const children = repeatStep.steps ?? [];
  if (children.length === 0) return `${count} fois (vide)`;
  const inner = children.map(formatStepInlineSummary).join(" / ");
  return `${count} fois (${inner})`;
}

export function summarizeWorkoutStructure(
  rawOrSteps: WorkoutStep[] | string | null | undefined
): string | null {
  if (!rawOrSteps) return null;
  let parsed: unknown = rawOrSteps;
  if (typeof rawOrSteps === "string") {
    try {
      parsed = JSON.parse(rawOrSteps);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;

  const first = parsed[0] as Record<string, unknown>;
  if ("durationMin" in first && !("durationType" in first)) {
    return parsed
      .map((b: Record<string, unknown>) => `${b.repeats}x${b.durationMin}min @ ${b.intensityPct}%`)
      .join(" + ");
  }

  return (parsed as WorkoutStep[])
    .map((step) =>
      step.type === "repeat" ? formatRepeatFormula(step) : formatStepInlineSummary(step)
    )
    .join(" + ");
}

export function estimateWorkoutStepsMetrics(
  steps: WorkoutStep[],
  sport: SportType,
  thresholds?: PhysiologicalThresholds
): {
  durationSec: number;
  distanceM: number;
  estimatedTss: number;
} {
  const ftp = thresholds?.ftpWatts && thresholds.ftpWatts > 0 ? thresholds.ftpWatts : 250;
  const thresholdPace =
    thresholds?.thresholdPaceSecPerKm && thresholds.thresholdPaceSecPerKm > 0
      ? thresholds.thresholdPaceSecPerKm
      : 255;
  const lthr = thresholds?.lthrBpm && thresholds.lthrBpm > 0 ? thresholds.lthrBpm : 172;

  const fallbackPaceSecPerKm =
    sport === "run" ? Math.round(thresholdPace * 1.15) : sport === "swim" ? 1100 : 120;

  let totalSec = 0;
  let totalDistM = 0;
  let totalTss = 0;

  for (const step of steps) {
    if (step.type === "repeat" && step.steps) {
      const mult = Math.max(1, step.repeatCount ?? 1);
      const sub = estimateWorkoutStepsMetrics(step.steps, sport, thresholds);
      totalSec += sub.durationSec * mult;
      totalDistM += sub.distanceM * mult;
      totalTss += sub.estimatedTss * mult;
      continue;
    }

    const paceSec =
      step.targetType === "pace" && step.targetMin && step.targetMin > 0
        ? step.targetMax && step.targetMax > 0
          ? (step.targetMin + step.targetMax) / 2
          : step.targetMin
        : fallbackPaceSecPerKm;

    let stepSec = 0;
    let stepDist = 0;

    if (step.durationType === "time" && step.durationValue > 0) {
      stepSec = step.durationValue;
      if (sport === "run" || sport === "swim") {
        stepDist = (step.durationValue / paceSec) * 1000;
      } else if (sport === "bike") {
        stepDist = (step.durationValue / 3600) * 30000;
      }
    } else if (step.durationType === "distance" && step.durationValue > 0) {
      stepDist = step.durationValue;
      stepSec = (step.durationValue / 1000) * paceSec;
    }

    let intensityFactor =
      step.targetZone
        ? ZONE_STYLES[step.targetZone].defaultIf
        : step.type === "recovery"
        ? 0.52
        : step.type === "warmup" || step.type === "cooldown"
        ? 0.62
        : 0.78;

    if (step.targetType === "pace" && step.targetMin && step.targetMin > 0) {
      const mid =
        step.targetMax && step.targetMax > 0 ? (step.targetMin + step.targetMax) / 2 : step.targetMin;
      intensityFactor = Math.min(1.35, Math.max(0.45, thresholdPace / mid));
    } else if (step.targetType === "power" && step.targetMin && step.targetMin > 0) {
      const mid =
        step.targetMax && step.targetMax > 0 ? (step.targetMin + step.targetMax) / 2 : step.targetMin;
      intensityFactor = Math.min(1.45, Math.max(0.45, mid / ftp));
    } else if (step.targetType === "hr" && step.targetMin && step.targetMin > 0) {
      const mid =
        step.targetMax && step.targetMax > 0 ? (step.targetMin + step.targetMax) / 2 : step.targetMin;
      intensityFactor = Math.min(1.25, Math.max(0.45, mid / lthr));
    }

    const stepTss = (stepSec / 3600) * Math.pow(intensityFactor, 2) * 100;

    totalSec += stepSec;
    totalDistM += stepDist;
    totalTss += stepTss;
  }

  return {
    durationSec: Math.round(totalSec),
    distanceM: Math.round(totalDistM),
    estimatedTss: Math.round(totalTss),
  };
}

interface WorkoutStructureBuilderProps {
  sport: SportType;
  steps: WorkoutStep[];
  onChange: (steps: WorkoutStep[]) => void;
  onSuggestTitle?: (suggestedTitle: string) => void;
  thresholds?: PhysiologicalThresholds;
  settings?: UserSettingsData;
}

export function WorkoutStructureBuilder({
  sport,
  steps,
  onChange,
  onSuggestTitle,
  thresholds,
  settings,
}: WorkoutStructureBuilderProps) {
  const effectiveThresholds: PhysiologicalThresholds = {
    ftpWatts: settings?.ftpWatts ?? thresholds?.ftpWatts ?? 260,
    thresholdPaceSecPerKm:
      settings?.thresholdPaceSecPerKm ?? thresholds?.thresholdPaceSecPerKm ?? 255,
    lthrBpm: settings?.lthrBpm ?? thresholds?.lthrBpm ?? 172,
    maxHrBpm: settings?.maxHrBpm ?? thresholds?.maxHrBpm ?? 192,
    restingHrBpm: settings?.restingHrBpm ?? thresholds?.restingHrBpm ?? 48,
    zonesJson: settings?.zonesJson ?? thresholds?.zonesJson ?? null,
  };

  const zones = resolveAthleteZones(settings ?? effectiveThresholds);

  const defaultBasisForSport = (): "pace" | "power" | "hr" => {
    if (sport === "bike") return "power";
    if (sport === "run") return "pace";
    return "hr";
  };

  const getDefaultTarget = (
    stepType: StepType
  ): {
    targetZone?: ZoneId;
    targetType: StepTargetType;
    targetMin?: number;
    targetMax?: number;
    targetUnit?: StepTargetUnit;
  } => {
    if (stepType === "recovery" || stepType === "warmup" || stepType === "cooldown") {
      return buildStepTargetFromZone({
        zone: "Z1",
        basis: defaultBasisForSport(),
        sport,
        zones,
      });
    }
    return buildStepTargetFromZone({
      zone: "Z2",
      basis: defaultBasisForSport(),
      sport,
      zones,
    });
  };

  const addSimpleStep = (type: StepType) => {
    const targetCfg = getDefaultTarget(type);
    const defaultDurationSec =
      type === "warmup" ? 900 : type === "cooldown" ? 600 : type === "recovery" ? 120 : 600;

    const newStep: WorkoutStep = {
      id: uid("step"),
      type,
      label:
        type === "warmup"
          ? "Échauffement"
          : type === "cooldown"
          ? "Retour au calme"
          : type === "recovery"
          ? "Récupération"
          : "Bloc actif",
      durationType: "time",
      durationValue: defaultDurationSec,
      ...targetCfg,
    };
    onChange([...steps, newStep]);
  };

  const addRepeatBlock = () => {
    const workTarget = getDefaultTarget("active");
    const recTarget = getDefaultTarget("recovery");
    const repeatStep: WorkoutStep = {
      id: uid("rep"),
      type: "repeat",
      label: "Bloc Fractionné",
      repeatCount: 3,
      durationType: "open",
      durationValue: 0,
      targetType: "open",
      steps: [
        {
          id: uid("sub-work"),
          type: "active",
          label: "Fraction",
          durationType: "time",
          durationValue: 600,
          ...workTarget,
        },
        {
          id: uid("sub-rec"),
          type: "recovery",
          label: "Récupération",
          durationType: "time",
          durationValue: 120,
          ...recTarget,
        },
      ],
    };
    onChange([...steps, repeatStep]);
  };

  const applyPreset = (
    preset:
      | "run_ef_z1"
      | "run_3x10_z2"
      | "run_6x1000_z3"
      | "run_10x3030_z3"
      | "bike_ef_z1"
      | "bike_3x10_z3"
  ) => {
    const z1Run = buildStepTargetFromZone({ zone: "Z1", basis: "pace", sport: "run", zones });
    const z2Run = buildStepTargetFromZone({ zone: "Z2", basis: "pace", sport: "run", zones });
    const z3Run = buildStepTargetFromZone({ zone: "Z3", basis: "pace", sport: "run", zones });
    const z1Bike = buildStepTargetFromZone({ zone: "Z1", basis: "power", sport: "bike", zones });
    const z3Bike = buildStepTargetFromZone({ zone: "Z3", basis: "power", sport: "bike", zones });

    if (preset === "run_ef_z1") {
      onSuggestTitle?.(`Endurance Fondamentale 45min (Z1 < LT1)`);
      onChange([
        {
          id: uid("ef"),
          type: "active",
          label: "Endurance Z1 (< LT1)",
          durationType: "time",
          durationValue: 2700,
          ...z1Run,
        },
      ]);
    } else if (preset === "run_3x10_z2") {
      onSuggestTitle?.(`3 × 10min Tempo Z2 (${formatZoneRangeLabel("Z2", "pace", "run", zones)})`);
      onChange([
        {
          id: uid("wu"),
          type: "warmup",
          label: "Échauffement Z1 (< LT1)",
          durationType: "time",
          durationValue: 900,
          ...z1Run,
        },
        {
          id: uid("rep"),
          type: "repeat",
          label: "Bloc Tempo Z2 (LT1–LT2)",
          repeatCount: 3,
          durationType: "open",
          durationValue: 0,
          targetType: "open",
          steps: [
            {
              id: uid("w1"),
              type: "active",
              label: "Tempo / LT2 (Z2)",
              durationType: "time",
              durationValue: 600,
              ...z2Run,
            },
            {
              id: uid("r1"),
              type: "recovery",
              label: "Récup trot Z1",
              durationType: "time",
              durationValue: 120,
              ...z1Run,
            },
          ],
        },
        {
          id: uid("cd"),
          type: "cooldown",
          label: "Retour au calme Z1",
          durationType: "time",
          durationValue: 600,
          ...z1Run,
        },
      ]);
    } else if (preset === "run_6x1000_z3") {
      onSuggestTitle?.(`6 × 1000m Z3 (${formatZoneRangeLabel("Z3", "pace", "run", zones)})`);
      onChange([
        {
          id: uid("wu"),
          type: "warmup",
          label: "Échauffement Z1 (< LT1)",
          durationType: "time",
          durationValue: 1200,
          ...z1Run,
        },
        {
          id: uid("rep"),
          type: "repeat",
          label: "Bloc 1000m Z3 (> LT2)",
          repeatCount: 6,
          durationType: "open",
          durationValue: 0,
          targetType: "open",
          steps: [
            {
              id: uid("w1"),
              type: "active",
              label: "1000m Z3 (> LT2)",
              durationType: "distance",
              durationValue: 1000,
              ...z3Run,
            },
            {
              id: uid("r1"),
              type: "recovery",
              label: "Récupération Z1",
              durationType: "time",
              durationValue: 90,
              ...z1Run,
            },
          ],
        },
        {
          id: uid("cd"),
          type: "cooldown",
          label: "Retour au calme Z1",
          durationType: "time",
          durationValue: 600,
          ...z1Run,
        },
      ]);
    } else if (preset === "run_10x3030_z3") {
      onSuggestTitle?.(`10 × (30s Z3 / 30s Z1)`);
      onChange([
        {
          id: uid("wu"),
          type: "warmup",
          label: "Échauffement Z1 (< LT1)",
          durationType: "time",
          durationValue: 1200,
          ...z1Run,
        },
        {
          id: uid("rep"),
          type: "repeat",
          label: "VO2max 30/30",
          repeatCount: 10,
          durationType: "open",
          durationValue: 0,
          targetType: "open",
          steps: [
            {
              id: uid("w1"),
              type: "active",
              label: "VO2max Z3 (> LT2)",
              durationType: "time",
              durationValue: 30,
              ...z3Run,
            },
            {
              id: uid("r1"),
              type: "recovery",
              label: "Récup Z1",
              durationType: "time",
              durationValue: 30,
              ...z1Run,
            },
          ],
        },
        {
          id: uid("cd"),
          type: "cooldown",
          label: "Retour au calme Z1",
          durationType: "time",
          durationValue: 600,
          ...z1Run,
        },
      ]);
    } else if (preset === "bike_ef_z1") {
      onSuggestTitle?.(`Sortie Endurance Vélo 1h30 (Z1 < LT1)`);
      onChange([
        {
          id: uid("b-ef"),
          type: "active",
          label: "Endurance Z1 (< LT1)",
          durationType: "time",
          durationValue: 5400,
          ...z1Bike,
        },
      ]);
    } else if (preset === "bike_3x10_z3") {
      onSuggestTitle?.(`3 × 10min Seuil+ Vélo Z3 (${formatZoneRangeLabel("Z3", "power", "bike", zones)})`);
      onChange([
        {
          id: uid("wu"),
          type: "warmup",
          label: "Échauffement Z1",
          durationType: "time",
          durationValue: 900,
          ...z1Bike,
        },
        {
          id: uid("rep"),
          type: "repeat",
          label: "Seuil+ Z3 (> LT2)",
          repeatCount: 3,
          durationType: "open",
          durationValue: 0,
          targetType: "open",
          steps: [
            {
              id: uid("w1"),
              type: "active",
              label: "Seuil+ Z3 (> LT2)",
              durationType: "time",
              durationValue: 600,
              ...z3Bike,
            },
            {
              id: uid("r1"),
              type: "recovery",
              label: "Récup souple Z1",
              durationType: "time",
              durationValue: 180,
              ...z1Bike,
            },
          ],
        },
        {
          id: uid("cd"),
          type: "cooldown",
          label: "Retour au calme Z1",
          durationType: "time",
          durationValue: 600,
          ...z1Bike,
        },
      ]);
    }
  };

  const updateStep = (index: number, patch: Partial<WorkoutStep>) => {
    onChange(steps.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    const next = [...steps];
    const [item] = next.splice(index, 1);
    next.splice(targetIdx, 0, item);
    onChange(next);
  };

  const addSubStepToRepeat = (parentIdx: number, type: "active" | "recovery") => {
    const targetCfg = getDefaultTarget(type);
    const newChild: WorkoutStep = {
      id: uid("sub"),
      type,
      label: type === "recovery" ? "Récupération" : "Fraction",
      durationType: "time",
      durationValue: type === "recovery" ? 120 : 300,
      ...targetCfg,
    };

    onChange(
      steps.map((s, i) => {
        if (i !== parentIdx) return s;
        return {
          ...s,
          steps: [...(s.steps ?? []), newChild],
        };
      })
    );
  };

  const updateSubStep = (parentIdx: number, subIdx: number, patch: Partial<WorkoutStep>) => {
    onChange(
      steps.map((s, i) => {
        if (i !== parentIdx || !s.steps) return s;
        return {
          ...s,
          steps: s.steps.map((sub, j) => (j === subIdx ? { ...sub, ...patch } : sub)),
        };
      })
    );
  };

  const removeSubStep = (parentIdx: number, subIdx: number) => {
    onChange(
      steps.map((s, i) => {
        if (i !== parentIdx || !s.steps || s.steps.length <= 1) return s;
        return {
          ...s,
          steps: s.steps.filter((_, j) => j !== subIdx),
        };
      })
    );
  };

  const renderStepFields = (
    step: WorkoutStep,
    onPatch: (patch: Partial<WorkoutStep>) => void,
    isChild = false
  ) => {
    const durMins = Math.floor((step.durationValue || 0) / 60);
    const durSecs = Math.round((step.durationValue || 0) % 60);

    const paceSecTotal = step.targetMin ?? effectiveThresholds.thresholdPaceSecPerKm ?? 255;
    const paceMins = Math.floor(paceSecTotal / 60);
    const paceSecs = Math.round(paceSecTotal % 60);

    const activeBasis: "pace" | "hr" | "power" =
      step.targetType === "power"
        ? "power"
        : step.targetType === "hr"
        ? "hr"
        : step.targetType === "pace"
        ? "pace"
        : defaultBasisForSport();

    const inferredZone = step.targetZone ?? (step.targetType !== "open" ? inferStepZone(step, sport, zones) : undefined);

    return (
      <div className="space-y-2.5">
        {/* Ligne 1 : Rôle + Nom + Durée */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
          {isChild && (
            <div className="sm:col-span-3">
              <select
                value={step.type === "recovery" ? "recovery" : "active"}
                onChange={(e) => {
                  const nextType = e.target.value as StepType;
                  if (nextType === "recovery") {
                    onPatch({
                      type: "recovery",
                      label: "Récupération",
                      ...getDefaultTarget("recovery"),
                    });
                  } else {
                    onPatch({
                      type: "active",
                      label: "Fraction",
                      ...getDefaultTarget("active"),
                    });
                  }
                }}
                className={`w-full rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                  step.type === "recovery"
                    ? "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                    : "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                }`}
              >
                <option value="active">Effort</option>
                <option value="recovery">Récup</option>
              </select>
            </div>
          )}

          <div className={isChild ? "sm:col-span-4" : "sm:col-span-5"}>
            <input
              type="text"
              value={step.label ?? ""}
              onChange={(e) => onPatch({ label: e.target.value })}
              placeholder="Nom de l'étape (ex: Seuil, Récup...)"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div
            className={`${
              isChild ? "sm:col-span-5" : "sm:col-span-7"
            } flex flex-wrap items-center gap-1.5`}
          >
            <Timer className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <select
              value={step.durationType}
              onChange={(e) => {
                const nextDurType = e.target.value as StepDurationType;
                onPatch({
                  durationType: nextDurType,
                  durationValue:
                    nextDurType === "distance" ? 1000 : nextDurType === "time" ? 600 : 0,
                });
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="time">Durée</option>
              <option value="distance">Distance</option>
              <option value="open">Libre (Lap)</option>
            </select>

            {step.durationType === "time" && (
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  max={360}
                  aria-label="Minutes"
                  value={durMins}
                  onChange={(e) => {
                    const m = Math.max(0, Number(e.target.value) || 0);
                    onPatch({ durationValue: m * 60 + durSecs });
                  }}
                  className="w-13 rounded-lg border border-slate-300 bg-white px-1.5 py-1.5 text-center text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <span className="text-[11px] text-slate-500">min</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  aria-label="Secondes"
                  value={durSecs}
                  onChange={(e) => {
                    const s = Math.min(59, Math.max(0, Number(e.target.value) || 0));
                    onPatch({ durationValue: durMins * 60 + s });
                  }}
                  className="w-13 rounded-lg border border-slate-300 bg-white px-1.5 py-1.5 text-center text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <span className="text-[11px] text-slate-500">s</span>
              </div>
            )}

            {step.durationType === "distance" && (
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={10}
                  step={50}
                  value={step.durationValue}
                  onChange={(e) =>
                    onPatch({ durationValue: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-22 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <span className="text-[11px] text-slate-500">mètres</span>
              </div>
            )}
          </div>
        </div>

        {/* Ligne 2 : Sélecteur rapide par 3 ZONES (< LT1 / LT1–LT2 / > LT2) + réglage fin */}
        <div className="space-y-2 rounded-lg bg-slate-100/80 px-2.5 py-2 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 shrink-0 text-[#1e3a5f] dark:text-[#86aad0]" />
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Zone :
            </span>

            {ZONE_IDS.map((z) => {
              const st = ZONE_STYLES[z];
              const isSelected = inferredZone === z && step.targetType !== "open";
              return (
                <button
                  key={z}
                  type="button"
                  title={`${st.name} (${formatZoneRangeLabel(z, activeBasis, sport, zones)})`}
                  onClick={() =>
                    onPatch(
                      buildStepTargetFromZone({
                        zone: z,
                        basis: activeBasis,
                        sport,
                        zones,
                      })
                    )
                  }
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition active:scale-95 ${
                    isSelected
                      ? st.solidClass
                      : `${st.badgeClass} opacity-85 hover:opacity-100`
                  }`}
                >
                  {st.shortLabel}
                </button>
              );
            })}

            {inferredZone && step.targetType !== "open" && (
              <span className="ml-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {formatZoneRangeLabel(inferredZone, activeBasis, sport, zones)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={step.targetType}
              onChange={(e) => {
                const nextTarget = e.target.value as StepTargetType;
                if (nextTarget === "open") {
                  onPatch({
                    targetType: "open",
                    targetZone: undefined,
                    targetMin: undefined,
                    targetMax: undefined,
                  });
                } else {
                  const z = inferredZone ?? "Z2";
                  onPatch(
                    buildStepTargetFromZone({
                      zone: z,
                      basis: nextTarget,
                      sport,
                      zones,
                    })
                  );
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="pace">Allure (min/km)</option>
              <option value="hr">
                {sport === "bike" ? "FC Vélo (bpm)" : "FC Course (bpm)"}
              </option>
              <option value="power">Puissance (Watts)</option>
              <option value="open">Allure libre / Souple</option>
            </select>

            {step.targetType === "pace" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2 py-0.5 dark:border-sky-800 dark:bg-slate-900">
                  <input
                    type="number"
                    min={1}
                    max={15}
                    aria-label="Minutes par km"
                    value={paceMins}
                    onChange={(e) => {
                      const m = Math.max(1, Number(e.target.value) || 0);
                      const nextSec = m * 60 + paceSecs;
                      onPatch({
                        targetMin: nextSec,
                        targetMax: undefined,
                        targetZone: undefined,
                        targetUnit: "sec_per_km",
                      });
                    }}
                    className="w-9 bg-transparent text-center text-xs font-bold text-sky-700 focus:outline-none dark:text-sky-300"
                  />
                  <span className="font-bold text-slate-400">:</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    aria-label="Secondes par km"
                    value={String(paceSecs).padStart(2, "0")}
                    onChange={(e) => {
                      const s = Math.min(59, Math.max(0, Number(e.target.value) || 0));
                      const nextSec = paceMins * 60 + s;
                      onPatch({
                        targetMin: nextSec,
                        targetMax: undefined,
                        targetZone: undefined,
                        targetUnit: "sec_per_km",
                      });
                    }}
                    className="w-9 bg-transparent text-center text-xs font-bold text-sky-700 focus:outline-none dark:text-sky-300"
                  />
                  <span className="text-[11px] font-medium text-slate-500">/km</span>
                </div>

                {step.targetMax && step.targetMax > (step.targetMin ?? 0) && (
                  <span className="text-[11px] font-medium text-slate-500">
                    à {formatPaceDisplay(step.targetMax)}
                  </span>
                )}

                <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  {formatSpeedKmh(step.targetMin)}
                </span>
              </div>
            )}

            {step.targetType === "power" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={1200}
                  value={step.targetMin ?? 220}
                  onChange={(e) =>
                    onPatch({
                      targetMin: Number(e.target.value) || 0,
                      targetZone: undefined,
                      targetUnit: "watts",
                    })
                  }
                  className="w-18 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                {step.targetMax ? (
                  <>
                    <span className="text-slate-400">–</span>
                    <input
                      type="number"
                      min={0}
                      max={1500}
                      value={step.targetMax}
                      onChange={(e) =>
                        onPatch({
                          targetMax: Number(e.target.value) || undefined,
                          targetUnit: "watts",
                        })
                      }
                      className="w-18 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </>
                ) : null}
                <span className="text-[11px] text-slate-500">W</span>
                {effectiveThresholds.ftpWatts && step.targetMin ? (
                  <span className="rounded bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                    {Math.round((step.targetMin / effectiveThresholds.ftpWatts) * 100)}% FTP
                  </span>
                ) : null}
              </div>
            )}

            {step.targetType === "hr" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={50}
                  max={220}
                  value={step.targetMin ?? 150}
                  onChange={(e) =>
                    onPatch({
                      targetMin: Number(e.target.value) || 0,
                      targetZone: undefined,
                      targetUnit: "bpm",
                    })
                  }
                  className="w-18 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                {step.targetMax ? (
                  <>
                    <span className="text-slate-400">–</span>
                    <input
                      type="number"
                      min={50}
                      max={225}
                      value={step.targetMax}
                      onChange={(e) =>
                        onPatch({
                          targetMax: Number(e.target.value) || undefined,
                          targetUnit: "bpm",
                        })
                      }
                      className="w-18 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </>
                ) : null}
                <span className="text-[11px] text-slate-500">bpm</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const liveMetrics = estimateWorkoutStepsMetrics(steps, sport, effectiveThresholds);
  const liveZoneDist = computeStepsZoneDistribution(steps, sport, zones);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-950/50">
      {/* Barre d'ajout */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
          Structure par zones (Export .FIT Coros)
        </span>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => addSimpleStep("warmup")}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            + Échauffement
          </button>
          <button
            type="button"
            onClick={() => addSimpleStep("active")}
            className="rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-500/25 dark:text-sky-300"
          >
            + Bloc simple
          </button>
          <button
            type="button"
            onClick={addRepeatBlock}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#162c49] dark:bg-[#2a4d75] dark:hover:bg-[#345d8c]"
          >
            <Repeat className="h-3.5 w-3.5" />
            + Bloc répétition (N×)
          </button>
          <button
            type="button"
            onClick={() => addSimpleStep("cooldown")}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            + Retour au calme
          </button>
        </div>
      </div>

      {/* Modèles rapides calibrés sur les 3 zones du profil */}
      {(sport === "run" || sport === "bike") && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 pb-2.5 dark:border-slate-800">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Sparkles className="h-3 w-3 text-[#1e3a5f] dark:text-[#86aad0]" />
            Modèles (3 zones) :
          </span>
          {sport === "run" ? (
            <>
              <button
                type="button"
                onClick={() => applyPreset("run_ef_z1")}
                className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                EF 45min Z1 (&lt; LT1)
              </button>
              <button
                type="button"
                onClick={() => applyPreset("run_3x10_z2")}
                className="rounded-full border border-[#4a6f96]/45 bg-[#4a6f96]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#234160] hover:bg-[#4a6f96]/20 dark:border-[#557fa8]/45 dark:bg-[#557fa8]/20 dark:text-[#b7cfe6]"
              >
                3 × 10min Z2 (LT1–LT2)
              </button>
              <button
                type="button"
                onClick={() => applyPreset("run_6x1000_z3")}
                className="rounded-full border border-[#1b365d]/45 bg-[#1b365d]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#142947] hover:bg-[#1b365d]/20 dark:border-[#6290bf]/45 dark:bg-[#2d5b8f]/30 dark:text-[#d5e5f5]"
              >
                6 × 1000m Z3 (&gt; LT2)
              </button>
              <button
                type="button"
                onClick={() => applyPreset("run_10x3030_z3")}
                className="rounded-full border border-[#1b365d]/45 bg-[#1b365d]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#142947] hover:bg-[#1b365d]/20 dark:border-[#6290bf]/45 dark:bg-[#2d5b8f]/30 dark:text-[#d5e5f5]"
              >
                10 × 30s/30s Z3
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => applyPreset("bike_ef_z1")}
                className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Endurance 1h30 Z1 (&lt; LT1)
              </button>
              <button
                type="button"
                onClick={() => applyPreset("bike_3x10_z3")}
                className="rounded-full border border-[#1b365d]/45 bg-[#1b365d]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#142947] hover:bg-[#1b365d]/20 dark:border-[#6290bf]/45 dark:bg-[#2d5b8f]/30 dark:text-[#d5e5f5]"
              >
                3 × 10min Seuil+ Z3 (&gt; LT2)
              </button>
            </>
          )}
        </div>
      )}

      {/* Liste des blocs avec code couleur par zone */}
      {steps.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500 dark:border-slate-700">
          Aucun bloc ajouté. Cliquez sur{" "}
          <strong className="text-[#1e3a5f] dark:text-[#a8c3df]">+ Bloc répétition (N×)</strong> ou
          choisissez un modèle calibré sur vos 3 zones ci-dessus.
        </div>
      ) : (
        <div className="space-y-3">
          {steps.map((step, idx) => {
            const stepZone = step.type !== "repeat" ? inferStepZone(step, sport, zones) : null;
            const zoneStyle = stepZone ? ZONE_STYLES[stepZone] : null;

            return (
              <div
                key={step.id}
                className={`rounded-xl border p-3 shadow-xs ${
                  step.type === "repeat"
                    ? "border-[#1e3a5f]/35 bg-[#1e3a5f]/[0.03] dark:border-[#6290bf]/40 dark:bg-[#2a4d75]/12"
                    : `border-l-4 ${zoneStyle?.borderLeftClass ?? "border-l-[#1e3a5f]"} border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900`
                }`}
              >
                {step.type === "repeat" ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a5f] px-2 py-1 text-xs font-bold text-white dark:bg-[#2a4d75]">
                          <Repeat className="h-3.5 w-3.5" />
                          Répéter
                        </span>

                        <div className="flex items-center rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() =>
                              updateStep(idx, {
                                repeatCount: Math.max(2, (step.repeatCount ?? 3) - 1),
                              })
                            }
                            className="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={2}
                            max={50}
                            value={step.repeatCount ?? 3}
                            onChange={(e) =>
                              updateStep(idx, {
                                repeatCount: Math.max(2, Number(e.target.value) || 2),
                              })
                            }
                            className="w-11 bg-transparent text-center font-mono text-xs font-extrabold text-[#1e3a5f] focus:outline-none dark:text-[#a8c3df]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateStep(idx, {
                                repeatCount: Math.min(50, (step.repeatCount ?? 3) + 1),
                              })
                            }
                            className="px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            +
                          </button>
                        </div>

                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          fois
                        </span>

                        <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#1e3a5f] ring-1 ring-slate-200 dark:bg-slate-900 dark:text-[#a8c3df] dark:ring-slate-700">
                          {formatRepeatFormula(step)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveStep(idx, -1)}
                          disabled={idx === 0}
                          title="Monter"
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveStep(idx, 1)}
                          disabled={idx === steps.length - 1}
                          title="Descendre"
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChange(steps.filter((_, i) => i !== idx))}
                          title="Supprimer le bloc de répétition"
                          className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="ml-3 space-y-2.5 border-l-2 border-[#1e3a5f]/40 pl-3 sm:ml-5 sm:pl-4 dark:border-[#6290bf]/50">
                      {(step.steps ?? []).map((sub, subIdx) => {
                        const subZone = inferStepZone(sub, sport, zones);
                        const subStyle = ZONE_STYLES[subZone];
                        return (
                          <div
                            key={sub.id}
                            className={`relative rounded-xl border border-l-4 ${subStyle.borderLeftClass} border-slate-200 bg-white p-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900`}
                          >
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${subStyle.badgeClass}`}
                                >
                                  {subStyle.shortLabel}
                                </span>
                                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                  Étape {subIdx + 1} • {formatStepInlineSummary(sub)}
                                </span>
                              </div>

                              {(step.steps?.length ?? 0) > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeSubStep(idx, subIdx)}
                                  className="text-[11px] text-rose-500 hover:underline dark:text-rose-400"
                                >
                                  Retirer
                                </button>
                              )}
                            </div>

                            {renderStepFields(
                              sub,
                              (patch) => updateSubStep(idx, subIdx, patch),
                              true
                            )}
                          </div>
                        );
                      })}

                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => addSubStepToRepeat(idx, "active")}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300"
                        >
                          <Plus className="h-3 w-3" /> Ajouter un effort
                        </button>
                        <button
                          type="button"
                          onClick={() => addSubStepToRepeat(idx, "recovery")}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-300"
                        >
                          <Plus className="h-3 w-3" /> Ajouter une récup
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {zoneStyle && (
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${zoneStyle.badgeClass}`}
                          >
                            {zoneStyle.shortLabel}
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {formatStepInlineSummary(step)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveStep(idx, -1)}
                          disabled={idx === 0}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveStep(idx, 1)}
                          disabled={idx === steps.length - 1}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChange(steps.filter((_, i) => i !== idx))}
                          className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {renderStepFields(step, (patch) => updateStep(idx, patch), false)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Récapitulatif dynamique durée / distance / TSS + barre répartition par zones */}
      {steps.length > 0 && (
        <div className="space-y-2 rounded-xl bg-sky-500/10 px-3 py-2.5 text-xs text-sky-900 dark:text-sky-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Durée :{" "}
              <strong>
                {Math.floor(liveMetrics.durationSec / 3600) > 0
                  ? `${Math.floor(liveMetrics.durationSec / 3600)}h${String(
                      Math.round((liveMetrics.durationSec % 3600) / 60)
                    ).padStart(2, "0")}`
                  : `${Math.round(liveMetrics.durationSec / 60)} min`}
              </strong>
            </span>
            {liveMetrics.distanceM > 0 && (
              <span>
                Distance : <strong>{(liveMetrics.distanceM / 1000).toFixed(2)} km</strong>
              </span>
            )}
            <span>
              Charge estimée : <strong>{liveMetrics.estimatedTss} TSS</strong>
            </span>
          </div>

          {liveZoneDist.totalSeconds > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                {liveZoneDist.zones.map(
                  (z) =>
                    z.percent > 0 && (
                      <div
                        key={z.zone}
                        style={{ width: `${z.percent}%`, backgroundColor: z.color }}
                        title={`${z.label} : ${Math.round(z.minutes)} min (${z.percent}%)`}
                      />
                    )
                )}
              </div>
              <div className="flex flex-wrap gap-2 text-[10px]">
                {liveZoneDist.zones
                  .filter((z) => z.seconds > 0)
                  .map((z) => (
                    <span
                      key={z.zone}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: z.color }}
                      />
                      {z.shortLabel} : {Math.round(z.minutes)} min ({z.percent}%)
                    </span>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
