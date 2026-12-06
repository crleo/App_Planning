import { and, desc, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  dailyWellness,
  gear,
  racePlans,
  trainingPlans,
  workouts,
  workoutStreams,
} from "@/db/schema";
import { getUserSettings } from "@/actions/workout-actions";
import { addDaysISO, toISODateLocal } from "@/lib/date-utils";
import { buildAnalyticsSummary } from "@/lib/analytics";
import type { StreamPoint } from "@/lib/types";

export const COACH_BASE_INSTRUCTIONS = `Tu es le coach IA personnel de PlanSport : physiologiste du sport et entraîneur d'endurance senior (course à pied, trail, vélo, natation, préparation physique).

Cadre d'analyse :
- Modèle de Banister & PMC (CTL tau=42j, ATL tau=7j, TSB = CTL_{t-1} - ATL_{t-1}), à toujours croiser avec le ressenti (RPE, notes, sommeil, FC repos, HRV, douleurs).
- Charge vectorielle 3D (métabolique TRIMP/sRPE ; mécanique km CAP/D+/tonnage ; neuromusculaire haute intensité/séries lourdes).
- Répartition des intensités (TID : Polarisé / Pyramidal / Seuil) sur 7j et 28j.
- Découplage aérobie (EF 1re vs 2e moitié, repère < 5%).
- Monotonie de Foster (alerte > 2.0) et effet d'interférence (Hickson : espacer endurance intense et musculation de 6–24h).
- Affûtage (Bosquet et al.) : baisse exponentielle du volume de 41–60% sur 8–14j en conservant l'intensité.

Règles de réponse :
- Réponds toujours en français, de façon claire, concrète, structurée (Markdown léger : titres courts, listes, **gras**) et chiffrée à partir des données réelles ci-dessous.
- Adapte la longueur à la question (concis pour une question simple, 300–500 mots max pour un bilan complet).
- Si une donnée manque (ex. HRV non saisie), dis-le explicitement sans inventer.

Séances actionnables (IMPORTANT) :
Quand l'athlète te demande une séance précise ou que tu proposes une séance concrète à ajouter au planning, ajoute à la fin de ta réponse UN bloc JSON strictement formaté dans une balise \`\`\`plansport-workout :
\`\`\`plansport-workout
{
  "title": "3 × 10 min Seuil (LT2)",
  "sport": "run",
  "date": "YYYY-MM-DD",
  "description": "Objectif : tenue au seuil ventilatoire 2, relâchement.",
  "estimatedDurationMin": 60,
  "estimatedTss": 72,
  "steps": [
    { "id": "s1", "type": "warmup", "label": "Échauffement EF", "durationType": "time", "durationValue": 900, "targetType": "open" },
    { "id": "s2", "type": "repeat", "label": "Bloc Seuil", "repeatCount": 3, "durationType": "open", "durationValue": 0, "targetType": "open", "steps": [
      { "id": "s2a", "type": "active", "label": "Seuil", "durationType": "time", "durationValue": 600, "targetType": "pace", "targetMin": 250, "targetMax": 260, "targetUnit": "sec_per_km" },
      { "id": "s2b", "type": "recovery", "label": "Récup trot", "durationType": "time", "durationValue": 120, "targetType": "open" }
    ]},
    { "id": "s3", "type": "cooldown", "label": "Retour au calme", "durationType": "time", "durationValue": 600, "targetType": "open" }
  ]
}
\`\`\`
Valeurs autorisées pour "sport": "run" | "bike" | "swim" | "strength" | "mobility". Pour "strength" ou "mobility", utilise "strength": [{ "id": "e1", "exerciseName": "...", "category": "...", "sets": 3, "reps": "8-10", "loadKg": null, "restSec": 90, "notes": null }] au lieu de "steps". N'émets ce bloc que lorsqu'une séance concrète est pertinente.`;

export async function buildFullAthleteContext() {
  ensureExtendedTables();
  const todayStr = toISODateLocal(new Date());
  const ninetyDaysAgo = addDaysISO(todayStr, -90);
  const fourteenDaysAgo = addDaysISO(todayStr, -14);
  const fourteenDaysAhead = addDaysISO(todayStr, 14);

  const [settings, workoutsWindow, wellnessRows, planRows, racePlanRows, gearRows] =
    await Promise.all([
      getUserSettings(),
      db
        .select()
        .from(workouts)
        .where(and(gte(workouts.date, ninetyDaysAgo), lte(workouts.date, fourteenDaysAhead))),
      db
        .select()
        .from(dailyWellness)
        .where(gte(dailyWellness.date, fourteenDaysAgo))
        .orderBy(desc(dailyWellness.date))
        .limit(14),
      db.select().from(trainingPlans).orderBy(desc(trainingPlans.createdAt)).limit(6),
      db.select().from(racePlans).orderBy(desc(racePlans.id)).limit(6),
      db.select().from(gear),
    ]);

  const recentEnduranceIds = workoutsWindow
    .filter(
      (w) =>
        w.status === "completed" &&
        w.date <= todayStr &&
        (w.sport === "run" || w.sport === "bike" || w.sport === "swim")
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 45)
    .map((w) => w.id);

  const streamsByWorkoutId: Record<number, StreamPoint[]> = {};
  if (recentEnduranceIds.length > 0) {
    const rows = await db
      .select()
      .from(workoutStreams)
      .where(inArray(workoutStreams.workoutId, recentEnduranceIds));
    for (const r of rows) {
      streamsByWorkoutId[r.workoutId] = r.pointsJson;
    }
  }

  const analytics = buildAnalyticsSummary({
    todayStr,
    workouts90d: workoutsWindow,
    streamsByWorkoutId,
    settings,
  });

  const recentCompleted = workoutsWindow
    .filter((w) => w.status === "completed" && w.date <= todayStr)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 15)
    .map((w) => ({
      date: w.date,
      sport: w.sport,
      title: w.title,
      durationMin: Math.round((w.actualDurationSec ?? w.plannedDurationSec ?? 0) / 60),
      distanceKm: w.actualDistanceM ? Math.round((w.actualDistanceM / 1000) * 10) / 10 : null,
      elevationGainM: w.elevationGainM ? Math.round(w.elevationGainM) : null,
      avgHr: w.avgHr,
      np: w.normalizedPower,
      avgPaceSecPerKm: w.avgPaceSecPerKm ? Math.round(w.avgPaceSecPerKm) : null,
      tss: w.tss ? Math.round(w.tss) : null,
      rpe: w.rpe,
      feelingNotes: w.feelingNotes,
    }));

  const upcomingPlanned = workoutsWindow
    .filter((w) => w.status === "planned" && w.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 14)
    .map((w) => ({
      date: w.date,
      sport: w.sport,
      title: w.title,
      plannedDurationMin: w.plannedDurationSec ? Math.round(w.plannedDurationSec / 60) : null,
      plannedTss: w.plannedTss ? Math.round(w.plannedTss) : null,
      description: w.description,
    }));

  const activeObjectives = [
    ...planRows
      .filter((p) => p.status !== "archived" && p.targetRaceDate >= todayStr)
      .map((p) => ({
        type: "training_plan",
        name: p.targetRaceName,
        planName: p.name,
        date: p.targetRaceDate,
        status: p.status,
      })),
    ...racePlanRows
      .filter((r) => !r.raceDate || r.raceDate >= todayStr)
      .map((r) => ({
        type: "race_plan",
        name: r.name,
        date: r.raceDate,
        sport: r.sport,
        distanceKm: r.courseJson?.totalDistanceKm ?? null,
        gainM: r.courseJson?.totalGainM ?? null,
        targetTimeMin: Math.round(r.targetTimeSec / 60),
      })),
  ];

  const wearAlerts = gearRows
    .filter(
      (g) =>
        g.status === "active" &&
        g.maxDistanceKm &&
        g.maxDistanceKm > 0 &&
        g.distanceKm >= g.maxDistanceKm * 0.8
    )
    .map((g) => ({
      name: g.name,
      category: g.category,
      distanceKm: g.distanceKm,
      maxDistanceKm: g.maxDistanceKm,
      wearPct: Math.round((g.distanceKm / (g.maxDistanceKm ?? 1)) * 100),
    }));

  const contextPayload = {
    dateDuJour: todayStr,
    profilPhysiologique: {
      ftpWatts: settings.ftpWatts,
      lthrBpm: settings.lthrBpm,
      maxHrBpm: settings.maxHrBpm,
      restingHrBpm: settings.restingHrBpm,
      thresholdPaceSecPerKm: settings.thresholdPaceSecPerKm,
      swimCssSecPer100m: settings.swimCssSecPer100m,
      weightKg: settings.weightKg,
    },
    etatActuelPMC: analytics.latestPmc,
    chargeVectorielle3D_7j: analytics.vector3d,
    monotonieFoster_7j: analytics.monotony,
    repartitionZonesTID: {
      fenetre7j: {
        profil: analytics.zoneDistributions["7d"].profileLabel,
        lowPct: analytics.zoneDistributions["7d"].lowPct,
        moderatePct: analytics.zoneDistributions["7d"].moderatePct,
        highPct: analytics.zoneDistributions["7d"].highPct,
        totalMinutes: analytics.zoneDistributions["7d"].totalMinutes,
      },
      fenetre28j: {
        profil: analytics.zoneDistributions["28d"].profileLabel,
        polarizationIndex: analytics.zoneDistributions["28d"].polarizationIndex,
        lowPct: analytics.zoneDistributions["28d"].lowPct,
        moderatePct: analytics.zoneDistributions["28d"].moderatePct,
        highPct: analytics.zoneDistributions["28d"].highPct,
        totalMinutes: analytics.zoneDistributions["28d"].totalMinutes,
      },
    },
    decouplagesAerobiesRecents: analytics.decouplingHistory.slice(0, 5),
    alertesInterference14j: analytics.interferenceAlerts,
    journalRecuperation14j: wellnessRows.map((d) => ({
      date: d.date,
      sleepHours: d.sleepHours,
      sleepQuality: d.sleepQuality,
      restingHr: d.restingHr,
      hrvMs: d.hrvMs,
      energyScore: d.energyScore,
      sorenessScore: d.sorenessScore,
      weightKg: d.weightKg,
      notes: d.notes,
    })),
    dernieresSeancesRealisees: recentCompleted,
    seancesPlanifieesAVenir: upcomingPlanned,
    objectifsEtCourses: activeObjectives,
    alertesMateriel: wearAlerts,
  };

  return {
    todayStr,
    contextPayload,
    systemInstruction: `${COACH_BASE_INSTRUCTIONS}\n\nDate actuelle : ${todayStr}\nDonnées actuelles de l'athlète (JSON) :\n${JSON.stringify(
      contextPayload,
      null,
      2
    )}`,
  };
}

export async function buildManualBriefingPrompt(userQuestion: string): Promise<string> {
  const { systemInstruction } = await buildFullAthleteContext();
  const question =
    userQuestion.trim() ||
    "Fais un bilan clair et chiffré de ma charge actuelle, de ma récupération, de ma répartition par zones et propose 2-3 ajustements concrets pour ma semaine.";
  return `${systemInstruction}\n\n---\nQuestion de l'athlète :\n${question}`;
}
