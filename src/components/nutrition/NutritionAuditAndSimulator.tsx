"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  Check,
  FlaskConical,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
} from "lucide-react";
import {
  computeDej,
  mergeDejConstants,
  type BiologicalSex,
  type DejComputationResult,
  type DejPhysioConstants,
  type OtherMetActivityInput,
  type PeriodMode,
  type PosturalProfile,
  type RideSessionInput,
  type RunCalculationMethod,
  type RunSessionInput,
  type StrengthIntensity,
  type StrengthSessionInput,
  type StrengthZone,
  type TefMode,
} from "@/lib/nutrition/dej-engine";
import type { ResolvedDayNutrition } from "@/lib/nutrition/daily-resolver";
import type {
  NutritionExtraMetActivity,
  NutritionSettingsData,
} from "@/lib/types";
import { CompendiumPickerModal } from "./CompendiumPickerModal";
import { DejBreakdownBarChart, MacroDonutChart } from "./NutritionCharts";

interface NutritionAuditAndSimulatorProps {
  activeDay: ResolvedDayNutrition;
  nutritionSettings: NutritionSettingsData;
  defaultWeightKg: number;
  onSettingsUpdated: (
    next: NutritionSettingsData,
    nextWeightKg?: number
  ) => void;
}

export function NutritionAuditAndSimulator({
  activeDay,
  nutritionSettings,
  defaultWeightKg,
  onSettingsUpdated,
}: NutritionAuditAndSimulatorProps) {
  const [simulatorActive, setSimulatorActive] = useState(false);
  const [showMetModal, setShowMetModal] = useState(false);

  // --- État du Simulateur libre (Bac à sable Excel v4) ---
  const [simPeriod, setSimPeriod] = useState<PeriodMode>("day");
  const [simSex, setSimSex] = useState<BiologicalSex>(nutritionSettings.sex);
  const [simBirthDate, setSimBirthDate] = useState(nutritionSettings.birthDate);
  const [simWeight, setSimWeight] = useState(String(activeDay.weightKg));
  const [simHeight, setSimHeight] = useState(String(nutritionSettings.heightCm));
  const [simPosture, setSimPosture] = useState<PosturalProfile>(
    activeDay.posturalProfile
  );
  const [simSteps, setSimSteps] = useState(String(activeDay.steps));
  const [simTefMode, setSimTefMode] = useState<TefMode>("fixed_point");
  const [simProt, setSimProt] = useState("115");
  const [simCarbsMeal, setSimCarbsMeal] = useState("480");
  const [simCarbsEffort, setSimCarbsEffort] = useState("120");
  const [simFat, setSimFat] = useState("82");
  const [simRuns, setSimRuns] = useState<RunSessionInput[]>([
    {
      id: "sim-run-1",
      label: "Course 1",
      paceMin: 4,
      paceSec: 39,
      avgHr: 152,
      hours: 0,
      minutes: 50,
    },
  ]);
  const [simRides, setSimRides] = useState<RideSessionInput[]>([
    {
      id: "sim-ride-1",
      label: "Vélo 1",
      avgWatts: 200,
      hours: 1,
      minutes: 0,
    },
  ]);
  const [simStrength, setSimStrength] = useState<StrengthSessionInput[]>([
    {
      id: "sim-str-1",
      label: "Bas du corps",
      zone: "lower",
      intensity: "Intense",
      hours: 0,
      minutes: 45,
    },
  ]);
  const [simOtherMet, setSimOtherMet] = useState<OtherMetActivityInput[]>([]);

  // --- État Éditeur Profil & Constantes Physiologiques ---
  const mergedConstants = useMemo(
    () => mergeDejConstants(nutritionSettings.constantsJson),
    [nutritionSettings.constantsJson]
  );

  const [profSex, setProfSex] = useState<BiologicalSex>(nutritionSettings.sex);
  const [profBirthDate, setProfBirthDate] = useState(
    nutritionSettings.birthDate
  );
  const [profHeightCm, setProfHeightCm] = useState(
    String(nutritionSettings.heightCm)
  );
  const [profWeightKg, setProfWeightKg] = useState(String(defaultWeightKg));
  const [profPosture, setProfPosture] = useState<PosturalProfile>(
    nutritionSettings.posturalProfile
  );
  const [profDefaultSteps, setProfDefaultSteps] = useState(
    String(nutritionSettings.defaultDailySteps ?? 0)
  );
  const [profAutoDeductSteps, setProfAutoDeductSteps] = useState(
    Boolean(nutritionSettings.autoDeductSportSteps ?? true)
  );
  const [profTargetDelta, setProfTargetDelta] = useState(
    String(nutritionSettings.defaultTargetDeltaKcal)
  );

  const [constState, setConstState] =
    useState<DejPhysioConstants>(mergedConstants);
  const [constDraft, setConstDraft] = useState<Record<string, string>>(() => ({
    margariaCr: String(mergedConstants.margariaCr),
    grossEfficiency: String(mergedConstants.grossEfficiency),
    strideFactor: String(mergedConstants.strideFactor),
    walkNetCost: String(mergedConstants.walkNetCost),
    stepsThreshold: String(mergedConstants.stepsThreshold),
    targetProtGKg: String(mergedConstants.targetProtGKg),
    targetFatGKg: String(mergedConstants.targetFatGKg),
    minFatPctDej: String(mergedConstants.minFatPctDej),
    metLowerMod: String(mergedConstants.metLowerMod),
    metLowerInt: String(mergedConstants.metLowerInt),
    metUpperMod: String(mergedConstants.metUpperMod),
    metUpperInt: String(mergedConstants.metUpperInt),
    epocLowerInt: String(mergedConstants.epocLowerInt),
  }));
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const syncDraftFromConstants = (c: DejPhysioConstants) => {
    setConstDraft({
      margariaCr: String(c.margariaCr),
      grossEfficiency: String(c.grossEfficiency),
      strideFactor: String(c.strideFactor),
      walkNetCost: String(c.walkNetCost),
      stepsThreshold: String(c.stepsThreshold),
      targetProtGKg: String(c.targetProtGKg),
      targetFatGKg: String(c.targetFatGKg),
      minFatPctDej: String(c.minFatPctDej),
      metLowerMod: String(c.metLowerMod),
      metLowerInt: String(c.metLowerInt),
      metUpperMod: String(c.metUpperMod),
      metUpperInt: String(c.metUpperInt),
      epocLowerInt: String(c.epocLowerInt),
    });
  };

  useEffect(() => {
    setProfSex(nutritionSettings.sex);
    setProfBirthDate(nutritionSettings.birthDate);
    setProfHeightCm(String(nutritionSettings.heightCm));
    setProfPosture(nutritionSettings.posturalProfile);
    setProfDefaultSteps(String(nutritionSettings.defaultDailySteps ?? 0));
    setProfAutoDeductSteps(Boolean(nutritionSettings.autoDeductSportSteps ?? true));
    setProfTargetDelta(String(nutritionSettings.defaultTargetDeltaKcal));
    setConstState(mergedConstants);
    syncDraftFromConstants(mergedConstants);
  }, [nutritionSettings, mergedConstants]);

  useEffect(() => {
    setProfWeightKg(String(defaultWeightKg));
  }, [defaultWeightKg]);

  type NumericConstKey =
    | "margariaCr"
    | "grossEfficiency"
    | "strideFactor"
    | "walkNetCost"
    | "stepsThreshold"
    | "targetProtGKg"
    | "targetFatGKg"
    | "minFatPctDej"
    | "metLowerMod"
    | "metLowerInt"
    | "metUpperMod"
    | "metUpperInt"
    | "epocLowerInt";

  const handleConstInputChange = (
    key: NumericConstKey,
    raw: string,
    allowZero = false
  ) => {
    setConstDraft((d) => ({ ...d, [key]: raw }));
    if (raw.trim() === "") return;
    const parsed = Number(raw.replace(",", "."));
    if (!Number.isFinite(parsed)) return;
    if (allowZero ? parsed >= 0 : parsed > 0) {
      setConstState((p) => ({ ...p, [key]: parsed }));
    }
  };

  const handleConstInputBlur = (key: NumericConstKey) => {
    setConstDraft((d) => ({ ...d, [key]: String(constState[key]) }));
  };

  const loadReferenceV4Scenario = () => {
    setSimPeriod("day");
    setSimSex("homme");
    setSimBirthDate("2004-09-28");
    setSimWeight("63");
    setSimHeight("179");
    setSimPosture("sédentaire");
    setSimSteps("10000");
    setSimTefMode("fixed_point");
    setSimProt("115");
    setSimCarbsMeal("480");
    setSimCarbsEffort("120");
    setSimFat("82");
    setSimRuns([
      {
        id: "v4-run",
        label: "Séance Course v4",
        paceMin: 4,
        paceSec: 39,
        avgHr: 152,
        hours: 0,
        minutes: 50,
      },
    ]);
    setSimRides([
      {
        id: "v4-ride",
        label: "Séance Vélo v4",
        avgWatts: 200,
        hours: 1,
        minutes: 0,
      },
    ]);
    setSimStrength([
      {
        id: "v4-str",
        label: "Muscu Bas Intense",
        zone: "lower",
        intensity: "Intense",
        hours: 0,
        minutes: 45,
      },
    ]);
    setSimOtherMet([]);
  };

  const loadActiveDayIntoSimulator = () => {
    setSimPeriod("day");
    setSimSex(nutritionSettings.sex);
    setSimBirthDate(nutritionSettings.birthDate);
    setSimWeight(String(activeDay.weightKg));
    setSimHeight(String(nutritionSettings.heightCm));
    setSimPosture(activeDay.posturalProfile);
    setSimSteps(String(activeDay.steps));
    setSimTefMode(activeDay.effectiveTefMode);
    setSimProt(String(activeDay.intake.proteinG));
    setSimCarbsMeal(String(activeDay.intake.carbsMealG));
    setSimCarbsEffort(String(activeDay.intake.carbsEffortG));
    setSimFat(String(activeDay.intake.fatG));
    setSimRuns(
      activeDay.dej.runsAudit.map((r, i) => ({
        id: `day-r-${i}`,
        label: r.label,
        paceMin: Math.floor(r.paceMinPerKm),
        paceSec: Math.round((r.paceMinPerKm - Math.floor(r.paceMinPerKm)) * 60),
        exactDistanceKm: r.distanceKm,
        avgHr: r.avgHr,
        hours: Math.floor(r.durationHours),
        minutes: Math.round((r.durationHours - Math.floor(r.durationHours)) * 60),
      }))
    );
    setSimRides(
      activeDay.dej.ridesAudit.map((r, i) => ({
        id: `day-b-${i}`,
        label: r.label,
        avgWatts: r.avgWatts,
        hours: Math.floor(r.durationHours),
        minutes: Math.round((r.durationHours - Math.floor(r.durationHours)) * 60),
      }))
    );
    setSimStrength(
      activeDay.dej.strengthAudit.map((s, i) => ({
        id: `day-s-${i}`,
        label: s.label,
        zone: s.zone,
        intensity: s.intensity,
        hours: Math.floor(s.durationHours),
        minutes: Math.round((s.durationHours - Math.floor(s.durationHours)) * 60),
      }))
    );
    setSimOtherMet(
      activeDay.dej.otherMetAudit.map((m, i) => ({
        id: `day-m-${i}`,
        category: m.category,
        activityLabel: m.activityLabel,
        met: m.met,
        hours: Math.floor(m.durationHours),
        minutes: Math.round((m.durationHours - Math.floor(m.durationHours)) * 60),
      }))
    );
  };

  const simulatorResult: DejComputationResult = useMemo(
    () =>
      computeDej({
        periodMode: simPeriod,
        referenceDate: activeDay.date,
        posturalProfile: simPosture,
        sex: simSex,
        birthDate: simBirthDate,
        weightKg: Number(simWeight) || 70,
        heightCm: Number(simHeight) || 175,
        steps: Number(simSteps) || 0,
        runs: simRuns,
        rides: simRides,
        strengthSessions: simStrength,
        otherActivities: simOtherMet,
        tefMode: simTefMode,
        actualIntake: {
          proteinG: Number(simProt) || 0,
          carbsMealG: Number(simCarbsMeal) || 0,
          carbsEffortG: Number(simCarbsEffort) || 0,
          fatG: Number(simFat) || 0,
        },
        constants: constState,
      }),
    [
      simPeriod,
      activeDay.date,
      simPosture,
      simSex,
      simBirthDate,
      simWeight,
      simHeight,
      simSteps,
      simRuns,
      simRides,
      simStrength,
      simOtherMet,
      simTefMode,
      simProt,
      simCarbsMeal,
      simCarbsEffort,
      simFat,
      constState,
    ]
  );

  const auditedResult = simulatorActive ? simulatorResult : activeDay.dej;

  const handleSaveSettings = async (resetToDefault = false) => {
    setSavingSettings(true);
    setSavedBanner(false);
    setSettingsError(null);
    try {
      const nextConstants = resetToDefault
        ? mergeDejConstants(null)
        : constState;
      if (resetToDefault) {
        setConstState(nextConstants);
        syncDraftFromConstants(nextConstants);
      }

      const nextWeight = Number(profWeightKg) || defaultWeightKg;
      const res = await fetch("/api/nutrition/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sex: profSex,
          birthDate: profBirthDate,
          heightCm: Number(profHeightCm) || 175,
          weightKg: nextWeight,
          posturalProfile: profPosture,
          defaultDailySteps: Math.max(0, Number(profDefaultSteps) || 0),
          autoDeductSportSteps: profAutoDeductSteps,
          defaultTargetDeltaKcal: Number(profTargetDelta) || 0,
          resetConstants: resetToDefault,
          constantsJson: resetToDefault ? null : nextConstants,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        settings?: NutritionSettingsData;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.settings) {
        throw new Error(data?.error ?? `Erreur HTTP ${res.status}`);
      }
      onSettingsUpdated(data.settings, nextWeight);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 1800);
    } catch (err) {
      setSettingsError(
        err instanceof Error
          ? `Erreur de sauvegarde : ${err.message}`
          : "Impossible d'enregistrer les paramètres nutrition."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Bandeau Mode Simulateur libre */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
              <FlaskConical className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Simulateur libre (« Bac à sable Excel v4 »)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Testez une journée ou une semaine type (D = 1 ou 7) sans modifier votre journal SQLite.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {simulatorActive && (
              <>
                <button
                  type="button"
                  onClick={loadActiveDayIntoSimulator}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Copier jour actif
                </button>
                <button
                  type="button"
                  onClick={loadReferenceV4Scenario}
                  className="rounded-lg border border-violet-400/40 bg-violet-500/10 px-2.5 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-500/20 dark:text-violet-300"
                >
                  Scénario référence v4 (4009 kcal)
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setSimulatorActive((p) => !p)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                simulatorActive
                  ? "bg-violet-600 text-white shadow-xs hover:bg-violet-500"
                  : "border border-slate-300 bg-white text-slate-700 hover:border-violet-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              }`}
            >
              {simulatorActive ? "Fermer le simulateur" : "Ouvrir le simulateur"}
            </button>
          </div>
        </div>

        {simulatorActive && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Période (D)
                </label>
                <select
                  value={simPeriod}
                  onChange={(e) => setSimPeriod(e.target.value as PeriodMode)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="day">Journée (1 j)</option>
                  <option value="week">Cumul 7 jours (÷7)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Sexe
                </label>
                <select
                  value={simSex}
                  onChange={(e) => setSimSex(e.target.value as BiologicalSex)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="homme">Homme</option>
                  <option value="femme">Femme</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Naissance
                </label>
                <input
                  type="date"
                  value={simBirthDate}
                  onChange={(e) => setSimBirthDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Poids (kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={simWeight}
                  onChange={(e) => setSimWeight(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Taille (cm)
                </label>
                <input
                  type="number"
                  value={simHeight}
                  onChange={(e) => setSimHeight(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Base posturale
                </label>
                <select
                  value={simPosture}
                  onChange={(e) =>
                    setSimPosture(e.target.value as PosturalProfile)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="sédentaire">Sédentaire (1.10)</option>
                  <option value="peu actif">Peu actif (1.20)</option>
                  <option value="actif">Actif (1.35)</option>
                  <option value="très actif">Très actif (1.50)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Pas ({simPeriod === "week" ? "/sem" : "/jour"})
                </label>
                <input
                  type="number"
                  step={500}
                  value={simSteps}
                  onChange={(e) => setSimSteps(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            {/* Activités dynamiques du simulateur */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Course */}
              <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Course à pied
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSimRuns((prev) => [
                        ...prev,
                        {
                          id: `sr-${Date.now()}`,
                          label: `Course ${prev.length + 1}`,
                          paceMin: 4,
                          paceSec: 45,
                          avgHr: 150,
                          hours: 0,
                          minutes: 45,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-500/12 px-2 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                  >
                    <Plus className="h-3 w-3" /> Séance
                  </button>
                </div>
                {simRuns.map((r, idx) => (
                  <div
                    key={r.id ?? idx}
                    className="flex flex-wrap items-center gap-1.5 text-xs"
                  >
                    <input
                      type="number"
                      min={2}
                      max={15}
                      value={r.paceMin}
                      onChange={(e) =>
                        setSimRuns((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  paceMin: Number(e.target.value) || 0,
                                  exactDistanceKm: null,
                                }
                              : item
                          )
                        )
                      }
                      className="w-12 rounded-lg border border-slate-300 px-1.5 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                      title="Allure min/km"
                    />
                    <span>:</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={r.paceSec}
                      onChange={(e) =>
                        setSimRuns((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  paceSec: Number(e.target.value) || 0,
                                  exactDistanceKm: null,
                                }
                              : item
                          )
                        )
                      }
                      className="w-12 rounded-lg border border-slate-300 px-1.5 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                      title="Allure sec/km"
                    />
                    <span className="text-[10px] text-slate-400">/km</span>
                    <input
                      type="number"
                      min={0}
                      max={230}
                      value={r.avgHr}
                      onChange={(e) =>
                        setSimRuns((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, avgHr: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-16 rounded-lg border border-slate-300 px-1.5 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                      placeholder="bpm"
                    />
                    <span className="text-[10px] text-slate-400">bpm</span>
                    <input
                      type="number"
                      min={0}
                      max={24}
                      value={r.hours}
                      onChange={(e) =>
                        setSimRuns((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  hours: Number(e.target.value) || 0,
                                  exactDistanceKm: null,
                                }
                              : item
                          )
                        )
                      }
                      className="w-11 rounded-lg border border-slate-300 px-1 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">h</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={r.minutes}
                      onChange={(e) =>
                        setSimRuns((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  minutes: Number(e.target.value) || 0,
                                  exactDistanceKm: null,
                                }
                              : item
                          )
                        )
                      }
                      className="w-12 rounded-lg border border-slate-300 px-1 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">m</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSimRuns((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="ml-auto text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Vélo */}
              <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Cyclisme (Watts)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSimRides((prev) => [
                        ...prev,
                        {
                          id: `sb-${Date.now()}`,
                          label: `Vélo ${prev.length + 1}`,
                          avgWatts: 190,
                          hours: 1,
                          minutes: 30,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <Plus className="h-3 w-3" /> Séance
                  </button>
                </div>
                {simRides.map((r, idx) => (
                  <div
                    key={r.id ?? idx}
                    className="flex flex-wrap items-center gap-1.5 text-xs"
                  >
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={r.avgWatts}
                      onChange={(e) =>
                        setSimRides((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, avgWatts: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-16 rounded-lg border border-slate-300 px-1.5 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">W</span>
                    <input
                      type="number"
                      min={0}
                      max={24}
                      value={r.hours}
                      onChange={(e) =>
                        setSimRides((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, hours: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-12 rounded-lg border border-slate-300 px-1 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">h</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={r.minutes}
                      onChange={(e) =>
                        setSimRides((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, minutes: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-12 rounded-lg border border-slate-300 px-1 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">m</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSimRides((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="ml-auto text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Musculation */}
              <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Musculation (Haut / Bas + EPOC)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSimStrength((prev) => [
                        ...prev,
                        {
                          id: `ss-${Date.now()}`,
                          label: `Muscu ${prev.length + 1}`,
                          zone: "lower",
                          intensity: "Intense",
                          hours: 0,
                          minutes: 45,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-orange-500/12 px-2 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300"
                  >
                    <Plus className="h-3 w-3" /> Séance
                  </button>
                </div>
                {simStrength.map((s, idx) => (
                  <div
                    key={s.id ?? idx}
                    className="flex flex-wrap items-center gap-1.5 text-xs"
                  >
                    <select
                      value={s.zone}
                      onChange={(e) =>
                        setSimStrength((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, zone: e.target.value as StrengthZone }
                              : item
                          )
                        )
                      }
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="lower">Bas du corps</option>
                      <option value="upper">Haut du corps</option>
                    </select>
                    <select
                      value={s.intensity}
                      onChange={(e) =>
                        setSimStrength((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  intensity: e.target.value as StrengthIntensity,
                                }
                              : item
                          )
                        )
                      }
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="Modérée">Modérée</option>
                      <option value="Intense">Intense</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={s.hours}
                      onChange={(e) =>
                        setSimStrength((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, hours: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-11 rounded-lg border border-slate-300 px-1 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">h</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={s.minutes}
                      onChange={(e) =>
                        setSimStrength((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, minutes: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      className="w-12 rounded-lg border border-slate-300 px-1 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <span className="text-[10px] text-slate-400">m</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSimStrength((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="ml-auto text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Autres MET + Mode TEF */}
              <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Autres activités MET &amp; Mode TEF
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMetModal(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-500/12 px-2 py-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300"
                  >
                    <Plus className="h-3 w-3" /> 513 MET
                  </button>
                </div>
                {simOtherMet.map((m, idx) => (
                  <div
                    key={m.id ?? idx}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px] dark:bg-slate-950"
                  >
                    <span className="truncate">{m.activityLabel}</span>
                    <span className="shrink-0 font-mono">
                      {m.hours}h{String(m.minutes).padStart(2, "0")}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSimOtherMet((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-5">
                  <select
                    value={simTefMode}
                    onChange={(e) => setSimTefMode(e.target.value as TefMode)}
                    className="col-span-2 rounded-lg border border-slate-300 px-2 py-1 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="fixed_point">Point fixe</option>
                    <option value="actual_grams">Grammes réels</option>
                  </select>
                  <input
                    type="number"
                    value={simProt}
                    onChange={(e) => setSimProt(e.target.value)}
                    placeholder="P (g)"
                    title="Protéines (g/j)"
                    className="rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    value={simCarbsMeal}
                    onChange={(e) => setSimCarbsMeal(e.target.value)}
                    placeholder="G repas"
                    title="Glucides repas (g/j)"
                    className="rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    value={simCarbsEffort}
                    onChange={(e) => setSimCarbsEffort(e.target.value)}
                    placeholder="G effort"
                    title="Glucides effort (g/j)"
                    className="rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    value={simFat}
                    onChange={(e) => setSimFat(e.target.value)}
                    placeholder="L (g)"
                    title="Lipides (g/j)"
                    className="rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>

            {/* Résumé visuel du simulateur */}
            <div className="grid grid-cols-1 gap-4 rounded-xl bg-violet-500/5 p-3.5 lg:grid-cols-2 dark:bg-violet-950/20">
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                  DEJ Simulée :{" "}
                  <span className="font-mono text-base">
                    {simulatorResult.dejKcal.toFixed(2)} kcal/j
                  </span>{" "}
                  ({Math.round(simulatorResult.weeklyDejKcal)} kcal/sem)
                </p>
                <MacroDonutChart
                  recommendation={simulatorResult.recommendation}
                />
              </div>
              <div>
                <DejBreakdownBarChart
                  breakdown={simulatorResult.breakdown}
                  dejKcal={simulatorResult.dejKcal}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Audit mathématique intermédiaire détaillé (Onglet Détails & Calculs Excel) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-sky-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Audit Mathématique « Zéro Double-Comptage »{" "}
              {simulatorActive
                ? "(Scénario Simulateur)"
                : `(${activeDay.date})`}
            </h3>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Âge = {auditedResult.ageYears} ans • MB ={" "}
            {auditedResult.mb24hKcal.toFixed(2)} kcal/24h (
            {auditedResult.mbHourlyKcal.toFixed(2)} kcal/h)
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-bold text-slate-800 dark:text-slate-100">
              1. Base &amp; Pas (NEAT net)
            </p>
            <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
              <li className="flex justify-between">
                <span>MB Black et al. (24h)</span>
                <strong className="font-mono">
                  {auditedResult.mb24hKcal.toFixed(2)} kcal
                </strong>
              </li>
              <li className="flex justify-between">
                <span>Posture (k = {auditedResult.kPostural.toFixed(2)})</span>
                <strong className="font-mono">
                  {auditedResult.postureKcal.toFixed(2)} kcal
                </strong>
              </li>
              <li className="flex justify-between">
                <span>
                  Pas ({Math.round(auditedResult.stepsAudit.dailySteps)}/j •{" "}
                  {auditedResult.stepsAudit.netDistanceKm.toFixed(2)} km)
                </span>
                <strong className="font-mono">
                  {auditedResult.stepsAudit.kcalPerDay.toFixed(2)} kcal
                </strong>
              </li>
              <li className="flex justify-between border-t border-slate-200 pt-1 dark:border-slate-800">
                <span>Sous-total S (hors TEF)</span>
                <strong className="font-mono text-sky-600 dark:text-sky-300">
                  {auditedResult.subtotalNoTefKcal.toFixed(2)} kcal
                </strong>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-bold text-slate-800 dark:text-slate-100">
              2. Mode A — Point fixe (Maintien)
            </p>
            <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
              <li className="flex justify-between">
                <span>Parts P / G_rep / G_eff / L</span>
                <span className="font-mono">
                  {Math.round(auditedResult.fixedPointAudit.shareProt * 100)}/
                  {Math.round(
                    auditedResult.fixedPointAudit.shareCarbsMeal * 100
                  )}
                  /
                  {Math.round(
                    auditedResult.fixedPointAudit.shareCarbsEffort * 100
                  )}
                  /{Math.round(auditedResult.fixedPointAudit.shareFat * 100)} %
                </span>
              </li>
              <li className="flex justify-between">
                <span>τ pondéré</span>
                <strong className="font-mono">
                  {(auditedResult.fixedPointAudit.weightedTau * 100).toFixed(2)}{" "}
                  %
                </strong>
              </li>
              <li className="flex justify-between">
                <span>TEF maintien</span>
                <strong className="font-mono">
                  {auditedResult.fixedPointAudit.tefKcal.toFixed(2)} kcal
                </strong>
              </li>
              <li className="flex justify-between border-t border-slate-200 pt-1 dark:border-slate-800">
                <span>DEJ Mode A</span>
                <strong className="font-mono text-emerald-600 dark:text-emerald-400">
                  {auditedResult.fixedPointAudit.dejKcal.toFixed(2)} kcal/j
                </strong>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <p className="font-bold text-slate-800 dark:text-slate-100">
              3. Mode B — Suivi réel (Macros &amp; Kcal directes)
            </p>
            <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
              <li className="flex justify-between">
                <span>
                  Apport EI consommé
                  {auditedResult.actualIntakeAudit.directKcal > 0
                    ? ` (dont ${Math.round(
                        auditedResult.actualIntakeAudit.directKcal
                      )} kcal directes)`
                    : ""}
                </span>
                <strong className="font-mono">
                  {Math.round(auditedResult.actualIntakeAudit.energyIntakeKcal)}{" "}
                  kcal
                </strong>
              </li>
              <li className="flex justify-between">
                <span>
                  TEF réel (τ ={" "}
                  {(auditedResult.actualIntakeAudit.effectiveTau * 100).toFixed(
                    2
                  )}{" "}
                  %)
                </span>
                <strong className="font-mono">
                  {auditedResult.actualIntakeAudit.tefKcal.toFixed(2)} kcal
                </strong>
              </li>
              <li className="flex justify-between">
                <span>DEJ réelle Mode B</span>
                <strong className="font-mono">
                  {auditedResult.actualIntakeAudit.dejKcal.toFixed(2)} kcal/j
                </strong>
              </li>
              <li className="flex justify-between border-t border-slate-200 pt-1 dark:border-slate-800">
                <span>Bilan Δ (EI − DEJ)</span>
                <strong
                  className={`font-mono ${
                    auditedResult.actualIntakeAudit.energyBalanceKcal < -400
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {auditedResult.actualIntakeAudit.energyBalanceKcal >= 0
                    ? "+"
                    : ""}
                  {auditedResult.actualIntakeAudit.energyBalanceKcal.toFixed(1)}{" "}
                  kcal
                </strong>
              </li>
            </ul>
          </div>
        </div>

        {/* Détail ligne par ligne des activités sportives */}
        {(auditedResult.runsAudit.length > 0 ||
          auditedResult.ridesAudit.length > 0 ||
          auditedResult.strengthAudit.length > 0 ||
          auditedResult.otherMetAudit.length > 0) && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-400 dark:border-slate-800">
                  <th className="py-1.5 pr-2">Séance / Module</th>
                  <th className="py-1.5 px-2">Paramètres</th>
                  <th className="py-1.5 px-2 text-right">Brut / Détail</th>
                  <th className="py-1.5 px-2 text-right">MB déduit</th>
                  <th className="py-1.5 pl-2 text-right">Dépense NETTE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {auditedResult.runsAudit.map((r, i) => (
                  <tr key={`ar-${i}`}>
                    <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-100">
                      Course — {r.label}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">
                      {r.distanceKm.toFixed(2)} km •{" "}
                      {Math.round(r.durationHours * 60)} min
                      {r.avgHr > 0 ? ` • ${r.avgHr} bpm` : ""} ({r.methodUsed})
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-600 dark:text-slate-300">
                      Margaria {r.margariaNetKcal.toFixed(1)}
                      {r.avgHr > 0
                        ? ` | Keytel net ${r.keytelNetKcal.toFixed(1)}`
                        : ""}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-rose-500">
                      {r.avgHr > 0
                        ? `-${r.keytelDeductedMbKcal.toFixed(2)}`
                        : "Direct net"}
                    </td>
                    <td className="py-1.5 pl-2 text-right font-mono font-bold text-sky-600 dark:text-sky-300">
                      {r.selectedNetKcal.toFixed(2)} kcal
                    </td>
                  </tr>
                ))}

                {auditedResult.ridesAudit.map((r, i) => (
                  <tr key={`ab-${i}`}>
                    <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-100">
                      Vélo — {r.label}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">
                      {r.avgWatts} W • {Math.round(r.durationHours * 60)} min (
                      {r.workKj.toFixed(0)} kJ)
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-600 dark:text-slate-300">
                      {r.grossKcal.toFixed(2)} kcal
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-rose-500">
                      -{r.deductedMbKcal.toFixed(2)}
                    </td>
                    <td className="py-1.5 pl-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {r.netKcal.toFixed(2)} kcal
                    </td>
                  </tr>
                ))}

                {auditedResult.strengthAudit.map((s, i) => (
                  <tr key={`as-${i}`}>
                    <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-100">
                      Muscu — {s.label}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">
                      {s.zone === "lower" ? "Bas" : "Haut"} • {s.intensity} (
                      {s.met} MET) • {Math.round(s.durationHours * 60)} min
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-600 dark:text-slate-300">
                      {s.grossKcal.toFixed(2)}
                      {s.epocKcal > 0
                        ? ` (+EPOC ${s.epocKcal.toFixed(2)})`
                        : ""}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-rose-500">
                      -{s.deductedMbKcal.toFixed(2)}
                    </td>
                    <td className="py-1.5 pl-2 text-right font-mono font-bold text-orange-600 dark:text-orange-400">
                      {s.netKcal.toFixed(2)} kcal
                    </td>
                  </tr>
                ))}

                {auditedResult.otherMetAudit.map((m, i) => (
                  <tr key={`am-${i}`}>
                    <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-100">
                      MET — {m.activityLabel.slice(0, 42)}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">
                      {m.met} MET • {Math.round(m.durationHours * 60)} min
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-600 dark:text-slate-300">
                      {m.grossKcal.toFixed(2)} kcal
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-rose-500">
                      -{m.deductedMbKcal.toFixed(2)}
                    </td>
                    <td className="py-1.5 pl-2 text-right font-mono font-bold text-violet-600 dark:text-violet-400">
                      {m.netKcal.toFixed(2)} kcal
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Éditeur Profil Anthropométrique & Constantes Physiologiques v4 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Profil Anthropométrique &amp; Constantes Physiologiques (`v4`)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Paramètres persistés dans SQLite et appliqués à tout le suivi nutritionnel.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => void handleSaveSettings(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Défauts v4
            </button>
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => void handleSaveSettings(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {savedBanner ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Enregistré
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" /> Enregistrer
                </>
              )}
            </button>
          </div>
        </div>

        {/* Ligne 1 : Anthropométrie & Défauts quotidiens */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Sexe
            </label>
            <select
              value={profSex}
              onChange={(e) => setProfSex(e.target.value as BiologicalSex)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="homme">Homme</option>
              <option value="femme">Femme</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Date naissance
            </label>
            <input
              type="date"
              value={profBirthDate}
              onChange={(e) => setProfBirthDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Taille (cm)
            </label>
            <input
              type="number"
              value={profHeightCm}
              onChange={(e) => setProfHeightCm(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Poids réf. (kg)
            </label>
            <input
              type="number"
              step="0.1"
              value={profWeightKg}
              onChange={(e) => setProfWeightKg(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Posture défaut
            </label>
            <select
              value={profPosture}
              onChange={(e) =>
                setProfPosture(e.target.value as PosturalProfile)
              }
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="sédentaire">Sédentaire</option>
              <option value="peu actif">Peu actif</option>
              <option value="actif">Actif</option>
              <option value="très actif">Très actif</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Pas défaut / j
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={profDefaultSteps}
              onChange={(e) => setProfDefaultSteps(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Offset cible (kcal)
            </label>
            <input
              type="number"
              step={50}
              value={profTargetDelta}
              onChange={(e) => setProfTargetDelta(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>
        </div>

        <div className="mt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={profAutoDeductSteps}
              onChange={(e) => setProfAutoDeductSteps(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-teal-600"
            />
            <span>
              Déduire automatiquement les pas estimés des séances Course &amp; Marche MET du compteur brut de la montre (anti double-comptage)
            </span>
          </label>
        </div>

        {/* Ligne 2 : Constantes physiologiques avancées */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-4 lg:grid-cols-6 dark:border-slate-800">
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Méthode Course
            </label>
            <select
              value={constState.runMethod}
              onChange={(e) =>
                setConstState((p) => ({
                  ...p,
                  runMethod: e.target.value as RunCalculationMethod,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="hybrid_net">Hybride NET</option>
              <option value="margaria_net">Margaria NET</option>
              <option value="keytel_net">Keytel FC NET</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Cr Course (kcal/kg/km)
            </label>
            <input
              type="number"
              step="0.02"
              value={constDraft.margariaCr ?? ""}
              onChange={(e) => handleConstInputChange("margariaCr", e.target.value)}
              onBlur={() => handleConstInputBlur("margariaCr")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Rendement Vélo η
            </label>
            <input
              type="number"
              step="0.005"
              value={constDraft.grossEfficiency ?? ""}
              onChange={(e) => handleConstInputChange("grossEfficiency", e.target.value)}
              onBlur={() => handleConstInputBlur("grossEfficiency")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Facteur foulée
            </label>
            <input
              type="number"
              step="0.005"
              value={constDraft.strideFactor ?? ""}
              onChange={(e) => handleConstInputChange("strideFactor", e.target.value)}
              onBlur={() => handleConstInputBlur("strideFactor")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Coût marche (kcal/kg/km)
            </label>
            <input
              type="number"
              step="0.02"
              value={constDraft.walkNetCost ?? ""}
              onChange={(e) => handleConstInputChange("walkNetCost", e.target.value)}
              onBlur={() => handleConstInputBlur("walkNetCost")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Seuil pas couverts
            </label>
            <input
              type="number"
              step="500"
              value={constDraft.stepsThreshold ?? ""}
              onChange={(e) => handleConstInputChange("stepsThreshold", e.target.value, true)}
              onBlur={() => handleConstInputBlur("stepsThreshold")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Protéines cible (g/kg)
            </label>
            <input
              type="number"
              step="0.05"
              value={constDraft.targetProtGKg ?? ""}
              onChange={(e) => handleConstInputChange("targetProtGKg", e.target.value)}
              onBlur={() => handleConstInputBlur("targetProtGKg")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Lipides base (g/kg)
            </label>
            <input
              type="number"
              step="0.05"
              value={constDraft.targetFatGKg ?? ""}
              onChange={(e) => handleConstInputChange("targetFatGKg", e.target.value)}
              onBlur={() => handleConstInputBlur("targetFatGKg")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              Plancher Lipides (% DEJ)
            </label>
            <input
              type="number"
              step="0.01"
              value={constDraft.minFatPctDej ?? ""}
              onChange={(e) => handleConstInputChange("minFatPctDej", e.target.value, true)}
              onBlur={() => handleConstInputBlur("minFatPctDej")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              MET Muscu Bas (Mod/Int)
            </label>
            <div className="grid grid-cols-2 gap-1">
              <input
                type="number"
                step="0.1"
                value={constDraft.metLowerMod ?? ""}
                onChange={(e) => handleConstInputChange("metLowerMod", e.target.value)}
                onBlur={() => handleConstInputBlur("metLowerMod")}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                step="0.1"
                value={constDraft.metLowerInt ?? ""}
                onChange={(e) => handleConstInputChange("metLowerInt", e.target.value)}
                onBlur={() => handleConstInputBlur("metLowerInt")}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              MET Muscu Haut (Mod/Int)
            </label>
            <div className="grid grid-cols-2 gap-1">
              <input
                type="number"
                step="0.1"
                value={constDraft.metUpperMod ?? ""}
                onChange={(e) => handleConstInputChange("metUpperMod", e.target.value)}
                onBlur={() => handleConstInputBlur("metUpperMod")}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                step="0.1"
                value={constDraft.metUpperInt ?? ""}
                onChange={(e) => handleConstInputChange("metUpperInt", e.target.value)}
                onBlur={() => handleConstInputBlur("metUpperInt")}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              EPOC Bas Intense
            </label>
            <input
              type="number"
              step="0.01"
              value={constDraft.epocLowerInt ?? ""}
              onChange={(e) => handleConstInputChange("epocLowerInt", e.target.value, true)}
              onBlur={() => handleConstInputBlur("epocLowerInt")}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>
        {settingsError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{settingsError}</span>
          </div>
        )}
      </section>

      {showMetModal && (
        <CompendiumPickerModal
          weightKg={Number(simWeight) || 70}
          mbHourlyKcal={simulatorResult.mbHourlyKcal}
          onAdd={(act: NutritionExtraMetActivity) =>
            setSimOtherMet((prev) => [...prev, act])
          }
          onClose={() => setShowMetModal(false)}
        />
      )}
    </div>
  );
}
