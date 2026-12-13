"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureExtendedTables } from "@/db/ensure-tables";
import { thresholdHistory, workouts, workoutStreams } from "@/db/schema";
import { parseActivityBuffer } from "@/lib/parsers/activity-parser";
import type { ParsedActivity } from "@/lib/parsers/fit-parser";
import { computePhysiologicalMetrics } from "@/lib/metrics";
import { computeWorkoutPrecomputedAnalytics } from "@/lib/analytics";
import { resolveSettingsAtDate } from "@/lib/zones";
import { requireCurrentUser } from "@/lib/auth";
import {
  findSemanticDuplicate,
  pickBestMatchingPlannedWorkout,
} from "@/lib/import-dedup";
import { getUserSettings } from "./workout-actions";

export interface ImportSingleResult {
  filename: string;
  status: "imported" | "duplicate" | "error";
  message: string;
  workoutId?: number;
  mergedWithPlanned?: boolean;
}

function isGenericParsedTitle(title: string): boolean {
  const trimmed = title.trim();
  return (
    /^(Sortie|Séance)\s+(Course|Vélo|Natation|Musculation|Mobilité)/i.test(trimmed) ||
    /^Activité\s+(GPX|TCX)/i.test(trimmed)
  );
}

export async function ingestNormalizedActivity(params: {
  userId: number;
  parsed: ParsedActivity;
  fileHash: string;
  sourceLabel: string;
  filename: string;
  formatLabel: string;
  skipRevalidate?: boolean;
}): Promise<ImportSingleResult> {
  ensureExtendedTables();
  const { userId, parsed, fileHash } = params;

  try {
    // 1. Déduplication exacte par (userId, fileHash)
    const existingByHash = await db
      .select({ id: workouts.id, title: workouts.title })
      .from(workouts)
      .where(and(eq(workouts.userId, userId), eq(workouts.fileHash, fileHash)))
      .limit(1);

    if (existingByHash.length > 0) {
      return {
        filename: params.filename,
        status: "duplicate",
        message: `Activité déjà importée (#${existingByHash[0].id} — ${existingByHash[0].title}).`,
        workoutId: existingByHash[0].id,
      };
    }

    // 1b. Déduplication sémantique inter-sources (ex. FIT COROS + Strava le même jour)
    const sameDayCompleted = await db
      .select({
        id: workouts.id,
        title: workouts.title,
        date: workouts.date,
        sport: workouts.sport,
        actualDurationSec: workouts.actualDurationSec,
        actualDistanceM: workouts.actualDistanceM,
        source: workouts.source,
      })
      .from(workouts)
      .where(
        and(
          eq(workouts.userId, userId),
          eq(workouts.date, parsed.date),
          eq(workouts.sport, parsed.sport),
          eq(workouts.status, "completed")
        )
      );

    const semanticMatch = findSemanticDuplicate(
      {
        date: parsed.date,
        sport: parsed.sport,
        durationSec: parsed.durationSec,
        distanceM: parsed.distanceM,
      },
      sameDayCompleted
    );

    if (semanticMatch) {
      return {
        filename: params.filename,
        status: "duplicate",
        message: `Doublon sémantique détecté avec « ${semanticMatch.title} » (#${semanticMatch.id}).`,
        workoutId: semanticMatch.id,
      };
    }

    const [settings, historyRows] = await Promise.all([
      getUserSettings(userId),
      db
        .select()
        .from(thresholdHistory)
        .where(eq(thresholdHistory.userId, userId))
        .orderBy(desc(thresholdHistory.id))
        .limit(50),
    ]);
    const settingsAtDate = resolveSettingsAtDate(parsed.date, settings, historyRows);
    const fullStreams = parsed.rawStreams ?? parsed.streams;

    const physio = computePhysiologicalMetrics({
      sport: parsed.sport,
      durationSec: parsed.durationSec,
      distanceM: parsed.distanceM,
      elevationGainM: parsed.elevationGainM,
      avgHr: parsed.avgHr,
      avgPower: parsed.avgPower,
      avgPaceSecPerKm: parsed.avgPaceSecPerKm,
      streams: fullStreams,
      settings: settingsAtDate,
    });

    // 2. Rapprochement automatique Planifié <-> Réalisé (compatible bi-quotidien)
    const matchingPlanned = await db
      .select()
      .from(workouts)
      .where(
        and(
          eq(workouts.userId, userId),
          eq(workouts.date, parsed.date),
          eq(workouts.sport, parsed.sport),
          eq(workouts.status, "planned")
        )
      );

    const targetPlanned = pickBestMatchingPlannedWorkout(
      { durationSec: parsed.durationSec, distanceM: parsed.distanceM },
      matchingPlanned
    );

    if (targetPlanned) {
      const finalTitle = isGenericParsedTitle(parsed.title) ? targetPlanned.title : parsed.title;

      const mergedSnapshot = {
        ...targetPlanned,
        title: finalTitle,
        status: "completed" as const,
        actualDurationSec: parsed.durationSec > 0 ? parsed.durationSec : null,
        actualDistanceM: parsed.distanceM ?? null,
        elevationGainM: parsed.elevationGainM ?? null,
        avgHr: parsed.avgHr ?? null,
        maxHr: parsed.maxHr ?? null,
        avgPower: parsed.avgPower ?? null,
        normalizedPower: physio.normalizedPower ?? null,
        avgPaceSecPerKm: parsed.avgPaceSecPerKm ?? null,
        tss: physio.tss ?? null,
        intensityFactor: physio.intensityFactor ?? null,
      };
      const analyticsJson = computeWorkoutPrecomputedAnalytics(
        mergedSnapshot,
        fullStreams,
        settingsAtDate
      );

      await db
        .update(workouts)
        .set({
          title: finalTitle,
          status: "completed",
          source: params.sourceLabel,
          fileHash,
          actualDurationSec: parsed.durationSec > 0 ? parsed.durationSec : null,
          actualDistanceM: parsed.distanceM ?? null,
          elevationGainM: parsed.elevationGainM ?? null,
          avgHr: parsed.avgHr ?? null,
          maxHr: parsed.maxHr ?? null,
          avgPower: parsed.avgPower ?? null,
          normalizedPower: physio.normalizedPower ?? null,
          avgPaceSecPerKm: parsed.avgPaceSecPerKm ?? null,
          tss: physio.tss ?? null,
          intensityFactor: physio.intensityFactor ?? null,
          analyticsJson,
        })
        .where(and(eq(workouts.id, targetPlanned.id), eq(workouts.userId, userId)));

      if (parsed.streams.length > 0) {
        await db.delete(workoutStreams).where(eq(workoutStreams.workoutId, targetPlanned.id));
        await db.insert(workoutStreams).values({
          workoutId: targetPlanned.id,
          pointsJson: parsed.streams,
        });
      }

      if (!params.skipRevalidate) {
        revalidatePath("/");
      }

      return {
        filename: params.filename,
        status: "imported",
        mergedWithPlanned: true,
        message: `Rapprochée de « ${targetPlanned.title} » (${params.formatLabel}, TSS: ${physio.tss ?? "N/A"}).`,
        workoutId: targetPlanned.id,
      };
    }

    // 3. Sinon, insertion d'une nouvelle séance réalisée
    const nowIso = new Date().toISOString();
    const draftForAnalytics = {
      id: 0,
      title: parsed.title,
      sport: parsed.sport,
      date: parsed.date,
      status: "completed" as const,
      source: params.sourceLabel,
      fileHash,
      description: null,
      plannedDurationSec: null,
      plannedDistanceM: null,
      plannedTss: null,
      actualDurationSec: parsed.durationSec > 0 ? parsed.durationSec : null,
      actualDistanceM: parsed.distanceM ?? null,
      elevationGainM: parsed.elevationGainM ?? null,
      avgHr: parsed.avgHr ?? null,
      maxHr: parsed.maxHr ?? null,
      avgPower: parsed.avgPower ?? null,
      normalizedPower: physio.normalizedPower ?? null,
      avgPaceSecPerKm: parsed.avgPaceSecPerKm ?? null,
      tss: physio.tss ?? null,
      intensityFactor: physio.intensityFactor ?? null,
      rpe: null,
      feelingNotes: null,
      structureJson: null,
      strengthJson: null,
      createdAt: nowIso,
    };
    const analyticsJson = computeWorkoutPrecomputedAnalytics(
      draftForAnalytics,
      fullStreams,
      settingsAtDate
    );

    const inserted = await db
      .insert(workouts)
      .values({
        userId,
        title: parsed.title,
        sport: parsed.sport,
        date: parsed.date,
        status: "completed",
        source: params.sourceLabel,
        fileHash,
        description: null,
        plannedDurationSec: null,
        plannedDistanceM: null,
        plannedTss: null,
        actualDurationSec: parsed.durationSec > 0 ? parsed.durationSec : null,
        actualDistanceM: parsed.distanceM ?? null,
        elevationGainM: parsed.elevationGainM ?? null,
        avgHr: parsed.avgHr ?? null,
        maxHr: parsed.maxHr ?? null,
        avgPower: parsed.avgPower ?? null,
        normalizedPower: physio.normalizedPower ?? null,
        avgPaceSecPerKm: parsed.avgPaceSecPerKm ?? null,
        tss: physio.tss ?? null,
        intensityFactor: physio.intensityFactor ?? null,
        rpe: null,
        feelingNotes: null,
        structureJson: null,
        strengthJson: null,
        analyticsJson,
        createdAt: nowIso,
      })
      .returning({ id: workouts.id });

    const newId = inserted[0].id;

    if (parsed.streams.length > 0) {
      await db.insert(workoutStreams).values({
        workoutId: newId,
        pointsJson: parsed.streams,
      });
    }

    if (!params.skipRevalidate) {
      revalidatePath("/");
    }

    return {
      filename: params.filename,
      status: "imported",
      mergedWithPlanned: false,
      message: `${parsed.title} importée (${params.formatLabel}, TSS: ${physio.tss ?? "N/A"}).`,
      workoutId: newId,
    };
  } catch (err) {
    const errCode = (err as { code?: string })?.code;
    const msg = err instanceof Error ? err.message : "Erreur inconnue lors du parsing.";
    if (
      errCode === "SQLITE_CONSTRAINT_UNIQUE" ||
      /UNIQUE constraint failed: workouts\./i.test(msg)
    ) {
      return {
        filename: params.filename,
        status: "duplicate",
        message: "Activité déjà importée (doublon détecté).",
      };
    }
    return {
      filename: params.filename,
      status: "error",
      message: msg,
    };
  }
}

export async function ingestWorkoutBuffer(params: {
  buffer: Buffer;
  filename: string;
  source: "coros_ios" | "manual_upload";
  userId?: number;
  skipRevalidate?: boolean;
}): Promise<ImportSingleResult> {
  try {
    const userId = params.userId ?? (await requireCurrentUser()).id;
    const { parsed, fileHash, detectedFormat } = parseActivityBuffer(params.buffer, params.filename);

    return await ingestNormalizedActivity({
      userId,
      parsed,
      fileHash,
      sourceLabel: `${params.source}_${detectedFormat}`,
      filename: params.filename,
      formatLabel: detectedFormat.toUpperCase(),
      skipRevalidate: params.skipRevalidate,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur inconnue lors du parsing.";
    return {
      filename: params.filename,
      status: "error",
      message: msg,
    };
  }
}

export async function importWorkoutFilesAction(formData: FormData): Promise<ImportSingleResult[]> {
  const user = await requireCurrentUser();
  const files = formData.getAll("files");
  const results: ImportSingleResult[] = [];
  let importedCount = 0;

  for (const item of files) {
    if (item instanceof File && item.size > 0) {
      const arrayBuf = await item.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const res = await ingestWorkoutBuffer({
        buffer,
        filename: item.name,
        source: "manual_upload",
        userId: user.id,
        skipRevalidate: true,
      });
      if (res.status === "imported") {
        importedCount++;
      }
      results.push(res);
    }
  }

  if (importedCount > 0) {
    revalidatePath("/");
  }

  return results;
}
