import { db } from "./index";
import { userSettings, exercises } from "./schema";

async function seed() {
  console.log("Initialisation de la base VeloxLog (profil & exercices uniquement)...");

  // 1. Paramètres physiologiques par défaut (id = 1)
  await db
    .insert(userSettings)
    .values({
      id: 1,
      ftpWatts: 260,
      lthrBpm: 172,
      maxHrBpm: 192,
      restingHrBpm: 48,
      thresholdPaceSecPerKm: 255, // 4:15 /km
      swimCssSecPer100m: 105, // 1:45 /100m
      weightKg: 70,
    })
    .onConflictDoNothing();

  // 2. Bibliothèque d'exercices de référence (Musculation & Mobilité)
  const defaultExercises: Array<{
    name: string;
    discipline: "strength" | "mobility";
    muscleGroup: string;
    defaultSets: number;
    defaultReps: string;
    notes: string | null;
  }> = [
    {
      name: "Back Squat Barre",
      discipline: "strength",
      muscleGroup: "Quadriceps / Fessiers",
      defaultSets: 4,
      defaultReps: "6-8",
      notes: "Tempo contrôlé en descente, poussée explosive",
    },
    {
      name: "Soulevé de Terre Roumain (RDL)",
      discipline: "strength",
      muscleGroup: "Ischio-jambiers / Chaîne postérieure",
      defaultSets: 3,
      defaultReps: "8-10",
      notes: "Dos neutre, étirement contrôlé des ischios",
    },
    {
      name: "Fentes Bulgares Haltères",
      discipline: "strength",
      muscleGroup: "Unilatéral Membres Inférieurs",
      defaultSets: 3,
      defaultReps: "8 / jambe",
      notes: "Stabilité genou et bassin",
    },
    {
      name: "Mollets Debout (Élévations)",
      discipline: "strength",
      muscleGroup: "Triceps sural / Tendon d'Achille",
      defaultSets: 4,
      defaultReps: "12-15",
      notes: "Pause 2s en bas pour la rigidité tendineuse",
    },
    {
      name: "Gainage Planche Frontale & Latérale",
      discipline: "strength",
      muscleGroup: "Sangle abdominale / Core",
      defaultSets: 3,
      defaultReps: "45s / côté",
      notes: "Rétroversion du bassin",
    },
    {
      name: "Tirage Horizontal / Rowing",
      discipline: "strength",
      muscleGroup: "Dos / Postural",
      defaultSets: 3,
      defaultReps: "10-12",
      notes: "Fixation des omoplates",
    },
    {
      name: "Développé Couché Haltères",
      discipline: "strength",
      muscleGroup: "Pectoraux / Épaules",
      defaultSets: 3,
      defaultReps: "8-10",
      notes: null,
    },
    {
      name: "90/90 Hip Switch",
      discipline: "mobility",
      muscleGroup: "Hanches (Rotation interne/externe)",
      defaultSets: 3,
      defaultReps: "10 transitions",
      notes: "Buste droit, mouvement lent sans à-coup",
    },
    {
      name: "World's Greatest Stretch",
      discipline: "mobility",
      muscleGroup: "Chaîne complète / Thoracique / Fléchisseurs",
      defaultSets: 2,
      defaultReps: "6 / côté",
      notes: "Ouverture thoracique complète",
    },
    {
      name: "Dorsiflexion Cheville au Mur",
      discipline: "mobility",
      muscleGroup: "Chevilles",
      defaultSets: 3,
      defaultReps: "12 / côté",
      notes: "Talon ancré au sol",
    },
    {
      name: "Cat-Cow & Extension Thoracique",
      discipline: "mobility",
      muscleGroup: "Rachis dorsal / Lombaires",
      defaultSets: 2,
      defaultReps: "10 cycles",
      notes: "Respiration profonde synchronisée",
    },
  ];

  for (const ex of defaultExercises) {
    await db
      .insert(exercises)
      .values({
        name: ex.name,
        discipline: ex.discipline,
        muscleGroup: ex.muscleGroup,
        defaultSets: ex.defaultSets,
        defaultReps: ex.defaultReps,
        notes: ex.notes ?? null,
      })
      .onConflictDoNothing();
  }

  console.log("Seed terminé avec succès. Table 'workouts' vierge (0 séance).");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Erreur lors du seed :", err);
    process.exit(1);
  });