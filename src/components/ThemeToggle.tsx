"use client";

import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";

export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkTheme = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };

    checkTheme();

    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => observer.disconnect();
  }, []);

  return isDark;
}

interface ThemeToggleProps {
  showLabel?: boolean;
  className?: string;
}

export function ThemeToggle({ showLabel = false, className = "" }: ThemeToggleProps) {
  const [mounted, setMounted] = useState(false);
  const isDark = useIsDarkTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    const root = document.documentElement;
    const nextIsDark = !root.classList.contains("dark");

    if (nextIsDark) {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
      localStorage.setItem("plansport-theme", "dark");
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
      localStorage.setItem("plansport-theme", "light");
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", nextIsDark ? "#181a1f" : "#f2f3f5");
    }
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      aria-label={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      className={`inline-flex min-h-[38px] min-w-[38px] touch-manipulation items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white ${className}`}
    >
      {!mounted ? (
        <Moon className="h-3.5 w-3.5 shrink-0" />
      ) : isDark ? (
        <Sun className="h-3.5 w-3.5 shrink-0 text-slate-300" />
      ) : (
        <Moon className="h-3.5 w-3.5 shrink-0 text-slate-600" />
      )}
      {showLabel && (
        <span className="truncate">{!mounted ? "Thème" : isDark ? "Clair" : "Sombre"}</span>
      )}
    </button>
  );
}
