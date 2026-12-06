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
          {hasHr && <span className="text-[#1e3a5f] dark:text-[#86aad0]">● FC (bpm)</span>}
          {hasPower && <span className="text-[#4a6f96] dark:text-[#b8cfe6]">● Puissance (W)</span>}
          {hasSpeed && <span className="text-slate-600 dark:text-slate-300">● Vitesse (km/h)</span>}
          {hasElevation && <span className="text-slate-400">▮ Altitude (m)</span>}
        </div>
      </div>

      <div className="h-64 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#313642" : "#e2e6ec"} />
            <XAxis
              dataKey="timeLabel"
              tick={{ fill: isDark ? "#a5aebe" : "#5c6470", fontSize: 11 }}
              minTickGap={35}
            />
            <YAxis yAxisId="left" tick={{ fill: isDark ? "#a5aebe" : "#5c6470", fontSize: 11 }} />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fill: isDark ? "#858fa1" : "#636b78", fontSize: 11 }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? "#22262e" : "#ffffff",
                borderColor: isDark ? "#424959" : "#dce0e6",
                color: isDark ? "#f2f4f8" : "#171a21",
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
                fill={isDark ? "#3e4554" : "#cbd5e1"}
                stroke={isDark ? "#6b7485" : "#94a3b8"}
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
                stroke={isDark ? "#86aad0" : "#1e3a5f"}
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
                stroke={isDark ? "#b8cfe6" : "#4a6f96"}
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
                stroke={isDark ? "#9da5b4" : "#636b78"}
                strokeWidth={1.5}
                dot={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}