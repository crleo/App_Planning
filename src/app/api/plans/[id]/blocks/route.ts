import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { planBlocks, planWorkouts, trainingPlans, workouts } from "@/db/schema";
import { getUserSettings } from "@/actions/workout-actions";
import { requireApiUser } from "@/lib/auth";
import { addDaysISO, getMondayISO } from "@/lib/physiology/plannerEngine";
import {
  buildStepTargetFromZone,
  resolveAthleteZones,
  type AthleteZonesConfig,
} from "@/lib/zones";
import { estimateWorkoutStepsMetrics } from "@/components/WorkoutStructureBuilder";
import type { SportType, WorkoutStep } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type BlockFocus =
  | "base"
  | "race_10k"
  | "race_half_marathon"
  | "bike_threshold"
  | "taper"
  | "custom";

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

interface GeneratedSessionDraft {
  dayOffset: number; // 0 = lun, 1 = mar, 3 = jeu, 5 = sam, 6 = dim
  sport: SportType;
  title: string;
  description: string;
  steps: WorkoutStep[];
}

function buildBlockSessionsForWeek(
  focus: BlockFocus,
  weekIdx: number,
  weeksCount: number,
  zones: AthleteZonesConfig
): GeneratedSessionDraft[] {
  const isDeload = weeksCount >= 4 && weekIdx === weeksCount - 1;
  const volFactor = isDeload ? 0.72 : 1 + weekIdx * 0.08;

  const z1Run = buildStepTargetFromZone({ zone: "Z1", basis: "pace", sport: "run", zones });
  const z2Run = buildStepTargetFromZone({ zone: "Z2", basis: "pace", sport: "run", zones });
  const z3Run = buildStepTargetFromZone({ zone: "Z3", basis: "pace", sport: "run", zones });

  const z1Bike = buildStepTargetFromZone({ zone: "Z1", basis: "power", sport: "bike", zones });
  const z2Bike = buildStepTargetFromZone({ zone: "Z2", basis: "power", sport: "bike", zones });
  const z3Bike = buildStepTargetFromZone({ zone: "Z3", basis: "power", sport: "bike", zones });

  if (focus === "race_10k") {
    const reps10k = isDeload ? 4 : Math.min(8, 5 + weekIdx);
    const thresholdReps = isDeload ? 2 : 3;
    const longMin = Math.round(65 * volFactor);
    return [
      {
        dayOffset: 1, // Mardi : Spé 10 km Z3 (> LT2)
        sport: "run",
        title: `Spé 10 km : ${reps10k} × 1000m Z3 (> LT2)`,
        description: isDeload
          ? "Semaine d'assimilation — relâchement à allure 10 km."
          : "Allure spécifique 10 km (> LT2), récupération active 1'30 en Z1 (< LT1).",
        steps: [
          { id: uid("wu"), type: "warmup", label: "Échauffement Z1 (< LT1)", durationType: "time", durationValue: 900, ...z1Run },
          {
            id: uid("rep"),
            type: "repeat",
            label: "Spé 10 km",
            repeatCount: reps10k,
            durationType: "open",
            durationValue: 0,
            targetType: "open",
            steps: [
              { id: uid("w"), type: "active", label: "Allure 10 km (Z3)", durationType: "distance", durationValue: 1000, ...z3Run },
              { id: uid("r"), type: "recovery", label: "Récup trot (Z1)", durationType: "time", durationValue: 90, ...z1Run },
            ],
          },
          { id: uid("cd"), type: "cooldown", label: "Retour au calme (Z1)", durationType: "time", durationValue: 600, ...z1Run },
        ],
      },
      {
        dayOffset: 3, // Jeudi : EF Z1 (< LT1)
        sport: "run",
        title: `Endurance Fondamentale ${Math.round(45 * volFactor)}min (Z1 < LT1)`,
        description: "Footing souple en aisance respiratoire stricte sous LT1.",
        steps: [
          {
            id: uid("ef"),
            type: "active",
            label: "Endurance Z1 (< LT1)",
            durationType: "time",
            durationValue: Math.round(45 * volFactor) * 60,
            ...z1Run,
          },
        ],
      },
      {
        dayOffset: 5, // Samedi : Tempo haut LT2 / VO2max Z3
        sport: "run",
        title:
          weekIdx % 2 === 0
            ? `Seuil LT2 : ${thresholdReps} × 8min Z2 (haut)`
            : `VO2max : ${isDeload ? 6 : 10} × (1min Z3 / 1min Z1)`,
        description: "Développement du seuil lactique (LT2) et de la VO2max (> LT2).",
        steps:
          weekIdx % 2 === 0
            ? [
                { id: uid("wu"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Run },
                {
                  id: uid("rep"),
                  type: "repeat",
                  label: "Tempo / LT2 (Z2)",
                  repeatCount: thresholdReps,
                  durationType: "open",
                  durationValue: 0,
                  targetType: "open",
                  steps: [
                    { id: uid("w"), type: "active", label: "Seuil LT2 (Z2)", durationType: "time", durationValue: 480, ...z2Run },
                    { id: uid("r"), type: "recovery", label: "Récup Z1", durationType: "time", durationValue: 120, ...z1Run },
                  ],
                },
                { id: uid("cd"), type: "cooldown", label: "Retour au calme", durationType: "time", durationValue: 600, ...z1Run },
              ]
            : [
                { id: uid("wu"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Run },
                {
                  id: uid("rep"),
                  type: "repeat",
                  label: "VO2max Z3 (> LT2)",
                  repeatCount: isDeload ? 6 : 10,
                  durationType: "open",
                  durationValue: 0,
                  targetType: "open",
                  steps: [
                    { id: uid("w"), type: "active", label: "VO2max Z3", durationType: "time", durationValue: 60, ...z3Run },
                    { id: uid("r"), type: "recovery", label: "Récup Z1", durationType: "time", durationValue: 60, ...z1Run },
                  ],
                },
                { id: uid("cd"), type: "cooldown", label: "Retour au calme", durationType: "time", durationValue: 600, ...z1Run },
              ],
      },
      {
        dayOffset: 6, // Dimanche : Sortie longue Z1
        sport: "run",
        title: `Sortie Longue ${longMin}min (Z1 < LT1)`,
        description: "Base aérobie souple sous LT1 sans dérive cardiaque.",
        steps: [
          { id: uid("sl"), type: "active", label: "Endurance Z1", durationType: "time", durationValue: longMin * 60, ...z1Run },
        ],
      },
    ];
  }

  if (focus === "race_half_marathon") {
    const tempoMin = isDeload ? 15 : 20 + weekIdx * 5;
    const longMin = Math.round(80 * volFactor);
    return [
      {
        dayOffset: 1,
        sport: "run",
        title: `Allure Spécifique : 2 × ${Math.round(tempoMin / 2)}min Z2 (LT1–LT2)`,
        description: "Travail tempo / allure spécifique semi ou marathon entre LT1 et LT2.",
        steps: [
          { id: uid("wu"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Run },
          {
            id: uid("rep"),
            type: "repeat",
            label: "Tempo Z2 (LT1–LT2)",
            repeatCount: 2,
            durationType: "open",
            durationValue: 0,
            targetType: "open",
            steps: [
              { id: uid("w"), type: "active", label: "Tempo Z2", durationType: "time", durationValue: Math.round(tempoMin / 2) * 60, ...z2Run },
              { id: uid("r"), type: "recovery", label: "Récup Z1", durationType: "time", durationValue: 180, ...z1Run },
            ],
          },
          { id: uid("cd"), type: "cooldown", label: "Retour au calme", durationType: "time", durationValue: 600, ...z1Run },
        ],
      },
      {
        dayOffset: 3,
        sport: "run",
        title: `Endurance Fondamentale ${Math.round(50 * volFactor)}min (Z1 < LT1)`,
        description: "Endurance fondamentale souple sous LT1.",
        steps: [
          { id: uid("ef"), type: "active", label: "Endurance Z1", durationType: "time", durationValue: Math.round(50 * volFactor) * 60, ...z1Run },
        ],
      },
      {
        dayOffset: 6,
        sport: "run",
        title: `Sortie Longue ${longMin}min (Z1 + fin Z2)`,
        description: "Majorité sous LT1 (Z1) avec final progressif entre LT1 et LT2 (Z2).",
        steps: [
          { id: uid("sl1"), type: "active", label: "Base Z1 (< LT1)", durationType: "time", durationValue: Math.round(longMin * 0.75) * 60, ...z1Run },
          { id: uid("sl2"), type: "active", label: "Final Z2 (LT1–LT2)", durationType: "time", durationValue: Math.round(longMin * 0.25) * 60, ...z2Run },
        ],
      },
    ];
  }

  if (focus === "bike_threshold") {
    const reps = isDeload ? 2 : Math.min(4, 2 + Math.floor(weekIdx / 2));
    return [
      {
        dayOffset: 1,
        sport: "bike",
        title: `Seuil Vélo : ${reps} × 15min Z2/Z3 (LT2)`,
        description: "Cadence 85–95 rpm, effort régulier autour de LT2 / FTP.",
        steps: [
          { id: uid("wu"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Bike },
          {
            id: uid("rep"),
            type: "repeat",
            label: "Bloc Seuil",
            repeatCount: reps,
            durationType: "open",
            durationValue: 0,
            targetType: "open",
            steps: [
              { id: uid("w"), type: "active", label: "Seuil Z3 (> LT2)", durationType: "time", durationValue: 900, ...z3Bike },
              { id: uid("r"), type: "recovery", label: "Récup Z1", durationType: "time", durationValue: 240, ...z1Bike },
            ],
          },
          { id: uid("cd"), type: "cooldown", label: "Retour au calme", durationType: "time", durationValue: 600, ...z1Bike },
        ],
      },
      {
        dayOffset: 3,
        sport: "bike",
        title: `Tempo Vélo ${Math.round(65 * volFactor)}min (Z1/Z2)`,
        description: "Endurance active avec un bloc tempo entre LT1 et LT2 (Z2).",
        steps: [
          { id: uid("b1"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Bike },
          { id: uid("b2"), type: "active", label: "Tempo Z2 (LT1–LT2)", durationType: "time", durationValue: 1800, ...z2Bike },
          { id: uid("b3"), type: "cooldown", label: "Retour Z1", durationType: "time", durationValue: 900, ...z1Bike },
        ],
      },
      {
        dayOffset: 6,
        sport: "bike",
        title: `Sortie Longue Vélo ${Math.round(120 * volFactor)}min (Z1 < LT1)`,
        description: "Volume aérobie constant sous LT1.",
        steps: [
          { id: uid("bl"), type: "active", label: "Endurance Z1", durationType: "time", durationValue: Math.round(120 * volFactor) * 60, ...z1Bike },
        ],
      },
    ];
  }

  if (focus === "taper") {
    return [
      {
        dayOffset: 1,
        sport: "run",
        title: "Rappel d'allure : 4 × 3min Z3 (> LT2)",
        description: "Maintien de l'intensité avec volume très réduit (Bosquet).",
        steps: [
          { id: uid("wu"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Run },
          {
            id: uid("rep"),
            type: "repeat",
            label: "Rappel Z3",
            repeatCount: 4,
            durationType: "open",
            durationValue: 0,
            targetType: "open",
            steps: [
              { id: uid("w"), type: "active", label: "Allure cible Z3", durationType: "time", durationValue: 180, ...z3Run },
              { id: uid("r"), type: "recovery", label: "Récup Z1", durationType: "time", durationValue: 120, ...z1Run },
            ],
          },
          { id: uid("cd"), type: "cooldown", label: "Retour au calme", durationType: "time", durationValue: 480, ...z1Run },
        ],
      },
      {
        dayOffset: 4,
        sport: "run",
        title: "Footing fraîcheur 30min (Z1 < LT1)",
        description: "Dégourdissement souple sous LT1 + 4 lignes droites.",
        steps: [
          { id: uid("f1"), type: "active", label: "Souple Z1", durationType: "time", durationValue: 1800, ...z1Run },
        ],
      },
    ];
  }

  // Base aérobie par défaut
  const efMin = Math.round(45 * volFactor);
  const longMin = Math.round(70 * volFactor);
  return [
    {
      dayOffset: 1,
      sport: "run",
      title: `Endurance Fondamentale ${efMin}min (Z1 < LT1)`,
      description: "Socle aérobie strict sous LT1.",
      steps: [
        { id: uid("ef1"), type: "active", label: "Endurance Z1", durationType: "time", durationValue: efMin * 60, ...z1Run },
      ],
    },
    {
      dayOffset: 3,
      sport: "run",
      title: `Tempo contrôlé : 2 × 10min Z2 (LT1–LT2)`,
      description: "Rappel de rythme entre LT1 et LT2 sans fatigue excessive.",
      steps: [
        { id: uid("wu"), type: "warmup", label: "Échauffement Z1", durationType: "time", durationValue: 900, ...z1Run },
        {
          id: uid("rep"),
          type: "repeat",
          label: "Tempo Z2",
          repeatCount: 2,
          durationType: "open",
          durationValue: 0,
          targetType: "open",
          steps: [
            { id: uid("w"), type: "active", label: "Tempo Z2", durationType: "time", durationValue: 600, ...z2Run },
            { id: uid("r"), type: "recovery", label: "Récup Z1", durationType: "time", durationValue: 150, ...z1Run },
          ],
        },
        { id: uid("cd"), type: "cooldown", label: "Retour au calme", durationType: "time", durationValue: 600, ...z1Run },
      ],
    },
    {
      dayOffset: 6,
      sport: "run",
      title: `Sortie Longue ${longMin}min (Z1 < LT1)`,
      description: "Développement capillaire et mitochondrial sous LT1.",
      steps: [
        { id: uid("sl"), type: "active", label: "Endurance Z1", durationType: "time", durationValue: longMin * 60, ...z1Run },
      ],
    },
  ];
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const resolved = await Promise.resolve(context.params);
    const planId = Number(resolved.id);
    const [plan] = await db
      .select({ id: trainingPlans.id })
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, auth.user.id)))
      .limit(1);
    if (!plan) {
      return NextResponse.json({ ok: false, error: "Plan introuvable." }, { status: 404 });
    }
    const blocks = await db
      .select()
      .from(planBlocks)
      .where(eq(planBlocks.planId, planId))
      .orderBy(asc(planBlocks.startDate), asc(planBlocks.sortOrder));
    return NextResponse.json({ ok: true, blocks });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur lecture blocs.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const resolved = await Promise.resolve(context.params);
    const planId = Number(resolved.id);
    const body = (await req.json()) as {
      name?: string;
      focus?: BlockFocus;
      startDate?: string;
      weeksCount?: number;
      color?: string;
      notes?: string | null;
      autoGenerateSessions?: boolean;
    };

    const [plan] = await db
      .select()
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
      .limit(1);

    if (!plan) {
      return NextResponse.json({ ok: false, error: "Plan introuvable." }, { status: 404 });
    }

    const name = (body.name ?? "").trim();
    if (!name || !body.startDate) {
      return NextResponse.json(
        { ok: false, error: "Nom du bloc et date de début requis." },
        { status: 400 }
      );
    }

    const weeksCount = Math.min(16, Math.max(1, Math.round(Number(body.weeksCount) || 4)));
    const focus: BlockFocus = body.focus ?? "custom";
    const startMonday = getMondayISO(body.startDate);
    const existingBlocks = await db
      .select()
      .from(planBlocks)
      .where(eq(planBlocks.planId, planId));

    const [createdBlock] = await db
      .insert(planBlocks)
      .values({
        planId,
        name,
        focus,
        startDate: startMonday,
        weeksCount,
        color: body.color || "#0e5fa8",
        notes: body.notes?.trim() || null,
        sortOrder: existingBlocks.length,
      })
      .returning();

    let generatedCount = 0;

    if (body.autoGenerateSessions && focus !== "custom") {
      const settings = await getUserSettings(userId);
      const zones = resolveAthleteZones(settings);
      const nowIso = new Date().toISOString();

      db.transaction((tx) => {
        for (let w = 0; w < weeksCount; w++) {
          const weekMonday = addDaysISO(startMonday, w * 7);
          const templates = buildBlockSessionsForWeek(focus, w, weeksCount, zones);
          for (const tpl of templates) {
            const sessionDate = addDaysISO(weekMonday, tpl.dayOffset);
            if (sessionDate > plan.targetRaceDate) continue;

            const metrics = estimateWorkoutStepsMetrics(tpl.steps, tpl.sport, settings);
            let linkedWorkoutId: number | null = null;

            if (plan.status === "validated") {
              const realInserted = tx
                .insert(workouts)
                .values({
                  userId,
                  date: sessionDate,
                  sport: tpl.sport,
                  title: tpl.title,
                  description: tpl.description,
                  status: "planned",
                  source: "manual",
                  plannedDurationSec: metrics.durationSec,
                  plannedDistanceM: metrics.distanceM,
                  plannedTss: metrics.estimatedTss,
                  tss: null,
                  structureJson: tpl.steps,
                  sourcePlanId: planId,
                  createdAt: nowIso,
                })
                .returning({ id: workouts.id })
                .get();
              linkedWorkoutId = realInserted.id;
            }

            tx.insert(planWorkouts)
              .values({
                planId,
                blockId: createdBlock.id,
                scheduledDate: sessionDate,
                sport: tpl.sport,
                title: tpl.title,
                description: tpl.description,
                plannedDurationSec: metrics.durationSec,
                plannedDistanceM: metrics.distanceM,
                estimatedTss: metrics.estimatedTss,
                structureJson: JSON.stringify(tpl.steps),
                linkedWorkoutId,
              })
              .run();

            generatedCount++;
          }
        }
      });
    }

    return NextResponse.json(
      { ok: true, block: createdBlock, generatedCount },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur création bloc.";
    console.error("[PlanSport][POST /api/plans/[id]/blocks]", err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    ensureExtendedTables();
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const resolved = await Promise.resolve(context.params);
    const planId = Number(resolved.id);
    const blockId = Number(req.nextUrl.searchParams.get("blockId"));
    const deleteSessions = req.nextUrl.searchParams.get("deleteSessions") === "1";

    if (!blockId) {
      return NextResponse.json({ ok: false, error: "blockId requis." }, { status: 400 });
    }

    const [plan] = await db
      .select({ id: trainingPlans.id })
      .from(trainingPlans)
      .where(and(eq(trainingPlans.id, planId), eq(trainingPlans.userId, userId)))
      .limit(1);
    if (!plan) {
      return NextResponse.json({ ok: false, error: "Plan introuvable." }, { status: 404 });
    }

    db.transaction((tx) => {
      if (deleteSessions) {
        const blockSessions = tx
          .select()
          .from(planWorkouts)
          .where(and(eq(planWorkouts.planId, planId), eq(planWorkouts.blockId, blockId)))
          .all();

        for (const s of blockSessions) {
          if (s.linkedWorkoutId) {
            tx.delete(workouts)
              .where(and(eq(workouts.id, s.linkedWorkoutId), eq(workouts.userId, userId)))
              .run();
          }
        }
        tx.delete(planWorkouts)
          .where(and(eq(planWorkouts.planId, planId), eq(planWorkouts.blockId, blockId)))
          .run();
      } else {
        tx.update(planWorkouts)
          .set({ blockId: null })
          .where(and(eq(planWorkouts.planId, planId), eq(planWorkouts.blockId, blockId)))
          .run();
      }

      tx.delete(planBlocks)
        .where(and(eq(planBlocks.id, blockId), eq(planBlocks.planId, planId)))
        .run();
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur suppression bloc.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
