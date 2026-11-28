"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  RefreshCw,
  Plus,
  Sliders,
  BarChart3,
  CalendarDays,
  Upload,
  BrainCircuit,
  Target,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

export type AppTab = "calendar" | "volume" | "analytics" | "plans";

interface HeaderBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onOpenNewWorkout: () => void;
  onOpenSettings: () => void;
  onToggleImport: () => void;
  showImport: boolean;
}

export function HeaderBar({
  activeTab,
  onTabChange,
  onOpenNewWorkout,
  onOpenSettings,
  onToggleImport,
  showImport,
}: HeaderBarProps) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 550);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-colors dark:border-slate-800/80 dark:bg-[#090d16]/95">
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-3">
        {/* Ligne 1 : Identité + Actions rapides mobile */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 ring-1 ring-sky-500/30 dark:text-sky-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight text-slate-900 sm:text-lg dark:text-white">
                PlanSport
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Endurance • Coros Sync
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:hidden">
            <ThemeToggle />

            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Actualiser"
              className="inline-flex min-h-[40px] min-w-[40px] touch-manipulation items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 active:scale-95 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={onOpenNewWorkout}
              aria-label="Planifier une séance"
              className="inline-flex min-h-[40px] touch-manipulation items-center gap-1 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white shadow-sm active:scale-95 dark:text-slate-950"
            >
              <Plus className="h-4 w-4" />
              <span>Séance</span>
            </button>
          </div>
        </div>

        {/* Ligne 2 mobile / Centre-Droite desktop : 4 Onglets + Outils */}
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <nav className="flex flex-1 items-center rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200 sm:flex-initial dark:bg-slate-900 dark:ring-slate-800">
            <button
              type="button"
              onClick={() => onTabChange("calendar")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                activeTab === "calendar"
                  ? "bg-sky-500 text-white shadow-sm dark:text-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>Planning</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange("plans")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                activeTab === "plans"
                  ? "bg-sky-500 text-white shadow-sm dark:text-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              <span>Plans</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange("volume")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                activeTab === "volume"
                  ? "bg-sky-500 text-white shadow-sm dark:text-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Volume</span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange("analytics")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition sm:flex-initial sm:px-3 ${
                activeTab === "analytics"
                  ? "bg-sky-500 text-white shadow-sm dark:text-slate-950"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              <span>Analyse</span>
            </button>
          </nav>

          {/* Outils secondaires + Actions Desktop */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              title="Actualiser les données SQLite après un envoi iPhone"
              className="hidden min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 sm:flex dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-sky-300"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""}`}
              />
              <span>Actualiser</span>
            </button>

            <button
              type="button"
              onClick={onToggleImport}
              title="Importer un fichier .fit, .gpx ou .tcx"
              className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition sm:px-3 ${
                showImport
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Importer</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              title="Paramètres physiologiques (FTP, LTHR, Allure seuil)"
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-400 sm:px-3 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Seuils</span>
            </button>

            <button
              type="button"
              onClick={onOpenNewWorkout}
              className="hidden min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-400 sm:flex dark:text-slate-950"
            >
              <Plus className="h-4 w-4" />
              <span>Planifier</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}