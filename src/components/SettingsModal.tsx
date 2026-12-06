"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Save,
  Download,
  Database,
  FileJson,
  History,
  Sliders,
  Layers,
  RefreshCw,
  Footprints,
  Bike,
  HeartPulse,
  Zap,
  Calculator,
  Timer,
  Check,
} from "lucide-react";
import type { ThresholdHistoryData, UserSettingsData } from "@/lib/types";
import { updateUserSettingsAction } from "@/actions/workout-actions";
import { formatPace } from "@/lib/date-utils";
import {
  buildDefaultAthleteZones,
  computePhysiologicalEstimation,
  formatRaceClock,
  resolveAthleteZones,
  ZONE_IDS,
  ZONE_STYLES,
  type AthleteZonesConfig,
} from "@/lib/zones";
import { useIsDarkTheme } from "./ThemeToggle";

interface SettingsModalProps {
  settings: UserSettingsData;
  thresholdHistory?: ThresholdHistoryData[];
  onClose: () => void;
}

const RACE_DISTANCE_PRESETS: Array<{ label: string; meters: number }> = [
  { label: "5 km", meters: 5000 },
  { label: "10 km", meters: 10000 },
  { label: "15 km", meters: 15000 },
  { label: "Semi", meters: 21098 },
  { label: "Marathon", meters: 42195 },
];

function PaceInputPair({
  secPerKm,
  onChange,
  label,
  fullWidth = false,
}: {
  secPerKm: number;
  onChange: (nextSec: number) => void;
  label: string;
  fullWidth?: boolean;
}) {
  const safe = Math.max(120, Math.min(900, Math.round(secPerKm || 300)));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;

  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900 ${
        fullWidth ? "w-full justify-between px-3 py-1.5" : ""
      }`}
    >
      <div className="inline-flex items-center gap-0.5">
        <input
          type="number"
          min={2}
          max={14}
          aria-label={`${label} min`}
          value={mins}
          onChange={(e) => {
            const m = Math.max(2, Math.min(14, Number(e.target.value) || 0));
            onChange(m * 60 + secs);
          }}
          className="w-8 bg-transparent text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
        />
        <span className="text-slate-400">:</span>
        <input
          type="number"
          min={0}
          max={59}
          aria-label={`${label} sec`}
          value={String(secs).padStart(2, "0")}
          onChange={(e) => {
            const s = Math.max(0, Math.min(59, Number(e.target.value) || 0));
            onChange(mins * 60 + s);
          }}
          className="w-8 bg-transparent text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
        />
      </div>
      {fullWidth && <span className="text-[11px] font-medium text-slate-400">/km</span>}
    </div>
  );
}

function splitClock(totalSec: number | null | undefined): { h: string; m: string; s: string } {
  if (!totalSec || totalSec <= 0) return { h: "", m: "", s: "" };
  const safe = Math.round(totalSec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return {
    h: h > 0 ? String(h) : "0",
    m: String(m).padStart(2, "0"),
    s: String(s).padStart(2, "0"),
  };
}

export function SettingsModal({
  settings,
  thresholdHistory = [],
  onClose,
}: SettingsModalProps) {
  const router = useRouter();
  const isDark = useIsDarkTheme();
  const [activeTab, setActiveTab] = useState<"profile" | "zones">("profile");

  const [ftpWatts, setFtpWatts] = useState(String(settings.ftpWatts));
  const [lthrBpm, setLthrBpm] = useState(String(settings.lthrBpm));
  const [maxHrBpm, setMaxHrBpm] = useState(String(settings.maxHrBpm));
  const [restingHrBpm, setRestingHrBpm] = useState(String(settings.restingHrBpm));
  const [thresholdPaceSec, setThresholdPaceSec] = useState<number>(
    settings.thresholdPaceSecPerKm || 255
  );
  const [swimCssSec, setSwimCssSec] = useState(String(settings.swimCssSecPer100m));
  const [weightKg, setWeightKg] = useState(String(settings.weightKg));
  const [notes, setNotes] = useState("");

  // Dernier chrono représentatif du niveau (distance en m + h/m/s)
  const [raceDistM, setRaceDistM] = useState<string>(
    settings.recentRaceDistanceM ? String(Math.round(settings.recentRaceDistanceM)) : ""
  );
  const initialClock = splitClock(settings.recentRaceTimeSec);
  const [raceH, setRaceH] = useState(initialClock.h);
  const [raceM, setRaceM] = useState(initialClock.m);
  const [raceS, setRaceS] = useState(initialClock.s);

  const [zones, setZones] = useState<AthleteZonesConfig>(() => resolveAthleteZones(settings));
  const [recalcBanner, setRecalcBanner] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const parsedRaceDistM = useMemo(() => {
    const v = Number(raceDistM);
    return Number.isFinite(v) && v >= 800 && v <= 100000 ? Math.round(v) : null;
  }, [raceDistM]);

  const parsedRaceTimeSec = useMemo(() => {
    const hasAny = raceH.trim() !== "" || raceM.trim() !== "" || raceS.trim() !== "";
    if (!hasAny) return null;
    const h = Math.max(0, Number(raceH) || 0);
    const m = Math.max(0, Number(raceM) || 0);
    const s = Math.max(0, Number(raceS) || 0);
    const total = Math.round(h * 3600 + m * 60 + s);
    return total >= 110 && total <= 36000 ? total : null;
  }, [raceH, raceM, raceS]);

  const hasValidRace = parsedRaceDistM !== null && parsedRaceTimeSec !== null;

  const estimation = useMemo(
    () =>
      computePhysiologicalEstimation({
        maxHrBpm: Number(maxHrBpm) || settings.maxHrBpm,
        restingHrBpm: Number(restingHrBpm) || settings.restingHrBpm,
        thresholdPaceSecPerKm: thresholdPaceSec || settings.thresholdPaceSecPerKm,
        recentRaceDistanceM: parsedRaceDistM,
        recentRaceTimeSec: parsedRaceTimeSec,
        anchorPaceOnRace: false,
      }),
    [
      maxHrBpm,
      restingHrBpm,
      thresholdPaceSec,
      parsedRaceDistM,
      parsedRaceTimeSec,
      settings.maxHrBpm,
      settings.restingHrBpm,
      settings.thresholdPaceSecPerKm,
    ]
  );

  const showFeedback = (msg: string) => {
    setRecalcBanner(msg);
    setTimeout(() => setRecalcBanner(null), 4000);
  };

  /** Recalcule automatiquement LT1, LT2 (allure + LTHR Karvonen) et les 3 zones */
  const handleAutoAdjustAll = (anchorOnRace: boolean) => {
    const nextMaxHr = Number(maxHrBpm) || settings.maxHrBpm;
    const nextRestHr = Number(restingHrBpm) || settings.restingHrBpm;
    const nextFtp = Number(ftpWatts) || settings.ftpWatts;

    const est = computePhysiologicalEstimation({
      maxHrBpm: nextMaxHr,
      restingHrBpm: nextRestHr,
      thresholdPaceSecPerKm: thresholdPaceSec,
      recentRaceDistanceM: parsedRaceDistM,
      recentRaceTimeSec: parsedRaceTimeSec,
      anchorPaceOnRace: anchorOnRace && hasValidRace,
    });

    const nextThrPace = anchorOnRace && hasValidRace ? est.recommendedLt2PaceSecPerKm : thresholdPaceSec;
    const nextLthr = est.lt2RunBpm;

    if (anchorOnRace && hasValidRace) {
      setThresholdPaceSec(nextThrPace);
      setLthrBpm(String(nextLthr));
    } else if (!Number(lthrBpm) || Number(lthrBpm) >= nextMaxHr) {
      setLthrBpm(String(nextLthr));
    }

    const built = buildDefaultAthleteZones(
      {
        ftpWatts: nextFtp,
        lthrBpm: anchorOnRace ? nextLthr : Number(lthrBpm) || nextLthr,
        maxHrBpm: nextMaxHr,
        restingHrBpm: nextRestHr,
        thresholdPaceSecPerKm: nextThrPace,
        recentRaceDistanceM: parsedRaceDistM,
        recentRaceTimeSec: parsedRaceTimeSec,
      },
      { anchorPaceOnRace: anchorOnRace && hasValidRace }
    );
    setZones(built);

    if (anchorOnRace && hasValidRace) {
      showFeedback(
        `Calibré sur chrono (VDOT ${est.vdot}) : LT1 ${formatPace(built.lt1RunPaceSecPerKm)} / LT2 ${formatPace(nextThrPace)} • FC ${built.lt1RunBpm}/${built.lt2RunBpm} bpm.`
      );
    } else {
      showFeedback(
        `3 zones recalculées : LT1 ${formatPace(built.lt1RunPaceSecPerKm)} / LT2 ${formatPace(built.lt2RunPaceSecPerKm)} • FC CAP ${built.lt1RunBpm}/${built.lt2RunBpm} bpm.`
      );
    }
  };

  const handleClearRace = () => {
    setRaceDistM("");
    setRaceH("");
    setRaceM("");
    setRaceS("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateUserSettingsAction({
        ftpWatts: Number(ftpWatts),
        lthrBpm: Number(lthrBpm),
        maxHrBpm: Number(maxHrBpm),
        restingHrBpm: Number(restingHrBpm),
        thresholdPaceSecPerKm: Math.round(thresholdPaceSec),
        swimCssSecPer100m: Number(swimCssSec),
        weightKg: Number(weightKg),
        recentRaceDistanceM: hasValidRace ? parsedRaceDistM : null,
        recentRaceTimeSec: hasValidRace ? parsedRaceTimeSec : null,
        zonesJson: zones,
        notes: notes.trim() || null,
      });
      router.refresh();
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-xs sm:p-4">
      <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Profil athlète &amp; modèle 3 zones (LT1 / LT2)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Calcul automatique par modèles Daniels-Gilbert (VDOT), Riegel, Karvonen (HRR) &amp; Millet
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Onglets internes Profil / 3 Zones */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
              activeTab === "profile"
                ? "bg-white text-[#1e3a5f] shadow-xs dark:bg-slate-800 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Seuils, chrono &amp; backup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("zones")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
              activeTab === "zones"
                ? "bg-white text-[#1e3a5f] shadow-xs dark:bg-slate-800 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Mes 3 zones (&lt;LT1 / LT1–LT2 / &gt;LT2)
          </button>
        </div>

        {recalcBanner && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#1e3a5f]/30 bg-[#1e3a5f]/10 px-3 py-2 text-[11px] font-medium text-[#1e3a5f] dark:border-[#86aad0]/40 dark:bg-[#2a4d75]/30 dark:text-[#d5e5f5]">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{recalcBanner}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
          {activeTab === "profile" ? (
            <>
              {/* Bloc 1 : Les 3 entrées pilotes demandées (FC max, allure seuil, dernier chrono) */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Timer className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-[#86aad0]" />
                    Paramètres pilotes du modèle 3 zones
                  </h3>
                  <span className="text-[10px] text-slate-400">
                    FC max • Allure LT2 • Chrono référence
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      FC Max (bpm)
                    </label>
                    <input
                      type="number"
                      required
                      min={130}
                      max={225}
                      value={maxHrBpm}
                      onChange={(e) => setMaxHrBpm(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      FC Repos (bpm)
                    </label>
                    <input
                      type="number"
                      required
                      min={32}
                      max={110}
                      value={restingHrBpm}
                      onChange={(e) => setRestingHrBpm(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Allure seuil LT2
                    </label>
                    <PaceInputPair
                      label="Allure seuil LT2"
                      secPerKm={thresholdPaceSec}
                      onChange={setThresholdPaceSec}
                      fullWidth
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      FC Seuil LT2 (bpm)
                    </label>
                    <input
                      type="number"
                      required
                      min={100}
                      max={215}
                      value={lthrBpm}
                      onChange={(e) => setLthrBpm(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* Dernier chrono le plus représentatif */}
                <div className="space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Dernier chrono représentatif du niveau (optionnel)
                    </label>
                    {hasValidRace && (
                      <button
                        type="button"
                        onClick={handleClearRace}
                        className="text-[10px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        Effacer le chrono
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {RACE_DISTANCE_PRESETS.map((preset) => {
                      const isActive = Number(raceDistM) === preset.meters;
                      return (
                        <button
                          key={preset.meters}
                          type="button"
                          onClick={() => setRaceDistM(String(preset.meters))}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                            isActive
                              ? "border-[#1e3a5f] bg-[#1e3a5f] text-white dark:border-[#2a4d75] dark:bg-[#2a4d75]"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <span className="mb-1 block text-[10px] text-slate-500">
                        Distance exacte (mètres)
                      </span>
                      <input
                        type="number"
                        min={800}
                        max={100000}
                        step={10}
                        placeholder="ex. 10000"
                        value={raceDistM}
                        onChange={(e) => setRaceDistM(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <span className="mb-1 block text-[10px] text-slate-500">
                        Temps réalisé (h : mm : ss)
                      </span>
                      <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-900">
                        <input
                          type="number"
                          min={0}
                          max={9}
                          placeholder="0"
                          aria-label="Heures chrono"
                          value={raceH}
                          onChange={(e) => setRaceH(e.target.value)}
                          className="w-10 bg-transparent text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
                        />
                        <span className="text-[11px] text-slate-400">h</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          placeholder="42"
                          aria-label="Minutes chrono"
                          value={raceM}
                          onChange={(e) => setRaceM(e.target.value)}
                          className="w-10 bg-transparent text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
                        />
                        <span className="text-[11px] text-slate-400">m</span>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          placeholder="30"
                          aria-label="Secondes chrono"
                          value={raceS}
                          onChange={(e) => setRaceS(e.target.value)}
                          className="w-10 bg-transparent text-center font-mono text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
                        />
                        <span className="text-[11px] text-slate-400">s</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Aperçu mathématique en direct (Daniels & Gilbert + Riegel + Karvonen) */}
              <div className="space-y-3 rounded-xl border border-[#1e3a5f]/25 bg-[#1e3a5f]/[0.04] p-3.5 dark:border-[#86aad0]/25 dark:bg-[#2a4d75]/15">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Calculator className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-[#86aad0]" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Modélisation physiologique en direct
                    </span>
                  </div>
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1e3a5f] ring-1 ring-slate-200 dark:bg-slate-900 dark:text-[#a8c3df] dark:ring-slate-700">
                    Source : {estimation.source === "race_chrono" ? "Chrono course" : "Allure seuil"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">VDOT / VMA</p>
                    <p className="font-mono text-xs font-bold text-[#1e3a5f] dark:text-[#a8c3df]">
                      {estimation.vdot} • {estimation.vmaKmh} km/h
                    </p>
                    <p className="text-[10px] text-slate-400">
                      VMA {formatPace(estimation.vmaPaceSecPerKm)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">Seuil LT1 estimé</p>
                    <p className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                      {formatPace(estimation.lt1PaceSecPerKm)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {Math.round(estimation.lt1FractionVdot * 100)}% VDOT • {estimation.lt1RunBpm} bpm
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">Seuil LT2 recommandé</p>
                    <p className="font-mono text-xs font-bold text-[#1e3a5f] dark:text-[#a8c3df]">
                      {formatPace(estimation.recommendedLt2PaceSecPerKm)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Dan. {formatPace(estimation.danielsLt2PaceSecPerKm)}
                      {estimation.riegelLt2PaceSecPerKm
                        ? ` / Rieg. ${formatPace(estimation.riegelLt2PaceSecPerKm)}`
                        : ""}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">FC LT1 / LT2 (Karvonen)</p>
                    <p className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                      {estimation.lt1RunBpm} / {estimation.lt2RunBpm} bpm
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Vélo : {estimation.lt1BikeBpm} / {estimation.lt2BikeBpm} bpm
                    </p>
                  </div>
                </div>

                {/* Équivalences de course VDOT */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/70 dark:text-slate-300">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Équivalences VDOT :
                  </span>
                  <div className="flex flex-wrap gap-3 font-mono text-[11px]">
                    <span>
                      5k <strong className="text-slate-900 dark:text-white">{formatRaceClock(estimation.predictions.d5kSec)}</strong>
                    </span>
                    <span>
                      10k <strong className="text-slate-900 dark:text-white">{formatRaceClock(estimation.predictions.d10kSec)}</strong>
                    </span>
                    <span>
                      Semi <strong className="text-slate-900 dark:text-white">{formatRaceClock(estimation.predictions.dHalfSec)}</strong>
                    </span>
                    <span>
                      Mar. <strong className="text-slate-900 dark:text-white">{formatRaceClock(estimation.predictions.dMarathonSec)}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {hasValidRace && (
                    <button
                      type="button"
                      onClick={() => handleAutoAdjustAll(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#162c49] dark:bg-[#2a4d75] dark:hover:bg-[#345d8c]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Ajuster automatiquement LT1, LT2 &amp; les 3 zones (chrono + FCmax)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAutoAdjustAll(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-[#1e3a5f]/50 hover:text-[#1e3a5f] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-[#a8c3df]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Recalculer les 3 zones depuis mes seuils saisis
                  </button>
                </div>
              </div>

              {/* Bloc 2 : Autres métriques (Vélo, Natation, Poids, Note) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                    FTP Vélo (Watts)
                  </label>
                  <input
                    type="number"
                    required
                    value={ftpWatts}
                    onChange={(e) => setFtpWatts(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                    CSS Natation (sec/100m)
                  </label>
                  <input
                    type="number"
                    required
                    value={swimCssSec}
                    onChange={(e) => setSwimCssSec(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                    Poids (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                    Note d&apos;évolution
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ex. 10 km officiel"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              {/* Historique des seuils & poids */}
              {thresholdHistory.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <History className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-[#86aad0]" />
                    Historique des seuils ({thresholdHistory.length})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <tr>
                          <th className="py-1.5 pr-2">Date</th>
                          <th className="py-1.5 px-2">FTP</th>
                          <th className="py-1.5 px-2">Allure LT2</th>
                          <th className="py-1.5 px-2">LTHR / Max</th>
                          <th className="py-1.5 px-2">Poids</th>
                          <th className="py-1.5 pl-2">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {thresholdHistory.slice(0, 6).map((row) => (
                          <tr key={row.id}>
                            <td className="py-1.5 pr-2 font-mono text-slate-600 dark:text-slate-300">
                              {row.recordedAt}
                            </td>
                            <td className="py-1.5 px-2 font-mono font-semibold text-slate-900 dark:text-white">
                              {row.ftpWatts} W
                            </td>
                            <td className="py-1.5 px-2 font-mono font-semibold text-[#1e3a5f] dark:text-[#a8c3df]">
                              {formatPace(row.thresholdPaceSecPerKm)}
                            </td>
                            <td className="py-1.5 px-2 font-mono text-slate-600 dark:text-slate-300">
                              {row.lthrBpm} / {row.maxHrBpm}
                            </td>
                            <td className="py-1.5 px-2 font-mono text-slate-600 dark:text-slate-300">
                              {row.weightKg} kg
                            </td>
                            <td className="py-1.5 pl-2 text-slate-500 dark:text-slate-400">
                              {row.notes ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Sauvegarde locale NAS / SQLite & Export JSON */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <Database className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                      Sauvegarde des données (NAS SQLite)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Téléchargez une copie cohérente à chaud de votre base ou un export JSON.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="/api/backup?format=sqlite"
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1e3a5f]/35 bg-[#1e3a5f]/10 px-3 py-1.5 text-xs font-semibold text-[#1e3a5f] transition hover:bg-[#1e3a5f]/20 dark:border-[#86aad0]/40 dark:bg-[#2a4d75]/25 dark:text-[#d5e5f5]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Base SQLite (.db)
                    </a>
                    <a
                      href="/api/backup?format=json"
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      Export JSON
                    </a>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Légende 3 zones + recalcul */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-wrap items-center gap-1.5">
                  {ZONE_IDS.map((z) => (
                    <span
                      key={z}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-bold ${ZONE_STYLES[z].badgeClass}`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: isDark ? ZONE_STYLES[z].darkHex : ZONE_STYLES[z].hex,
                        }}
                      />
                      {ZONE_STYLES[z].shortLabel}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {hasValidRace && (
                    <button
                      type="button"
                      onClick={() => handleAutoAdjustAll(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a5f] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#162c49] dark:bg-[#2a4d75]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Recalculer (chrono)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAutoAdjustAll(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#1e3a5f]/40 hover:text-[#1e3a5f] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Recalculer (seuils)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* 1. Zones Allure Course à pied */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Footprints className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-[#86aad0]" />
                    Allure Course à pied (min:sec/km)
                  </h3>
                  <div className="space-y-2">
                    {zones.runPace.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-2 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
                        >
                          <div>
                            <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                              {st.shortLabel}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              {row.zone === "Z1"
                                ? "Endurance"
                                : row.zone === "Z2"
                                ? "Tempo / Spé"
                                : "Seuil+ / VMA"}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <PaceInputPair
                              label={`${row.zone} rapide`}
                              secPerKm={row.fastSecPerKm}
                              onChange={(val) =>
                                setZones((prev) => ({
                                  ...prev,
                                  runPace: prev.runPace.map((z, i) =>
                                    i === idx ? { ...z, fastSecPerKm: val } : z
                                  ),
                                }))
                              }
                            />
                            <span className="text-slate-400">à</span>
                            <PaceInputPair
                              label={`${row.zone} lente`}
                              secPerKm={row.slowSecPerKm}
                              onChange={(val) =>
                                setZones((prev) => ({
                                  ...prev,
                                  runPace: prev.runPace.map((z, i) =>
                                    i === idx ? { ...z, slowSecPerKm: val } : z
                                  ),
                                }))
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Zones FC Course à pied */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <HeartPulse className="h-3.5 w-3.5 text-[#1e3a5f] dark:text-[#86aad0]" />
                    Fréquence cardiaque CAP (bpm)
                  </h3>
                  <div className="space-y-2">
                    {zones.runHr.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-2 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
                        >
                          <div>
                            <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                              {st.shortLabel}
                            </div>
                            <div className="text-[9px] text-slate-400">
                              {row.zone === "Z1"
                                ? "≤ LT1"
                                : row.zone === "Z2"
                                ? "LT1 – LT2"
                                : "> LT2"}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={40}
                              max={220}
                              value={row.minBpm}
                              onChange={(e) =>
                                setZones((prev) => ({
                                  ...prev,
                                  runHr: prev.runHr.map((z, i) =>
                                    i === idx ? { ...z, minBpm: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-slate-400">–</span>
                            <input
                              type="number"
                              min={40}
                              max={225}
                              value={row.maxBpm}
                              onChange={(e) =>
                                setZones((prev) => ({
                                  ...prev,
                                  runHr: prev.runHr.map((z, i) =>
                                    i === idx ? { ...z, maxBpm: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-[10px] text-slate-400">bpm</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Zones FC Vélo */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Bike className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    Fréquence cardiaque Vélo (bpm)
                  </h3>
                  <div className="space-y-2">
                    {zones.bikeHr.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-2 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
                        >
                          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                            {st.shortLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={40}
                              max={220}
                              value={row.minBpm}
                              onChange={(e) =>
                                setZones((prev) => ({
                                  ...prev,
                                  bikeHr: prev.bikeHr.map((z, i) =>
                                    i === idx ? { ...z, minBpm: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-slate-400">–</span>
                            <input
                              type="number"
                              min={40}
                              max={225}
                              value={row.maxBpm}
                              onChange={(e) =>
                                setZones((prev) => ({
                                  ...prev,
                                  bikeHr: prev.bikeHr.map((z, i) =>
                                    i === idx ? { ...z, maxBpm: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-[10px] text-slate-400">bpm</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Zones Puissance Vélo */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Zap className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    Puissance Vélo (Watts • FTP)
                  </h3>
                  <div className="space-y-2">
                    {zones.bikePower.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-2 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
                        >
                          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                            {st.shortLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={1200}
                              value={row.minWatts}
                              onChange={(e) =>
                                setZones((prev) => ({
                                  ...prev,
                                  bikePower: prev.bikePower.map((z, i) =>
                                    i === idx ? { ...z, minWatts: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-slate-400">–</span>
                            <input
                              type="number"
                              min={0}
                              max={1500}
                              value={row.maxWatts}
                              onChange={(e) =>
                                setZones((prev) => ({
                                  ...prev,
                                  bikePower: prev.bikePower.map((z, i) =>
                                    i === idx ? { ...z, maxWatts: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-[10px] text-slate-400">W</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 text-[11px] text-slate-500 sm:grid-cols-3 dark:text-slate-400">
                {ZONE_IDS.map((z) => (
                  <div
                    key={z}
                    className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <strong className="text-slate-800 dark:text-slate-200">
                      {ZONE_STYLES[z].shortLabel}
                    </strong>{" "}
                    — {ZONE_STYLES[z].description}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Fermer
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a5f] px-4 py-2 font-semibold text-white transition hover:bg-[#162c49] disabled:opacity-50 dark:bg-[#2a4d75] dark:hover:bg-[#345d8c]"
            >
              <Save className="h-4 w-4" />
              {isSaving ? "Enregistrement..." : "Enregistrer le profil & zones"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
