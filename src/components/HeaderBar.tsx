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
  FileText,
  Flag,
  Utensils,
  LogOut,
} from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import type { AuthUserInfo } from "@/lib/types";

export type AppTab =
  | "calendar"
  | "volume"
  | "analytics"
  | "nutrition"
  | "coach"
  | "plans"
  | "race";

export interface NavigationProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onOpenNewWorkout: () => void;
  onOpenSettings: () => void;
  onToggleImport: () => void;
  showImport: boolean;
  currentUser?: AuthUserInfo | null;
}

const DESKTOP_TABS: Array<{
  id: AppTab;
  label: string;
  section: "main" | "analysis";
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: "calendar", label: "Calendrier", section: "main", icon: CalendarDays },
  { id: "plans", label: "Plans & blocs", section: "main", icon: Target },
  { id: "race", label: "Plan de course", section: "main", icon: Flag },
  { id: "nutrition", label: "Nutrition & DEJ", section: "analysis", icon: Utensils },
  { id: "analytics", label: "Analyse & zones", section: "analysis", icon: BrainCircuit },
  { id: "volume", label: "Volume", section: "analysis", icon: BarChart3 },
  { id: "coach", label: "Export IA (.md)", section: "analysis", icon: FileText },
];

type MobileGroupId = "calendar" | "prepa" | "nutrition" | "suivi" | "coach";

const MOBILE_GROUPS: Array<{
  id: MobileGroupId;
  label: string;
  defaultTab: AppTab;
  matches: AppTab[];
  icon: ComponentType<{ className?: string }>;
}> = [
  {
    id: "calendar",
    label: "Calendrier",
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
    id: "nutrition",
    label: "Nutrition",
    defaultTab: "nutrition",
    matches: ["nutrition"],
    icon: Utensils,
  },
  {
    id: "suivi",
    label: "Suivi",
    defaultTab: "analytics",
    matches: ["analytics", "volume"],
    icon: BrainCircuit,
  },
  {
    id: "coach",
    label: "Export IA",
    defaultTab: "coach",
    matches: ["coach"],
    icon: FileText,
  },
];

const mobileIconButton =
  "inline-flex min-h-[38px] min-w-[38px] touch-manipulation items-center justify-center rounded-lg border active:scale-95 transition";

/** Barre de navigation latérale gauche — Endurance & Running (Bleu/Vert + Accent Corail) */
export function DesktopSidebar({
  activeTab,
  onTabChange,
  onOpenNewWorkout,
  onOpenSettings,
  onToggleImport,
  showImport,
  currentUser,
}: NavigationProps) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => setIsRefreshing(false), 550);
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login";
    }
  };

  const mainTabs = DESKTOP_TABS.filter((t) => t.section === "main");
  const analysisTabs = DESKTOP_TABS.filter((t) => t.section === "analysis");

  return (
    <aside className="sticky top-0 z-30 hidden h-screen w-56 shrink-0 flex-col justify-between border-r border-slate-200 bg-white px-3 py-4 transition-colors print:hidden md:flex lg:w-60 dark:border-slate-800 dark:bg-[#050505]">
      <div className="space-y-5">
        {/* Identité Endurance */}
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-emerald-500 text-white shadow-xs">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
              PlanSport
            </h1>
            <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Endurance • 3 Zones
            </p>
          </div>
        </div>

        {/* Action primaire corail-orange haute lisibilité */}
        <button
          type="button"
          onClick={onOpenNewWorkout}
          className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-600 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          <span>Ajouter une séance</span>
        </button>

        {/* Navigation principale */}
        <nav className="space-y-4" aria-label="Navigation principale">
          <div className="space-y-0.5">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Entraînement
            </p>
            {mainTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
                    isActive
                      ? "bg-sky-500/12 font-semibold text-sky-600 dark:bg-sky-500/20 dark:text-white"
                      : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                  }`}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-sky-500 dark:bg-sky-400" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-sky-600 dark:text-sky-300" : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-0.5">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Suivi &amp; IA
            </p>
            {analysisTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
                    isActive
                      ? "bg-sky-500/12 font-semibold text-sky-600 dark:bg-sky-500/20 dark:text-white"
                      : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                  }`}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-sky-500 dark:bg-sky-400" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-sky-600 dark:text-sky-300" : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Outils bas de barre */}
      <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
        <button
          type="button"
          onClick={onToggleImport}
          title="Importer un fichier .fit, .gpx ou .tcx"
          className={`flex min-h-[36px] w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            showImport
              ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:text-emerald-300"
              : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-sky-500/40 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800"
          }`}
        >
          <Upload className="h-3.5 w-3.5 shrink-0" />
          <span>Importer (.fit / .gpx)</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Profil athlète, modèle 3 zones (LT1/LT2) & sauvegardes"
          className="flex min-h-[36px] w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-sky-500/40 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800"
        >
          <Sliders className="h-3.5 w-3.5 shrink-0" />
          <span>Profil &amp; 3 zones</span>
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleRefresh}
            title="Actualiser les données SQLite"
            className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 transition hover:border-sky-500/40 hover:text-sky-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${
                isRefreshing ? "animate-spin text-sky-500 dark:text-sky-400" : ""
              }`}
            />
            <span>Sync</span>
          </button>

          <ThemeToggle showLabel className="min-h-[36px] w-full justify-center px-2" />
        </div>

        {currentUser && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                {currentUser.name}
              </p>
              <p className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                {currentUser.role === "owner" ? "Admin" : "Athlète"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Se déconnecter"
              aria-label="Se déconnecter"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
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
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-colors print:hidden md:hidden dark:border-slate-800 dark:bg-black/95">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-emerald-500 text-white">
            <Activity className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              PlanSport
            </h1>
            <p className="text-[9px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              3 Zones
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <ThemeToggle className="min-h-[36px] min-w-[36px]" />

          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Actualiser"
            className={`${mobileIconButton} border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200`}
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
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200"
            }`}
          >
            <Upload className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Profil et 3 zones"
            className={`${mobileIconButton} border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200`}
          >
            <Sliders className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenNewWorkout}
            aria-label="Ajouter une séance"
            className={`${mobileIconButton} border-orange-500 bg-orange-500 text-white shadow-xs hover:bg-orange-600`}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

/** Sous-onglets segmentés affichés sur mobile pour Prépa (Plans/Course) et Suivi (Analyse/Volume) */
export function MobileSubTabBar({
  activeTab,
  onTabChange,
}: Pick<NavigationProps, "activeTab" | "onTabChange">) {
  if (activeTab === "plans" || activeTab === "race") {
    return (
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs print:hidden md:hidden dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => onTabChange("plans")}
          className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
            activeTab === "plans"
              ? "bg-sky-500 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <Target className="h-3.5 w-3.5" />
          Plans &amp; blocs
        </button>
        <button
          type="button"
          onClick={() => onTabChange("race")}
          className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
            activeTab === "race"
              ? "bg-sky-500 text-white shadow-xs"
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
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs print:hidden md:hidden dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => onTabChange("analytics")}
          className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
            activeTab === "analytics"
              ? "bg-sky-500 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <BrainCircuit className="h-3.5 w-3.5" />
          Analyse &amp; zones
        </button>
        <button
          type="button"
          onClick={() => onTabChange("volume")}
          className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
            activeTab === "volume"
              ? "bg-sky-500 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300"
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Volume
        </button>
      </div>
    );
  }

  return null;
}

/** Barre d'onglets fixe en bas sur mobile / iPhone : 4 onglets confortables */
export function MobileBottomNav({
  activeTab,
  onTabChange,
}: Pick<NavigationProps, "activeTab" | "onTabChange">) {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-colors print:hidden md:hidden dark:border-slate-800 dark:bg-black/95"
    >
      <div className="grid grid-cols-5 gap-1 px-1.5 py-1.5">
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
              className={`flex min-h-[48px] touch-manipulation flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-medium transition active:scale-95 ${
                isActive
                  ? "bg-sky-500/12 font-semibold text-sky-600 dark:bg-sky-500/22 dark:text-white"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  isActive ? "text-sky-600 dark:text-sky-300" : ""
                }`}
              />
              <span className="truncate">{group.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
