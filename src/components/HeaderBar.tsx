"use client";

import { useState, type ComponentType } from "react";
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
  Bot,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

export type AppTab = "calendar" | "volume" | "analytics" | "coach" | "plans";

interface HeaderBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onOpenNewWorkout: () => void;
  onOpenSettings: () => void;
  onToggleImport: () => void;
  showImport: boolean;
}

const TABS: Array<{ id: AppTab; label: string; icon: ComponentType<{ className?: string }> }> = [
  { id: "calendar", label: "Planning", icon: CalendarDays },
  { id: "plans", label: "Plans", icon: Target },
  { id: "volume", label: "Volume", icon: BarChart3 },
  { id: "analytics", label: "Analyse", icon: BrainCircuit },
  { id: "coach", label: "Coach IA", icon: Bot },
];

const mobileIconButton =
  "inline-flex min-h-[40px] min-w-[40px] touch-manipulation items-center justify-center rounded-xl border active:scale-95";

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
              <p className="hidden text-[11px] text-slate-500 min-[400px]:block dark:text-slate-400">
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
              className={`${mobileIconButton} border-slate-300 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200`}
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={onToggleImport}
              aria-label="Importer un fichier"
              className={`${mobileIconButton} ${
                showImport
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-300 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200"
              }`}
            >
              <Upload className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Paramètres physiologiques"
              className={`${mobileIconButton} border-slate-300 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200`}
            >
              <Sliders className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onOpenNewWorkout}
              aria-label="Planifier une séance"
              className={`${mobileIconButton} border-sky-500 bg-sky-500 text-white shadow-sm dark:text-slate-950`}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Ligne 2 mobile / Droite desktop : Onglets + Outils desktop */}
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <nav className="flex flex-1 items-center rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200 sm:flex-initial dark:bg-slate-900 dark:ring-slate-800">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[40px] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-medium transition sm:min-h-0 sm:flex-initial sm:flex-row sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs ${
                    isActive
                      ? "bg-sky-500 text-white shadow-sm dark:text-slate-950"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Outils Desktop */}
          <div className="hidden items-center gap-2 sm:flex">
            <ThemeToggle />

            <button
              type="button"
              onClick={handleRefresh}
              title="Actualiser les données SQLite après un envoi iPhone"
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-sky-300"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""}`}
              />
              <span className="hidden lg:inline">Actualiser</span>
            </button>

            <button
              type="button"
              onClick={onToggleImport}
              title="Importer un fichier .fit, .gpx ou .tcx"
              className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                showImport
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Importer</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              title="Paramètres physiologiques (FTP, LTHR, Allure seuil)"
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-400 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
            >
              <Sliders className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Seuils</span>
            </button>

            <button
              type="button"
              onClick={onOpenNewWorkout}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-400 dark:text-slate-950"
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
