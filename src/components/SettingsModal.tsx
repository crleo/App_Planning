"use client";

import { useState } from "react";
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
} from "lucide-react";
import type { ThresholdHistoryData, UserSettingsData } from "@/lib/types";
import { updateUserSettingsAction } from "@/actions/workout-actions";
import { formatPace } from "@/lib/date-utils";
import {
  buildDefaultAthleteZones,
  resolveAthleteZones,
  ZONE_STYLES,
  type AthleteZonesConfig,
} from "@/lib/zones";

interface SettingsModalProps {
  settings: UserSettingsData;
  thresholdHistory?: ThresholdHistoryData[];
  onClose: () => void;
}

function PaceInputPair({
  secPerKm,
  onChange,
  label,
}: {
  secPerKm: number;
  onChange: (nextSec: number) => void;
  label: string;
}) {
  const safe = Math.max(120, Math.min(900, Math.round(secPerKm || 300)));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;

  return (
    <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-300 bg-white px-1.5 py-1 dark:border-slate-700 dark:bg-slate-900">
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
        className="w-8 bg-transparent text-center text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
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
        className="w-8 bg-transparent text-center text-xs font-bold text-slate-900 focus:outline-none dark:text-white"
      />
    </div>
  );
}

export function SettingsModal({
  settings,
  thresholdHistory = [],
  onClose,
}: SettingsModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"profile" | "zones">("profile");

  const [ftpWatts, setFtpWatts] = useState(String(settings.ftpWatts));
  const [lthrBpm, setLthrBpm] = useState(String(settings.lthrBpm));
  const [maxHrBpm, setMaxHrBpm] = useState(String(settings.maxHrBpm));
  const [restingHrBpm, setRestingHrBpm] = useState(String(settings.restingHrBpm));
  const [thresholdPaceSec, setThresholdPaceSec] = useState(
    String(settings.thresholdPaceSecPerKm)
  );
  const [swimCssSec, setSwimCssSec] = useState(String(settings.swimCssSecPer100m));
  const [weightKg, setWeightKg] = useState(String(settings.weightKg));
  const [notes, setNotes] = useState("");
  const [zones, setZones] = useState<AthleteZonesConfig>(() => resolveAthleteZones(settings));
  const [isSaving, setIsSaving] = useState(false);

  const handleRecalculateZones = () => {
    setZones(
      buildDefaultAthleteZones({
        ftpWatts: Number(ftpWatts) || settings.ftpWatts,
        lthrBpm: Number(lthrBpm) || settings.lthrBpm,
        maxHrBpm: Number(maxHrBpm) || settings.maxHrBpm,
        restingHrBpm: Number(restingHrBpm) || settings.restingHrBpm,
        thresholdPaceSecPerKm: Number(thresholdPaceSec) || settings.thresholdPaceSecPerKm,
      })
    );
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
        thresholdPaceSecPerKm: Number(thresholdPaceSec),
        swimCssSecPer100m: Number(swimCssSec),
        weightKg: Number(weightKg),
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
      <div className="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Profil Athlète, Zones &amp; Sauvegardes
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Vos zones personnelles (FC CAP, FC Vélo, Allure CAP, Puissance) s&apos;appliquent à
              toutes vos séances et analyses
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Onglets internes Profil / Zones */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-slate-800 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition ${
              activeTab === "profile"
                ? "bg-white text-sky-600 shadow-sm dark:bg-slate-800 dark:text-sky-400"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Seuils, Historique &amp; Backup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("zones")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 font-semibold transition ${
              activeTab === "zones"
                ? "bg-white text-sky-600 shadow-sm dark:bg-slate-800 dark:text-sky-400"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Mes Zones (FC CAP / Vélo / Allure)
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
          {activeTab === "profile" ? (
            <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    FTP Vélo (Watts)
                  </label>
                  <input
                    type="number"
                    required
                    value={ftpWatts}
                    onChange={(e) => setFtpWatts(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    Allure Seuil Course (sec/km)
                  </label>
                  <input
                    type="number"
                    required
                    value={thresholdPaceSec}
                    onChange={(e) => setThresholdPaceSec(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    Actuel : {formatPace(Number(thresholdPaceSec) || 255)} (ex: 255s = 4:15/km)
                  </span>
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    FC Seuil Lactique LTHR (bpm)
                  </label>
                  <input
                    type="number"
                    required
                    value={lthrBpm}
                    onChange={(e) => setLthrBpm(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    FC Max (bpm)
                  </label>
                  <input
                    type="number"
                    required
                    value={maxHrBpm}
                    onChange={(e) => setMaxHrBpm(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    FC Repos (bpm)
                  </label>
                  <input
                    type="number"
                    required
                    value={restingHrBpm}
                    onChange={(e) => setRestingHrBpm(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    CSS Natation (sec/100m)
                  </label>
                  <input
                    type="number"
                    required
                    value={swimCssSec}
                    onChange={(e) => setSwimCssSec(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">Poids (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-600 dark:text-slate-400">
                    Note d&apos;évolution (optionnel)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="ex. Test FTP 20min ou 10 km officiel"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              {/* Historique des seuils & poids */}
              {thresholdHistory.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <History className="h-3.5 w-3.5 text-sky-500" />
                    Historique des seuils ({thresholdHistory.length})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <tr>
                          <th className="py-1.5 pr-2">Date</th>
                          <th className="py-1.5 px-2">FTP</th>
                          <th className="py-1.5 px-2">Allure seuil</th>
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
                            <td className="py-1.5 px-2 font-semibold text-slate-900 dark:text-white">
                              {row.ftpWatts} W
                            </td>
                            <td className="py-1.5 px-2 font-semibold text-sky-600 dark:text-sky-400">
                              {formatPace(row.thresholdPaceSecPerKm)}
                            </td>
                            <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300">
                              {row.lthrBpm} / {row.maxHrBpm}
                            </td>
                            <td className="py-1.5 px-2 text-slate-600 dark:text-slate-300">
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
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <Database className="h-3.5 w-3.5 text-emerald-500" />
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
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Base SQLite (.db)
                    </a>
                    <a
                      href="/api/backup?format=json"
                      download
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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
              {/* Légende code couleur + Recalcul auto */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["Z1", "Z2", "Z3", "Z4", "Z5"] as const).map((z) => (
                    <span
                      key={z}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${ZONE_STYLES[z].badgeClass}`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: ZONE_STYLES[z].hex }}
                      />
                      {ZONE_STYLES[z].shortLabel}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleRecalculateZones}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
                >
                  <RefreshCw className="h-3 w-3" />
                  Recalculer depuis mes seuils
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* 1. Zones Allure Course à pied */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Footprints className="h-3.5 w-3.5 text-sky-500" />
                    Zones Allure Course à pied (min:sec/km)
                  </h3>
                  <div className="space-y-2">
                    {zones.runPace.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-1.5 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
                        >
                          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                            {st.shortLabel}
                          </span>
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
                    <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
                    Zones FC Course à pied (bpm)
                  </h3>
                  <div className="space-y-2">
                    {zones.runHr.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-1.5 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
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
                                  runHr: prev.runHr.map((z, i) =>
                                    i === idx ? { ...z, minBpm: Number(e.target.value) || 0 } : z
                                  ),
                                }))
                              }
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
                    <Bike className="h-3.5 w-3.5 text-amber-500" />
                    Zones FC Vélo (bpm)
                  </h3>
                  <div className="space-y-2">
                    {zones.bikeHr.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-1.5 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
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
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    Zones Puissance Vélo (Watts)
                  </h3>
                  <div className="space-y-2">
                    {zones.bikePower.map((row, idx) => {
                      const st = ZONE_STYLES[row.zone];
                      return (
                        <div
                          key={row.zone}
                          className={`flex items-center justify-between gap-2 rounded-lg border border-l-4 bg-white px-2.5 py-1.5 dark:bg-slate-900 ${st.borderLeftClass} border-slate-200 dark:border-slate-800`}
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
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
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
                              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                            />
                            <span className="text-[10px] text-slate-400">W</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Fermer
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-semibold text-white hover:bg-sky-400 dark:text-slate-950"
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
