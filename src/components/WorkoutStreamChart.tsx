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
          {hasHr && <span className="font-medium text-orange-600 dark:text-orange-400">● FC (bpm)</span>}
          {hasPower && <span className="font-medium text-sky-600 dark:text-sky-400">● Puissance (W)</span>}
          {hasSpeed && <span className="font-medium text-emerald-600 dark:text-emerald-400">● Vitesse (km/h)</span>}
          {hasElevation && <span className="text-slate-400">▮ Altitude (m)</span>}
        </div>
      </div>

      <div className="h-64 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#213447" : "#dce5ee"} />
            <XAxis
              dataKey="timeLabel"
              tick={{ fill: isDark ? "#a3b8cc" : "#52657a", fontSize: 11 }}
              minTickGap={35}
            />
            <YAxis yAxisId="left" tick={{ fill: isDark ? "#a3b8cc" : "#52657a", fontSize: 11 }} />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fill: isDark ? "#7c95ad" : "#52657a", fontSize: 11 }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? "#14212f" : "#ffffff",
                borderColor: isDark ? "#31485f" : "#d5dfe9",
                color: isDark ? "#ffffff" : "#0c1722",
                borderRadius: "0.5rem",
                fontSize: "12px",
              }}
            />
            {hasElevation && (
              <Area
                yAxisId="right"
                type="monotone"
                dataKey="elevation"
                name="Altitude (m)"
                fill={isDark ? "#263c52" : "#cbd9e6"}
                stroke={isDark ? "#526c85" : "#8aa2b8"}
                fillOpacity={0.4}
                dot={false}
              />
            )}
            {hasHr && (
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="hr"
                name="FC (bpm)"
                stroke={isDark ? "#ff7849" : "#f25c2a"}
                strokeWidth={1.9}
                dot={false}
              />
            )}
            {hasPower && (
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="power"
                name="Puissance (W)"
                stroke={isDark ? "#3b82f6" : "#0e5fa8"}
                strokeWidth={1.7}
                dot={false}
              />
            )}
            {hasSpeed && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="speedKmh"
                name="Vitesse (km/h)"
                stroke={isDark ? "#10b981" : "#0d9468"}
                strokeWidth={1.7}
                dot={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}