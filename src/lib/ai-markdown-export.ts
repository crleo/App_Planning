import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import {
  dailyNutrition,
  dailyWellness,
  racePlans,
  thresholdHistory,
  trainingPlans,
  workouts,
} from "@/db/schema";
import { requireCurrentUser } from "@/lib/auth";
import { getNutritionSettings, getUserSettings } from "@/actions/workout-actions";
import { ensureWorkoutsAnalyticsPrecomputed } from "@/lib/workout-analytics-backfill";
import {
  resolveDayNutrition,
  summarizeMultiDayNutrition,
} from "@/lib/nutrition/daily-resolver";
import {
  addDaysISO,
  formatDistanceKm,
  formatDuration,
  getMondayOfWeek,
  toISODateLocal,
} from "@/lib/date-utils";
import { buildAnalyticsSummary, computeFosterSrpe } from "@/lib/analytics";
import {
  computePhysiologicalEstimation,
  formatPaceShort,
  formatRaceClock,
  getRpeMeta,
  inferStepZone,
  resolveAthleteZones,
  ZONE_STYLES,
} from "@/lib/zones";
import type { SportType, WorkoutStep } from "@/lib/types";

export type ExportScope = "last_7d" | "prev_week" | "current_week" | "last_14d" | "last_28d";

export type PromptPresetId =
  | "weekly_review"
  | "next_week_adjust"
  | "fatigue_recovery"
  | "nutrition_reds"
  | "zones_polarization"
  | "race_taper"
  | "custom";

export interface MarkdownExportOptions {
  userId?: number;
  scope?: ExportScope;
  /** Optionnel : lundi de référence si scope === "current_week" */
  referenceMonday?: string;
  preset?: PromptPresetId;
  customQuestion?: string;
  includeProfileZones?: boolean;
  includePmcLoad?: boolean;
  includeZones4w?: boolean;
  includeWorkoutStructures?: boolean;
  includeWellness?: boolean;
  includeNutrition?: boolean;
  includeUpcoming?: boolean;
  includeObjectives?: boolean;
  includeJsonWorkoutInstruction?: boolean;
}

export const PROMPT_PRESETS: Array<{
  id: PromptPresetId;
  label: string;
  description: string;
  question: string;
}> = [
  {
    id: "weekly_review",
    label: "Bilan hebdomadaire complet",
    description: "Analyse charge, 3 zones LT1/LT2, RPE, récupération et 3 axes d'ajustement.",
    question:
      "Fais un bilan clair, structuré et chiffré de ma dernière semaine d'entraînement : volume, charge (PMC / TSB / monotonie), répartition dans les 3 zones (< LT1, LT1–LT2, > LT2), ressenti (RPE / sRPE / notes) et récupération. Termine par 3 ajustements concrets pour la semaine suivante.",
  },
  {
    id: "next_week_adjust",
    label: "Adapter la semaine à venir",
    description: "Vérifie si les séances planifiées sont adaptées à ma fatigue actuelle.",
    question:
      "Au regard de ma dernière semaine réalisée, de ma fraîcheur (TSB), de mon RPE et de ma récupération, évalue ma semaine planifiée à venir. Indique les séances à maintenir, alléger ou déplacer, et propose si besoin une séance clé structurée adaptée à mes zones LT1/LT2.",
  },
  {
    id: "fatigue_recovery",
    label: "Audit fatigue & récupération",
    description: "Croise découplage aérobie, monotonie, interférences, sommeil et FC repos.",
    question:
      "Réalise un audit approfondi de mon état de fatigue : découplage aérobie, monotonie/contrainte de Foster, charge interne sRPE vs charge externe TSS, conflits d'interférence endurance/musculation et tendance de récupération matinale. Dois-je alléger les prochains jours ?",
  },
  {
    id: "nutrition_reds",
    label: "Audit Nutrition & Disponibilité Énergétique (RED-S)",
    description: "Analyse DEJ nette, apports P/G/L, périodisation glucidique et risque LEA/RED-S.",
    question:
      "Analyse mon suivi nutritionnel et énergétique sur la période : cohérence entre mes dépenses nettes (DEJ par jour, pas NEAT, coût des séances) et mes apports réels (EI, Protéines, Glucides repas/effort en g/kg, Lipides). Détecte tout risque de basse disponibilité énergétique (LEA / RED-S) ou de sous-ravitaillement autour des séances clés, et propose un plan d'apports journalier adapté à mes prochaines séances.",
  },
  {
    id: "zones_polarization",
    label: "Analyse 3 zones & polarisation",
    description: "Vérifie l'équilibre < LT1 / LT1–LT2 / > LT2 sur 4 semaines.",
    question:
      "Analyse l'évolution de ma distribution d'intensité sur les 4 dernières semaines selon le modèle à 3 zones (< LT1, LT1–LT2, > LT2) et mon indice de polarisation. Suis-je trop en zone intermédiaire (Z2) par rapport à mes objectifs ?",
  },
  {
    id: "race_taper",
    label: "Prépa course & affûtage",
    description: "Stratégie d'affûtage et d'allures pour le prochain objectif.",
    question:
      "En fonction de mon niveau estimé (VDOT / seuils LT1–LT2), de mon CTL/ATL/TSB actuel et de mon prochain objectif, propose un protocole d'affûtage précis (baisse de volume, rappels d'intensité) et valide la cohérence de mon allure cible.",
  },
  {
    id: "custom",
    label: "Question libre",
    description: "Pose uniquement ta propre question.",
    question: "",
  },
];

const SPORT_LABEL: Record<SportType, string> = {
  run: "Course à pied",
  bike: "Vélo",
  swim: "Natation",
  strength: "Musculation",
  mobility: "Mobilité",
};

function formatDateFr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function formatDayNameFr(iso: string): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  return dt.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" });
}

function formatStepMd(
  step: WorkoutStep,
  sport: SportType,
  zones: ReturnType<typeof resolveAthleteZones>,
  indent = "  "
): string[] {
  if (step.type === "repeat" && step.steps && step.steps.length > 0) {
    const reps = Math.max(1, step.repeatCount ?? 2);
    const lines = [`${indent}- **Répéter ${reps}×** (${step.label || "Bloc fractionné"}) :`];
    for (const child of step.steps) {
      lines.push(...formatStepMd(child, sport, zones, `${indent}  `));
    }
    return lines;
  }

  const dur =
    step.durationType === "time"
      ? formatDuration(step.durationValue)
      : step.durationType === "distance"
      ? step.durationValue >= 1000
        ? `${(step.durationValue / 1000).toFixed(2)} km`
        : `${step.durationValue} m`
      : "Durée libre";

  const z = inferStepZone(step, sport, zones);
  const zTag = `${z} (${ZONE_STYLES[z].thresholdTag})`;

  let target = "libre";
  if (step.targetType === "pace" && step.targetMin) {
    target =
      step.targetMax && step.targetMax > step.targetMin
        ? `${formatPaceShort(step.targetMin)}–${formatPaceShort(step.targetMax)}/km`
        : `${formatPaceShort(step.targetMin)}/km`;
  } else if (step.targetType === "power" && step.targetMin) {
    target =
      step.targetMax && step.targetMax > step.targetMin
        ? `${step.targetMin}–${step.targetMax} W`
        : `${step.targetMin} W`;
  } else if (step.targetType === "hr" && step.targetMin) {
    target =
      step.targetMax && step.targetMax > step.targetMin
        ? `${step.targetMin}–${step.targetMax} bpm`
        : `${step.targetMin} bpm`;
  }

  return [`${indent}- ${step.label || step.type} : **${dur}** — ${zTag} @ ${target}`];
}

function resolveDateRange(
  todayStr: string,
  scope: ExportScope,
  referenceMonday?: string
): { startDate: string; endDate: string; label: string; slug: string } {
  const currentMonday = getMondayOfWeek(referenceMonday || todayStr);

  if (scope === "prev_week") {
    const prevMon = addDaysISO(getMondayOfWeek(todayStr), -7);
    const prevSun = addDaysISO(prevMon, 6);
    return {
      startDate: prevMon,
      endDate: prevSun,
      label: `Semaine dernière (${formatDateFr(prevMon)} → ${formatDateFr(prevSun)})`,
      slug: `semaine-${prevMon}`,
    };
  }
  if (scope === "current_week") {
    const sun = addDaysISO(currentMonday, 6);
    return {
      startDate: currentMonday,
      endDate: sun,
      label: `Semaine du ${formatDateFr(currentMonday)} au ${formatDateFr(sun)}`,
      slug: `semaine-${currentMonday}`,
    };
  }
  if (scope === "last_14d") {
    const start = addDaysISO(todayStr, -13);
    return {
      startDate: start,
      endDate: todayStr,
      label: `14 derniers jours (${formatDateFr(start)} → ${formatDateFr(todayStr)})`,
      slug: `bilan-14j-${todayStr}`,
    };
  }
  if (scope === "last_28d") {
    const start = addDaysISO(todayStr, -27);
    return {
      startDate: start,
      endDate: todayStr,
      label: `28 derniers jours (${formatDateFr(start)} → ${formatDateFr(todayStr)})`,
      slug: `bilan-28j-${todayStr}`,
    };
  }

  const start7 = addDaysISO(todayStr, -6);
  return {
    startDate: start7,
    endDate: todayStr,
    label: `7 derniers jours (${formatDateFr(start7)} → ${formatDateFr(todayStr)})`,
    slug: `semaine-glissante-${todayStr}`,
  };
}

export async function generateWeeklyMarkdownReport(options: MarkdownExportOptions = {}): Promise<{
  markdown: string;
  filename: string;
  stats: {
    startDate: string;
    endDate: string;
    periodLabel: string;
    completedCount: number;
    plannedCount: number;
    totalDurationSec: number;
    totalDistanceM: number;
    totalTss: number;
    charCount: number;
    approxTokens: number;
  };
}> {
  ensureExtendedTables();
  const userId = options.userId ?? (await requireCurrentUser()).id;
  const todayStr = toISODateLocal(new Date());
  const scope: ExportScope = options.scope ?? "last_7d";
  const range = resolveDateRange(todayStr, scope, options.referenceMonday);

  const ninetyDaysAgo = addDaysISO(todayStr, -90);
  const queryStart = range.startDate < ninetyDaysAgo ? range.startDate : ninetyDaysAgo;
  const fourteenDaysAhead = addDaysISO(todayStr, 14);
  const wellnessStart = addDaysISO(range.startDate, -7);

  const [
    settings,
    nutriSettings,
    rawAllWorkouts,
    wellnessRows,
    dailyNutritionRows,
    planRows,
    racePlanRows,
    thresholdRows,
  ] = await Promise.all([
    getUserSettings(userId),
    getNutritionSettings(userId),
    db
      .select()
      .from(workouts)
      .where(
        and(
          eq(workouts.userId, userId),
          gte(workouts.date, queryStart),
          lte(workouts.date, fourteenDaysAhead)
        )
      ),
    db
      .select()
      .from(dailyWellness)
      .where(
        and(
          eq(dailyWellness.userId, userId),
          gte(dailyWellness.date, wellnessStart),
          lte(dailyWellness.date, todayStr)
        )
      )
      .orderBy(desc(dailyWellness.date)),
    db
      .select()
      .from(dailyNutrition)
      .where(
        and(
          eq(dailyNutrition.userId, userId),
          gte(dailyNutrition.date, range.startDate),
          lte(dailyNutrition.date, range.endDate)
        )
      )
      .orderBy(desc(dailyNutrition.date)),
    db
      .select()
      .from(trainingPlans)
      .where(eq(trainingPlans.userId, userId))
      .orderBy(desc(trainingPlans.createdAt)),
    db
      .select()
      .from(racePlans)
      .where(eq(racePlans.userId, userId))
      .orderBy(desc(racePlans.id)),
    db
      .select()
      .from(thresholdHistory)
      .where(eq(thresholdHistory.userId, userId))
      .orderBy(desc(thresholdHistory.id))
      .limit(50),
  ]);

  const allWorkouts = await ensureWorkoutsAnalyticsPrecomputed(
    rawAllWorkouts,
    settings,
    thresholdRows
  );

  const analytics = buildAnalyticsSummary({
    todayStr,
    workouts90d: allWorkouts.filter((w) => w.date >= ninetyDaysAgo),
    streamsByWorkoutId: {},
    settings,
    thresholdHistory: thresholdRows,
  });

  const zones = resolveAthleteZones(settings);
  const est = computePhysiologicalEstimation({
    maxHrBpm: settings.maxHrBpm,
    restingHrBpm: settings.restingHrBpm,
    thresholdPaceSecPerKm: settings.thresholdPaceSecPerKm,
    recentRaceDistanceM: settings.recentRaceDistanceM,
    recentRaceTimeSec: settings.recentRaceTimeSec,
  });

  const periodWorkouts = allWorkouts
    .filter((w) => w.date >= range.startDate && w.date <= range.endDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

  const completedInPeriod = periodWorkouts.filter((w) => w.status === "completed");
  const plannedInPeriod = periodWorkouts.filter((w) => w.status === "planned");

  const sumDurSec = completedInPeriod.reduce(
    (acc, w) => acc + (w.actualDurationSec ?? w.plannedDurationSec ?? 0),
    0
  );
  const sumDistM = completedInPeriod.reduce(
    (acc, w) => acc + (w.actualDistanceM ?? w.plannedDistanceM ?? 0),
    0
  );
  const sumElevM = completedInPeriod.reduce((acc, w) => acc + (w.elevationGainM ?? 0), 0);
  const sumTss = Math.round(
    completedInPeriod.reduce((acc, w) => acc + (w.tss ?? w.plannedTss ?? 0), 0)
  );
  const sumSrpe = completedInPeriod.reduce(
    (acc, w) =>
      acc + computeFosterSrpe(w.actualDurationSec ?? w.plannedDurationSec ?? 0, w.rpe),
    0
  );
  const rpeRated = completedInPeriod.filter((w) => w.rpe && w.rpe > 0);
  const avgRpePeriod =
    rpeRated.length > 0
      ? (rpeRated.reduce((a, w) => a + (w.rpe ?? 0), 0) / rpeRated.length).toFixed(1)
      : null;

  const includeProfileZones = options.includeProfileZones ?? true;
  const includePmcLoad = options.includePmcLoad ?? true;
  const includeZones4w = options.includeZones4w ?? true;
  const includeWorkoutStructures = options.includeWorkoutStructures ?? true;
  const includeWellness = options.includeWellness ?? true;
  const includeNutrition = options.includeNutrition ?? true;
  const includeUpcoming = options.includeUpcoming ?? true;
  const includeObjectives = options.includeObjectives ?? true;
  const includeJsonWorkoutInstruction = options.includeJsonWorkoutInstruction ?? true;

  const presetMeta = PROMPT_PRESETS.find((p) => p.id === (options.preset ?? "weekly_review"));
  const finalQuestion = [
    presetMeta?.question && options.preset !== "custom" ? presetMeta.question : "",
    options.customQuestion?.trim() ?? "",
  ]
    .filter(Boolean)
    .join("\n\nPrécision complémentaire de l'athlète :\n");

  const lines: string[] = [];

  lines.push(`# Résumé d'entraînement PlanSport — ${range.label}`);
  lines.push("");
  lines.push(`> Document généré le **${formatDateFr(todayStr)}** depuis PlanSport (\`veloxlog\`).`);
  lines.push(
    `> **Rôle demandé à l'IA** : Agis en tant que coach d'endurance senior et physiologiste du sport (course à pied, trail, vélo, natation, préparation physique). Appuie ton analyse uniquement sur les données chiffrées ci-dessous ; si une donnée manque, signale-le sans inventer. Réponds en français, de façon claire, structurée et actionnable.`
  );
  lines.push("");

  // Question
  lines.push("## 1. Question / Demande d'analyse");
  lines.push("");
  lines.push(
    finalQuestion ||
      "Fais un bilan complet et chiffré de ma période d'entraînement et propose des ajustements concrets."
  );
  lines.push("");

  // Profil & 3 Zones
  if (includeProfileZones) {
    lines.push("## 2. Profil athlète & Modèle physiologique à 3 zones (LT1 / LT2)");
    lines.push("");
    lines.push(`- **FC Max** : ${settings.maxHrBpm} bpm | **FC Repos** : ${settings.restingHrBpm} bpm | **LTHR (LT2)** : ${settings.lthrBpm} bpm`);
    lines.push(
      `- **Allure seuil (LT2) configurée** : ${formatPaceShort(settings.thresholdPaceSecPerKm)}/km | **FTP Vélo** : ${settings.ftpWatts} W | **CSS Natation** : ${formatPaceShort(settings.swimCssSecPer100m)}/100m | **Poids** : ${settings.weightKg} kg (${(settings.ftpWatts / Math.max(40, settings.weightKg)).toFixed(2)} W/kg)`
    );
    if (settings.recentRaceDistanceM && settings.recentRaceTimeSec) {
      const distKm = (settings.recentRaceDistanceM / 1000).toFixed(
        settings.recentRaceDistanceM % 1000 === 0 ? 0 : 1
      );
      const paceRef = settings.recentRaceTimeSec / (settings.recentRaceDistanceM / 1000);
      lines.push(
        `- **Dernier chrono de référence** : **${distKm} km en ${formatRaceClock(settings.recentRaceTimeSec)}** (${formatPaceShort(paceRef)}/km) → **VDOT ${est.vdot}** (Daniels & Gilbert), VMA estimée **${est.vmaKmh} km/h** (${formatPaceShort(est.vmaPaceSecPerKm)}/km), LT2 modèle **${formatPaceShort(est.recommendedLt2PaceSecPerKm)}/km**`
      );
    } else {
      lines.push(
        `- **Niveau estimé (depuis LT2)** : VDOT **${est.vdot}** | VMA estimée **${est.vmaKmh} km/h** (${formatPaceShort(est.vmaPaceSecPerKm)}/km)`
      );
    }
    lines.push(
      `- **Prédictions de chronos (VDOT)** : 5 km ${formatRaceClock(est.predictions.d5kSec)} | 10 km ${formatRaceClock(est.predictions.d10kSec)} | Semi ${formatRaceClock(est.predictions.dHalfSec)} | Marathon ${formatRaceClock(est.predictions.dMarathonSec)}`
    );
    lines.push("");
    lines.push("| Zone | Repère | Allure CAP | FC CAP | FC Vélo | Puissance Vélo |");
    lines.push("| :--- | :--- | :--- | :--- | :--- | :--- |");
    for (let i = 0; i < 3; i++) {
      const zId = (["Z1", "Z2", "Z3"] as const)[i];
      const rp = zones.runPace[i];
      const rh = zones.runHr[i];
      const bh = zones.bikeHr[i];
      const bp = zones.bikePower[i];
      const paceLabel =
        zId === "Z1"
          ? `> ${formatPaceShort(rp.fastSecPerKm)}/km`
          : zId === "Z3"
          ? `< ${formatPaceShort(rp.slowSecPerKm)}/km`
          : `${formatPaceShort(rp.fastSecPerKm)}–${formatPaceShort(rp.slowSecPerKm)}/km`;
      lines.push(
        `| **${zId}** | ${ZONE_STYLES[zId].thresholdTag} | ${paceLabel} | ${rh.minBpm}–${rh.maxBpm} bpm | ${bh.minBpm}–${bh.maxBpm} bpm | ${bp.minWatts}–${bp.maxWatts} W |`
      );
    }
    lines.push("");
  }

  // Charge PMC & 3D
  if (includePmcLoad) {
    const pmc = analytics.latestPmc;
    const v3 = analytics.vector3d;
    const m = analytics.monotony;
    lines.push("## 3. État de forme & Charge d'entraînement (PMC / Foster)");
    lines.push("");
    lines.push(`- **Condition (CTL 42j)** : ${pmc.ctl} | **Fatigue (ATL 7j)** : ${pmc.atl} | **Fraîcheur (TSB)** : ${pmc.tsb > 0 ? `+${pmc.tsb}` : pmc.tsb} | **Ratio ACWR** : ${pmc.acwr}`);
    lines.push(`- **Monotonie de Foster (7j)** : ${m.monotony} (${m.status === "high_risk" ? "alerte > 2.0" : m.status === "moderate" ? "modérée" : "optimale"}) | **Contrainte (Strain)** : ${m.strain}`);
    lines.push(`- **Charge 7j (vs moy. hebdo 28j)** : TSS **${v3.weeklyTss}** | TRIMP **${v3.weeklyTrimp}** (moy. 28j : ${v3.avg28dWeeklyTrimp}) | sRPE **${v3.weeklySrpe} UA** (moy. 28j : ${analytics.rpeSummary.avg28dWeeklySrpe})`);
    lines.push(`- **Charge mécanique 7j** : Course **${v3.weeklyRunKm} km** (moy. 28j : ${v3.avg28dWeeklyRunKm} km) | D+ **${v3.weeklyElevationGainM} m** | Tonnage muscu **${v3.weeklyStrengthTonnageKg} kg** (${v3.weeklyHeavyStrengthSets} séries lourdes)`);
    lines.push("");
  }

  // Synthèse 3 zones & 4 semaines
  if (includeZones4w) {
    const z7 = analytics.zoneDistributions["7d"];
    const z28 = analytics.zoneDistributions["28d"];
    lines.push("## 4. Répartition des intensités (Modèle 3 zones) & Historique 4 semaines");
    lines.push("");
    lines.push(
      `- **7 derniers jours** (${z7.totalMinutes} min, ${z7.totalTss} TSS) : **Z1 (< LT1) ${z7.lowPct}%** | **Z2 (LT1–LT2) ${z7.moderatePct}%** | **Z3 (> LT2) ${z7.highPct}%** — Profil : *${z7.profileLabel}*${z7.polarizationIndex !== null ? ` (PI = ${z7.polarizationIndex})` : ""}`
    );
    lines.push(
      `- **28 derniers jours** (${z28.totalMinutes} min, ${z28.totalTss} TSS) : **Z1 (< LT1) ${z28.lowPct}%** | **Z2 (LT1–LT2) ${z28.moderatePct}%** | **Z3 (> LT2) ${z28.highPct}%** — Profil : *${z28.profileLabel}*${z28.polarizationIndex !== null ? ` (PI = ${z28.polarizationIndex})` : ""}`
    );
    lines.push("");
    lines.push("| Semaine | Séances | Volume total | TSS | Z1 (< LT1) | Z2 (LT1–LT2) | Z3 (> LT2) |");
    lines.push("| :--- | :---: | :---: | :---: | :---: | :---: | :---: |");
    for (const wk of analytics.weeklyZoneHistory4w) {
      lines.push(
        `| ${wk.weekLabel} | ${wk.sessionsCount} | ${formatDuration(wk.totalMinutes * 60)} | ${wk.totalTss} | ${wk.z1Min} min (${wk.z1Pct}%) | ${wk.z2Min} min (${wk.z2Pct}%) | ${wk.z3Min} min (${wk.z3Pct}%) |`
      );
    }
    lines.push("");
  }

  // Détail de la période exportée
  lines.push(`## 5. Résumé détaillé de la période (${range.label})`);
  lines.push("");
  lines.push(
    `- **Séances** : **${completedInPeriod.length} réalisée(s)** / ${periodWorkouts.length} totale(s) (${plannedInPeriod.length} encore planifiée(s) ou non effectuée(s))`
  );
  lines.push(
    `- **Volume réalisé** : **${formatDuration(sumDurSec)}** | **${formatDistanceKm(sumDistM)}** | **+${Math.round(sumElevM)} m D+** | **${sumTss} TSS**`
  );
  lines.push(
    `- **Ressenti (RPE / sRPE)** : RPE moyen **${avgRpePeriod ? `${avgRpePeriod}/10` : "non renseigné"}** (${rpeRated.length}/${completedInPeriod.length} notées) | sRPE cumulé **${sumSrpe} UA**`
  );

  // Sous-total par sport
  const bySport = new Map<SportType, { count: number; dur: number; dist: number; tss: number }>();
  for (const w of completedInPeriod) {
    const cur = bySport.get(w.sport) ?? { count: 0, dur: 0, dist: 0, tss: 0 };
    cur.count++;
    cur.dur += w.actualDurationSec ?? w.plannedDurationSec ?? 0;
    cur.dist += w.actualDistanceM ?? w.plannedDistanceM ?? 0;
    cur.tss += w.tss ?? w.plannedTss ?? 0;
    bySport.set(w.sport, cur);
  }
  if (bySport.size > 0) {
    const sportParts = Array.from(bySport.entries()).map(
      ([sp, st]) =>
        `${SPORT_LABEL[sp]} : ${st.count}× (${formatDuration(st.dur)}${st.dist > 0 ? `, ${formatDistanceKm(st.dist)}` : ""}, ${Math.round(st.tss)} TSS)`
    );
    lines.push(`- **Par discipline** : ${sportParts.join(" • ")}`);
  }
  lines.push("");

  if (periodWorkouts.length === 0) {
    lines.push("_Aucune séance enregistrée sur cette période._");
    lines.push("");
  } else {
    lines.push("### Détail des séances jour par jour");
    lines.push("");
    for (const w of periodWorkouts) {
      const isDone = w.status === "completed";
      const dur = isDone
        ? w.actualDurationSec ?? w.plannedDurationSec ?? 0
        : w.plannedDurationSec ?? 0;
      const dist = isDone
        ? w.actualDistanceM ?? w.plannedDistanceM ?? 0
        : w.plannedDistanceM ?? 0;
      const tss = isDone ? w.tss ?? w.plannedTss : w.plannedTss;
      const dayName = formatDayNameFr(w.date);
      const capDay = dayName.charAt(0).toUpperCase() + dayName.slice(1);

      lines.push(
        `#### ${capDay} ${formatDateFr(w.date)} — [${SPORT_LABEL[w.sport]}] ${w.title} (${isDone ? "Réalisée" : "Planifiée / Non faite"})`
      );

      const metricsParts: string[] = [];
      if (dur > 0) {
        let s = `Durée : **${formatDuration(dur)}**`;
        if (isDone && w.plannedDurationSec && w.actualDurationSec) {
          const pct = Math.round((w.actualDurationSec / w.plannedDurationSec) * 100);
          s += ` (prévu ${formatDuration(w.plannedDurationSec)}, ${pct}%)`;
        }
        metricsParts.push(s);
      }
      if (dist > 0) metricsParts.push(`Distance : **${formatDistanceKm(dist)}**`);
      if (w.elevationGainM && w.elevationGainM > 0)
        metricsParts.push(`D+ : **+${Math.round(w.elevationGainM)} m**`);
      if (tss && tss > 0) metricsParts.push(`Charge : **${Math.round(tss)} TSS**${w.intensityFactor ? ` (IF ${w.intensityFactor})` : ""}`);
      if (metricsParts.length > 0) lines.push(`- ${metricsParts.join(" | ")}`);

      const physioParts: string[] = [];
      if (w.avgPaceSecPerKm && w.avgPaceSecPerKm > 0)
        physioParts.push(`Allure moy. : ${formatPaceShort(w.avgPaceSecPerKm)}/km`);
      if (w.avgHr) physioParts.push(`FC moy/max : ${w.avgHr}${w.maxHr ? `/${w.maxHr}` : ""} bpm`);
      if (w.avgPower || w.normalizedPower)
        physioParts.push(
          `Puissance : ${w.avgPower ?? "—"} W${w.normalizedPower ? ` (NP ${w.normalizedPower} W)` : ""}`
        );
      if (w.rpe) {
        const sRpeVal = computeFosterSrpe(dur, w.rpe);
        const rpeInfo = getRpeMeta(w.rpe);
        physioParts.push(
          `RPE : **${w.rpe}/10** (${rpeInfo?.shortLabel ?? ""})${sRpeVal > 0 ? ` — sRPE ${sRpeVal} UA` : ""}`
        );
      }
      if (physioParts.length > 0) lines.push(`- Physiologie & ressenti : ${physioParts.join(" | ")}`);

      if (w.description) lines.push(`- Consignes : ${w.description}`);
      if (w.feelingNotes) lines.push(`- Notes de ressenti : _« ${w.feelingNotes} »_`);

      if (includeWorkoutStructures && w.structureJson && w.structureJson.length > 0) {
        lines.push(`- Structure en blocs :`);
        for (const step of w.structureJson) {
          lines.push(...formatStepMd(step, w.sport, zones, "  "));
        }
      }

      if (includeWorkoutStructures && w.strengthJson && w.strengthJson.length > 0) {
        lines.push(`- Exercices (${SPORT_LABEL[w.sport]}) :`);
        for (const ex of w.strengthJson) {
          lines.push(
            `  - ${ex.exerciseName} : ${ex.sets} × ${ex.reps}${ex.loadKg !== null ? ` @ ${ex.loadKg} kg` : " (poids du corps)"} — repos ${ex.restSec}s`
          );
        }
      }
      lines.push("");
    }
  }

  // Découplage aérobie & interférences
  if (analytics.decouplingHistory.length > 0 || analytics.interferenceAlerts.length > 0) {
    lines.push("## 6. Découplages aérobies récents & Alertes d'interférence");
    lines.push("");
    if (analytics.decouplingHistory.length > 0) {
      lines.push("**Découplage aérobie (repère < 5 %)** :");
      for (const d of analytics.decouplingHistory.slice(0, 5)) {
        lines.push(
          `- ${formatDateFr(d.date)} — ${d.title} (${d.durationMin} min, ${d.metricBasis}) : EF ${d.efFirstHalf} → ${d.efSecondHalf} (**${d.decouplingPercent > 0 ? `+${d.decouplingPercent}` : d.decouplingPercent}%**)`
        );
      }
      lines.push("");
    }
    if (analytics.interferenceAlerts.length > 0) {
      lines.push("**Proximité endurance intense / musculation (±7j)** :");
      for (const a of analytics.interferenceAlerts) {
        lines.push(`- ${a.workoutA} (${formatDateFr(a.dateA)}) ↔ ${a.workoutB} (${formatDateFr(a.dateB)}) — ${a.sameDay ? "même jour" : "jours consécutifs"}`);
      }
      lines.push("");
    }
  }

  // Récupération matinale
  if (includeWellness) {
    lines.push("## 7. Journal de récupération matinal (Check-in)");
    lines.push("");
    if (wellnessRows.length === 0) {
      lines.push("_Aucune donnée de récupération matinale saisie sur cette période._");
    } else {
      lines.push("| Date | Sommeil | Qualité | FC repos | HRV | Énergie | Douleurs | Poids | Note |");
      lines.push("| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |");
      for (const r of wellnessRows.slice(0, 14)) {
        lines.push(
          `| ${formatDateFr(r.date)} | ${r.sleepHours != null ? `${r.sleepHours}h` : "—"} | ${r.sleepQuality != null ? `${r.sleepQuality}/5` : "—"} | ${r.restingHr != null ? `${r.restingHr}` : "—"} | ${r.hrvMs != null ? `${r.hrvMs} ms` : "—"} | ${r.energyScore != null ? `${r.energyScore}/5` : "—"} | ${r.sorenessScore != null ? `${r.sorenessScore}/5` : "—"} | ${r.weightKg != null ? `${r.weightKg} kg` : "—"} | ${r.notes ?? "—"} |`
        );
      }
    }
    lines.push("");
  }

  // Suivi Nutritionnel & Disponibilité Énergétique (DEJ v4)
  if (includeNutrition) {
    lines.push("## 8. Suivi Nutritionnel & Bilan Énergétique (Modèle DEJ v4 « Zéro Double-Comptage »)");
    lines.push("");

    const nutriMap = new Map(dailyNutritionRows.map((n) => [n.date, n]));
    const workoutsByDay = new Map<string, typeof allWorkouts>();
    for (const w of allWorkouts) {
      const arr = workoutsByDay.get(w.date) ?? [];
      arr.push(w);
      workoutsByDay.set(w.date, arr);
    }

    const periodDays: string[] = [];
    let cursor = range.startDate;
    while (cursor <= range.endDate && periodDays.length < 35) {
      periodDays.push(cursor);
      cursor = addDaysISO(cursor, 1);
    }

    const resolvedNutriDays = periodDays.map((d) =>
      resolveDayNutrition({
        date: d,
        todayStr,
        workoutsOnDate: workoutsByDay.get(d) ?? [],
        userSettings: settings,
        nutritionSettings: nutriSettings,
        dailyEntry: nutriMap.get(d) ?? null,
        wellnessHistory: wellnessRows,
      })
    );

    const elapsedNutriDays = resolvedNutriDays.filter((d) => d.date <= todayStr);
    const nutriSummary = summarizeMultiDayNutrition(
      elapsedNutriDays.length > 0 ? elapsedNutriDays : resolvedNutriDays
    );

    lines.push(
      `- **Profil métabolique** : ${nutriSettings.sex}, ${nutriSettings.heightCm} cm, posture de base \`${nutriSettings.posturalProfile}\`, cible pas par défaut \`${nutriSettings.defaultDailySteps} pas/j\``
    );
    lines.push(
      `- **DEJ moyenne sur la période** : **${Math.round(nutriSummary.avgDejKcal)} kcal/j** (cumul ${Math.round(nutriSummary.totalDejKcal)} kcal sur ${nutriSummary.daysCount} j, pas moyens ${nutriSummary.avgSteps}/j)`
    );
    if (nutriSummary.loggedIntakeDaysCount > 0) {
      lines.push(
        `- **Apports saisis (${nutriSummary.loggedIntakeDaysCount}/${nutriSummary.daysCount} j)** : **${Math.round(nutriSummary.avgLoggedEiKcal)} kcal/j** en moyenne (P: ${Math.round(nutriSummary.avgLoggedProteinG)}g • G: ${Math.round(nutriSummary.avgLoggedCarbsG)}g • L: ${Math.round(nutriSummary.avgLoggedFatG)}g) → **Bilan moyen ${nutriSummary.avgLoggedBalanceKcal >= 0 ? "+" : ""}${Math.round(nutriSummary.avgLoggedBalanceKcal)} kcal/j** (cumul ${nutriSummary.cumulativeBalanceLoggedKcal >= 0 ? "+" : ""}${Math.round(nutriSummary.cumulativeBalanceLoggedKcal)} kcal)`
      );
    } else {
      lines.push(
        "- _Aucun apport alimentaire (grammes P/G/L) saisi sur la période : les DEJ ci-dessous sont calculées en Mode A (Point fixe maintien)._"
      );
    }
    lines.push("");

    lines.push(
      "| Date | Poids | Pas | Sport net | DEJ | Cible P / G / L | Apport réel (P / G_rep+G_eff / L) | Bilan Δ | Niveau Glucidique |"
    );
    lines.push(
      "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |"
    );
    for (const d of resolvedNutriDays) {
      const sportNet = Math.round(
        d.dej.runDailyKcal +
          d.dej.bikeDailyKcal +
          d.dej.strengthDailyKcal +
          d.dej.otherMetDailyKcal
      );
      const rec = d.dej.recommendation;
      const intakeCell = d.hasLoggedIntake
        ? `${Math.round(d.dej.actualIntakeAudit.energyIntakeKcal)} kcal (${Math.round(d.intake.proteinG)}/${Math.round(d.intake.carbsMealG)}+${Math.round(d.intake.carbsEffortG)}/${Math.round(d.intake.fatG)}g${d.intake.directKcal > 0 ? ` + ${Math.round(d.intake.directKcal)} kcal directes` : ""})`
        : "—";
      const deltaCell = d.hasLoggedIntake
        ? `${d.dej.actualIntakeAudit.energyBalanceKcal >= 0 ? "+" : ""}${Math.round(d.dej.actualIntakeAudit.energyBalanceKcal)} kcal`
        : "—";

      lines.push(
        `| ${formatDateFr(d.date)} | ${d.weightKg.toFixed(1)} kg | ${d.steps}${d.isEstimatedSteps ? "*" : ""} | +${sportNet} kcal | **${Math.round(d.dej.dejKcal)} kcal** | ${Math.round(rec.protein.grams)}/${Math.round(rec.carbs.grams)}/${Math.round(rec.fat.grams)}g | ${intakeCell} | ${deltaCell} | ${rec.headline} (${rec.carbs.gPerKg.toFixed(1)} g/kg) |`
      );
    }
    lines.push("");
  }

  // Semaine planifiée à venir
  if (includeUpcoming) {
    const upcoming = allWorkouts
      .filter((w) => w.status === "planned" && w.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 14);
    lines.push("## 9. Séances planifiées à venir");
    lines.push("");
    if (upcoming.length === 0) {
      lines.push("_Aucune séance planifiée sur les 14 prochains jours._");
    } else {
      for (const w of upcoming) {
        lines.push(
          `- **${formatDateFr(w.date)}** [${SPORT_LABEL[w.sport]}] ${w.title}${w.plannedDurationSec ? ` — ${formatDuration(w.plannedDurationSec)}` : ""}${w.plannedTss ? ` (${Math.round(w.plannedTss)} TSS)` : ""}${w.description ? ` : ${w.description}` : ""}`
        );
      }
    }
    lines.push("");
  }

  // Objectifs & Plans de course
  if (includeObjectives) {
    const activePlans = planRows.filter((p) => p.status !== "archived" && p.targetRaceDate >= todayStr);
    const activeRaces = racePlanRows.filter((r) => !r.raceDate || r.raceDate >= todayStr);
    lines.push("## 10. Objectifs & Courses à venir");
    lines.push("");
    if (activePlans.length === 0 && activeRaces.length === 0) {
      lines.push("_Aucun objectif de course configuré._");
    } else {
      for (const p of activePlans) {
        const dLeft = Math.round(
          (Date.parse(`${p.targetRaceDate}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`)) /
            86_400_000
        );
        lines.push(
          `- **Plan « ${p.name} »** (${p.status}) → **${p.targetRaceName}** le ${formatDateFr(p.targetRaceDate)} (**J-${dLeft}**)`
        );
      }
      for (const r of activeRaces) {
        lines.push(
          `- **Course GPX « ${r.name} »**${r.raceDate ? ` le ${formatDateFr(r.raceDate)}` : ""} : ${r.courseJson?.totalDistanceKm ?? "?"} km, +${r.courseJson?.totalGainM ?? 0} m D+, objectif **${formatRaceClock(r.targetTimeSec)}**`
        );
      }
    }
    lines.push("");
  }

  if (includeJsonWorkoutInstruction) {
    lines.push("---");
    lines.push("");
    lines.push("## Format optionnel d'import de séance dans PlanSport");
    lines.push(
      "Si tu proposes une séance concrète à ajouter à mon calendrier, ajoute en fin de réponse un bloc JSON dans une balise ```` ```plansport-workout ```` (zones autorisées : `Z1` = `< LT1`, `Z2` = `LT1–LT2`, `Z3` = `> LT2`) :"
    );
    lines.push("```plansport-workout");
    lines.push(
      JSON.stringify(
        {
          title: "Exemple : 3 × 8 min Z2/Z3",
          sport: "run",
          date: addDaysISO(todayStr, 1),
          description: "Objectif de la séance",
          estimatedDurationMin: 55,
          estimatedTss: 65,
          steps: [
            {
              id: "s1",
              type: "warmup",
              label: "Échauffement < LT1",
              durationType: "time",
              durationValue: 900,
              targetType: "pace",
              targetZone: "Z1",
              targetMin: zones.runPace[0].fastSecPerKm,
              targetMax: zones.runPace[0].slowSecPerKm,
              targetUnit: "sec_per_km",
            },
          ],
        },
        null,
        2
      )
    );
    lines.push("```");
    lines.push("");
  }

  const markdown = lines.join("\n");
  const filename = `plansport-${range.slug}.md`;

  return {
    markdown,
    filename,
    stats: {
      startDate: range.startDate,
      endDate: range.endDate,
      periodLabel: range.label,
      completedCount: completedInPeriod.length,
      plannedCount: plannedInPeriod.length,
      totalDurationSec: sumDurSec,
      totalDistanceM: sumDistM,
      totalTss: sumTss,
      charCount: markdown.length,
      approxTokens: Math.round(markdown.length / 4),
    },
  };
}
