"use client";

import { useEffect, useMemo, useState } from "react";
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
  KeyRound,
  Link2,
  Trash2,
  Copy,
  LogOut,
  ShieldCheck,
  Loader2,
} from "lucide-react";
import type { AuthUserInfo, ThresholdHistoryData, UserSettingsData } from "@/lib/types";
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
  currentUser?: AuthUserInfo | null;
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
  currentUser = null,
  onClose,
}: SettingsModalProps) {
  const router = useRouter();
  const isDark = useIsDarkTheme();
  const [activeTab, setActiveTab] = useState<"profile" | "zones" | "account">("profile");

  // État Strava + Clés API personnelles (onglet Compte & Sync)
  const [stravaStatus, setStravaStatus] = useState<{
    configured: boolean;
    connected: boolean;
    athleteName: string | null;
    lastSyncAt: string | null;
  } | null>(null);
  const [stravaSyncing, setStravaSyncing] = useState(false);
  const [stravaMsg, setStravaMsg] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<
    Array<{ id: number; label: string; keyPrefix: string; lastUsedAt: string | null; createdAt: string }>
  >([]);
  const [newKeyLabel, setNewKeyLabel] = useState("Raccourci iOS COROS");
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== "account") return;
    let cancelled = false;
    setAccountLoading(true);
    Promise.all([
      fetch("/api/integrations/strava/status").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/auth/api-keys").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([sData, kData]) => {
        if (cancelled) return;
        if (sData?.ok) {
          setStravaStatus({
            configured: Boolean(sData.configured),
            connected: Boolean(sData.connected),
            athleteName: sData.athleteName ?? null,
            lastSyncAt: sData.lastSyncAt ?? null,
          });
        }
        if (kData?.ok && Array.isArray(kData.keys)) {
          setApiKeys(kData.keys);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAccountLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  const handleSyncStrava = async () => {
    setStravaSyncing(true);
    setStravaMsg(null);
    try {
      const res = await fetch("/api/integrations/strava/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ daysBack: 30 }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        imported?: number;
        duplicates?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStravaMsg(data.error ?? "Erreur de synchronisation Strava.");
      } else {
        setStravaMsg(
          `Sync terminée : ${data.imported ?? 0} importée(s), ${data.duplicates ?? 0} doublon(s) ignoré(s).`
        );
        setStravaStatus((prev) =>
          prev ? { ...prev, lastSyncAt: new Date().toISOString() } : prev
        );
        if ((data.imported ?? 0) > 0) router.refresh();
      }
    } catch {
      setStravaMsg("Erreur réseau pendant la sync Strava.");
    } finally {
      setStravaSyncing(false);
    }
  };

  const handleDisconnectStrava = async () => {
    await fetch("/api/integrations/strava/disconnect", { method: "DELETE" });
    setStravaStatus((prev) =>
      prev ? { ...prev, connected: false, athleteName: null, lastSyncAt: null } : prev
    );
    setStravaMsg("Compte Strava déconnecté.");
  };

  const handleCreateApiKey = async () => {
    setCreatedRawKey(null);
    const res = await fetch("/api/auth/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: newKeyLabel.trim() || "Raccourci iOS" }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      rawKey?: string;
      id?: number;
      label?: string;
      keyPrefix?: string;
    };
    if (res.ok && data.ok && data.rawKey) {
      setCreatedRawKey(data.rawKey);
      setApiKeys((prev) => [
        {
          id: data.id ?? Date.now(),
          label: data.label ?? newKeyLabel,
          keyPrefix: data.keyPrefix ?? data.rawKey!.slice(0, 12),
          lastUsedAt: null,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
  };

  const handleDeleteApiKey = async (keyId: number) => {
    const res = await fetch(`/api/auth/api-keys?id=${keyId}`, { method: "DELETE" });
    if (res.ok) {
      setApiKeys((prev) => prev.filter((k) => k.id !== keyId));
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  };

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
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Profil, Zones &amp; Synchronisation
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seuils LT1/LT2, Strava OAuth et clés API personnelles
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

        {/* Onglets internes Profil / 3 Zones / Compte & Sync */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
              activeTab === "profile"
                ? "bg-white text-sky-600 shadow-xs dark:bg-slate-800 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span className="truncate">Seuils &amp; chrono</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("zones")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
              activeTab === "zones"
                ? "bg-white text-sky-600 shadow-xs dark:bg-slate-800 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="truncate">3 zones (LT1/LT2)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("account")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold transition ${
              activeTab === "account"
                ? "bg-white text-sky-600 shadow-xs dark:bg-slate-800 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="truncate">Compte &amp; Sync</span>
          </button>
        </div>

        {recalcBanner && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-200">
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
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
                    <Timer className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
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
                              ? "border-sky-500 bg-sky-500 text-white"
                              : "border-slate-200 bg-white text-slate-600 hover:border-sky-500/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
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
              <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/[0.05] p-3.5 dark:border-sky-400/30 dark:bg-sky-500/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Calculator className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Modélisation physiologique en direct
                    </span>
                  </div>
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700 ring-1 ring-sky-500/30 dark:bg-slate-900 dark:text-sky-300 dark:ring-sky-500/35">
                    Source : {estimation.source === "race_chrono" ? "Chrono course" : "Allure seuil"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">VDOT / VMA</p>
                    <p className="font-mono text-xs font-bold text-sky-600 dark:text-sky-300">
                      {estimation.vdot} • {estimation.vmaKmh} km/h
                    </p>
                    <p className="text-[10px] text-slate-400">
                      VMA {formatPace(estimation.vmaPaceSecPerKm)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">Seuil LT1 estimé</p>
                    <p className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {formatPace(estimation.lt1PaceSecPerKm)}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {Math.round(estimation.lt1FractionVdot * 100)}% VDOT • {estimation.lt1RunBpm} bpm
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                    <p className="text-[10px] text-slate-500">Seuil LT2 recommandé</p>
                    <p className="font-mono text-xs font-bold text-orange-600 dark:text-orange-400">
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
                    <p className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {estimation.lt1RunBpm} / {estimation.lt2RunBpm} bpm
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Vélo : {estimation.lt1BikeBpm} / {estimation.lt2BikeBpm} bpm
                    </p>
                  </div>
                </div>

                {/* Équivalences de course VDOT */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/85 px-3 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/75 dark:text-slate-300">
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
                      className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-orange-600"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Ajuster automatiquement LT1, LT2 &amp; les 3 zones (chrono + FCmax)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAutoAdjustAll(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-white px-3 py-1.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-500 hover:text-white dark:bg-slate-900 dark:text-sky-300 dark:hover:text-white"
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
                    <History className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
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
                            <td className="py-1.5 px-2 font-mono font-semibold text-sky-600 dark:text-sky-300">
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
                      <Database className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Sauvegarde des données (NAS SQLite)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Téléchargez une copie cohérente à chaud de votre base ou un export JSON.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(!currentUser || currentUser.role === "owner") && (
                      <a
                        href="/api/backup?format=sqlite"
                        download
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500 hover:text-white dark:text-emerald-300 dark:hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Base SQLite (.db)
                      </a>
                    )}
                    <a
                      href="/api/backup?format=json"
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      Export JSON personnel
                    </a>
                  </div>
                </div>
              </div>
            </>
          ) : activeTab === "zones" ? (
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
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-600"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Recalculer (chrono)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAutoAdjustAll(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-500 hover:text-white dark:bg-slate-900 dark:text-sky-300 dark:hover:text-white"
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
                    <Footprints className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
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
                    <HeartPulse className="h-3.5 w-3.5 text-orange-500 dark:text-orange-400" />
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
                    <Bike className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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
                    <Zap className="h-3.5 w-3.5 text-orange-500 dark:text-orange-400" />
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
          ) : (
            <div className="space-y-4">
              {/* Carte Utilisateur connecté */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {currentUser ? currentUser.name : "Session active"}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {currentUser ? `${currentUser.email} • Rôle : ${currentUser.role}` : "Authentifié"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-500 hover:text-white dark:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Déconnexion
                </button>
              </div>

              {/* Connecteur Strava OAuth2 */}
              <div className="space-y-3 rounded-xl border border-orange-500/30 bg-orange-500/[0.04] p-3.5 dark:border-orange-500/30 dark:bg-orange-500/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <Link2 className="h-3.5 w-3.5 text-orange-500" />
                      Synchronisation Strava (OAuth2 + déduplication sémantique)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Import automatique des activités + flux 1 Hz (FC, puissance, altitude, cadence). Les doublons avec vos .FIT COROS sont filtrés automatiquement.
                    </p>
                  </div>
                </div>

                {accountLoading && !stravaStatus ? (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Chargement du statut Strava...
                  </div>
                ) : !stravaStatus?.configured ? (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200">
                    Variables serveur requises sur votre NAS/Docker :{" "}
                    <code className="font-mono font-bold">STRAVA_CLIENT_ID</code>,{" "}
                    <code className="font-mono font-bold">STRAVA_CLIENT_SECRET</code> et{" "}
                    <code className="font-mono font-bold">NEXT_PUBLIC_APP_URL</code>.
                  </div>
                ) : stravaStatus.connected ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                    <div>
                      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        Connecté : {stravaStatus.athleteName ?? "Compte Strava"}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {stravaStatus.lastSyncAt
                          ? `Dernière sync : ${new Date(stravaStatus.lastSyncAt).toLocaleString("fr-FR")}`
                          : "Aucune synchronisation manuelle effectuée"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={stravaSyncing}
                        onClick={() => void handleSyncStrava()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${stravaSyncing ? "animate-spin" : ""}`} />
                        {stravaSyncing ? "Sync..." : "Synchroniser (30j)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnectStrava()}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
                      >
                        Déconnecter
                      </button>
                    </div>
                  </div>
                ) : (
                  <a
                    href="/api/integrations/strava/connect"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-orange-600"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Connecter mon compte Strava
                  </a>
                )}

                {stravaMsg && (
                  <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    {stravaMsg}
                  </p>
                )}
              </div>

              {/* Clés API personnelles pour Raccourci iOS / Webhook COROS */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <KeyRound className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Clés API personnelles (Raccourci iOS / POST /api/import)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Utilisez l&apos;en-tête <code className="font-mono">x-api-key</code> pour envoyer vos fichiers .FIT/.GPX directement sur votre compte.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.target.value)}
                    placeholder="Libellé (ex. iPhone COROS)"
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateApiKey()}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500"
                  >
                    Générer une clé
                  </button>
                </div>

                {createdRawKey && (
                  <div className="space-y-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-900 dark:text-emerald-200">
                    <p className="font-bold">
                      Copiez cette clé maintenant (elle ne sera plus affichée) :
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 overflow-x-auto rounded bg-white/80 px-2 py-1 font-mono text-[11px] text-slate-900 dark:bg-slate-950 dark:text-emerald-300">
                        {createdRawKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(createdRawKey);
                          setCopiedKey(true);
                          setTimeout(() => setCopiedKey(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedKey ? "Copié !" : "Copier"}
                      </button>
                    </div>
                  </div>
                )}

                {apiKeys.length > 0 ? (
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                    {apiKeys.map((k) => (
                      <div key={k.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {k.label}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">
                            {k.keyPrefix}••••••••
                            {k.lastUsedAt
                              ? ` • Utilisée le ${new Date(k.lastUsedAt).toLocaleDateString("fr-FR")}`
                              : " • Jamais utilisée"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteApiKey(k.id)}
                          aria-label={`Révoquer ${k.label}`}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Aucune clé API personnelle créée pour le moment.
                  </p>
                )}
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
            {activeTab !== "account" && (
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
              >
                <Save className="h-4 w-4" />
                {isSaving ? "Enregistrement..." : "Enregistrer"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
