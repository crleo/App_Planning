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
  Flag,
  Wrench,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";

export type AppTab = "calendar" | "volume" | "analytics" | "coach" | "plans" | "race" | "gear";

export interface NavigationProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onOpenNewWorkout: () => void;
  onOpenSettings: () => void;
  onToggleImport: () => void;
  showImport: boolean;
}

const DESKTOP_TABS: Array<{
  id: AppTab;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: "calendar", label: "Planning", icon: CalendarDays },
  { id: "plans", label: "Plans", icon: Target },
  { id: "race", label: "Course", icon: Flag },
  { id: "volume", label: "Volume", icon: BarChart3 },
  { id: "analytics", label: "Analyse", icon: BrainCircuit },
  { id: "gear", label: "Matériel", icon: Wrench },
  { id: "coach", label: "Coach IA", icon: Bot },
];

type MobileGroupId = "calendar" | "prepa" | "suivi" | "gear" | "coach";

const MOBILE_GROUPS: Array<{
  id: MobileGroupId;
  label: string;
  defaultTab: AppTab;
  matches: AppTab[];
  icon: ComponentType<{ className?: string }>;
}> = [
  {
    id: "calendar",
    label: "Planning",
    defaultTab: "calendar",
    matches: ["calendar"],
    icon: CalendarDays,
  },
  {
    id: "prepa",
    label: "Prépa",
    defaultTab: "plans",
    matches: ["plans", "race"],
    icon: Flag,
  },
  {
    id: "suivi",
    label: "Suivi",
    defaultTab: "analytics",
    matches: ["analytics", "volume"],
    icon: BrainCircuit,
  },
  {
    id: "gear",
    label: "Matériel",
    defaultTab: "gear",
    matches: ["gear"],
    icon: Wrench,
  },
  {
    id: "coach",
    label: "Coach IA",
    defaultTab: "coach",
    matches: ["coach"],
    icon: Bot,
  },
];

const mobileIconButton =
  "inline-flex min-h-[38px] min-w-[38px] touch-manipulation items-center justify-center rounded-xl border active:scale-95 transition";

/** Barre de navigation latérale gauche (PC / md+) */
export function DesktopSidebar({
  activeTab,
  onTabChange,
  onOpenNewWorkout,
  onOpenSettings,
  onToggleImport,
  showImport,
}: NavigationProps) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 550);
  };

  return (
    <aside className="sticky top-0 z-30 hidden h-screen w-56 shrink-0 flex-col justify-between border-r border-slate-200/90 bg-white/95 px-3 py-4 backdrop-blur-md transition-colors print:hidden md:flex lg:w-60 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="space-y-5">
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 ring-1 ring-sky-500/30 dark:text-sky-400">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
              PlanSport
            </h1>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              Endurance • Coros Sync
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNewWorkout}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-400 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>Planifier une séance</span>
        </button>

        <nav className="space-y-1" aria-label="Navigation principale">
          {DESKTOP_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition ${
                  isActive
                    ? "bg-sky-500 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-1.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <button
          type="button"
          onClick={onToggleImport}
          title="Importer un fichier .fit, .gpx ou .tcx"
          className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
            showImport
              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800"
          }`}
        >
          <Upload className="h-3.5 w-3.5 shrink-0" />
          <span>Importer (.fit / .gpx)</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Paramètres physiologiques, historique & sauvegardes"
          className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:bg-slate-800"
        >
          <Sliders className="h-3.5 w-3.5 shrink-0" />
          <span>Seuils &amp; sauvegardes</span>
        </button>

        <button
          type="button"
          onClick={handleRefresh}
          title="Actualiser les données SQLite après un envoi iPhone"
          className="flex min-h-[38px] w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:hover:border-slate-700 dark:hover:text-sky-300"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 shrink-0 ${
              isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""
            }`}
          />
          <span>Actualiser</span>
        </button>

        <ThemeToggle showLabel className="w-full justify-start px-3" />
      </div>
    </aside>
  );
}

/** En-tête compact en haut (iPhone / mobile uniquement) */
export function MobileTopBar({
  onOpenNewWorkout,
  onOpenSettings,
  onToggleImport,
  showImport,
}: Omit<NavigationProps, "activeTab" | "onTabChange">) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 550);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-colors print:hidden md:hidden dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 ring-1 ring-sky-500/30 dark:text-sky-400">
            <Activity className="h-4 w-4" />
          </div>
          <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
            PlanSport
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          <ThemeToggle className="min-h-[38px] min-w-[38px]" />

          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Actualiser"
            className={`${mobileIconButton} border-slate-300 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/70 dark:text-slate-200`}
          >
            <RefreshCw
              className={`h-4 w-4 ${
                isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""
              }`}
            />
          </button>

          <button
            type="button"
            onClick={onToggleImport}
            aria-label="Importer un fichier"
            className={`${mobileIconButton} ${
              showImport
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "border-slate-300 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/70 dark:text-slate-200"
            }`}
          >
            <Upload className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Paramètres physiologiques"
            className={`${mobileIconButton} border-slate-300 bg-white text-slate-700 dark:border-slate-700/80 dark:bg-slate-950/70 dark:text-slate-200`}
          >
            <Sliders className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenNewWorkout}
            aria-label="Planifier une séance"
            className={`${mobileIconButton} border-sky-500 bg-sky-500 text-white shadow-sm`}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

/** Sous-onglets segmentés affichés sur mobile pour les groupes Prépa (Plans/Course) et Suivi (Analyse/Volume) */
export function MobileSubTabBar({
  activeTab,
  onTabChange,
}: Pick<NavigationProps, "activeTab" | "onTabChange">) {
  if (activeTab === "plans" || activeTab === "race") {
    return (
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm print:hidden md:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <button
          type="button"
          onClick={() => onTabChange("plans")}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
            activeTab === "plans"
              ? "bg-sky-500 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <Target className="h-3.5 w-3.5" />
          Plans d&apos;entraînement
        </button>
        <button
          type="button"
          onClick={() => onTabChange("race")}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
            activeTab === "race"
              ? "bg-sky-500 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <Flag className="h-3.5 w-3.5" />
          Plan de course
        </button>
      </div>
    );
  }

  if (activeTab === "analytics" || activeTab === "volume") {
    return (
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm print:hidden md:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <button
          type="button"
          onClick={() => onTabChange("analytics")}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
            activeTab === "analytics"
              ? "bg-sky-500 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <BrainCircuit className="h-3.5 w-3.5" />
          Analyse &amp; Forme
        </button>
        <button
          type="button"
          onClick={() => onTabChange("volume")}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
            activeTab === "volume"
              ? "bg-sky-500 text-white shadow-sm"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Volume &amp; Historique
        </button>
      </div>
    );
  }

  return null;
}

/** Barre d'onglets fixe en bas sur mobile / iPhone : 5 onglets confortables */
export function MobileBottomNav({
  activeTab,
  onTabChange,
}: Pick<NavigationProps, "activeTab" | "onTabChange">) {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-colors print:hidden md:hidden dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="grid grid-cols-5 gap-1 px-2 py-1.5">
        {MOBILE_GROUPS.map((group) => {
          const Icon = group.icon;
          const isActive = group.matches.includes(activeTab);
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => {
                if (!isActive) onTabChange(group.defaultTab);
              }}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-[50px] touch-manipulation flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-[10px] font-medium transition active:scale-95 ${
                isActive
                  ? "bg-sky-500/15 font-semibold text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-sky-600 dark:text-sky-300" : ""}`} />
              <span className="truncate">{group.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
