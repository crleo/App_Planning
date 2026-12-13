"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";

interface InfoTooltipProps {
  label?: string;
  children: ReactNode;
  align?: "left" | "right";
}

/**
 * Infobulle éditoriale compacte `(i)` pour ranger formules, explications ou définitions
 * hors du flux visuel principal (divulgation progressive).
 */
export function InfoTooltip({
  label = "Information",
  children,
  align = "right",
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="tooltip"
          className={`absolute top-full z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-600 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

interface CollapsibleDetailProps {
  title: string;
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Tiroir discret « Voir le détail » pour masquer les détails techniques par défaut
 * tout en les gardant accessibles en 1 clic.
 */
export function CollapsibleDetail({
  title,
  summary,
  defaultOpen = false,
  children,
  className = "",
}: CollapsibleDetailProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/70 ${className}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 transition hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
      >
        <span className="truncate font-semibold">{title}</span>
        <span className="flex shrink-0 items-center gap-2">
          {summary && (
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {summary}
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-200/80 px-3.5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          {children}
        </div>
      )}
    </div>
  );
}
