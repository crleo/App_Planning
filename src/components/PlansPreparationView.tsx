"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { Layers, Plus, Trash2, Sparkles } from "lucide-react";
import {
  addDaysISO,
  diffDaysISO,
  getMondayISO,
  getTodayISO,
  normalizeSportKey,
  ProjectedDayPoint,
} from "@/lib/physiology/plannerEngine";
import type { SportType, UserSettingsData, WorkoutStep } from "@/lib/types";
import {
  accumulateStepsZones,
  finalizePlannedZoneDistribution,
  resolveAthleteZones,
  type ZoneId,
} from "@/lib/zones";
import {
  estimateWorkoutStepsMetrics,
  PhysiologicalThresholds,
  summarizeWorkoutStructure,
  WorkoutStructureBuilder,
} from "./WorkoutStructureBuilder";
import { useIsDarkTheme } from "./ThemeToggle";

interface PlanSummary {
  id: number;
  name: string;
  description: string | null;
  targetRaceName: string;
  targetRaceDate: string;
  status: "standby" | "validated" | "archived";
  sessionCount: number;
  totalPlannedTss: number;
  totalPlannedDurationSec: number;
}

interface PlanBlockItem {
  id: number;
  planId: number;
  name: string;
  focus: string;
  startDate: string;
  weeksCount: number;
  color: string;
  notes: string | null;
  sortOrder: number;
}

interface PlanWorkoutItem {
  id: number;
  planId: number;
  blockId?: number | null;
  scheduledDate: string;
  sport: SportType;
  title: string;
  description: string | null;
  plannedDurationSec: number;
  plannedDistanceM: number;
  estimatedTss: number;
  structureJson: string | null;
}

const BLOCK_PRESETS = [
  {
    focus: "race_10k",
    label: "Spé Allure 10 km",
    defaultName: "Bloc Spé Allure 10 km",
    defaultWeeks: 4,
    color: "#f25c2a",
    desc: "1000m Z3 (> LT2) + Seuil Z2 + EF Z1 + décharge S4",
  },
  {
    focus: "base",
    label: "Base Aérobie",
    defaultName: "Bloc Base Aérobie",
    defaultWeeks: 4,
    color: "#0d9468",
    desc: "Volume Z1 (< LT1) + rappels Tempo Z2 (LT1–LT2)",
  },
  {
    focus: "race_half_marathon",
    label: "Spé Semi / Marathon",
    defaultName: "Bloc Spé Semi / Marathon",
    defaultWeeks: 4,
    color: "#0e5fa8",
    desc: "Blocs allure spécifique Z2 (LT1–LT2) + sorties longues",
  },
  {
    focus: "bike_threshold",
    label: "Seuil / Sweet Spot Vélo",
    defaultName: "Bloc Seuil Vélo",
    defaultWeeks: 4,
    color: "#0284a8",
    desc: "Seuil Z2/Z3 autour de LT2/FTP + endurance Z1",
  },
  {
    focus: "taper",
    label: "Affûtage Pré-Course",
    defaultName: "Bloc Affûtage",
    defaultWeeks: 2,
    color: "#e85d22",
    desc: "Volume réduit (-50%), rappels courts Z3 (> LT2)",
  },
  {
    focus: "custom",
    label: "Bloc personnalisé (vide)",
    defaultName: "Bloc Spécifique",
    defaultWeeks: 4,
    color: "#52657a",
    desc: "Bloc libre à remplir avec vos séances",
  },
] as const;

interface StagedWorkoutTemplate {
  tempId: string;
  sport: SportType;
  title: string;
  description: string;
  steps: WorkoutStep[];
  formulaSummary: string | null;
  durationSec: number;
  distanceM: number;
  estimatedTss: number;
}

const SPORT_LABELS: Record<SportType, { label: string; badge: string }> = {
  run: {
    label: "Course à pied",
    badge: "bg-sky-500/12 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  },
  bike: {
    label: "Cyclisme",
    badge: "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  swim: {
    label: "Natation",
    badge: "bg-cyan-500/12 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300",
  },
  strength: {
    label: "Musculation",
    badge: "bg-orange-500/14 text-orange-700 dark:bg-orange-500/22 dark:text-orange-300",
  },
  mobility: {
    label: "Mobilité",
    badge: "bg-teal-500/12 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
  },
};

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
}

function formatDateFR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function LongTermProjectionChart({
  trajectory,
  todayDate,
  targetRaceDate,
  isDark = false,
}: {
  trajectory: ProjectedDayPoint[];
  todayDate: string;
  targetRaceDate: string;
  isDark?: boolean;
}) {
  const ctlStroke = isDark ? "#3b82f6" : "#0e5fa8";
  const atlStroke = isDark ? "#ff7849" : "#f25c2a";
  const tsbStroke = isDark ? "#10b981" : "#0d9468";
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (trajectory.length < 2) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-slate-500">
        Données insuffisantes pour tracer la courbe de projection.
      </div>
    );
  }

  const width = 920;
  const height = 270;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = trajectory.flatMap((p) => [p.ctl, p.atl, p.tsb]);
  const maxY = Math.max(60, Math.ceil((Math.max(...allValues) + 10) / 10) * 10);
  const minY = Math.min(-30, Math.floor((Math.min(...allValues) - 10) / 10) * 10);
  const rangeY = Math.max(1, maxY - minY);

  const getX = (index: number) =>
    padLeft + (index / Math.max(1, trajectory.length - 1)) * plotW;
  const getY = (val: number) =>
    padTop + ((maxY - val) / rangeY) * plotH;

  const todayIdx = trajectory.findIndex((p) => p.date >= todayDate);
  const splitIdx = todayIdx === -1 ? trajectory.length - 1 : todayIdx;

  const buildPolyline = (
    slice: ProjectedDayPoint[],
    startOffset: number,
    selector: (p: ProjectedDayPoint) => number
  ) =>
    slice
      .map((p, idx) => `${getX(startOffset + idx).toFixed(1)},${getY(selector(p)).toFixed(1)}`)
      .join(" ");

  const pastSlice = trajectory.slice(0, splitIdx + 1);
  const futureSlice = trajectory.slice(splitIdx);

  const zeroY = getY(0);
  const taperTopY = getY(20);
  const taperBottomY = getY(10);

  const activePoint =
    hoverIdx !== null && trajectory[hoverIdx]
      ? trajectory[hoverIdx]
      : trajectory[trajectory.length - 1];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-lg">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Date : {formatDateFR(activePoint.date)}{" "}
            {activePoint.date === targetRaceDate && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px]">
                COMPÉTITION
              </span>
            )}
          </span>
          <span className="text-blue-600 dark:text-blue-400 font-medium">
            Forme (CTL) : {activePoint.ctl}
          </span>
          <span className="text-rose-600 dark:text-rose-400 font-medium">
            Fatigue (ATL) : {activePoint.atl}
          </span>
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
            Fraîcheur (TSB) : {activePoint.tsb > 0 ? `+${activePoint.tsb}` : activePoint.tsb}
          </span>
          <span className="text-slate-600 dark:text-slate-300">
            Charge jour : {activePoint.tssTotal} TSS
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Trait plein : Historique</span>
          <span>Pointillés : Projection</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[600px] select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <rect
            x={padLeft}
            y={Math.min(taperTopY, taperBottomY)}
            width={plotW}
            height={Math.abs(taperBottomY - taperTopY)}
            fill="#10b981"
            fillOpacity={0.12}
          />

          <line
            x1={padLeft}
            y1={zeroY}
            x2={width - padRight}
            y2={zeroY}
            stroke="#94a3b8"
            strokeDasharray="3 3"
            strokeWidth={1}
          />

          {[minY, 0, Math.round(maxY / 2), maxY].map((val) => (
            <text
              key={val}
              x={padLeft - 6}
              y={getY(val) + 4}
              textAnchor="end"
              className="fill-slate-400 text-[10px]"
            >
              {val}
            </text>
          ))}

          {trajectory.map((p, idx) => {
            if (p.tssTotal <= 0) return null;
            const barH = Math.min(plotH * 0.45, (p.tssTotal / 250) * (plotH * 0.45));
            const x = getX(idx);
            return (
              <rect
                key={p.date}
                x={x - 1.5}
                y={height - padBottom - barH}
                width={3}
                height={barH}
                fill={p.isProjection ? "#2b82d4" : "#8ba3ba"}
                fillOpacity={p.isProjection ? 0.38 : 0.3}
              />
            );
          })}

          {todayIdx >= 0 && (
            <g>
              <line
                x1={getX(todayIdx)}
                y1={padTop}
                x2={getX(todayIdx)}
                y2={height - padBottom}
                stroke="#64748b"
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
              <text
                x={getX(todayIdx) + 4}
                y={padTop + 10}
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
              >
                Aujourd&apos;hui
              </text>
            </g>
          )}

          <g>
            <line
              x1={getX(trajectory.length - 1)}
              y1={padTop}
              x2={getX(trajectory.length - 1)}
              y2={height - padBottom}
              stroke="#f25c2a"
              strokeWidth={2}
            />
            <text
              x={getX(trajectory.length - 1) - 6}
              y={padTop + 10}
              textAnchor="end"
              className="fill-orange-600 dark:fill-orange-400 text-[10px] font-bold"
            >
              Course ({formatDateFR(targetRaceDate)})
            </text>
          </g>

          {pastSlice.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke={ctlStroke}
                strokeWidth={2.5}
                points={buildPolyline(pastSlice, 0, (p) => p.ctl)}
              />
              <polyline
                fill="none"
                stroke={atlStroke}
                strokeWidth={2}
                points={buildPolyline(pastSlice, 0, (p) => p.atl)}
              />
              <polyline
                fill="none"
                stroke={tsbStroke}
                strokeWidth={2}
                points={buildPolyline(pastSlice, 0, (p) => p.tsb)}
              />
            </>
          )}

          {futureSlice.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke={ctlStroke}
                strokeWidth={2.5}
                strokeDasharray="6 4"
                points={buildPolyline(futureSlice, splitIdx, (p) => p.ctl)}
              />
              <polyline
                fill="none"
                stroke={atlStroke}
                strokeWidth={2}
                strokeDasharray="6 4"
                points={buildPolyline(futureSlice, splitIdx, (p) => p.atl)}
              />
              <polyline
                fill="none"
                stroke={tsbStroke}
                strokeWidth={2}
                strokeDasharray="6 4"
                points={buildPolyline(futureSlice, splitIdx, (p) => p.tsb)}
              />
            </>
          )}

          {hoverIdx !== null && trajectory[hoverIdx] && (
            <line
              x1={getX(hoverIdx)}
              y1={padTop}
              x2={getX(hoverIdx)}
              y2={height - padBottom}
              stroke="#0f172a"
              strokeOpacity={0.3}
              strokeWidth={1}
            />
          )}

          {trajectory.map((p, idx) => {
            const sliceW = plotW / trajectory.length;
            return (
              <rect
                key={p.date}
                x={getX(idx) - sliceW / 2}
                y={padTop}
                width={Math.max(2, sliceW)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
              />
            );
          })}

          {trajectory.map((p, idx) => {
            const step = Math.max(1, Math.floor(trajectory.length / 8));
            if (idx % step !== 0 && idx !== trajectory.length - 1) return null;
            return (
              <text
                key={p.date}
                x={getX(idx)}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-400 text-[10px]"
              >
                {formatDateFR(p.date)}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default function PlansPreparationView({
  onPlanValidated,
  settings,
}: {
  onPlanValidated?: () => void;
  settings?: UserSettingsData;
}) {
  const isDark = useIsDarkTheme();
  const [mounted, setMounted] = useState(false);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [thresholds, setThresholds] = useState<PhysiologicalThresholds>({
    ftpWatts: settings?.ftpWatts ?? 260,
    thresholdPaceSecPerKm: settings?.thresholdPaceSecPerKm ?? 255,
    lthrBpm: settings?.lthrBpm ?? 172,
    maxHrBpm: settings?.maxHrBpm ?? 192,
    restingHrBpm: settings?.restingHrBpm ?? 48,
    zonesJson: settings?.zonesJson ?? null,
  });
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [planBlocks, setPlanBlocks] = useState<PlanBlockItem[]>([]);
  const [planSessions, setPlanSessions] = useState<PlanWorkoutItem[]>([]);
  const [trajectory, setTrajectory] = useState<ProjectedDayPoint[]>([]);
  const [todayDate, setTodayDate] = useState<string>(getTodayISO());
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Formulaire multi-blocs & filtre résumé zones
  const [showNewBlockForm, setShowNewBlockForm] = useState(false);
  const [blockFocus, setBlockFocus] = useState<string>("race_10k");
  const [blockName, setBlockName] = useState("Bloc Spé Allure 10 km");
  const [blockStartDate, setBlockStartDate] = useState(getMondayISO(getTodayISO()));
  const [blockWeeks, setBlockWeeks] = useState(4);
  const [blockColor, setBlockColor] = useState("#f25c2a");
  const [blockNotes, setBlockNotes] = useState("");
  const [blockAutoFill, setBlockAutoFill] = useState(true);
  const [summaryBlockFilter, setSummaryBlockFilter] = useState<number | "all">("all");

  useEffect(() => {
    setMounted(true);
  }, []);

  const [showNewPlanForm, setShowNewPlanForm] = useState(false);
  const [newPlanName, setNewPlanName] = useState("");
  const [newRaceName, setNewRaceName] = useState("");
  const [newRaceDate, setNewRaceDate] = useState(addDaysISO(getTodayISO(), 84));
  const [newPlanDesc, setNewPlanDesc] = useState("");

  const [stagingTray, setStagingTray] = useState<StagedWorkoutTemplate[]>([]);
  const [activeStagedId, setActiveStagedId] = useState<string | null>(null);

  const [draftSport, setDraftSport] = useState<SportType>("run");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftSteps, setDraftSteps] = useState<WorkoutStep[]>([]);
  const [manualMinutes, setManualMinutes] = useState("");
  const [manualTss, setManualTss] = useState("");

  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || null,
    [plans, selectedPlanId]
  );

  const loadPlansList = useCallback(async (preserveId?: number | null) => {
    const res = await fetch("/api/plans");
    if (!res.ok) return;
    const data = await res.json();
    if (data.settings) {
      setThresholds(data.settings);
    }
    const list: PlanSummary[] = data.plans || [];
    setPlans(list);
    if (preserveId && list.some((p) => p.id === preserveId)) {
      setSelectedPlanId(preserveId);
    } else if (list.length > 0) {
      setSelectedPlanId((prev) =>
        prev && list.some((p) => p.id === prev) ? prev : list[0].id
      );
    } else {
      setSelectedPlanId(null);
    }
  }, []);

  const loadPlanDetails = useCallback(async (planId: number) => {
    const res = await fetch(`/api/plans/${planId}`);
    if (!res.ok) return;
    const data = await res.json();
    const loadedBlocks: PlanBlockItem[] = data.blocks || [];
    setPlanBlocks(loadedBlocks);
    setPlanSessions(data.sessions || []);
    setTrajectory(data.trajectory || []);
    if (data.today) setTodayDate(data.today);

    // Pré-remplir la date de début du prochain bloc juste après le dernier bloc existant
    if (loadedBlocks.length > 0) {
      const last = loadedBlocks[loadedBlocks.length - 1];
      setBlockStartDate(addDaysISO(last.startDate, last.weeksCount * 7));
    } else {
      setBlockStartDate(getMondayISO(data.today || getTodayISO()));
    }
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      await loadPlansList();
      setLoading(false);
    }
    init();
  }, [loadPlansList]);

  useEffect(() => {
    if (selectedPlanId !== null) {
      loadPlanDetails(selectedPlanId);
      setSelectedDates([]);
    }
  }, [selectedPlanId, loadPlanDetails]);

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!newPlanName.trim() || !newRaceName.trim() || !newRaceDate) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newPlanName,
          targetRaceName: newRaceName,
          targetRaceDate: newRaceDate,
          description: newPlanDesc,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setNewPlanName("");
        setNewRaceName("");
        setNewPlanDesc("");
        setShowNewPlanForm(false);
        await loadPlansList(data.plan.id);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePlanStatus(action: "validate" | "standby") {
    if (!selectedPlan) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/plans/${selectedPlan.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await loadPlansList(selectedPlan.id);
        await loadPlanDetails(selectedPlan.id);
        if (onPlanValidated) onPlanValidated();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeletePlan(planId: number) {
    if (!confirm("Supprimer définitivement ce plan et ses séances associées ?")) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/plans/${planId}`, { method: "DELETE" });
      if (res.ok) {
        await loadPlansList(null);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan || !blockName.trim() || !blockStartDate) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/plans/${selectedPlan.id}/blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: blockName.trim(),
          focus: blockFocus,
          startDate: blockStartDate,
          weeksCount: blockWeeks,
          color: blockColor,
          notes: blockNotes.trim() || null,
          autoGenerateSessions: blockAutoFill && blockFocus !== "custom",
        }),
      });
      if (res.ok) {
        setShowNewBlockForm(false);
        setBlockNotes("");
        await loadPlansList(selectedPlan.id);
        await loadPlanDetails(selectedPlan.id);
        if (selectedPlan.status === "validated" && onPlanValidated) {
          onPlanValidated();
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteBlock(block: PlanBlockItem) {
    if (!selectedPlan) return;
    const deleteSessions = window.confirm(
      `Supprimer le bloc « ${block.name} » ?\nCliquez OK pour supprimer aussi ses séances associées, ou Annuler pour annuler.`
    );
    if (!deleteSessions) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/plans/${selectedPlan.id}/blocks?blockId=${block.id}&deleteSessions=1`,
        { method: "DELETE" }
      );
      if (res.ok) {
        if (summaryBlockFilter === block.id) setSummaryBlockFilter("all");
        await loadPlansList(selectedPlan.id);
        await loadPlanDetails(selectedPlan.id);
        if (selectedPlan.status === "validated" && onPlanValidated) {
          onPlanValidated();
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  const athleteZones = useMemo(
    () => resolveAthleteZones(settings ?? thresholds),
    [settings, thresholds]
  );

  const findBlockForDate = useCallback(
    (dateIso: string): PlanBlockItem | null => {
      for (const b of planBlocks) {
        const endIso = addDaysISO(b.startDate, b.weeksCount * 7 - 1);
        if (dateIso >= b.startDate && dateIso <= endIso) return b;
      }
      return null;
    },
    [planBlocks]
  );

  // Résumé du plan : calcul de la répartition par 3 zones (< LT1, LT1–LT2, > LT2)
  const planZoneSummary = useMemo(() => {
    const filtered =
      summaryBlockFilter === "all"
        ? planSessions
        : planSessions.filter((s) => {
            if (s.blockId === summaryBlockFilter) return true;
            const blk = planBlocks.find((b) => b.id === summaryBlockFilter);
            if (!blk) return false;
            const endIso = addDaysISO(blk.startDate, blk.weeksCount * 7 - 1);
            return s.scheduledDate >= blk.startDate && s.scheduledDate <= endIso;
          });

    const buckets: Record<ZoneId, number> = { Z1: 0, Z2: 0, Z3: 0 };
    let totalSessions = 0;
    let totalTss = 0;

    for (const s of filtered) {
      totalSessions++;
      totalTss += s.estimatedTss || 0;
      const sp = normalizeSportKey(s.sport);
      let parsedSteps: WorkoutStep[] | null = null;
      if (s.structureJson) {
        try {
          const parsed = JSON.parse(s.structureJson);
          if (Array.isArray(parsed) && parsed.length > 0 && "durationType" in parsed[0]) {
            parsedSteps = parsed as WorkoutStep[];
          }
        } catch {
          parsedSteps = null;
        }
      }

      if (parsedSteps && parsedSteps.length > 0) {
        accumulateStepsZones(parsedSteps, sp, athleteZones, buckets, 1);
      } else if (s.plannedDurationSec > 0 && (sp === "run" || sp === "bike" || sp === "swim")) {
        // Fallback pour séance endurance sans blocs détaillés : estimation par densité TSS/h
        const tssPerHour = s.estimatedTss / Math.max(0.25, s.plannedDurationSec / 3600);
        const zone: ZoneId = tssPerHour < 62 ? "Z1" : tssPerHour < 90 ? "Z2" : "Z3";
        buckets[zone] += s.plannedDurationSec;
      }
    }

    return {
      distribution: finalizePlannedZoneDistribution(buckets),
      totalSessions,
      totalTss: Math.round(totalTss),
    };
  }, [planSessions, planBlocks, summaryBlockFilter, athleteZones]);

  const liveDraftMetrics = useMemo(
    () => estimateWorkoutStepsMetrics(draftSteps, draftSport, thresholds),
    [draftSteps, draftSport, thresholds]
  );

  function handleAddToStagingTray(e: React.FormEvent) {
    e.preventDefault();
    const formulaSummary = summarizeWorkoutStructure(draftSteps);
    const title =
      draftTitle.trim() ||
      formulaSummary ||
      `${SPORT_LABELS[draftSport].label} structuré`;

    const finalDurationSec =
      manualMinutes && Number(manualMinutes) > 0
        ? Math.round(Number(manualMinutes) * 60)
        : liveDraftMetrics.durationSec > 0
        ? liveDraftMetrics.durationSec
        : 3600;

    const finalTss =
      manualTss && Number(manualTss) > 0
        ? Math.round(Number(manualTss))
        : liveDraftMetrics.estimatedTss > 0
        ? liveDraftMetrics.estimatedTss
        : 50;

    const newItem: StagedWorkoutTemplate = {
      tempId: `tpl_${Date.now()}`,
      sport: draftSport,
      title,
      description: draftDescription.trim(),
      steps: [...draftSteps],
      formulaSummary,
      durationSec: finalDurationSec,
      distanceM: liveDraftMetrics.distanceM,
      estimatedTss: finalTss,
    };
    setStagingTray((prev) => [...prev, newItem]);
    setActiveStagedId(newItem.tempId);
    setDraftTitle("");
    setDraftDescription("");
    setManualMinutes("");
    setManualTss("");
  }

  function toggleDateSelection(dateISO: string) {
    setSelectedDates((prev) =>
      prev.includes(dateISO) ? prev.filter((d) => d !== dateISO) : [...prev, dateISO]
    );
  }

  function applyWeeklyRepeatFromFirstSelected() {
    if (!selectedPlan || selectedDates.length === 0) return;
    const baseDate = [...selectedDates].sort()[0];
    const limitDate = addDaysISO(selectedPlan.targetRaceDate, -7);
    const generated: string[] = [];
    let cursor = baseDate;
    while (cursor <= limitDate) {
      generated.push(cursor);
      cursor = addDaysISO(cursor, 7);
    }
    setSelectedDates(Array.from(new Set([...selectedDates, ...generated])));
  }

  async function handleBatchAssign() {
    if (!selectedPlan || !activeStagedId || selectedDates.length === 0) return;
    const template = stagingTray.find((t) => t.tempId === activeStagedId);
    if (!template) return;

    setSubmitting(true);
    try {
      const payload = selectedDates.sort().map((date) => {
        const blk = findBlockForDate(date);
        return {
          scheduledDate: date,
          sport: template.sport,
          title: template.title,
          description: template.description,
          plannedDurationSec: template.durationSec,
          plannedDistanceM: template.distanceM,
          estimatedTss: template.estimatedTss,
          structureJson: template.steps.length > 0 ? JSON.stringify(template.steps) : undefined,
          blockId: blk?.id ?? null,
        };
      });

      const res = await fetch(`/api/plans/${selectedPlan.id}/workouts/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessions: payload }),
      });

      if (res.ok) {
        setSelectedDates([]);
        await loadPlansList(selectedPlan.id);
        await loadPlanDetails(selectedPlan.id);
        if (selectedPlan.status === "validated" && onPlanValidated) {
          onPlanValidated();
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemovePlanSession(sessionId: number) {
    if (!selectedPlan) return;
    const res = await fetch(
      `/api/plans/${selectedPlan.id}/workouts/batch?sessionId=${sessionId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await loadPlansList(selectedPlan.id);
      await loadPlanDetails(selectedPlan.id);
      if (selectedPlan.status === "validated" && onPlanValidated) {
        onPlanValidated();
      }
    }
  }

  const calendarWeeks = useMemo(() => {
    if (!selectedPlan) return [];
    const startMonday = getMondayISO(todayDate);
    const endDate =
      selectedPlan.targetRaceDate >= todayDate
        ? selectedPlan.targetRaceDate
        : addDaysISO(todayDate, 28);
    const totalWeeks = Math.min(
      36,
      Math.max(4, Math.ceil((diffDaysISO(startMonday, endDate) + 1) / 7))
    );

    const weeks: string[][] = [];
    for (let w = 0; w < totalWeeks; w++) {
      const days: string[] = [];
      for (let d = 0; d < 7; d++) {
        days.push(addDaysISO(startMonday, w * 7 + d));
      }
      weeks.push(days);
    }
    return weeks;
  }, [selectedPlan, todayDate]);

  const raceDayPoint =
    trajectory.length > 0 ? trajectory[trajectory.length - 1] : null;
  const daysToRace = selectedPlan
    ? diffDaysISO(todayDate, selectedPlan.targetRaceDate)
    : 0;

  if (loading) {
    return (
      <div className="p-6 text-sm text-slate-500">
        Chargement de l&apos;espace de planification...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Sélecteur multi-plans parallèles */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Préparation de Plans & Projection Long Terme
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Simulez plusieurs scénarios en mode Standby avant de les valider dans votre calendrier réel.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowNewPlanForm((v) => !v)}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition self-start"
          >
            {showNewPlanForm ? "Fermer" : "+ Nouveau plan parallèle"}
          </button>
        </div>

        {showNewPlanForm && (
          <form
            onSubmit={handleCreatePlan}
            className="mb-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nom du scénario
              </label>
              <input
                type="text"
                required
                placeholder="ex: Prépa Triathlon L - Volume"
                value={newPlanName}
                onChange={(e) => setNewPlanName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Compétition cible
              </label>
              <input
                type="text"
                required
                placeholder="ex: Half-Ironman"
                value={newRaceName}
                onChange={(e) => setNewRaceName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                Date d&apos;échéance
              </label>
              <input
                type="date"
                required
                value={newRaceDate}
                onChange={(e) => setNewRaceDate(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-1.5 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition"
              >
                Créer en Standby
              </button>
            </div>
          </form>
        )}

        {plans.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-500">
            Aucun plan créé. Cliquez sur « + Nouveau plan parallèle » pour démarrer une simulation.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {plans.map((p) => {
              const isSelected = p.id === selectedPlanId;
              const isValidated = p.status === "validated";
              const dLeft = diffDaysISO(todayDate, p.targetRaceDate);

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlanId(p.id)}
                  className={`text-left p-3.5 rounded-xl border transition ${
                    isSelected
                      ? "border-blue-500 bg-blue-50/40 dark:bg-blue-950/30 ring-1 ring-blue-500"
                      : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {p.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                        isValidated
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      {isValidated ? "Validé" : "Standby"}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Objectif : <strong>{p.targetRaceName}</strong> ({formatDateFR(p.targetRaceDate)} •{" "}
                    {dLeft >= 0 ? `J-${dLeft}` : `J+${Math.abs(dLeft)}`})
                  </div>

                  <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{p.sessionCount} séances</span>
                    <span>{formatDuration(p.totalPlannedDurationSec)}</span>
                    <span>{p.totalPlannedTss} TSS</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedPlan && (
        <>
          {/* Courbe de projection long terme CTL / ATL / TSB */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {selectedPlan.name}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      selectedPlan.status === "validated"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    }`}
                  >
                    {selectedPlan.status === "validated"
                      ? "Validé (actif dans le planning)"
                      : "En Standby (prédiction uniquement)"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Échéance : <strong>{selectedPlan.targetRaceName}</strong> le{" "}
                  {formatDateFR(selectedPlan.targetRaceDate)} (
                  {daysToRace >= 0 ? `dans ${daysToRace} jours` : "échéance passée"})
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedPlan.status === "standby" ? (
                  <button
                    type="button"
                    disabled={submitting || planSessions.length === 0}
                    onClick={() => handleTogglePlanStatus("validate")}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition"
                  >
                    Valider le plan ({planSessions.length} séances → Planning)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleTogglePlanStatus("standby")}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition"
                  >
                    Repasser en Standby (retirer les séances futures)
                  </button>
                )}

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDeletePlan(selectedPlan.id)}
                  className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium transition"
                >
                  Supprimer
                </button>
              </div>
            </div>

            {raceDayPoint && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Forme projetée (CTL Course)
                  </div>
                  <div className="text-lg font-bold text-blue-600 dark:text-blue-400">
                    {raceDayPoint.ctl}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fatigue projetée (ATL Course)
                  </div>
                  <div className="text-lg font-bold text-rose-600 dark:text-rose-400">
                    {raceDayPoint.atl}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fraîcheur (TSB Course)
                  </div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {raceDayPoint.tsb > 0 ? `+${raceDayPoint.tsb}` : raceDayPoint.tsb}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {raceDayPoint.tsb >= 10 && raceDayPoint.tsb <= 22
                      ? "Affûtage optimal (+10 à +20)"
                      : raceDayPoint.tsb < 0
                      ? "Attention : fatigue résiduelle"
                      : "Fraîcheur élevée"}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Volume total du plan
                  </div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    {formatDuration(selectedPlan.totalPlannedDurationSec)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {selectedPlan.totalPlannedTss} TSS cumulés
                  </div>
                </div>
              </div>
            )}

            <LongTermProjectionChart
              trajectory={trajectory}
              todayDate={todayDate}
              targetRaceDate={selectedPlan.targetRaceDate}
              isDark={isDark}
            />
          </div>

          {/* Architecture Multi-Blocs + Résumé de plan (Diagramme répartition zones d'allures) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Blocs d'entraînement spécifiques */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Layers className="h-4 w-4 text-sky-500" />
                    Blocs d&apos;entraînement du plan ({planBlocks.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Enchaînez plusieurs blocs (ex. Base 4 sem. → Spé 10 km 4 sem. → Affûtage 2 sem.)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowNewBlockForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {showNewBlockForm ? "Fermer" : "Ajouter un bloc"}
                </button>
              </div>

              {showNewBlockForm && (
                <form
                  onSubmit={(e) => void handleCreateBlock(e)}
                  className="space-y-3 rounded-xl border border-sky-500/40 bg-slate-50 p-3.5 text-xs dark:bg-slate-950/70"
                >
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Type de bloc spécifique
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {BLOCK_PRESETS.map((preset) => (
                        <button
                          key={preset.focus}
                          type="button"
                          onClick={() => {
                            setBlockFocus(preset.focus);
                            setBlockName(preset.defaultName);
                            setBlockWeeks(preset.defaultWeeks);
                            setBlockColor(preset.color);
                            setBlockAutoFill(preset.focus !== "custom");
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            blockFocus === preset.focus
                              ? "border-sky-500 bg-sky-500 text-white"
                              : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                        Nom du bloc
                      </label>
                      <input
                        type="text"
                        required
                        value={blockName}
                        onChange={(e) => setBlockName(e.target.value)}
                        placeholder="ex. Bloc 4 sem. Spé Allure 10 km"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                        Début (semaine du)
                      </label>
                      <input
                        type="date"
                        required
                        value={blockStartDate}
                        onChange={(e) => setBlockStartDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                        Semaines
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={blockWeeks}
                        onChange={(e) =>
                          setBlockWeeks(Math.max(1, Math.min(16, Number(e.target.value) || 1)))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {blockFocus !== "custom" && (
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-200">
                      <input
                        type="checkbox"
                        checked={blockAutoFill}
                        onChange={(e) => setBlockAutoFill(e.target.checked)}
                        className="h-4 w-4 rounded"
                      />
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <span>
                        Générer automatiquement les séances du bloc calibrées sur mes 3 zones (&lt; LT1 / LT1–LT2 / &gt; LT2)
                      </span>
                    </label>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewBlockForm(false)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {submitting ? "Création..." : "Créer le bloc"}
                    </button>
                  </div>
                </form>
              )}

              {planBlocks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-slate-700">
                  Aucun bloc défini. Cliquez sur <strong>+ Ajouter un bloc</strong> pour structurer
                  votre plan en phases (ex. Base Aérobie → Spé Allure 10 km → Affûtage).
                </div>
              ) : (
                <div className="space-y-2">
                  {planBlocks.map((b, bIdx) => {
                    const endDate = addDaysISO(b.startDate, b.weeksCount * 7 - 1);
                    const countInBlock = planSessions.filter(
                      (s) =>
                        s.blockId === b.id ||
                        (s.scheduledDate >= b.startDate && s.scheduledDate <= endDate)
                    ).length;
                    const isFiltered = summaryBlockFilter === b.id;

                    return (
                      <div
                        key={b.id}
                        onClick={() =>
                          setSummaryBlockFilter(isFiltered ? "all" : b.id)
                        }
                        style={{ borderLeftColor: b.color }}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-l-4 p-3 transition ${
                          isFiltered
                            ? "border-sky-500 bg-sky-500/10"
                            : "border-slate-200 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/60"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              Bloc {bIdx + 1}
                            </span>
                            <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                              {b.name}
                            </span>
                            <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                              • {b.weeksCount} sem.
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Du {formatDateFR(b.startDate)} au {formatDateFR(endDate)} •{" "}
                            <strong>{countInBlock}</strong> séance(s)
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteBlock(b);
                          }}
                          title="Supprimer ce bloc et ses séances"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Résumé de plan : Diagramme de répartition des zones d'allures / intensités */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:col-span-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Résumé du plan — Répartition des zones d&apos;allures
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {planZoneSummary.totalSessions} séance(s) •{" "}
                    {formatDuration(planZoneSummary.distribution.totalSeconds)} d&apos;endurance •{" "}
                    {planZoneSummary.totalTss} TSS
                  </p>
                </div>

                {planBlocks.length > 0 && (
                  <select
                    value={summaryBlockFilter}
                    onChange={(e) =>
                      setSummaryBlockFilter(
                        e.target.value === "all" ? "all" : Number(e.target.value)
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="all">Tout le plan</option>
                    {planBlocks.map((b, i) => (
                      <option key={b.id} value={b.id}>
                        Bloc {i + 1} : {b.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {planZoneSummary.distribution.totalSeconds === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                  Ajoutez des séances structurées ou un bloc pré-rempli pour visualiser le diagramme
                  du temps passé dans chaque zone (Z1 &lt; LT1, Z2 LT1–LT2, Z3 &gt; LT2).
                </div>
              ) : (
                <>
                  <div className="h-48 w-full min-w-0">
                    {mounted && (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={planZoneSummary.distribution.zones}
                          margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={isDark ? "#283546" : "#e2e8f0"}
                          />
                          <XAxis
                            dataKey="shortLabel"
                            tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                          />
                          <YAxis
                            unit="%"
                            domain={[0, 100]}
                            tick={{ fill: isDark ? "#9fb0c3" : "#475569", fontSize: 12 }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: isDark ? "#18212C" : "#ffffff",
                              borderColor: isDark ? "#283546" : "#e2e8f0",
                              color: isDark ? "#f1f5f9" : "#0f172a",
                              borderRadius: "0.75rem",
                              fontSize: "12px",
                            }}
                            formatter={(value, _name, item) => {
                              const payload = item?.payload as
                                | { seconds: number; percent: number }
                                | undefined;
                              return [
                                `${value}% (${formatDuration(payload?.seconds ?? 0)})`,
                                "Temps en zone",
                              ];
                            }}
                          />
                          <Bar dataKey="percent" radius={[6, 6, 0, 0]} maxBarSize={64}>
                            {planZoneSummary.distribution.zones.map((z) => (
                              <Cell key={z.zone} fill={isDark ? z.darkColor : z.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  {/* Détail chiffré temps exact par zone (modèle 3 zones) */}
                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    {planZoneSummary.distribution.zones.map((z) => (
                      <div
                        key={z.zone}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 dark:border-slate-800 dark:bg-slate-950/70"
                      >
                        <div className="flex items-center justify-center gap-1.5 font-bold text-slate-900 dark:text-white">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: isDark ? z.darkColor : z.color }}
                          />
                          {z.shortLabel}
                        </div>
                        <div className="mt-0.5 font-mono text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          {formatDuration(z.seconds)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">{z.percent}%</div>
                      </div>
                    ))}
                  </div>

                  {/* Repère polarisation 80/20 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] dark:bg-slate-950/60">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Z1 (&lt; LT1) : <strong className="font-mono">{planZoneSummary.distribution.lowPct}%</strong>
                    </span>
                    <span className="text-sky-600 dark:text-sky-300">
                      Z2 (LT1–LT2) : <strong className="font-mono">{planZoneSummary.distribution.moderatePct}%</strong>
                    </span>
                    <span className="text-orange-600 dark:text-orange-400">
                      Z3 (&gt; LT2) : <strong className="font-mono">{planZoneSummary.distribution.highPct}%</strong>
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Pré-remplissage en lot avec le nouveau modèle structuré */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Étape 1
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Créer des séances types structurées
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Définissez vos répétitions indentées et allures en min/km, puis ajoutez la séance au panier.
                </p>
              </div>

              <form onSubmit={handleAddToStagingTray} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Discipline
                    </label>
                    <select
                      value={draftSport}
                      onChange={(e) => setDraftSport(e.target.value as SportType)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="run">Course à pied</option>
                      <option value="bike">Cyclisme</option>
                      <option value="swim">Natation</option>
                      <option value="strength">Musculation</option>
                    </select>
                  </div>

                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Titre de la séance
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-rempli ou ex: 3 × (10min @ 3:55/km / récup 2min)"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {draftSport !== "strength" && draftSport !== "mobility" ? (
                  <WorkoutStructureBuilder
                    sport={draftSport}
                    steps={draftSteps}
                    onChange={setDraftSteps}
                    onSuggestTitle={(suggested) => {
                      if (!draftTitle.trim()) setDraftTitle(suggested);
                    }}
                    thresholds={thresholds}
                    settings={settings}
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950/50">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Durée (min)
                      </label>
                      <input
                        type="number"
                        min={10}
                        placeholder="45"
                        value={manualMinutes}
                        onChange={(e) => setManualMinutes(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        TSS estimé
                      </label>
                      <input
                        type="number"
                        min={5}
                        placeholder="35"
                        value={manualTss}
                        onChange={(e) => setManualTss(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <input
                    type="text"
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Consignes optionnelles (ravitaillement, terrain, cadence...)"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-3 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-semibold transition"
                >
                  + Ajouter cette séance au panier
                </button>
              </form>

              {/* Panier de séances prêtes à placer */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Panier de séances ({stagingTray.length}) — cliquez pour sélectionner :
                </div>

                {stagingTray.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    Votre panier est vide. Créez une ou plusieurs séances ci-dessus.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {stagingTray.map((item) => {
                      const active = item.tempId === activeStagedId;
                      return (
                        <div
                          key={item.tempId}
                          onClick={() => setActiveStagedId(item.tempId)}
                          className={`cursor-pointer p-2.5 rounded-lg border flex items-center justify-between gap-2 transition ${
                            active
                              ? "border-blue-500 bg-blue-50/60 dark:bg-blue-950/40"
                              : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  SPORT_LABELS[item.sport].badge
                                }`}
                              >
                                {SPORT_LABELS[item.sport].label}
                              </span>
                              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {item.title}
                              </span>
                            </div>
                            {item.formulaSummary && item.formulaSummary !== item.title && (
                              <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300 truncate mt-0.5">
                                {item.formulaSummary}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {formatDuration(item.durationSec)}
                              {item.distanceM > 0
                                ? ` • ${(item.distanceM / 1000).toFixed(1)} km`
                                : ""}{" "}
                              • {item.estimatedTss} TSS
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStagingTray((prev) =>
                                prev.filter((t) => t.tempId !== item.tempId)
                              );
                              if (activeStagedId === item.tempId) setActiveStagedId(null);
                            }}
                            className="text-xs text-slate-400 hover:text-rose-500 px-1.5"
                          >
                            Suppr.
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Étape 2 : Grille calendrier multi-sélection */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Étape 2
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Placer sur le calendrier jusqu&apos;à la compétition
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sélectionnez une séance dans le panier, cochez les dates puis placez-la.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedDates.length > 0 && (
                    <button
                      type="button"
                      onClick={applyWeeklyRepeatFromFirstSelected}
                      className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-medium transition"
                    >
                      Répéter chaque semaine
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={
                      submitting || !activeStagedId || selectedDates.length === 0
                    }
                    onClick={handleBatchAssign}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold transition"
                  >
                    Placer sur {selectedDates.length} date(s)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>

              <div className="space-y-1.5 max-h-[580px] overflow-y-auto pr-1">
                {calendarWeeks.map((weekDays) => {
                  const weekBlock = findBlockForDate(weekDays[0]);
                  return (
                    <div key={weekDays[0]} className="space-y-1">
                      {weekBlock && (
                        <div
                          style={{ borderLeftColor: weekBlock.color }}
                          className="flex items-center justify-between rounded-md border-l-4 bg-slate-100/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
                        >
                          <span>{weekBlock.name}</span>
                          <span className="opacity-70">Sem. du {formatDateFR(weekDays[0])}</span>
                        </div>
                      )}
                      <div className="grid grid-cols-7 gap-1">
                    {weekDays.map((dayISO) => {
                      const isSelected = selectedDates.includes(dayISO);
                      const isRaceDay = dayISO === selectedPlan.targetRaceDate;
                      const isPast = dayISO < todayDate;
                      const daySessions = planSessions.filter(
                        (s) => s.scheduledDate === dayISO
                      );

                      return (
                        <div
                          key={dayISO}
                          onClick={() => {
                            if (!isPast) toggleDateSelection(dayISO);
                          }}
                          className={`min-h-[84px] p-1.5 rounded-lg border text-left transition flex flex-col justify-between ${
                            isPast
                              ? "bg-slate-50/50 dark:bg-slate-900/40 border-slate-100 dark:border-slate-800/50 opacity-50 cursor-not-allowed"
                              : isSelected
                              ? "border-blue-500 bg-blue-50 dark:bg-blue-950/50 ring-1 ring-blue-500 cursor-pointer"
                              : isRaceDay
                              ? "border-amber-400 bg-amber-50/60 dark:bg-amber-950/30 cursor-pointer"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span
                              className={`font-semibold ${
                                dayISO === todayDate
                                  ? "text-blue-600 dark:text-blue-400 underline"
                                  : "text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {dayISO.slice(8, 10)}/{dayISO.slice(5, 7)}
                            </span>
                            {isRaceDay && (
                              <span className="px-1 rounded bg-amber-500 text-white text-[9px] font-bold">
                                COURSE
                              </span>
                            )}
                          </div>

                          <div className="space-y-1 mt-1">
                            {daySessions.map((s) => {
                              const sp = normalizeSportKey(s.sport);
                              const formula = summarizeWorkoutStructure(s.structureJson);
                              return (
                                <div
                                  key={s.id}
                                  onClick={(e) => e.stopPropagation()}
                                  title={formula ? `${s.title} — ${formula}` : s.title}
                                  className={`group relative px-1.5 py-0.5 rounded text-[10px] leading-tight ${
                                    SPORT_LABELS[sp]?.badge ||
                                    "bg-slate-100 text-slate-800"
                                  }`}
                                >
                                  <div className="font-medium truncate pr-3">{s.title}</div>
                                  <div className="text-[9px] opacity-80">
                                    {formatDuration(s.plannedDurationSec)} • {s.estimatedTss} TSS
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePlanSession(s.id)}
                                    className="opacity-0 group-hover:opacity-100 absolute top-0.5 right-1 text-[10px] font-bold hover:text-rose-600"
                                    title="Retirer du plan"
                                  >
                                    ×
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}