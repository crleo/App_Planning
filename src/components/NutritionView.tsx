"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Apple,
  BarChart3,
  Calculator,
  Camera,
  Check,
  Copy,
  Dumbbell,
  Flag,
  Flame,
  Footprints,
  Loader2,
  Pencil,
  Plus,
  Scale,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import { addDaysISO, formatDuration } from "@/lib/date-utils";
import {
  resolveDayNutrition,
  summarizeMultiDayNutrition,
} from "@/lib/nutrition/daily-resolver";
import { computeDailyPeriWorkoutPlan } from "@/lib/nutrition/peri-workout";
import type {
  PosturalProfile,
  StrengthIntensity,
  StrengthZone,
} from "@/lib/nutrition/dej-engine";
import type { WorkoutNutritionOverride } from "@/lib/nutrition/workout-mapper";
import type {
  DailyNutritionData,
  DailyWellnessData,
  NutritionExtraMetActivity,
  NutritionFavoriteData,
  NutritionIntakeEntry,
  NutritionSettingsData,
  UserSettingsData,
  WorkoutRecord,
} from "@/lib/types";
import type { AnalyzedMealPhotoResult } from "@/app/api/nutrition/analyze-photo/route";
import { CompendiumPickerModal } from "./nutrition/CompendiumPickerModal";
import { MealPhotoAnalyzerModal } from "./nutrition/MealPhotoAnalyzerModal";
import { NutritionAuditAndSimulator } from "./nutrition/NutritionAuditAndSimulator";
import {
  DejBreakdownBarChart,
  MacroDonutChart,
  MACRO_COLORS,
  NutritionTrendChart,
  type TrendChartPoint,
} from "./nutrition/NutritionCharts";
import { CollapsibleDetail, InfoTooltip } from "./ui/Disclosure";

export interface RacePlanNutritionSummary {
  id: number;
  name: string;
  raceDate: string | null;
  targetTimeSec: number;
  carbsPerHourG: number;
}

interface NutritionViewProps {
  weekDates: string[];
  todayStr: string;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  workoutsHistory: WorkoutRecord[];
  userSettings: UserSettingsData;
  nutritionSettings: NutritionSettingsData;
  dailyNutritionHistory: DailyNutritionData[];
  wellnessHistory: DailyWellnessData[];
  racePlans?: RacePlanNutritionSummary[];
  initialFavorites?: NutritionFavoriteData[];
}

type NutritionSubView = "day" | "trends" | "audit";

const DAY_NAMES_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

function formatDateLongFr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function NutritionView({
  weekDates,
  todayStr,
  selectedDate,
  onSelectDate,
  workoutsHistory,
  userSettings,
  nutritionSettings,
  dailyNutritionHistory,
  wellnessHistory,
  racePlans = [],
  initialFavorites = [],
}: NutritionViewProps) {
  const router = useRouter();
  const [subView, setSubView] = useState<NutritionSubView>("day");
  const [trendRange, setTrendRange] = useState<7 | 28>(7);
  const [showMetPicker, setShowMetPicker] = useState(false);
  const [showPhotoAnalyzer, setShowPhotoAnalyzer] = useState(false);
  const [showQuickMealForm, setShowQuickMealForm] = useState(false);
  const [quickEntryMode, setQuickEntryMode] = useState<"kcal" | "macros">("kcal");

  // Favoris nutritionnels + saisie texte libre IA + édition inline
  const [favorites, setFavorites] = useState<NutritionFavoriteData[]>(initialFavorites);
  const [aiTextInput, setAiTextInput] = useState("");
  const [aiTextLoading, setAiTextLoading] = useState(false);
  const [aiTextError, setAiTextError] = useState<string | null>(null);
  const [aiTextPreview, setAiTextPreview] = useState<AnalyzedMealPhotoResult | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    label: string;
    proteinG: string;
    carbsMealG: string;
    carbsEffortG: string;
    fatG: string;
    directKcal: string;
  } | null>(null);
  const [copyBanner, setCopyBanner] = useState<string | null>(null);

  useEffect(() => {
    setFavorites(initialFavorites);
  }, [initialFavorites]);

  // État local optimiste pour réactivité instantanée 0 ms
  const [localSettings, setLocalSettings] =
    useState<NutritionSettingsData>(nutritionSettings);
  const [localRefWeightKg, setLocalRefWeightKg] = useState<number>(
    userSettings.weightKg
  );
  const [entriesMap, setEntriesMap] = useState<
    Record<string, DailyNutritionData>
  >(() => {
    const map: Record<string, DailyNutritionData> = {};
    for (const row of dailyNutritionHistory) {
      map[row.date] = row;
    }
    return map;
  });

  useEffect(() => {
    setLocalSettings(nutritionSettings);
  }, [nutritionSettings]);

  useEffect(() => {
    setLocalRefWeightKg(userSettings.weightKg);
  }, [userSettings.weightKg]);

  const pendingPatchesRef = useRef<Record<string, Partial<DailyNutritionData>>>({});
  const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const rollbackSnapshotsRef = useRef<Record<string, DailyNutritionData | undefined>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const map: Record<string, DailyNutritionData> = {};
    for (const row of dailyNutritionHistory) {
      map[row.date] = row;
    }
    setEntriesMap((prev) => {
      const next = { ...prev, ...map };
      // Préserver les dates en cours d'édition locale pour éviter d'écraser une frappe récente
      for (const dirtyDate of Object.keys(pendingPatchesRef.current)) {
        if (prev[dirtyDate]) {
          next[dirtyDate] = prev[dirtyDate];
        }
      }
      return next;
    });
  }, [dailyNutritionHistory]);

  // Indexer les séances par date
  const workoutsByDate = useMemo(() => {
    const map: Record<string, WorkoutRecord[]> = {};
    for (const w of workoutsHistory) {
      if (!map[w.date]) map[w.date] = [];
      map[w.date].push(w);
    }
    return map;
  }, [workoutsHistory]);

  const effectiveUserSettings = useMemo(
    () => ({ ...userSettings, weightKg: localRefWeightKg }),
    [userSettings, localRefWeightKg]
  );

  // Résoudre les 7 jours de la semaine active
  const resolvedWeekDays = useMemo(
    () =>
      weekDates.map((d) =>
        resolveDayNutrition({
          date: d,
          todayStr,
          workoutsOnDate: workoutsByDate[d] ?? [],
          userSettings: effectiveUserSettings,
          nutritionSettings: localSettings,
          dailyEntry: entriesMap[d] ?? null,
          wellnessHistory,
        })
      ),
    [
      weekDates,
      todayStr,
      workoutsByDate,
      effectiveUserSettings,
      localSettings,
      entriesMap,
      wellnessHistory,
    ]
  );

  // Résoudre le jour sélectionné (peut être dans la semaine active ou ailleurs)
  const activeDay = useMemo(() => {
    const inWeek = resolvedWeekDays.find((d) => d.date === selectedDate);
    if (inWeek) return inWeek;
    return resolveDayNutrition({
      date: selectedDate,
      todayStr,
      workoutsOnDate: workoutsByDate[selectedDate] ?? [],
      userSettings: effectiveUserSettings,
      nutritionSettings: localSettings,
      dailyEntry: entriesMap[selectedDate] ?? null,
      wellnessHistory,
    });
  }, [
    resolvedWeekDays,
    selectedDate,
    todayStr,
    workoutsByDate,
    effectiveUserSettings,
    localSettings,
    entriesMap,
    wellnessHistory,
  ]);

  const elapsedWeekDays = useMemo(
    () => resolvedWeekDays.filter((d) => d.date <= todayStr),
    [resolvedWeekDays, todayStr]
  );

  const weekSummary = useMemo(
    () => summarizeMultiDayNutrition(elapsedWeekDays),
    [elapsedWeekDays]
  );

  // Résoudre les 28 derniers jours pour la vue Tendances
  const resolved28Days = useMemo(() => {
    const dates: string[] = [];
    for (let i = 27; i >= 0; i--) {
      dates.push(addDaysISO(todayStr, -i));
    }
    return dates.map((d) =>
      resolveDayNutrition({
        date: d,
        todayStr,
        workoutsOnDate: workoutsByDate[d] ?? [],
        userSettings: effectiveUserSettings,
        nutritionSettings: localSettings,
        dailyEntry: entriesMap[d] ?? null,
        wellnessHistory,
      })
    );
  }, [
    todayStr,
    workoutsByDate,
    effectiveUserSettings,
    localSettings,
    entriesMap,
    wellnessHistory,
  ]);

  const trendPoints: TrendChartPoint[] = useMemo(() => {
    const source = trendRange === 7 ? resolvedWeekDays : resolved28Days;
    return source.map((d, idx) => ({
      date: d.date,
      label:
        trendRange === 7
          ? `${DAY_NAMES_SHORT[idx]} ${d.date.slice(8, 10)}`
          : `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`,
      dejKcal: Math.round(d.dej.dejKcal),
      eiKcal: d.hasLoggedIntake
        ? Math.round(d.dej.actualIntakeAudit.energyIntakeKcal)
        : null,
      weightKg:
        d.weightSource === "checkin_day" ? d.weightKg : null,
    }));
  }, [trendRange, resolvedWeekDays, resolved28Days]);

  // Champs contrôlés de saisie directe sur le jour actif
  const currentEntry = entriesMap[selectedDate] ?? null;
  const [savingDay, setSavingDay] = useState(false);
  const [savedPulse, setSavedPulse] = useState(false);

  // Formulaire ajout rapide repas / ravito (Calories directes ou Macros)
  const [quickLabel, setQuickLabel] = useState("");
  const [quickKcal, setQuickKcal] = useState("");
  const [quickP, setQuickP] = useState("");
  const [quickGm, setQuickGm] = useState("");
  const [quickGe, setQuickGe] = useState("");
  const [quickL, setQuickL] = useState("");

  const flushDatePatch = useCallback(
    async (date: string) => {
      const accumulated = pendingPatchesRef.current[date];
      if (!accumulated) return;
      delete pendingPatchesRef.current[date];

      setSavingDay(true);
      setSaveError(null);
      try {
        const res = await fetch("/api/nutrition/day", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date, ...accumulated }),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errData?.error ?? `Erreur HTTP ${res.status}`);
        }

        if (!pendingPatchesRef.current[date]) {
          delete rollbackSnapshotsRef.current[date];
          setSavedPulse(true);
          router.refresh();
          setTimeout(() => setSavedPulse(false), 900);
        }
      } catch (err) {
        if (!pendingPatchesRef.current[date] && date in rollbackSnapshotsRef.current) {
          const snapshot = rollbackSnapshotsRef.current[date];
          delete rollbackSnapshotsRef.current[date];
          setEntriesMap((m) => {
            const next = { ...m };
            if (snapshot) {
              next[date] = snapshot;
            } else {
              delete next[date];
            }
            return next;
          });
        }
        setSaveError(
          err instanceof Error
            ? `Échec de sauvegarde : ${err.message}`
            : "Échec de sauvegarde des données nutrition."
        );
      } finally {
        setSavingDay(false);
      }
    },
    [router]
  );

  // Vider les timers en attente à la destruction du composant pour ne perdre aucune saisie
  useEffect(() => {
    return () => {
      for (const date of Object.keys(debounceTimersRef.current)) {
        clearTimeout(debounceTimersRef.current[date]);
        delete debounceTimersRef.current[date];
        if (pendingPatchesRef.current[date]) {
          void flushDatePatch(date);
        }
      }
    };
  }, [flushDatePatch]);

  const persistDayPatch = useCallback(
    (
      date: string,
      patch: Partial<DailyNutritionData>,
      options?: { immediate?: boolean }
    ) => {
      setEntriesMap((m) => {
        const prev = m[date];
        if (!(date in rollbackSnapshotsRef.current)) {
          rollbackSnapshotsRef.current[date] = prev;
        }
        const optimistic: DailyNutritionData = {
          date,
          steps: prev?.steps ?? null,
          deductSportSteps: prev?.deductSportSteps ?? null,
          posturalProfileOverride: prev?.posturalProfileOverride ?? null,
          targetDeltaKcalOverride: prev?.targetDeltaKcalOverride ?? null,
          tefModeOverride: prev?.tefModeOverride ?? "auto",
          proteinG: prev?.proteinG ?? null,
          carbsMealG: prev?.carbsMealG ?? null,
          carbsEffortG: prev?.carbsEffortG ?? null,
          fatG: prev?.fatG ?? null,
          directKcal: prev?.directKcal ?? null,
          intakeEntriesJson: prev?.intakeEntriesJson ?? null,
          extraActivitiesJson: prev?.extraActivitiesJson ?? null,
          workoutOverridesJson: prev?.workoutOverridesJson ?? null,
          notes: prev?.notes ?? null,
          updatedAt: new Date().toISOString(),
          ...patch,
        };
        return { ...m, [date]: optimistic };
      });

      pendingPatchesRef.current[date] = {
        ...(pendingPatchesRef.current[date] ?? {}),
        ...patch,
      };

      if (debounceTimersRef.current[date]) {
        clearTimeout(debounceTimersRef.current[date]);
        delete debounceTimersRef.current[date];
      }

      if (options?.immediate) {
        void flushDatePatch(date);
      } else {
        debounceTimersRef.current[date] = setTimeout(() => {
          delete debounceTimersRef.current[date];
          void flushDatePatch(date);
        }, 450);
      }
    },
    [flushDatePatch]
  );

  const handleQuickAddEntry = (entryInput: {
    label: string;
    proteinG: number;
    carbsMealG: number;
    carbsEffortG: number;
    fatG: number;
    directKcal?: number;
  }) => {
    const cleanDirectKcal = Math.max(0, Math.round(entryInput.directKcal ?? 0));
    const newItem: NutritionIntakeEntry = {
      id: `in-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: entryInput.label.trim() || "Apport",
      proteinG: Math.max(0, Math.round(entryInput.proteinG * 10) / 10),
      carbsMealG: Math.max(0, Math.round(entryInput.carbsMealG * 10) / 10),
      carbsEffortG: Math.max(0, Math.round(entryInput.carbsEffortG * 10) / 10),
      fatG: Math.max(0, Math.round(entryInput.fatG * 10) / 10),
      ...(cleanDirectKcal > 0 ? { directKcal: cleanDirectKcal } : {}),
      createdAt: new Date().toISOString(),
    };

    const nextList = [...activeDay.intakeEntries, newItem];
    const nextProt =
      Math.round((activeDay.intake.proteinG + newItem.proteinG) * 10) / 10;
    const nextGm =
      Math.round((activeDay.intake.carbsMealG + newItem.carbsMealG) * 10) / 10;
    const nextGe =
      Math.round((activeDay.intake.carbsEffortG + newItem.carbsEffortG) * 10) /
      10;
    const nextFat =
      Math.round((activeDay.intake.fatG + newItem.fatG) * 10) / 10;
    const nextDirectKcal = Math.round(
      activeDay.intake.directKcal + cleanDirectKcal
    );

    persistDayPatch(
      selectedDate,
      {
        proteinG: nextProt > 0 ? nextProt : currentEntry?.proteinG ?? null,
        carbsMealG: nextGm > 0 ? nextGm : currentEntry?.carbsMealG ?? null,
        carbsEffortG: nextGe > 0 ? nextGe : currentEntry?.carbsEffortG ?? null,
        fatG: nextFat > 0 ? nextFat : currentEntry?.fatG ?? null,
        directKcal:
          nextDirectKcal > 0 ? nextDirectKcal : currentEntry?.directKcal ?? null,
        intakeEntriesJson: nextList,
      },
      { immediate: true }
    );
  };

  const handleRemoveQuickEntry = (entryId: string) => {
    const target = activeDay.intakeEntries.find((e) => e.id === entryId);
    if (!target) return;
    const nextList = activeDay.intakeEntries.filter((e) => e.id !== entryId);
    const nextProt = Math.max(
      0,
      Math.round((activeDay.intake.proteinG - target.proteinG) * 10) / 10
    );
    const nextGm = Math.max(
      0,
      Math.round((activeDay.intake.carbsMealG - target.carbsMealG) * 10) / 10
    );
    const nextGe = Math.max(
      0,
      Math.round((activeDay.intake.carbsEffortG - target.carbsEffortG) * 10) /
        10
    );
    const nextFat = Math.max(
      0,
      Math.round((activeDay.intake.fatG - target.fatG) * 10) / 10
    );
    const nextDirectKcal = Math.max(
      0,
      Math.round(activeDay.intake.directKcal - (target.directKcal ?? 0))
    );

    const allZero =
      nextProt === 0 &&
      nextGm === 0 &&
      nextGe === 0 &&
      nextFat === 0 &&
      nextDirectKcal === 0;

    persistDayPatch(
      selectedDate,
      {
        proteinG: allZero || nextProt === 0 ? null : nextProt,
        carbsMealG: allZero || nextGm === 0 ? null : nextGm,
        carbsEffortG: allZero || nextGe === 0 ? null : nextGe,
        fatG: allZero || nextFat === 0 ? null : nextFat,
        directKcal: allZero || nextDirectKcal === 0 ? null : nextDirectKcal,
        intakeEntriesJson: nextList,
      },
      { immediate: true }
    );
  };

  const handleSaveEditedEntry = () => {
    if (!editingEntryId || !editDraft) return;
    const oldItem = activeDay.intakeEntries.find((e) => e.id === editingEntryId);
    if (!oldItem) return;

    const updatedItem: NutritionIntakeEntry = {
      ...oldItem,
      label: editDraft.label.trim() || oldItem.label,
      proteinG: Math.max(0, Math.round((Number(editDraft.proteinG) || 0) * 10) / 10),
      carbsMealG: Math.max(0, Math.round((Number(editDraft.carbsMealG) || 0) * 10) / 10),
      carbsEffortG: Math.max(0, Math.round((Number(editDraft.carbsEffortG) || 0) * 10) / 10),
      fatG: Math.max(0, Math.round((Number(editDraft.fatG) || 0) * 10) / 10),
      directKcal: Math.max(0, Math.round(Number(editDraft.directKcal) || 0)),
    };

    const nextList = activeDay.intakeEntries.map((e) =>
      e.id === editingEntryId ? updatedItem : e
    );
    const nextProt = Math.max(
      0,
      Math.round((activeDay.intake.proteinG - oldItem.proteinG + updatedItem.proteinG) * 10) / 10
    );
    const nextGm = Math.max(
      0,
      Math.round((activeDay.intake.carbsMealG - oldItem.carbsMealG + updatedItem.carbsMealG) * 10) /
        10
    );
    const nextGe = Math.max(
      0,
      Math.round(
        (activeDay.intake.carbsEffortG - oldItem.carbsEffortG + updatedItem.carbsEffortG) * 10
      ) / 10
    );
    const nextFat = Math.max(
      0,
      Math.round((activeDay.intake.fatG - oldItem.fatG + updatedItem.fatG) * 10) / 10
    );
    const nextDirectKcal = Math.max(
      0,
      Math.round(
        activeDay.intake.directKcal - (oldItem.directKcal ?? 0) + (updatedItem.directKcal ?? 0)
      )
    );

    persistDayPatch(
      selectedDate,
      {
        proteinG: nextProt > 0 ? nextProt : null,
        carbsMealG: nextGm > 0 ? nextGm : null,
        carbsEffortG: nextGe > 0 ? nextGe : null,
        fatG: nextFat > 0 ? nextFat : null,
        directKcal: nextDirectKcal > 0 ? nextDirectKcal : null,
        intakeEntriesJson: nextList,
      },
      { immediate: true }
    );
    setEditingEntryId(null);
    setEditDraft(null);
  };

  const handleSaveFavorite = async (item: {
    label: string;
    proteinG: number;
    carbsMealG: number;
    carbsEffortG: number;
    fatG: number;
    directKcal?: number;
  }) => {
    try {
      const res = await fetch("/api/nutrition/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      const data = (await res.json()) as { ok?: boolean; favorite?: NutritionFavoriteData };
      if (res.ok && data.ok && data.favorite) {
        setFavorites((prev) => [data.favorite!, ...prev]);
      }
    } catch {
      // ignorer erreur ponctuelle
    }
  };

  const handleDeleteFavorite = async (favId: number) => {
    const res = await fetch(`/api/nutrition/favorites?id=${favId}`, { method: "DELETE" });
    if (res.ok) {
      setFavorites((prev) => prev.filter((f) => f.id !== favId));
    }
  };

  const handleAnalyzeFreeText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = aiTextInput.trim();
    if (text.length < 3) return;
    setAiTextLoading(true);
    setAiTextError(null);
    setAiTextPreview(null);
    try {
      const res = await fetch("/api/nutrition/analyze-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: AnalyzedMealPhotoResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.analysis) {
        setAiTextError(data.error ?? "Impossible d'estimer ce repas.");
      } else {
        setAiTextPreview(data.analysis);
      }
    } catch {
      setAiTextError("Erreur réseau lors de l'estimation IA.");
    } finally {
      setAiTextLoading(false);
    }
  };

  const handleCopyPreviousLoggedDay = () => {
    const candidates = Object.values(entriesMap)
      .filter((e) => {
        if (e.date >= selectedDate) return false;
        const hasIntake =
          (e.proteinG ?? 0) > 0 ||
          (e.carbsMealG ?? 0) > 0 ||
          (e.carbsEffortG ?? 0) > 0 ||
          (e.fatG ?? 0) > 0 ||
          (e.directKcal ?? 0) > 0 ||
          (e.intakeEntriesJson?.length ?? 0) > 0;
        return hasIntake;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const source = candidates[0];
    if (!source) {
      setCopyBanner("Aucune journée précédente avec apports à copier.");
      setTimeout(() => setCopyBanner(null), 3000);
      return;
    }

    const clonedEntries = (source.intakeEntriesJson ?? []).map((item, idx) => ({
      ...item,
      id: `copy-${Date.now()}-${idx}`,
      createdAt: new Date().toISOString(),
    }));

    persistDayPatch(
      selectedDate,
      {
        proteinG: source.proteinG,
        carbsMealG: source.carbsMealG,
        carbsEffortG: source.carbsEffortG,
        fatG: source.fatG,
        directKcal: source.directKcal,
        intakeEntriesJson: clonedEntries,
      },
      { immediate: true }
    );
    setCopyBanner(`Apports copiés depuis le ${formatDateLongFr(source.date)}.`);
    setTimeout(() => setCopyBanner(null), 3000);
  };

  const dailyPeriPlan = useMemo(
    () =>
      computeDailyPeriWorkoutPlan({
        workoutsOnDate: workoutsByDate[selectedDate] ?? [],
        todayStr,
        userSettings: effectiveUserSettings,
        nutritionSettings: localSettings,
      }),
    [workoutsByDate, selectedDate, todayStr, effectiveUserSettings, localSettings]
  );

  const handleUpdateWorkoutOverride = (
    workoutId: number,
    patch: Partial<WorkoutNutritionOverride>
  ) => {
    const existingOverrides = currentEntry?.workoutOverridesJson ?? {};
    const prevOv = existingOverrides[String(workoutId)] ?? {};
    const nextOverrides: Record<string, WorkoutNutritionOverride> = {
      ...existingOverrides,
      [String(workoutId)]: {
        ...prevOv,
        ...patch,
      },
    };
    void persistDayPatch(selectedDate, {
      workoutOverridesJson: nextOverrides,
    });
  };

  // Course planifiée correspondant exactement à la date sélectionnée
  const matchingRacePlan = useMemo(
    () => racePlans.find((rp) => rp.raceDate === selectedDate) ?? null,
    [racePlans, selectedDate]
  );

  const rec = activeDay.dej.recommendation;
  const actual = activeDay.dej.actualIntakeAudit;
  const totalActualCarbs =
    activeDay.intake.carbsMealG + activeDay.intake.carbsEffortG;

  return (
    <div className="space-y-4">
      {/* Barre supérieure : 3 sous-vues + statut sauvegarde */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setSubView("day")}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              subView === "day"
                ? "bg-sky-500 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Apple className="h-3.5 w-3.5" />
            <span>Jour &amp; Apports</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView("trends")}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              subView === "trends"
                ? "bg-sky-500 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Semaine &amp; Tendances</span>
          </button>

          <button
            type="button"
            onClick={() => setSubView("audit")}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              subView === "audit"
                ? "bg-sky-500 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>Audit, Constantes &amp; Simulateur</span>
          </button>
        </div>

        <div className="flex items-center gap-2 px-2 text-[11px] text-slate-500 dark:text-slate-400">
          {saveError ? (
            <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {saveError}
            </span>
          ) : savedPulse ? (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" /> Sauvegardé
            </span>
          ) : savingDay ? (
            <span>Enregistrement...</span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Scale className="h-3.5 w-3.5 text-sky-500" />
              <strong>{activeDay.weightKg.toFixed(1)} kg</strong>
              <span>
                (
                {activeDay.weightSource === "checkin_day"
                  ? "Check-in du jour"
                  : activeDay.weightSource === "checkin_recent"
                  ? `Check-in ${activeDay.weightSourceDate?.slice(5)}`
                  : "Profil"}
                )
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Ruban hebdomadaire Lun–Dim */}
      {subView !== "trends" && (
        <div className="grid grid-cols-7 gap-2">
          {resolvedWeekDays.map((dayItem, idx) => {
            const isSelected = dayItem.date === selectedDate;
            const isToday = dayItem.date === todayStr;
            return (
              <button
                key={dayItem.date}
                type="button"
                onClick={() => onSelectDate(dayItem.date)}
                className={`flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition active:scale-95 ${
                  isSelected
                    ? "border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/30 dark:border-sky-400 dark:bg-sky-400/12"
                    : "border-slate-200/90 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                }`}
              >
                <span
                  className={`text-xs font-medium ${
                    isToday
                      ? "font-semibold text-sky-600 dark:text-sky-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {DAY_NAMES_SHORT[idx]} {dayItem.date.slice(8, 10)}
                </span>
                <span className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {Math.round(dayItem.dej.dejKcal)}
                </span>
                {dayItem.hasLoggedIntake ? (
                  <span
                    className={`mt-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold ${
                      Math.abs(dayItem.dej.actualIntakeAudit.energyBalanceKcal) <=
                      350
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : dayItem.dej.actualIntakeAudit.energyBalanceKcal < -350
                        ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                        : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {dayItem.dej.actualIntakeAudit.energyBalanceKcal >= 0
                      ? "+"
                      : ""}
                    {Math.round(dayItem.dej.actualIntakeAudit.energyBalanceKcal)}
                  </span>
                ) : (
                  <span className="mt-1 font-mono text-xs text-slate-400">—</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* ==================== SOUS-VUE 1 : JOUR & APPORTS ==================== */}
      {subView === "day" && (
        <div className="space-y-4">
          {/* Ligne KPI DEJ + Bilan Énergétique */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Carte KPI principale DEJ — Style éditorial Whoop/Linear */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      DEJ · {formatDateLongFr(activeDay.date)}
                    </span>
                    <InfoTooltip label="Détails du calcul DEJ & TEF" align="left">
                      <strong>
                        {activeDay.effectiveTefMode === "actual_grams"
                          ? "Mode B (Suivi réel)"
                          : "Mode A (Point fixe)"}
                      </strong>
                      {" — "}
                      Sous-total hors TEF : {Math.round(activeDay.dej.subtotalNoTefKcal)} kcal + TEF :{" "}
                      {Math.round(activeDay.dej.activeTefKcal)} kcal.
                    </InfoTooltip>
                  </div>
                  <span className="rounded-md bg-sky-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                    {activeDay.effectiveTefMode === "actual_grams" ? "Mode B" : "Mode A"}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {Math.round(activeDay.dej.dejKcal)}
                  </span>
                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    kcal / j
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    Éq. 7 jours
                  </span>
                  <strong className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {Math.round(activeDay.dej.weeklyDejKcal).toLocaleString("fr-FR")}
                  </strong>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    TEF inclus
                  </span>
                  <strong className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    +{Math.round(activeDay.dej.activeTefKcal)} kcal
                  </strong>
                </div>
              </div>

              <div className="mt-3">
                <CollapsibleDetail
                  title="Mode TEF"
                  summary={
                    activeDay.tefModeOverride === "auto"
                      ? "Auto"
                      : activeDay.tefModeOverride === "fixed_point"
                      ? "Point fixe"
                      : "Réel"
                  }
                >
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "auto", label: "Auto" },
                        { id: "fixed_point", label: "Point fixe" },
                        { id: "actual_grams", label: "Réel" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void persistDayPatch(selectedDate, {
                            tefModeOverride: opt.id,
                          })
                        }
                        className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                          activeDay.tefModeOverride === opt.id
                            ? "border-sky-500 bg-sky-500 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </CollapsibleDetail>
              </div>
            </div>

            {/* Carte Bilan énergétique & Jauges */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/12 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                    <Zap className="h-3.5 w-3.5" />
                    {rec.headline} · {rec.carbs.gPerKg.toFixed(1)} g/kg G
                  </span>
                  <InfoTooltip label="Conseil nutritionnel du jour" align="left">
                    {rec.advice}
                  </InfoTooltip>
                </div>

                <div className="text-right">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Bilan EI − DEJ
                  </span>
                  {activeDay.hasLoggedIntake ? (
                    <p
                      className={`font-mono text-2xl font-bold tracking-tight ${
                        Math.abs(actual.energyBalanceKcal) <= 350
                          ? "text-emerald-600 dark:text-emerald-400"
                          : actual.energyBalanceKcal < -350
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {actual.energyBalanceKcal >= 0 ? "+" : ""}
                      {Math.round(actual.energyBalanceKcal)} kcal{" "}
                      <span className="text-xs font-medium text-slate-400">
                        ({Math.round(actual.coverageRatio * 100)}%)
                      </span>
                    </p>
                  ) : (
                    <p className="font-mono text-sm font-medium text-slate-500 dark:text-slate-400">
                      Cible {Math.round(rec.targetCalories)} kcal
                    </p>
                  )}
                </div>
              </div>

              {rec.redsWarning && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  <span>{rec.redsWarning}</span>
                </div>
              )}

              {/* Jauges de progression P / G / L / Total EI (+ G effort si séance longue) */}
              <div
                className={`mt-4 grid grid-cols-2 gap-3 ${
                  dailyPeriPlan.totalTargetEffortCarbsG > 0
                    ? "sm:grid-cols-5"
                    : "sm:grid-cols-4"
                }`}
              >
                {[
                  {
                    label: "Protéines",
                    current: Math.round(activeDay.intake.proteinG),
                    target: Math.round(rec.protein.grams),
                    unit: "g",
                    color: MACRO_COLORS.protein,
                  },
                  {
                    label: "Glucides",
                    current: Math.round(totalActualCarbs),
                    target: Math.round(rec.carbs.grams),
                    unit: "g",
                    color: MACRO_COLORS.carbs,
                  },
                  ...(dailyPeriPlan.totalTargetEffortCarbsG > 0
                    ? [
                        {
                          label: "G. effort",
                          current: Math.round(activeDay.intake.carbsEffortG),
                          target: dailyPeriPlan.totalTargetEffortCarbsG,
                          unit: "g",
                          color: "#f97316",
                        },
                      ]
                    : []),
                  {
                    label: "Lipides",
                    current: Math.round(activeDay.intake.fatG),
                    target: Math.round(rec.fat.grams),
                    unit: "g",
                    color: MACRO_COLORS.fat,
                  },
                  {
                    label: "Énergie",
                    current: Math.round(actual.energyIntakeKcal),
                    target: Math.round(rec.targetCalories),
                    unit: "kcal",
                    color: "#38bdf8",
                  },
                ].map((bar) => {
                  const rawPct =
                    bar.target > 0 ? Math.round((bar.current / bar.target) * 100) : 0;
                  const pct = Math.min(100, rawPct);
                  const excess = bar.current - bar.target;
                  const isOver = bar.target > 0 && rawPct > 105;
                  return (
                    <div
                      key={bar.label}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="truncate font-medium text-slate-500 dark:text-slate-400">
                          {bar.label}
                        </span>
                        {isOver && (
                          <span className="shrink-0 font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
                            +{excess}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                        {bar.current}
                        <span className="text-xs font-normal text-slate-400">
                          /{bar.target}
                          {bar.unit === "kcal" ? "" : bar.unit}
                        </span>
                      </p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isOver ? "#f59e0b" : bar.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Ligne Saisie Apports + Pas/Posture & Graphiques */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Colonne Gauche : Saisie Apports Macros + Pas/Posture */}
            <div className="space-y-4 lg:col-span-6">
              {/* Saisie Apports Macros & Calories du jour */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Utensils className="h-4 w-4 text-emerald-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Apports du jour (Calories ou Macros)
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyPreviousLoggedDay}
                      title="Copier les apports de la dernière journée saisie"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copier hier
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPhotoAnalyzer(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-500/12 px-2.5 py-1 text-xs font-bold text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Photo (IA)
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickMealForm((p) => !p)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Repas / ravito
                    </button>
                  </div>
                </div>

                {copyBanner && (
                  <div className="mb-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-800 dark:text-sky-200">
                    {copyBanner}
                  </div>
                )}

                {/* Barre saisie texte libre IA */}
                <form onSubmit={(e) => void handleAnalyzeFreeText(e)} className="mb-3">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={aiTextInput}
                      onChange={(e) => setAiTextInput(e.target.value)}
                      placeholder="Saisie rapide IA : « 2 œufs, 80g flocons d'avoine, 1 banane »..."
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={aiTextLoading || aiTextInput.trim().length < 3}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-sky-500 disabled:opacity-50"
                    >
                      {aiTextLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Estimer IA
                    </button>
                  </div>
                  {aiTextError && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                      {aiTextError}
                    </p>
                  )}
                </form>

                {/* Prévisualisation estimation texte libre IA */}
                {aiTextPreview && (
                  <div className="mb-3 space-y-2 rounded-xl border border-sky-500/35 bg-sky-500/[0.06] p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">
                          {aiTextPreview.mealTitle}
                        </p>
                        <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          ~{aiTextPreview.totalKcal} kcal • P:{aiTextPreview.proteinG}g • G repas:
                          {aiTextPreview.carbsMealG}g
                          {aiTextPreview.carbsEffortG > 0
                            ? ` • G effort:${aiTextPreview.carbsEffortG}g`
                            : ""}{" "}
                          • L:{aiTextPreview.fatG}g
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiTextPreview(null)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {aiTextPreview.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {aiTextPreview.notes}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleQuickAddEntry({
                            label: aiTextPreview.mealTitle,
                            proteinG: aiTextPreview.proteinG,
                            carbsMealG: aiTextPreview.carbsMealG,
                            carbsEffortG: aiTextPreview.carbsEffortG,
                            fatG: aiTextPreview.fatG,
                          });
                          setAiTextPreview(null);
                          setAiTextInput("");
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500"
                      >
                        Ajouter au jour
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleSaveFavorite({
                            label: aiTextPreview.mealTitle,
                            proteinG: aiTextPreview.proteinG,
                            carbsMealG: aiTextPreview.carbsMealG,
                            carbsEffortG: aiTextPreview.carbsEffortG,
                            fatG: aiTextPreview.fatG,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300"
                      >
                        <Star className="h-3 w-3" />
                        Sauver en favori
                      </button>
                    </div>
                  </div>
                )}

                {/* Mes favoris enregistrés (1 clic) */}
                {favorites.length > 0 && (
                  <div className="mb-3 space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                      ★ Mes repas favoris (1 clic)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {favorites.map((fav) => (
                        <div
                          key={fav.id}
                          className="inline-flex items-center rounded-lg border border-amber-400/40 bg-amber-500/10 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAddEntry({
                                label: fav.label,
                                proteinG: fav.proteinG,
                                carbsMealG: fav.carbsMealG,
                                carbsEffortG: fav.carbsEffortG,
                                fatG: fav.fatG,
                                directKcal: fav.directKcal,
                              })
                            }
                            className="px-2 py-1 font-semibold text-amber-900 hover:text-emerald-700 dark:text-amber-200"
                            title={
                              fav.directKcal > 0
                                ? `${fav.directKcal} kcal`
                                : `P:${fav.proteinG}g G:${fav.carbsMealG + fav.carbsEffortG}g L:${fav.fatG}g`
                            }
                          >
                            + {fav.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFavorite(fav.id)}
                            aria-label={`Supprimer favori ${fav.label}`}
                            className="pr-1.5 text-amber-700/60 hover:text-rose-600 dark:text-amber-300/60"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Presets rapides en 1 clic */}
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {[
                    {
                      label: "Gel (+25g G eff.)",
                      p: 0,
                      gm: 0,
                      ge: 25,
                      l: 0,
                    },
                    {
                      label: "Bidon iso (+60g G eff.)",
                      p: 0,
                      gm: 0,
                      ge: 60,
                      l: 0,
                    },
                    {
                      label: "Protéines (+30g P)",
                      p: 30,
                      gm: 3,
                      ge: 0,
                      l: 2,
                    },
                    {
                      label: "Collation récup (+20P / +50G)",
                      p: 20,
                      gm: 50,
                      ge: 0,
                      l: 5,
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        handleQuickAddEntry({
                          label: preset.label,
                          proteinG: preset.p,
                          carbsMealG: preset.gm,
                          carbsEffortG: preset.ge,
                          fatG: preset.l,
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                    >
                      + {preset.label}
                    </button>
                  ))}

                  {matchingRacePlan && (
                    <button
                      type="button"
                      onClick={() => {
                        const raceGe = Math.round(
                          matchingRacePlan.carbsPerHourG *
                            (matchingRacePlan.targetTimeSec / 3600)
                        );
                        void persistDayPatch(selectedDate, {
                          carbsEffortG: raceGe,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-orange-400/40 bg-orange-500/10 px-2 py-1 text-[11px] font-bold text-orange-700 hover:bg-orange-500/20 dark:text-orange-300"
                    >
                      <Flag className="h-3 w-3" />
                      Plan course « {matchingRacePlan.name} » (
                      {Math.round(
                        matchingRacePlan.carbsPerHourG *
                          (matchingRacePlan.targetTimeSec / 3600)
                      )}
                      g G_effort)
                    </button>
                  )}
                </div>

                {/* Mini-formulaire d'ajout incrémental repas/collation (Kcal ou Macros) */}
                {showQuickMealForm && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (quickEntryMode === "kcal") {
                        const kcalVal = Math.max(0, Math.round(Number(quickKcal) || 0));
                        if (kcalVal <= 0) return;
                        handleQuickAddEntry({
                          label: quickLabel || "Repas (kcal)",
                          proteinG: 0,
                          carbsMealG: 0,
                          carbsEffortG: 0,
                          fatG: 0,
                          directKcal: kcalVal,
                        });
                      } else {
                        handleQuickAddEntry({
                          label: quickLabel || "Repas",
                          proteinG: Number(quickP) || 0,
                          carbsMealG: Number(quickGm) || 0,
                          carbsEffortG: Number(quickGe) || 0,
                          fatG: Number(quickL) || 0,
                          directKcal: 0,
                        });
                      }
                      setQuickLabel("");
                      setQuickKcal("");
                      setQuickP("");
                      setQuickGm("");
                      setQuickGe("");
                      setQuickL("");
                      setShowQuickMealForm(false);
                    }}
                    className="mb-3 space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        Mode d&apos;ajout :
                      </span>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() => setQuickEntryMode("kcal")}
                          className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold transition ${
                            quickEntryMode === "kcal"
                              ? "bg-amber-500 text-white"
                              : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          Par Calories (kcal)
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickEntryMode("macros")}
                          className={`rounded-md px-2.5 py-0.5 text-[11px] font-bold transition ${
                            quickEntryMode === "macros"
                              ? "bg-emerald-600 text-white"
                              : "text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          Par Macros (P/G/L)
                        </button>
                      </div>
                    </div>

                    {quickEntryMode === "kcal" ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          placeholder="Libellé (ex. Déjeuner resto)"
                          value={quickLabel}
                          onChange={(e) => setQuickLabel(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Calories (kcal)"
                          value={quickKcal}
                          onChange={(e) => setQuickKcal(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        <input
                          type="text"
                          placeholder="Libellé (ex. Déjeuner)"
                          value={quickLabel}
                          onChange={(e) => setQuickLabel(e.target.value)}
                          className="col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-1 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Prot (g)"
                          value={quickP}
                          onChange={(e) => setQuickP(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="G repas (g)"
                          value={quickGm}
                          onChange={(e) => setQuickGm(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="G effort (g)"
                          value={quickGe}
                          onChange={(e) => setQuickGe(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Lip (g)"
                          value={quickL}
                          onChange={(e) => setQuickL(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500">
                        {quickEntryMode === "kcal"
                          ? "TEF automatique appliqué au taux moyen pondéré (τ ≈ 8,5 %)."
                          : "TEF biochimique exact par macronutriment."}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowQuickMealForm(false)}
                          className="rounded-lg px-2.5 py-1 text-xs text-slate-500"
                        >
                          Fermer
                        </button>
                        <button
                          type="submit"
                          className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500"
                        >
                          Additionner au jour
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {/* Compteur direct en Calories (sans macros) */}
                <div className="mb-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-300">
                        Calories directes (repas saisis sans macros)
                      </label>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        S&apos;additionne aux macros ci-dessous • TEF pondéré ({(activeDay.dej.fixedPointAudit.weightedTau * 100).toFixed(2)} %) pris en compte
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={50}
                        placeholder="0"
                        value={
                          currentEntry?.directKcal != null
                            ? currentEntry.directKcal
                            : ""
                        }
                        onChange={(e) =>
                          void persistDayPatch(selectedDate, {
                            directKcal:
                              e.target.value === ""
                                ? null
                                : Math.max(0, Math.round(Number(e.target.value))),
                          })
                        }
                        className="w-24 rounded-xl border border-amber-400/50 bg-white px-2.5 py-1.5 text-right font-mono text-xs font-bold text-slate-900 dark:border-amber-500/30 dark:bg-slate-950 dark:text-white"
                      />
                      <span className="text-xs font-semibold text-slate-500">
                        kcal
                      </span>
                    </div>
                  </div>
                </div>

                {/* 4 compteurs totaux éditables en direct */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Protéines (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(Math.round(rec.protein.grams))}
                      value={
                        currentEntry?.proteinG != null
                          ? currentEntry.proteinG
                          : ""
                      }
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          proteinG:
                            e.target.value === ""
                              ? null
                              : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <span className="font-mono text-xs text-slate-400">
                      Cible {Math.round(rec.protein.grams)}g
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      G. repas (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(Math.round(rec.carbs.grams))}
                      value={
                        currentEntry?.carbsMealG != null
                          ? currentEntry.carbsMealG
                          : ""
                      }
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          carbsMealG:
                            e.target.value === ""
                              ? null
                              : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <span className="font-mono text-xs text-slate-400">
                      Cible {Math.round(rec.carbs.grams)}g
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      G. effort (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={
                        currentEntry?.carbsEffortG != null
                          ? currentEntry.carbsEffortG
                          : ""
                      }
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          carbsEffortG:
                            e.target.value === ""
                              ? null
                              : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <span className="font-mono text-xs text-slate-400">
                      {dailyPeriPlan.totalTargetEffortCarbsG > 0
                        ? `Cible ${dailyPeriPlan.totalTargetEffortCarbsG}g`
                        : "Intra-effort"}
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Lipides (g)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={String(Math.round(rec.fat.grams))}
                      value={
                        currentEntry?.fatG != null ? currentEntry.fatG : ""
                      }
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          fatG:
                            e.target.value === ""
                              ? null
                              : Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <span className="font-mono text-xs text-slate-400">
                      Cible {Math.round(rec.fat.grams)}g
                    </span>
                  </div>
                </div>

                {/* Journal léger des ajouts rapides de la journée (édition inline + favori) */}
                {activeDay.intakeEntries.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <span className="text-[10px] font-semibold uppercase text-slate-400">
                      Ajouts enregistrés aujourd&apos;hui
                    </span>
                    {activeDay.intakeEntries.map((item) => {
                      const isEditing = editingEntryId === item.id && editDraft !== null;
                      if (isEditing) {
                        return (
                          <div
                            key={item.id}
                            className="space-y-2 rounded-xl border border-sky-500/40 bg-sky-500/5 p-2.5 text-xs"
                          >
                            <input
                              type="text"
                              value={editDraft.label}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, label: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                            <div className="grid grid-cols-5 gap-1.5">
                              <input
                                type="number"
                                min={0}
                                placeholder="P"
                                value={editDraft.proteinG}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, proteinG: e.target.value })
                                }
                                title="Protéines (g)"
                                className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              />
                              <input
                                type="number"
                                min={0}
                                placeholder="Gm"
                                value={editDraft.carbsMealG}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, carbsMealG: e.target.value })
                                }
                                title="Glucides repas (g)"
                                className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              />
                              <input
                                type="number"
                                min={0}
                                placeholder="Ge"
                                value={editDraft.carbsEffortG}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, carbsEffortG: e.target.value })
                                }
                                title="Glucides effort (g)"
                                className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              />
                              <input
                                type="number"
                                min={0}
                                placeholder="L"
                                value={editDraft.fatG}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, fatG: e.target.value })
                                }
                                title="Lipides (g)"
                                className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              />
                              <input
                                type="number"
                                min={0}
                                placeholder="kcal"
                                value={editDraft.directKcal}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, directKcal: e.target.value })
                                }
                                title="Calories directes (kcal)"
                                className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              />
                            </div>
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEntryId(null);
                                  setEditDraft(null);
                                }}
                                className="rounded-md px-2 py-1 text-[11px] text-slate-500"
                              >
                                Annuler
                              </button>
                              <button
                                type="button"
                                onClick={handleSaveEditedEntry}
                                className="rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white"
                              >
                                Valider
                              </button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1 text-xs dark:bg-slate-950"
                        >
                          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                            {item.label}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono text-[11px] text-slate-500">
                              {item.directKcal && item.directKcal > 0
                                ? `${Math.round(item.directKcal)} kcal`
                                : `P:${item.proteinG} G:${item.carbsMealG + item.carbsEffortG} L:${item.fatG}g`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleSaveFavorite({
                                  label: item.label,
                                  proteinG: item.proteinG,
                                  carbsMealG: item.carbsMealG,
                                  carbsEffortG: item.carbsEffortG,
                                  fatG: item.fatG,
                                  directKcal: item.directKcal ?? 0,
                                })
                              }
                              className="text-slate-400 hover:text-amber-500"
                              title="Enregistrer comme favori"
                            >
                              <Star className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEntryId(item.id);
                                setEditDraft({
                                  label: item.label,
                                  proteinG: String(item.proteinG),
                                  carbsMealG: String(item.carbsMealG),
                                  carbsEffortG: String(item.carbsEffortG),
                                  fatG: String(item.fatG),
                                  directKcal: String(item.directKcal ?? 0),
                                });
                              }}
                              className="text-slate-400 hover:text-sky-500"
                              title="Modifier cet ajout"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveQuickEntry(item.id)}
                              className="text-slate-400 hover:text-rose-500"
                              title="Retirer cet ajout"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Pas quotidiens (NEAT), Posture & Objectif du jour */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Footprints className="h-4 w-4 text-teal-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Pas quotidiens (NEAT), Posture &amp; Objectif
                    </h3>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      activeDay.isEstimatedSteps
                        ? "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {activeDay.isEstimatedSteps
                      ? activeDay.rawSteps === 0
                        ? "0 pas (non saisi)"
                        : `Défaut (${activeDay.rawSteps})`
                      : activeDay.deductedSportSteps > 0
                      ? `${activeDay.steps.toLocaleString("fr-FR")} pas nets`
                      : "Pas réels saisis"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Pas du jour (montre / iPhone)
                    </label>
                    <input
                      type="number"
                      step={500}
                      min={0}
                      placeholder={String(localSettings.defaultDailySteps)}
                      value={
                        currentEntry?.steps != null ? currentEntry.steps : ""
                      }
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          steps:
                            e.target.value === ""
                              ? null
                              : Math.max(0, Math.round(Number(e.target.value))),
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <span className="text-[10px] text-slate-400">
                      +{Math.round(activeDay.dej.stepsAudit.kcalPerDay)} kcal (
                      {activeDay.dej.stepsAudit.netDistanceKm.toFixed(1)} km nets)
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Posture du jour
                    </label>
                    <select
                      value={activeDay.posturalProfile}
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          posturalProfileOverride:
                            e.target.value as PosturalProfile,
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="sédentaire">Sédentaire (1.10)</option>
                      <option value="peu actif">Peu actif (1.20)</option>
                      <option value="actif">Actif (1.35)</option>
                      <option value="très actif">Très actif (1.50)</option>
                    </select>
                    <span className="text-[10px] text-slate-400">
                      +{Math.round(activeDay.dej.postureKcal)} kcal hors MB (laisser sédentaire si pas saisis)
                    </span>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Objectif kcal (Δ cible)
                    </label>
                    <select
                      value={String(activeDay.targetDeltaKcal)}
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          targetDeltaKcalOverride: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="0">Maintien strict (0 kcal)</option>
                      <option value="-200">Déficit léger (-200 kcal)</option>
                      <option value="-350">Sèche contrôlée (-350 kcal)</option>
                      <option value="250">Surplus / Recharge (+250 kcal)</option>
                      <option value="500">Carb-loading course (+500 kcal)</option>
                      {![0, -200, -350, 250, 500].includes(activeDay.targetDeltaKcal) && (
                        <option value={String(activeDay.targetDeltaKcal)}>
                          Personnalisé ({activeDay.targetDeltaKcal >= 0 ? "+" : ""}
                          {activeDay.targetDeltaKcal} kcal)
                        </option>
                      )}
                    </select>
                    <span className="text-[10px] text-slate-400">
                      Cible = {Math.round(rec.targetCalories)} kcal
                    </span>
                  </div>
                </div>

                {/* Note nutritionnelle du jour */}
                <div className="mt-3">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Notes nutrition / digestion / ressenti énergétique
                  </label>
                  <input
                    type="text"
                    placeholder="Ex. Bonne tolérance aux 60g/h, faim en soirée, hydratation 2,5 L..."
                    value={currentEntry?.notes ?? ""}
                    onChange={(e) =>
                      void persistDayPatch(selectedDate, {
                        notes: e.target.value || null,
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                {/* Anti double-comptage Pas montre vs Course / Marche MET */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={activeDay.deductSportSteps}
                      onChange={(e) =>
                        void persistDayPatch(selectedDate, {
                          deductSportSteps: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded accent-teal-600"
                    />
                    <span>
                      Déduire auto les pas des séances Course &amp; Marche MET (anti double-comptage)
                    </span>
                  </label>

                  {activeDay.estimatedSportSteps > 0 && (
                    <span className="font-mono text-[10px] font-semibold text-teal-700 dark:text-teal-300">
                      {activeDay.deductSportSteps
                        ? `${activeDay.rawSteps.toLocaleString("fr-FR")} bruts − ${activeDay.deductedSportSteps.toLocaleString("fr-FR")} sport = ${activeDay.steps.toLocaleString("fr-FR")} nets`
                        : `~${activeDay.estimatedSportSteps.toLocaleString("fr-FR")} pas sport non déduits`}
                    </span>
                  )}
                </div>
              </section>

              {/* Séances synchronisées du calendrier + Activités Compendium 513 MET */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Dumbbell className="h-4 w-4 text-orange-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Dépenses sportives NETTES du jour
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMetPicker(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-500/12 px-2.5 py-1 text-xs font-bold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Activité (513 MET)
                  </button>
                </div>

                {activeDay.syncedWorkouts.length === 0 &&
                activeDay.extraActivities.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-400">
                    Aucune séance au calendrier ce jour. Vous pouvez ajouter une activité hors calendrier via les 513 MET.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeDay.syncedWorkouts.map((sw) => {
                      const runNet = activeDay.dej.runsAudit.find(
                        (r) => r.sourceWorkoutId === sw.workoutId
                      )?.selectedNetKcal;
                      const bikeNet = activeDay.dej.ridesAudit.find(
                        (r) => r.sourceWorkoutId === sw.workoutId
                      )?.netKcal;
                      const strNet = activeDay.dej.strengthAudit.find(
                        (s) => s.sourceWorkoutId === sw.workoutId
                      )?.netKcal;
                      const metNet = activeDay.dej.otherMetAudit.find(
                        (m) => m.sourceWorkoutId === sw.workoutId
                      )?.netKcal;
                      const netKcal =
                        runNet ?? bikeNet ?? strNet ?? metNet ?? 0;

                      return (
                        <div
                          key={sw.workoutId}
                          className={`rounded-xl border p-2.5 text-xs transition ${
                            sw.included
                              ? "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60"
                              : "border-dashed border-slate-200 bg-slate-50/30 opacity-60 dark:border-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {sw.title}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    sw.status === "completed"
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                      : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                  }`}
                                >
                                  {sw.status === "completed"
                                    ? "Réalisée"
                                    : "Planifiée"}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {formatDuration(sw.durationSec)} •{" "}
                                {sw.inferredDetails}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              {sw.included && (
                                <span className="font-mono text-xs font-extrabold text-orange-600 dark:text-orange-400">
                                  +{Math.round(netKcal)} kcal
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateWorkoutOverride(sw.workoutId, {
                                    excluded: sw.included,
                                  })
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              >
                                {sw.included ? "Ignorer" : "Inclure"}
                              </button>
                            </div>
                          </div>

                          {/* Ajustement rapide Muscu (Haut/Bas & Intensité) ou Vélo (Watts) */}
                          {sw.included && sw.sport === "strength" && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                              <span className="text-[10px] text-slate-500">
                                Classification :
                              </span>
                              <select
                                value={sw.inferredStrengthZone ?? "lower"}
                                onChange={(e) =>
                                  handleUpdateWorkoutOverride(sw.workoutId, {
                                    strengthZone: e.target
                                      .value as StrengthZone,
                                  })
                                }
                                className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              >
                                <option value="lower">
                                  Bas du corps (5.0 / 6.0 MET)
                                </option>
                                <option value="upper">
                                  Haut du corps (3.5 / 4.8 MET)
                                </option>
                              </select>
                              <select
                                value={
                                  sw.inferredStrengthIntensity ?? "Modérée"
                                }
                                onChange={(e) =>
                                  handleUpdateWorkoutOverride(sw.workoutId, {
                                    strengthIntensity: e.target
                                      .value as StrengthIntensity,
                                  })
                                }
                                className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                              >
                                <option value="Modérée">Modérée</option>
                                <option value="Intense">
                                  Intense (+5% EPOC si Bas)
                                </option>
                              </select>
                            </div>
                          )}

                          {sw.included &&
                            sw.sport === "bike" &&
                            sw.isEstimatedMetric && (
                              <div className="mt-2 flex items-center gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                                <span className="text-[10px] text-slate-500">
                                  Ajuster Watts moy. :
                                </span>
                                <input
                                  type="number"
                                  min={40}
                                  max={500}
                                  value={sw.inferredWatts ?? 180}
                                  onChange={(e) =>
                                    handleUpdateWorkoutOverride(sw.workoutId, {
                                      customWatts: Number(e.target.value) || null,
                                    })
                                  }
                                  className="w-16 rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                />
                                <span className="text-[10px] text-slate-400">
                                  W
                                </span>
                              </div>
                            )}
                        </div>
                      );
                    })}

                    {/* Activités hors calendrier (Compendium 513 MET) */}
                    {activeDay.extraActivities.map((act) => {
                      const auditItem = activeDay.dej.otherMetAudit.find(
                        (m) => m.id === act.id
                      );
                      return (
                        <div
                          key={act.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-violet-500/25 bg-violet-500/5 p-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-slate-900 dark:text-white">
                              {act.activityLabel}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {act.category} • {act.hours}h
                              {String(act.minutes).padStart(2, "0")} ({act.met}{" "}
                              MET)
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-violet-700 dark:text-violet-300">
                              +{Math.round(auditItem?.netKcal ?? 0)} kcal
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const nextExtra =
                                  activeDay.extraActivities.filter(
                                    (x) => x.id !== act.id
                                  );
                                void persistDayPatch(selectedDate, {
                                  extraActivitiesJson: nextExtra,
                                });
                              }}
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Colonne Droite : Donut Répartition G/L/P + Barres 8 Postes DEJ */}
            <div className="space-y-4 lg:col-span-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-sky-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Répartition Nutritionnelle Recommandée (% G/L/P)
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Basé sur {activeDay.weightKg.toFixed(1)} kg
                  </span>
                </div>
                <MacroDonutChart
                  recommendation={rec}
                  actualIntake={{
                    hasLogged: activeDay.hasLoggedIntake,
                    proteinG: activeDay.intake.proteinG,
                    carbsG: totalActualCarbs,
                    fatG: activeDay.intake.fatG,
                    energyIntakeKcal: actual.energyIntakeKcal,
                  }}
                />
              </section>

              {/* Protocole Péri-Entraînement du jour (divulgation progressive) */}
              {dailyPeriPlan.sessions.length > 0 && (
                <section className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Zap className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Ravitaillement du jour
                      </h3>
                    </div>
                    {dailyPeriPlan.totalTargetEffortCarbsG > 0 && (
                      <span className="rounded-md bg-sky-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                        {Math.round(activeDay.intake.carbsEffortG)} /{" "}
                        {dailyPeriPlan.totalTargetEffortCarbsG} g effort
                      </span>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {dailyPeriPlan.sessions.map((s) => (
                      <div
                        key={s.workoutId}
                        className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {s.title}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-slate-500 dark:text-slate-400">
                            {s.durationMin}m · {s.netSportKcal} kcal
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2 font-mono text-xs">
                          <span className="rounded-md bg-white px-2 py-0.5 text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                            Pendant : {s.intraCarbsPerHourG}g/h ({s.intraTotalCarbsG}g)
                          </span>
                          <span className="rounded-md bg-emerald-500/12 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            Récup : {s.postCarbsG}g G + {s.postProteinG}g P
                          </span>
                        </div>
                        <CollapsibleDetail title="Protocole détaillé" summary={s.equivalentsLabel}>
                          <p className="leading-relaxed">{s.protocolSummary}</p>
                        </CollapsibleDetail>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Flame className="h-4 w-4 text-orange-500" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Décomposition de la DEJ (8 postes nets)
                    </h3>
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                    {Math.round(activeDay.dej.dejKcal)} kcal/j
                  </span>
                </div>
                <DejBreakdownBarChart
                  breakdown={activeDay.dej.breakdown}
                  dejKcal={activeDay.dej.dejKcal}
                />
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ==================== SOUS-VUE 2 : SEMAINE & TENDANCES ==================== */}
      {subView === "trends" && (
        <div className="space-y-4">
          {/* KPIs synthèse de la semaine active (jours écoulés jusqu'à aujourd'hui inclus) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="text-[11px] font-semibold text-slate-500">
                DEJ Moyenne ({weekSummary.daysCount > 0 ? `${weekSummary.daysCount} j écoulé${weekSummary.daysCount > 1 ? "s" : ""}` : "Sem. à venir"})
              </span>
              <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 dark:text-white">
                {weekSummary.daysCount > 0
                  ? `${Math.round(weekSummary.avgDejKcal)} kcal/j`
                  : "—"}
              </p>
              <span className="text-[11px] text-slate-400">
                {weekSummary.daysCount > 0
                  ? `Cumul ${weekSummary.daysCount}j : ${Math.round(weekSummary.totalDejKcal).toLocaleString("fr-FR")} kcal`
                  : "Aucun jour écoulé sur cette semaine"}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="text-[11px] font-semibold text-slate-500">
                Apports EI Moyens ({weekSummary.loggedIntakeDaysCount}/{weekSummary.daysCount} j)
              </span>
              <p className="mt-1 font-mono text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {weekSummary.loggedIntakeDaysCount > 0
                  ? `${Math.round(weekSummary.avgLoggedEiKcal)} kcal/j`
                  : "—"}
              </p>
              <span className="text-[11px] text-slate-400">
                P:{Math.round(weekSummary.avgLoggedProteinG)}g • G:
                {Math.round(weekSummary.avgLoggedCarbsG)}g • L:
                {Math.round(weekSummary.avgLoggedFatG)}g
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="text-[11px] font-semibold text-slate-500">
                Bilan Cumulé ({weekSummary.loggedIntakeDaysCount}/{weekSummary.daysCount} j saisis)
              </span>
              <p
                className={`mt-1 font-mono text-xl font-extrabold ${
                  weekSummary.cumulativeBalanceLoggedKcal < -1500
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-sky-600 dark:text-sky-300"
                }`}
              >
                {weekSummary.loggedIntakeDaysCount > 0
                  ? `${
                      weekSummary.cumulativeBalanceLoggedKcal >= 0 ? "+" : ""
                    }${Math.round(weekSummary.cumulativeBalanceLoggedKcal)} kcal`
                  : "—"}
              </p>
              <span className="text-[11px] text-slate-400">
                Moy.{" "}
                {weekSummary.loggedIntakeDaysCount > 0
                  ? `${Math.round(weekSummary.avgLoggedBalanceKcal)} kcal/j`
                  : "0 kcal/j"}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="text-[11px] font-semibold text-slate-500">
                Pas Moyens (NEAT)
              </span>
              <p className="mt-1 font-mono text-xl font-extrabold text-teal-600 dark:text-teal-400">
                {weekSummary.daysCount > 0
                  ? `${weekSummary.avgSteps.toLocaleString("fr-FR")} /j`
                  : "—"}
              </p>
              <span className="text-[11px] text-slate-400">
                {weekSummary.daysCount > 0
                  ? `+${Math.round(weekSummary.breakdownTotalsPerDayAvg.steps ?? 0)} kcal/j net`
                  : "—"}
              </span>
            </div>
          </div>

          {/* Graphique combiné DEJ vs EI vs Courbe de poids */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Évolution DEJ vs Apports (EI) &amp; Poids matinal
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Croisez votre disponibilité énergétique quotidienne avec l&apos;évolution du poids issu du Check-in.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => setTrendRange(7)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    trendRange === 7
                      ? "bg-sky-500 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Semaine active (7j)
                </button>
                <button
                  type="button"
                  onClick={() => setTrendRange(28)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    trendRange === 28
                      ? "bg-sky-500 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  28 derniers jours
                </button>
              </div>
            </div>

            <NutritionTrendChart points={trendPoints} />
          </section>

          {/* Tableau récapitulatif Lun–Dim */}
          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-2.5 text-sm font-bold text-slate-900 dark:text-white">
              Détail journalier de la semaine
            </h3>
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-400 dark:border-slate-800">
                  <th className="py-2">Jour</th>
                  <th className="py-2 text-right">Pas</th>
                  <th className="py-2 text-right">Sport net</th>
                  <th className="py-2 text-right">DEJ</th>
                  <th className="py-2 text-right">Cible P / G / L</th>
                  <th className="py-2 text-right">Apports EI</th>
                  <th className="py-2 text-right">Bilan Δ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {resolvedWeekDays.map((d, i) => {
                  const isFutureDay = d.date > todayStr;
                  const sportNet =
                    d.dej.runDailyKcal +
                    d.dej.bikeDailyKcal +
                    d.dej.strengthDailyKcal +
                    d.dej.otherMetDailyKcal;
                  return (
                    <tr
                      key={d.date}
                      onClick={() => {
                        onSelectDate(d.date);
                        setSubView("day");
                      }}
                      className={`cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                        isFutureDay ? "opacity-55" : ""
                      }`}
                    >
                      <td className="py-2 font-semibold text-slate-900 dark:text-white">
                        {DAY_NAMES_SHORT[i]} {d.date.slice(8, 10)}/
                        {d.date.slice(5, 7)}
                        {isFutureDay && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            À venir
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                        {d.steps.toLocaleString("fr-FR")}
                        {d.isEstimatedSteps ? "*" : ""}
                      </td>
                      <td className="py-2 text-right font-mono text-orange-600 dark:text-orange-400">
                        +{Math.round(sportNet)} kcal
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                        {Math.round(d.dej.dejKcal)} kcal
                      </td>
                      <td className="py-2 text-right font-mono text-slate-500">
                        {Math.round(d.dej.recommendation.protein.grams)} /{" "}
                        {Math.round(d.dej.recommendation.carbs.grams)} /{" "}
                        {Math.round(d.dej.recommendation.fat.grams)} g
                      </td>
                      <td className="py-2 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {d.hasLoggedIntake
                          ? `${Math.round(
                              d.dej.actualIntakeAudit.energyIntakeKcal
                            )} kcal`
                          : "—"}
                      </td>
                      <td className="py-2 text-right font-mono font-bold">
                        {d.hasLoggedIntake
                          ? `${
                              d.dej.actualIntakeAudit.energyBalanceKcal >= 0
                                ? "+"
                                : ""
                            }${Math.round(
                              d.dej.actualIntakeAudit.energyBalanceKcal
                            )}`
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* ==================== SOUS-VUE 3 : AUDIT, CONSTANTES & SIMULATEUR ==================== */}
      {subView === "audit" && (
        <NutritionAuditAndSimulator
          activeDay={activeDay}
          nutritionSettings={localSettings}
          defaultWeightKg={localRefWeightKg}
          onSettingsUpdated={(next, nextW) => {
            setLocalSettings(next);
            if (nextW && nextW > 0) setLocalRefWeightKg(nextW);
            router.refresh();
          }}
        />
      )}

      {/* Modale d'analyse photo d'assiette (Gemini Vision) */}
      {showPhotoAnalyzer && (
        <MealPhotoAnalyzerModal
          onConfirmEntry={(entry) => handleQuickAddEntry(entry)}
          onClose={() => setShowPhotoAnalyzer(false)}
        />
      )}

      {/* Modale de sélection sur les 513 activités Compendium */}
      {showMetPicker && (
        <CompendiumPickerModal
          weightKg={activeDay.weightKg}
          mbHourlyKcal={activeDay.dej.mbHourlyKcal}
          onAdd={(act: NutritionExtraMetActivity) => {
            const nextExtra = [...activeDay.extraActivities, act];
            void persistDayPatch(selectedDate, {
              extraActivitiesJson: nextExtra,
            });
          }}
          onClose={() => setShowMetPicker(false)}
        />
      )}
    </div>
  );
}
