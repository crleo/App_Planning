import assert from "node:assert/strict";
import {
  COMPENDIUM_ACTIVITIES,
  COMPENDIUM_CATEGORIES,
  findCompendiumActivity,
  searchCompendiumActivities,
} from "../compendium";
import { computeCompletedYears, computeDej } from "../dej-engine";
import { mapWorkoutsToDejInputs } from "../workout-mapper";
import { estimateSportSteps, resolveDayNutrition } from "../daily-resolver";
import type { NutritionSettingsData, UserSettingsData, WorkoutRecord } from "@/lib/types";

function assertClose(actual: number, expected: number, tol = 0.015, label = "") {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= tol,
    `${label}: attendu ${expected}, obtenu ${actual.toFixed(4)} (écart ${diff.toFixed(4)} > ${tol})`
  );
}

console.log("1. Vérification du référentiel Compendium 2011 (513 activités / 18 catégories)...");
assert.equal(COMPENDIUM_CATEGORIES.length, 18, "Doit contenir exactement 18 catégories");
assert.equal(COMPENDIUM_ACTIVITIES.length, 513, "Doit contenir exactement 513 activités");

const run12 = findCompendiumActivity(
  "Course à pied",
  "Courir à 12 km/h (5 min/km) · 11,5 MET"
);
assert.ok(run12, "Activité 12 km/h introuvable");
assert.equal(run12.met, 11.5);

const searchSwim = searchCompendiumActivities("crawl piscine", "Natation & sports nautiques");
assert.ok(searchSwim.length >= 1, "Recherche plein texte crawl piscine doit retourner au moins 1 résultat");

console.log("2. Vérification DATEDIF (âge révolu)...");
assert.equal(computeCompletedYears("2004-09-28", "2026-12-11"), 22);
assert.equal(computeCompletedYears("2004-09-28", "2026-09-27"), 21);
assert.equal(computeCompletedYears("2004-09-28", "2026-09-28"), 22);

console.log("3. Vérification du vecteur de référence v4 — Section 5 (Mode A Point fixe)...");
const baseScenarioInput = {
  periodMode: "day" as const,
  referenceDate: "2026-12-11",
  posturalProfile: "sédentaire" as const,
  sex: "homme" as const,
  birthDate: "2004-09-28",
  weightKg: 63.0,
  heightCm: 179,
  steps: 10_000,
  runs: [
    {
      label: "Séance Course 1",
      paceMin: 4,
      paceSec: 39,
      avgHr: 152,
      hours: 0,
      minutes: 50,
    },
  ],
  rides: [
    {
      label: "Séance Vélo 1",
      avgWatts: 200,
      hours: 1,
      minutes: 0,
    },
  ],
  strengthSessions: [
    {
      label: "Haut du corps",
      zone: "upper" as const,
      intensity: "Modérée" as const,
      hours: 0,
      minutes: 0,
    },
    {
      label: "Bas du corps",
      zone: "lower" as const,
      intensity: "Intense" as const,
      hours: 0,
      minutes: 45,
    },
  ],
  otherActivities: [],
};

const resModeA = computeDej({
  ...baseScenarioInput,
  tefMode: "fixed_point",
});

assert.equal(resModeA.ageYears, 22);
assertClose(resModeA.mb24hKcal, 1692.30, 0.01, "MB (24h)");
assertClose(resModeA.mbHourlyKcal, 70.51, 0.01, "MB_h");
// v4.2 Zéro double-comptage postural : 169.23 - 70.5125 * 0.10 * (155/60) = 151.01 kcal
assertClose(resModeA.postureKcal, 151.01, 0.02, "E_posture net (hors heures sport)");
assertClose(resModeA.stepsAudit.netDistanceKm, 7.43, 0.01, "Distance pas (km)");
assertClose(resModeA.stepsAudit.kcalPerDay, 234.00, 0.01, "E_pas");

// Course
const runAudit = resModeA.runsAudit[0];
assertClose(runAudit.distanceKm, 10.75, 0.01, "Distance course (km)");
assertClose(runAudit.margariaNetKcal, 677.42, 0.01, "Course Margaria net");
assertClose(runAudit.keytelNetKcal, 631.51, 0.01, "Course Keytel net");
assertClose(runAudit.selectedNetKcal, 654.46, 0.01, "Course Hybride net");
assertClose(resModeA.runDailyKcal, 654.46, 0.01, "E_course,j");

// Cyclisme
const rideAudit = resModeA.ridesAudit[0];
assertClose(rideAudit.workKj, 720.0, 0.01, "Travail mécanique vélo (kJ)");
assertClose(rideAudit.grossKcal, 747.92, 0.01, "Cyclisme Brut");
assertClose(rideAudit.deductedMbKcal, 70.51, 0.01, "Cyclisme MB déduit");
assertClose(rideAudit.netKcal, 677.41, 0.01, "Cyclisme Net");

// Muscu Bas Intense 45 min
const lowerAudit = resModeA.strengthAudit[1];
assertClose(lowerAudit.grossKcal, 283.50, 0.01, "Muscu Brut");
assertClose(lowerAudit.deductedMbKcal, 52.88, 0.01, "Muscu MB déduit");
assertClose(lowerAudit.baseNetKcal, 230.62, 0.01, "Muscu Net base");
assertClose(lowerAudit.epocKcal, 11.53, 0.01, "Muscu EPOC");
assertClose(lowerAudit.netKcal, 242.15, 0.01, "Muscu Net total");

// Sous-total S, Tau pondéré, TEF & DEJ Mode A (v4.2 zéro double-comptage postural)
assertClose(resModeA.subtotalNoTefKcal, 3651.32, 0.03, "Sous-total S (hors TEF)");
assertClose(resModeA.fixedPointAudit.weightedTau * 100, 8.48, 0.01, "Tau pondéré (%)");
assertClose(resModeA.activeTefKcal, 338.10, 0.03, "TEF Mode A");
assertClose(resModeA.dejKcal, 3989.43, 0.03, "DEJ Totale Mode A");
assertClose(Math.round(resModeA.weeklyDejKcal), 27926, 2, "DEJ Cumul 7j");

// Recommandations Nutrition Mode A
assertClose(resModeA.recommendation.carbs.pctOfTarget * 100, 68.6, 0.2, "% Glucides");
assert.equal(Math.round(resModeA.recommendation.carbs.grams), 684, "Grammes Glucides");
assertClose(resModeA.recommendation.fat.pctOfTarget * 100, 20.0, 0.1, "% Lipides");
assert.equal(Math.round(resModeA.recommendation.fat.grams), 89, "Grammes Lipides");
assertClose(resModeA.recommendation.protein.pctOfTarget * 100, 11.4, 0.1, "% Protéines");
assert.equal(Math.round(resModeA.recommendation.protein.grams), 113, "Grammes Protéines");
assert.equal(resModeA.recommendation.carbLoadTier, "very_high");

console.log("4. Vérification du vecteur de référence v4.2 — Section 5 (Mode B Suivi réel 115/480/120/82 g)...");
const resModeB = computeDej({
  ...baseScenarioInput,
  tefMode: "actual_grams",
  actualIntake: {
    proteinG: 115,
    carbsMealG: 480,
    carbsEffortG: 120,
    fatG: 82,
  },
});

assert.equal(resModeB.actualIntakeAudit.energyIntakeKcal, 3598, "EI = 3598 kcal");
assertClose(resModeB.activeTefKcal, 294.25, 0.01, "TEF réel = 294.25");
assertClose(resModeB.dejKcal, 3945.57, 0.03, "DEJ Mode B = 3945.57");
assertClose(resModeB.actualIntakeAudit.energyBalanceKcal, -347.57, 0.03, "Delta = -347.57");

console.log("5. Vérification du mapper automatique de séances PlanSport...");
const mockSettings: UserSettingsData = {
  id: 1,
  ftpWatts: 260,
  lthrBpm: 172,
  maxHrBpm: 192,
  restingHrBpm: 48,
  thresholdPaceSecPerKm: 255,
  swimCssSecPer100m: 105,
  weightKg: 63,
};

const mockWorkouts: WorkoutRecord[] = [
  {
    id: 101,
    title: "Footing EF + lignes droites",
    sport: "run",
    date: "2026-12-11",
    status: "completed",
    source: "fit",
    fileHash: null,
    description: null,
    plannedDurationSec: 3000,
    plannedDistanceM: 10000,
    plannedTss: 55,
    actualDurationSec: 3000,
    actualDistanceM: 10752.69,
    elevationGainM: 40,
    avgHr: 152,
    maxHr: 168,
    avgPower: null,
    normalizedPower: null,
    avgPaceSecPerKm: 279,
    tss: 62,
    intensityFactor: 0.91,
    rpe: 5,
    feelingNotes: null,
    structureJson: null,
    strengthJson: null,
    createdAt: "2026-12-11",
  },
  {
    id: 102,
    title: "Séance Squat & RDL lourd",
    sport: "strength",
    date: "2026-12-11",
    status: "completed",
    source: "manual",
    fileHash: null,
    description: null,
    plannedDurationSec: 2700,
    plannedDistanceM: null,
    plannedTss: 40,
    actualDurationSec: 2700,
    actualDistanceM: null,
    elevationGainM: null,
    avgHr: null,
    maxHr: null,
    avgPower: null,
    normalizedPower: null,
    avgPaceSecPerKm: null,
    tss: 40,
    intensityFactor: null,
    rpe: 8,
    feelingNotes: null,
    structureJson: null,
    strengthJson: [
      {
        id: "s1",
        exerciseName: "Back Squat Barre",
        category: "Quadriceps / Fessiers",
        sets: 4,
        reps: "6",
        loadKg: 90,
        restSec: 120,
        notes: null,
      },
    ],
    createdAt: "2026-12-11",
  },
];

const mapped = mapWorkoutsToDejInputs({
  workouts: mockWorkouts,
  todayStr: "2026-12-11",
  settings: mockSettings,
});
assert.equal(mapped.runs.length, 1);
assert.equal(mapped.strengthSessions.length, 1);
assert.equal(mapped.strengthSessions[0].zone, "lower");
assert.equal(mapped.strengthSessions[0].intensity, "Intense");

console.log("6. Vérification Mode B hybride (Calories directes + TEF pondéré) & Déduction pas sport...");
const resKcalOnly = computeDej({
  ...baseScenarioInput,
  tefMode: "actual_grams",
  actualIntake: {
    proteinG: 0,
    carbsMealG: 0,
    carbsEffortG: 0,
    fatG: 0,
    directKcal: 2500,
  },
});
assert.equal(resKcalOnly.actualIntakeAudit.energyIntakeKcal, 2500);
assertClose(resKcalOnly.actualIntakeAudit.tefKcal, 2500 * 0.08475, 0.01, "TEF calories directes");
assertClose(resKcalOnly.actualIntakeAudit.effectiveTau, 0.08475, 0.0001, "Tau effectif = tau pondéré");

const resHybridKcal = computeDej({
  ...baseScenarioInput,
  tefMode: "actual_grams",
  actualIntake: {
    proteinG: 115,
    carbsMealG: 480,
    carbsEffortG: 120,
    fatG: 82,
    directKcal: 400,
  },
});
assert.equal(resHybridKcal.actualIntakeAudit.energyIntakeKcal, 3998);
assertClose(
  resHybridKcal.actualIntakeAudit.tefKcal,
  294.25 + 400 * 0.08475,
  0.01,
  "TEF hybride macros + kcal directes"
);

const sportSteps = estimateSportSteps({
  runs: baseScenarioInput.runs,
  otherActivities: [],
  heightCm: 179,
});
assert.ok(
  sportSteps.runSteps >= 7750 && sportSteps.runSteps <= 9500,
  `Pas estimés pour 10.75 km / 50 min doivent être réalistes (obtenu ${sportSteps.runSteps})`
);

const mockNutriSettings: NutritionSettingsData = {
  id: 1,
  sex: "homme",
  birthDate: "2004-09-28",
  heightCm: 179,
  posturalProfile: "sédentaire",
  defaultDailySteps: 0,
  autoDeductSportSteps: true,
  defaultTargetDeltaKcal: 0,
  constantsJson: null,
  updatedAt: "2026-12-11",
};

const resolvedZeroDefault = resolveDayNutrition({
  date: "2026-12-11",
  todayStr: "2026-12-11",
  workoutsOnDate: mockWorkouts,
  userSettings: mockSettings,
  nutritionSettings: mockNutriSettings,
  dailyEntry: null,
  wellnessHistory: [],
});
assert.equal(resolvedZeroDefault.rawSteps, 0, "Pas par défaut doit être 0");
assert.equal(resolvedZeroDefault.steps, 0, "Pas nets doit être 0 sans saisie");

const resolvedWatchDeduct = resolveDayNutrition({
  date: "2026-12-11",
  todayStr: "2026-12-11",
  workoutsOnDate: mockWorkouts,
  userSettings: mockSettings,
  nutritionSettings: mockNutriSettings,
  dailyEntry: {
    date: "2026-12-11",
    steps: 18500,
    deductSportSteps: true,
    posturalProfileOverride: null,
    targetDeltaKcalOverride: null,
    tefModeOverride: "auto",
    proteinG: null,
    carbsMealG: null,
    carbsEffortG: null,
    fatG: null,
    directKcal: 850,
    intakeEntriesJson: null,
    extraActivitiesJson: null,
    workoutOverridesJson: null,
    notes: null,
    updatedAt: "2026-12-11",
  },
  wellnessHistory: [],
});
assert.equal(resolvedWatchDeduct.rawSteps, 18500);
assert.equal(resolvedWatchDeduct.steps, 18500 - resolvedWatchDeduct.deductedSportSteps);
assert.ok(resolvedWatchDeduct.deductedSportSteps > 7500);
assert.equal(resolvedWatchDeduct.hasLoggedIntake, true);
assert.equal(resolvedWatchDeduct.effectiveTefMode, "actual_grams");
// La cible calorique reste stable sur la DEJ d'équilibre même avec saisie partielle (850 kcal)
assertClose(
  resolvedWatchDeduct.dej.recommendation.targetCalories,
  resolvedWatchDeduct.dej.fixedPointAudit.dejKcal,
  0.02,
  "Cible calorique stable en cours de journée (ancrée sur DEJ point fixe)"
);

console.log("7. Vérification DEJ v4.2 : D+ trail, pas planifiés non déduits, cadence FIT & bi-quotidien...");
const flatRun = computeDej({
  ...baseScenarioInput,
  runs: [{ label: "Plat 15km", paceMin: 5, paceSec: 0, exactDistanceKm: 15, avgHr: 0, hours: 1, minutes: 15 }],
  rides: [],
  strengthSessions: [],
  tefMode: "fixed_point",
});
const trailRun = computeDej({
  ...baseScenarioInput,
  runs: [{ label: "Trail 15km +1000m", paceMin: 5, paceSec: 0, exactDistanceKm: 15, elevationGainM: 1000, avgHr: 0, hours: 1, minutes: 15 }],
  rides: [],
  strengthSessions: [],
  tefMode: "fixed_point",
});
assertClose(
  trailRun.runDailyKcal - flatRun.runDailyKcal,
  4.5 * 63,
  0.1,
  "Surcoût D+ trail (+1000 m D+ ≈ +4.5 km plat × 63 kg)"
);

// Cadence FIT réelle prioritaire et séances planifiées jamais déduites des pas
const stepsWithPlannedAndCadence = estimateSportSteps({
  runs: [
    { label: "Fait", paceMin: 5, paceSec: 0, avgHr: 150, hours: 1, minutes: 0, avgCadenceSpm: 180, isPlanned: false },
    { label: "Prévu soir", paceMin: 4, paceSec: 30, avgHr: 0, hours: 1, minutes: 0, isPlanned: true },
  ],
  otherActivities: [],
  heightCm: 175,
});
assert.equal(stepsWithPlannedAndCadence.runSteps, 10800, "Cadence FIT 180 spm × 60 min = 10800 pas (séance prévue ignorée)");

// Bi-quotidien : footing matin fusionné (completed + plannedDurationSec) + séance piste soir (planned) -> LES DEUX inclus !
const biDailyWorkouts: WorkoutRecord[] = [
  mockWorkouts[0], // completed avec plannedDurationSec = 3000
  {
    ...mockWorkouts[0],
    id: 103,
    title: "Piste 8x400m soir",
    status: "planned",
    actualDurationSec: null,
    actualDistanceM: null,
    plannedDurationSec: 3600,
    plannedDistanceM: 12000,
  },
];
const mappedBiDaily = mapWorkoutsToDejInputs({
  workouts: biDailyWorkouts,
  todayStr: "2026-12-11",
  settings: mockSettings,
});
assert.equal(mappedBiDaily.runs.length, 2, "Bi-quotidien : séance du matin fusionnée + séance prévue du soir doivent être toutes deux incluses");

console.log("✅ Tous les tests unitaires DEJ v4.2 & Compendium 2011 sont passés avec succès !");
