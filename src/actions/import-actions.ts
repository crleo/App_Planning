"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { thresholdHistory, workouts, workoutStreams } from "@/db/schema";
import { parseActivityBuffer } from "@/lib/parsers/activity-parser";
import { computePhysiologicalMetrics } from "@/lib/metrics";
import { computeWorkoutPrecomputedAnalytics } from "@/lib/analytics";
import { resolveSettingsAtDate } from "@/lib/zones";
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

export async function ingestWorkoutBuffer(params: {
  buffer: Buffer;
  filename: string;
  source: "coros_ios" | "manual_upload";
  skipRevalidate?: boolean;
}): Promise<ImportSingleResult> {
  try {
    const { parsed, fileHash, detectedFormat } = parseActivityBuffer(params.buffer, params.filename);

    // 1. Vérification déduplication SHA-256
    const existing = await db
      .select({ id: workouts.id, title: workouts.title })
      .from(workouts)
      .where(eq(workouts.fileHash, fileHash))
      .limit(1);

    if (existing.length > 0) {
      return {
        filename: params.filename,
        status: "duplicate",
        message: `Activité déjà importée (#${existing[0].id} — ${existing[0].title}).`,
        workoutId: existing[0].id,
      };
    }

    const [settings, historyRows] = await Promise.all([
      getUserSettings(),
      db.select().from(thresholdHistory).orderBy(desc(thresholdHistory.id)).limit(50),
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

    // 2. Rapprochement automatique Planifié <-> Réalisé :
    // Si exactement 1 séance planifiée existe le même jour et dans la même discipline, on fusionne !
    const matchingPlanned = await db
      .select()
      .from(workouts)
      .where(
        and(
          eq(workouts.date, parsed.date),
          eq(workouts.sport, parsed.sport),
          eq(workouts.status, "planned")
        )
      );

    if (matchingPlanned.length === 1) {
      const target = matchingPlanned[0];
      const finalTitle = isGenericParsedTitle(parsed.title) ? target.title : parsed.title;

      const mergedSnapshot = {
        ...target,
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
          source: `${params.source}_${detectedFormat}`,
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
        .where(eq(workouts.id, target.id));

      if (parsed.streams.length > 0) {
        await db.delete(workoutStreams).where(eq(workoutStreams.workoutId, target.id));
        await db.insert(workoutStreams).values({
          workoutId: target.id,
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
        message: `Rapprochée de « ${target.title} » (${detectedFormat.toUpperCase()}, TSS: ${physio.tss ?? "N/A"}).`,
        workoutId: target.id,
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
      source: `${params.source}_${detectedFormat}`,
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
        title: parsed.title,
        sport: parsed.sport,
        date: parsed.date,
        status: "completed",
        source: `${params.source}_${detectedFormat}`,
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
      message: `${parsed.title} importée (${detectedFormat.toUpperCase()}, TSS: ${physio.tss ?? "N/A"}).`,
      workoutId: newId,
    };
  } catch (err) {
    const errCode = (err as { code?: string })?.code;
    const msg = err instanceof Error ? err.message : "Erreur inconnue lors du parsing.";
    if (errCode === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed: workouts\.file_hash/i.test(msg)) {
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

export async function importWorkoutFilesAction(formData: FormData): Promise<ImportSingleResult[]> {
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
