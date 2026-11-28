"use client";

import { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { StreamPoint } from "@/lib/types";
import { formatDuration } from "@/lib/date-utils";
import { useIsDarkTheme } from "./ThemeToggle";

interface WorkoutStreamChartProps {
  streams: StreamPoint[];
}

export function WorkoutStreamChart({ streams }: WorkoutStreamChartProps) {
  const [mounted, setMounted] = useState(false);
  const isDark = useIsDarkTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || streams.length === 0) {
    return null;
  }

  const hasHr = streams.some((s) => s.hr !== null);
  const hasPower = streams.some((s) => s.power !== null);
  const hasSpeed = streams.some((s) => s.speedMps !== null && s.speedMps > 0);
  const hasElevation = streams.some((s) => s.elevationM !== null);

  const chartData = streams.map((pt) => ({
    timeLabel: formatDuration(pt.t),
    hr: pt.hr,
    power: pt.power,
    speedKmh: pt.speedMps !== null ? Math.round(pt.speedMps * 3.6 * 10) / 10 : null,
    elevation: pt.elevationM,
  }));

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          Télémétrie & Séries Temporelles
        </h4>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {hasHr && <span className="text-rose-500 dark:text-rose-400">● FC (bpm)</span>}
          {hasPower && <span className="text-amber-500 dark:text-amber-400">● Puissance (W)</span>}
          {hasSpeed && <span className="text-sky-500 dark:text-sky-400">● Vitesse (km/h)</span>}
          {hasElevation && <span className="text-slate-500 dark:text-slate-400">▮ Altitude (m)</span>}
        </div>
      </div>

      <div className="h-64 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#494f5c" : "#e2e8f0"} />
            <XAxis
              dataKey="timeLabel"
              tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 11 }}
              minTickGap={35}
            />
            <YAxis yAxisId="left" tick={{ fill: isDark ? "#c7cdd8" : "#475569", fontSize: 11 }} />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fill: isDark ? "#a2aab9" : "#64748b", fontSize: 11 }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? "#353942" : "#ffffff",
                borderColor: isDark ? "#5f6675" : "#cbd5e1",
                color: isDark ? "#f6f8fb" : "#0f172a",
                borderRadius: "0.75rem",
                fontSize: "12px",
              }}
            />
            {hasElevation && (
              <Area
                yAxisId="right"
                type="monotone"
                dataKey="elevation"
                name="Altitude (m)"
                fill={isDark ? "#5f6675" : "#cbd5e1"}
                stroke={isDark ? "#a2aab9" : "#94a3b8"}
                fillOpacity={0.35}
                dot={false}
              />
            )}
            {hasHr && (
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="hr"
                name="FC (bpm)"
                stroke="#f43f5e"
                strokeWidth={1.8}
                dot={false}
              />
            )}
            {hasPower && (
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="power"
                name="Puissance (W)"
                stroke="#f59e0b"
                strokeWidth={1.6}
                dot={false}
              />
            )}
            {hasSpeed && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="speedKmh"
                name="Vitesse (km/h)"
                stroke="#0ea5e9"
                strokeWidth={1.6}
                dot={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}