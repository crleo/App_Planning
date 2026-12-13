import type { SportType } from "./types";

export interface SemanticWorkoutCandidate {
  id: number;
  title: string;
  date: string;
  sport: SportType;
  actualDurationSec: number | null;
  actualDistanceM: number | null;
  source?: string | null;
}

export interface SemanticIncomingWorkout {
  date: string;
  sport: SportType;
  durationSec: number;
  distanceM: number | null;
}

/**
 * Détection sémantique d'un doublon inter-sources (ex. même séance importée
 * via fichier .FIT COROS + synchronisée depuis Strava ou GPX).
 * Critères :
 * - Même date (YYYY-MM-DD) et même discipline
 * - Durée dans ±max(120 s, 6%)
 * - Si les deux ont une distance > 100 m : distance dans ±max(250 m, 6%)
 */
export function findSemanticDuplicate(
  incoming: SemanticIncomingWorkout,
  existingSameDayCompleted: SemanticWorkoutCandidate[]
): SemanticWorkoutCandidate | null {
  if (!incoming.durationSec || incoming.durationSec <= 0) return null;

  for (const candidate of existingSameDayCompleted) {
    if (candidate.date !== incoming.date) continue;
    if (candidate.sport !== incoming.sport) continue;

    const candDur = candidate.actualDurationSec ?? 0;
    if (candDur <= 0) continue;

    const maxDurDiff = Math.max(120, Math.max(incoming.durationSec, candDur) * 0.06);
    if (Math.abs(incoming.durationSec - candDur) > maxDurDiff) {
      continue;
    }

    const incDist = incoming.distanceM ?? 0;
    const candDist = candidate.actualDistanceM ?? 0;
    if (incDist > 100 && candDist > 100) {
      const maxDistDiff = Math.max(250, Math.max(incDist, candDist) * 0.06);
      if (Math.abs(incDist - candDist) > maxDistDiff) {
        continue;
      }
    }

    return candidate;
  }

  return null;
}

export interface PlannedWorkoutCandidate {
  id: number;
  title: string;
  plannedDurationSec: number | null;
  plannedDistanceM: number | null;
}

/**
 * Rapprochement intelligent Planifié <-> Réalisé (compatible bi-quotidien) :
 * - S'il n'y a qu'1 séance planifiée ce jour-là dans la même discipline : on la sélectionne.
 * - S'il y en a plusieurs (bi-quotidien), on sélectionne celle dont la durée planifiée
 *   est la plus proche dans une fenêtre de ±35% (ou ±15 min) pour éviter de fusionner la mauvaise séance.
 */
export function pickBestMatchingPlannedWorkout<T extends PlannedWorkoutCandidate>(
  incoming: { durationSec: number; distanceM: number | null },
  plannedCandidates: T[]
): T | null {
  if (plannedCandidates.length === 0) return null;
  if (plannedCandidates.length === 1) return plannedCandidates[0];
  if (!incoming.durationSec || incoming.durationSec <= 0) return null;

  let best: T | null = null;
  let bestScore = Infinity;

  for (const candidate of plannedCandidates) {
    const pDur = candidate.plannedDurationSec ?? 0;
    if (pDur <= 0) continue;
    const diffSec = Math.abs(incoming.durationSec - pDur);
    const maxAllowed = Math.max(900, pDur * 0.35);
    if (diffSec > maxAllowed) continue;

    const relDurScore = diffSec / Math.max(300, pDur);
    let score = relDurScore;

    if (
      incoming.distanceM &&
      incoming.distanceM > 200 &&
      candidate.plannedDistanceM &&
      candidate.plannedDistanceM > 200
    ) {
      const relDistScore =
        Math.abs(incoming.distanceM - candidate.plannedDistanceM) /
        candidate.plannedDistanceM;
      score = relDurScore * 0.6 + relDistScore * 0.4;
    }

    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}
