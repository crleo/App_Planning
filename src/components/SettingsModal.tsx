"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X, Save } from "lucide-react";
import type { UserSettingsData } from "@/lib/types";
import { updateUserSettingsAction } from "@/actions/workout-actions";

interface SettingsModalProps {
  settings: UserSettingsData;
  onClose: () => void;
}

export function SettingsModal({ settings, onClose }: SettingsModalProps) {
  const router = useRouter();
  const [ftpWatts, setFtpWatts] = useState(String(settings.ftpWatts));
  const [lthrBpm, setLthrBpm] = useState(String(settings.lthrBpm));
  const [maxHrBpm, setMaxHrBpm] = useState(String(settings.maxHrBpm));
  const [restingHrBpm, setRestingHrBpm] = useState(String(settings.restingHrBpm));
  const [thresholdPaceSec, setThresholdPaceSec] = useState(
    String(settings.thresholdPaceSecPerKm)
  );
  const [swimCssSec, setSwimCssSec] = useState(String(settings.swimCssSecPer100m));
  const [weightKg, setWeightKg] = useState(String(settings.weightKg));
  const [isSaving, setIsSaving] = useState(false);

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
      });
      router.refresh();
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Seuils Physiologiques
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                Ex: 255s = 4:15/km • 240s = 4:00/km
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
              <label className="mb-1 block text-slate-600 dark:text-slate-400">FC Max (bpm)</label>
              <input
                type="number"
                required
                value={maxHrBpm}
                onChange={(e) => setMaxHrBpm(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-600 dark:text-slate-400">FC Repos (bpm)</label>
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
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 font-semibold text-white hover:bg-sky-400 dark:text-slate-950"
            >
              <Save className="h-4 w-4" />
              {isSaving ? "Enregistrement..." : "Enregistrer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}