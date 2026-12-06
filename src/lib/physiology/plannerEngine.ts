export type SportType = "bike" | "run" | "swim" | "strength" | "mobility";

export interface StructuredBlock {
  id: string;
  type: "warmup" | "work" | "recovery" | "cooldown";
  repeats: number;
  durationMin: number;
  distanceM?: number;
  intensityPct: number;
  notes?: string;
}

export interface DailyLoadInput {
  date: string;
  sport: SportType;
  durationSec: number;
  distanceM: number;
  tss: number;
  isSimulated?: boolean;
}

export interface WeeklyVolumeSummary {
  weekStart: string;
  weekEnd: string;
  totalDurationSec: number;
  totalTss: number;
  totalDistanceM: number;
  sessionCount: number;
  bySportDurationSec: Record<SportType, number>;
  bySportDistanceM: Record<SportType, number>;
  bySportTss: Record<SportType, number>;
  rampRatePct: number | null;
}

export interface ProjectedDayPoint {
  date: string;
  tssReal: number;
  tssSimulated: number;
  tssTotal: number;
  ctl: number;
  atl: number;
  tsb: number;
  isProjection: boolean;
}

export function parseISODateUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatISODateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const dt = parseISODateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatISODateUTC(dt);
}

export function diffDaysISO(startStr: string, endStr: string): number {
  const start = parseISODateUTC(startStr).getTime();
  const end = parseISODateUTC(endStr).getTime();
  return Math.round((end - start) / 86_400_000);
}

export function getMondayISO(dateStr: string): string {
  const dt = parseISODateUTC(dateStr);
  const day = dt.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return formatISODateUTC(dt);
}

export function normalizeSportKey(raw: string): SportType {
  const s = (raw || "").toLowerCase();
  if (s === "bike" || s === "cycling") return "bike";
  if (s === "run" || s === "running") return "run";
  if (s === "swim" || s === "swimming") return "swim";
  if (s === "mobility" || s === "yoga" || s === "stretching") return "mobility";
  return "strength";
}

export function formatBlocksSummary(rawJson: string | null): string | null {
  if (!rawJson) return null;
  try {
    const blocks = JSON.parse(rawJson) as StructuredBlock[];
    if (!Array.isArray(blocks) || blocks.length === 0) return null;
    const labels: Record<StructuredBlock["type"], string> = {
      warmup: "Échauffement",
      work: "Travail",
      recovery: "Récup",
      cooldown: "Retour au calme",
    };
    return blocks
      .map(
        (b) =>
          `${labels[b.type] || b.type}: ${b.repeats}x${b.durationMin}min @ ${b.intensityPct}%`
      )
      .join(" | ");
  } catch {
    return null;
  }
}

export function estimateSessionMetricsFromBlocks(
  sport: SportType,
  blocks: StructuredBlock[]
): {
  durationSec: number;
  distanceM: number;
  estimatedTss: number;
} {
  let totalDurationSec = 0;
  let totalDistanceM = 0;
  let weightedIntensityTime = 0;

  for (const block of blocks) {
    const reps = Math.max(1, Number(block.repeats) || 1);
    const blockSec = Math.max(0, (Number(block.durationMin) || 0) * 60) * reps;
    const blockDist = Math.max(0, Number(block.distanceM) || 0) * reps;
    const intensityFactor = Math.max(0.3, (Number(block.intensityPct) || 65) / 100);

    totalDurationSec += blockSec;
    totalDistanceM += blockDist;
    weightedIntensityTime += blockSec * Math.pow(intensityFactor, 2);
  }

  const sportMultiplier: Record<SportType, number> = {
    bike: 1.0,
    run: 1.08,
    swim: 0.95,
    strength: 0.72,
    mobility: 0.35,
  };

  const rawTss = (weightedIntensityTime / 3600) * 100 * sportMultiplier[sport];

  return {
    durationSec: Math.round(totalDurationSec),
    distanceM: Math.round(totalDistanceM),
    estimatedTss: Math.round(rawTss),
  };
}

export function computeHistoricalWeeklyVolumes(
  sessions: DailyLoadInput[],
  referenceTodayISO: string = getTodayISO(),
  weeksCount: number = 12
): WeeklyVolumeSummary[] {
  const currentMonday = getMondayISO(referenceTodayISO);
  const firstMonday = addDaysISO(currentMonday, -(weeksCount - 1) * 7);

  const weekMap = new Map<string, WeeklyVolumeSummary>();

  for (let w = 0; w < weeksCount; w++) {
    const monday = addDaysISO(firstMonday, w * 7);
    weekMap.set(monday, {
      weekStart: monday,
      weekEnd: addDaysISO(monday, 6),
      totalDurationSec: 0,
      totalTss: 0,
      totalDistanceM: 0,
      sessionCount: 0,
      bySportDurationSec: { bike: 0, run: 0, swim: 0, strength: 0, mobility: 0 },
      bySportDistanceM: { bike: 0, run: 0, swim: 0, strength: 0, mobility: 0 },
      bySportTss: { bike: 0, run: 0, swim: 0, strength: 0, mobility: 0 },
      rampRatePct: null,
    });
  }

  for (const s of sessions) {
    const monday = getMondayISO(s.date);
    const bucket = weekMap.get(monday);
    if (!bucket) continue;

    const sport = normalizeSportKey(s.sport);
    bucket.totalDurationSec += s.durationSec;
    bucket.totalTss += s.tss;
    bucket.totalDistanceM += s.distanceM || 0;
    bucket.sessionCount += 1;

    bucket.bySportDurationSec[sport] += s.durationSec;
    bucket.bySportDistanceM[sport] += s.distanceM || 0;
    bucket.bySportTss[sport] += s.tss;
  }

  const ordered = Array.from(weekMap.values()).sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart)
  );

  for (let i = 1; i < ordered.length; i++) {
    const prevDuration = ordered[i - 1].totalDurationSec;
    const currDuration = ordered[i].totalDurationSec;
    ordered[i].rampRatePct =
      prevDuration > 0
        ? Math.round(((currDuration - prevDuration) / prevDuration) * 100)
        : null;
  }

  return ordered;
}

export function simulatePlanTrajectory(params: {
  historyStartDate: string;
  todayDate: string;
  targetRaceDate: string;
  realWorkouts: DailyLoadInput[];
  standbyPlanWorkouts: DailyLoadInput[];
}): ProjectedDayPoint[] {
  const {
    historyStartDate,
    todayDate,
    targetRaceDate,
    realWorkouts,
    standbyPlanWorkouts,
  } = params;

  const realByDay = new Map<string, number>();
  const simByDay = new Map<string, number>();

  for (const w of realWorkouts) {
    realByDay.set(w.date, (realByDay.get(w.date) || 0) + (w.tss || 0));
  }

  for (const w of standbyPlanWorkouts) {
    simByDay.set(w.date, (simByDay.get(w.date) || 0) + (w.tss || 0));
  }

  const effectiveEnd = targetRaceDate >= todayDate ? targetRaceDate : todayDate;
  const totalDays = Math.max(1, diffDaysISO(historyStartDate, effectiveEnd));

  let ctl = 0;
  let atl = 0;
  const points: ProjectedDayPoint[] = [];

  for (let i = 0; i <= totalDays; i++) {
    const dateStr = addDaysISO(historyStartDate, i);
    const isProjection = dateStr >= todayDate;

    const tsb = Number((ctl - atl).toFixed(1));
    const tssReal = Math.round(realByDay.get(dateStr) || 0);
    const tssSimulated = isProjection ? Math.round(simByDay.get(dateStr) || 0) : 0;
    const tssTotal = tssReal + tssSimulated;

    ctl = ctl + (tssTotal - ctl) / 42;
    atl = atl + (tssTotal - atl) / 7;

    points.push({
      date: dateStr,
      tssReal,
      tssSimulated,
      tssTotal,
      ctl: Number(ctl.toFixed(1)),
      atl: Number(atl.toFixed(1)),
      tsb,
      isProjection,
    });
  }

  return points;
}