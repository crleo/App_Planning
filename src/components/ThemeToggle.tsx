"use client";

import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";

export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(true);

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
      metaTheme.setAttribute("content", nextIsDark ? "#2b2e35" : "#f8fafc");
    }
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      aria-label={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
      className={`inline-flex min-h-[40px] min-w-[40px] touch-manipulation items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:border-sky-500/50 hover:text-sky-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-amber-300 ${className}`}
    >
      {!mounted ? (
        <Moon className="h-4 w-4 shrink-0" />
      ) : isDark ? (
        <Sun className="h-4 w-4 shrink-0 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4 shrink-0 text-slate-700" />
      )}
      {showLabel && (
        <span>{!mounted ? "Thème" : isDark ? "Mode clair" : "Mode sombre"}</span>
      )}
    </button>
  );
}
