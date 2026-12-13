"use client";

import { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ComposedChart,
  Line,
  Legend,
} from "recharts";
import type {
  DejBreakdownItem,
  NutritionRecommendationResult,
} from "@/lib/nutrition/dej-engine";
import { useIsDarkTheme } from "../ThemeToggle";

// Palette officielle Spécification v4 (Section 4)
export const MACRO_COLORS = {
  carbs: "#2B6CB0", // Glucides
  fat: "#D69E2E", // Lipides
  protein: "#2F855A", // Protéines
};

const BREAKDOWN_COLORS: Record<DejBreakdownItem["key"], string> = {
  mb: "#64748b",
  posture: "#94a3b8",
  steps: "#14b8a6",
  run: "#0ea5e9",
  bike: "#10b981",
  strength: "#f97316",
  otherMet: "#8b5cf6",
  tef: "#eab308",
};

export function MacroDonutChart({
  recommendation,
  actualIntake,
}: {
  recommendation: NutritionRecommendationResult;
  actualIntake?: {
    hasLogged: boolean;
    proteinG: number;
    carbsG: number;
    fatG: number;
    energyIntakeKcal: number;
  };
}) {
  const [mounted, setMounted] = useState(false);
  const isDark = useIsDarkTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const slices = [
    {
      key: "carbs",
      name: "Glucides",
      grams: Math.round(recommendation.carbs.grams),
      actualGrams: actualIntake?.hasLogged ? Math.round(actualIntake.carbsG) : null,
      kcal: Math.round(recommendation.carbs.kcal),
      pct: Math.round(recommendation.carbs.pctOfTarget * 1000) / 10,
      gPerKg: recommendation.carbs.gPerKg.toFixed(1),
      color: MACRO_COLORS.carbs,
    },
    {
      key: "fat",
      name: "Lipides",
      grams: Math.round(recommendation.fat.grams),
      actualGrams: actualIntake?.hasLogged ? Math.round(actualIntake.fatG) : null,
      kcal: Math.round(recommendation.fat.kcal),
      pct: Math.round(recommendation.fat.pctOfTarget * 1000) / 10,
      gPerKg: recommendation.fat.gPerKg.toFixed(2),
      color: MACRO_COLORS.fat,
    },
    {
      key: "protein",
      name: "Protéines",
      grams: Math.round(recommendation.protein.grams),
      actualGrams: actualIntake?.hasLogged ? Math.round(actualIntake.proteinG) : null,
      kcal: Math.round(recommendation.protein.kcal),
      pct: Math.round(recommendation.protein.pctOfTarget * 1000) / 10,
      gPerKg: recommendation.protein.gPerKg.toFixed(2),
      color: MACRO_COLORS.protein,
    },
  ];

  return (
    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-5">
      <div className="relative h-48 sm:col-span-2">
        {mounted ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={slices}
                dataKey="kcal"
                nameKey="name"
                innerRadius={48}
                outerRadius={74}
                paddingAngle={2}
                stroke={isDark ? "#0f172a" : "#ffffff"}
                strokeWidth={2}
              >
                {slices.map((s) => (
                  <Cell key={s.key} fill={s.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? "#0f172a" : "#ffffff",
                  borderColor: isDark ? "#334155" : "#e2e8f0",
                  borderRadius: "0.75rem",
                  fontSize: "12px",
                }}
                formatter={(_value, _name, item) => {
                  const p = item?.payload as (typeof slices)[number] | undefined;
                  if (!p) return ["", ""];
                  return [`${p.grams} g (${p.pct} % • ${p.gPerKg} g/kg)`, p.name];
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            Chargement...
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">
            {Math.round(recommendation.targetCalories)}
          </span>
          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            kcal cible
          </span>
        </div>
      </div>

      <div className="space-y-2 sm:col-span-3">
        {slices.map((s) => {
          const ratio =
            s.actualGrams !== null && s.grams > 0 ? s.actualGrams / s.grams : null;
          const barWidth = ratio !== null ? Math.min(100, Math.round(ratio * 100)) : 0;
          const isOver = ratio !== null && ratio > 1.05;
          return (
            <div
              key={s.key}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {s.name}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {s.gPerKg} g/kg • {s.kcal} kcal cible
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                    {s.actualGrams !== null ? (
                      <>
                        <span className={isOver ? "text-amber-600 dark:text-amber-400" : ""}>
                          {s.actualGrams}
                        </span>
                        <span className="text-slate-400"> / {s.grams} g</span>
                      </>
                    ) : (
                      `${s.grams} g/j`
                    )}
                  </p>
                  <p className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {ratio !== null
                      ? `${Math.round(ratio * 100)} % cible`
                      : `${s.pct.toFixed(1)} %`}
                  </p>
                </div>
              </div>
              {ratio !== null && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: isOver ? "#f59e0b" : s.color,
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DejBreakdownBarChart({
  breakdown,
  dejKcal,
}: {
  breakdown: DejBreakdownItem[];
  dejKcal: number;
}) {
  const [mounted, setMounted] = useState(false);
  const isDark = useIsDarkTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const data = breakdown.map((b) => ({
    key: b.key,
    name: b.label
      .replace("Métabolisme de Base", "MB (24h)")
      .replace("Activité posturale", "Posture")
      .replace("Pas quotidiens (NEAT)", "Pas (NEAT)")
      .replace("Course à pied", "Course")
      .replace("Autres activités (MET)", "Autres MET")
      .replace("Effet Thermique (TEF)", "TEF"),
    fullName: b.label,
    kcal: Math.round(b.kcalPerDay),
    pct: dejKcal > 0 ? Math.round((b.kcalPerDay / dejKcal) * 1000) / 10 : 0,
    color: BREAKDOWN_COLORS[b.key],
  }));

  return (
    <div className="h-64 w-full">
      {mounted ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              horizontal={false}
              stroke={isDark ? "#1e293b" : "#e2e8f0"}
            />
            <XAxis
              type="number"
              tick={{ fontSize: 11, fill: isDark ? "#94a3b8" : "#64748b" }}
              unit=" kcal"
            />
            <YAxis
              type="category"
              dataKey="name"
              width={86}
              tick={{ fontSize: 11, fill: isDark ? "#cbd5e1" : "#334155" }}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? "#0f172a" : "#ffffff",
                borderColor: isDark ? "#334155" : "#e2e8f0",
                borderRadius: "0.75rem",
                fontSize: "12px",
              }}
              formatter={(_val, _name, item) => {
                const p = item?.payload as (typeof data)[number] | undefined;
                if (!p) return ["", ""];
                return [`${p.kcal} kcal/j (${p.pct} % DEJ)`, p.fullName];
              }}
            />
            <Bar dataKey="kcal" radius={[0, 6, 6, 0]} barSize={18}>
              {data.map((entry) => (
                <Cell key={entry.key} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-full items-center justify-center text-xs text-slate-400">
          Chargement du graphique...
        </div>
      )}
    </div>
  );
}

export interface TrendChartPoint {
  date: string;
  label: string;
  dejKcal: number;
  eiKcal: number | null;
  weightKg: number | null;
}

export function NutritionTrendChart({ points }: { points: TrendChartPoint[] }) {
  const [mounted, setMounted] = useState(false);
  const isDark = useIsDarkTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const weights = points
    .map((p) => p.weightKg)
    .filter((w): w is number => w != null && w > 0);
  const minW = weights.length > 0 ? Math.floor(Math.min(...weights) - 1) : 55;
  const maxW = weights.length > 0 ? Math.ceil(Math.max(...weights) + 1) : 80;

  return (
    <div className="h-72 w-full">
      {mounted ? (
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={points}
            margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke={isDark ? "#1e293b" : "#e2e8f0"}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: isDark ? "#94a3b8" : "#64748b" }}
            />
            <YAxis
              yAxisId="kcal"
              tick={{ fontSize: 11, fill: isDark ? "#94a3b8" : "#64748b" }}
              width={52}
            />
            <YAxis
              yAxisId="weight"
              orientation="right"
              domain={[minW, maxW]}
              tick={{ fontSize: 11, fill: "#0ea5e9" }}
              width={42}
              unit="kg"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? "#0f172a" : "#ffffff",
                borderColor: isDark ? "#334155" : "#e2e8f0",
                borderRadius: "0.75rem",
                fontSize: "12px",
              }}
            />
            <Legend wrapperStyle={{ fontSize: "11px" }} />
            <Bar
              yAxisId="kcal"
              dataKey="dejKcal"
              name="DEJ (kcal)"
              fill={isDark ? "#334155" : "#cbd5e1"}
              radius={[4, 4, 0, 0]}
              barSize={16}
            />
            <Bar
              yAxisId="kcal"
              dataKey="eiKcal"
              name="Apports EI (kcal)"
              fill="#10b981"
              radius={[4, 4, 0, 0]}
              barSize={16}
            />
            <Line
              yAxisId="weight"
              type="monotone"
              dataKey="weightKg"
              name="Poids (kg)"
              stroke="#0ea5e9"
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          </ComposedChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex h-full items-center justify-center text-xs text-slate-400">
          Chargement des tendances...
        </div>
      )}
    </div>
  );
}
