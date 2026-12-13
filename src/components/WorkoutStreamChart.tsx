"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceArea,
} from "recharts";
import type { SportType, StreamPoint, UserSettingsData } from "@/lib/types";
import { formatDuration } from "@/lib/date-utils";
import { formatPaceShort, resolveAthleteZones, ZONE_STYLES } from "@/lib/zones";
import { useIsDarkTheme } from "./ThemeToggle";

interface WorkoutStreamChartProps {
  streams: StreamPoint[];
  sport?: SportType;
  settings?: UserSettingsData;
}

function formatSwim100m(secPer100m: number): string {
  const safe = Math.max(40, Math.round(secPer100m));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}/100m`;
}

export function WorkoutStreamChart({
  streams,
  sport = "run",
  settings,
}: WorkoutStreamChartProps) {
  const [mounted, setMounted] = useState(false);
  const isDark = useIsDarkTheme();

  const availability = useMemo(() => {
    let hasHr = false;
    let hasPower = false;
    let hasSpeed = false;
    let hasElevation = false;
    for (const s of streams) {
      if (s.hr !== null && s.hr > 30) hasHr = true;
      if (s.power !== null && s.power > 0) hasPower = true;
      if (s.speedMps !== null && s.speedMps > 0.3) hasSpeed = true;
      if (s.elevationM !== null) hasElevation = true;
    }
    return { hasHr, hasPower, hasSpeed, hasElevation };
  }, [streams]);

  const [showHr, setShowHr] = useState(true);
  const [showPower, setShowPower] = useState(true);
  const [showSpeed, setShowSpeed] = useState(true);
  const [showElevation, setShowElevation] = useState(true);
  const [showZones, setShowZones] = useState(true);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isRun = sport === "run";
  const isSwim = sport === "swim";
  const zones = useMemo(() => resolveAthleteZones(settings), [settings]);

  const { chartData, elevDomain, paceDomain } = useMemo(() => {
    let minElev = Infinity;
    let maxElev = -Infinity;
    let minPace = Infinity;
    let maxPace = -Infinity;

    const data = streams.map((pt) => {
      let paceSec: number | null = null;
      let speedKmh: number | null = null;

      if (pt.speedMps !== null && pt.speedMps > 0.3) {
        speedKmh = Math.round(pt.speedMps * 3.6 * 10) / 10;
        if (isRun) {
          const p = Math.round(1000 / pt.speedMps);
          if (p >= 150 && p <= 720) {
            paceSec = p;
            if (p < minPace) minPace = p;
            if (p > maxPace) maxPace = p;
          }
        } else if (isSwim) {
          const p100 = Math.round(100 / pt.speedMps);
          if (p100 >= 50 && p100 <= 300) {
            paceSec = p100;
            if (p100 < minPace) minPace = p100;
            if (p100 > maxPace) maxPace = p100;
          }
        }
      }

      if (pt.elevationM !== null && Number.isFinite(pt.elevationM)) {
        if (pt.elevationM < minElev) minElev = pt.elevationM;
        if (pt.elevationM > maxElev) maxElev = pt.elevationM;
      }

      return {
        timeLabel: formatDuration(pt.t),
        hr: pt.hr,
        power: pt.power,
        speedKmh,
        paceSec,
        elevation: pt.elevationM,
      };
    });

    const eDom: [number, number] =
      minElev !== Infinity && maxElev !== -Infinity
        ? [Math.floor(minElev - 15), Math.ceil(Math.max(maxElev + 15, minElev + 20))]
        : [0, 100];

    const pDom: [number, number] =
      minPace !== Infinity && maxPace !== -Infinity
        ? [Math.max(isSwim ? 45 : 140, minPace - 15), maxPace + 20]
        : isSwim
        ? [75, 160]
        : [200, 420];

    return { chartData: data, elevDomain: eDom, paceDomain: pDom };
  }, [streams, isRun, isSwim]);

  if (!mounted || streams.length === 0) {
    return null;
  }

  const activeHr = availability.hasHr && showHr;
  const activePower = availability.hasPower && showPower;
  const activeSpeed = availability.hasSpeed && showSpeed;
  const activeElev = availability.hasElevation && showElevation;

  // Axe gauche principal : Puissance si vélo avec capteur actif, sinon FC
  const leftAxisIsPower = sport === "bike" && activePower && !activeHr;
  const zoneOverlayBasis: "power" | "hr" | null = showZones
    ? sport === "bike" && activePower
      ? "power"
      : activeHr
      ? "hr"
      : null
    : null;

  const hrZoneBands = sport === "bike" ? zones.bikeHr : zones.runHr;
  const speedLabel = isRun
    ? "Allure (/km)"
    : isSwim
    ? "Allure (/100m)"
    : "Vitesse (km/h)";

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/70">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          Télémétrie &amp; Séries Temporelles
        </h4>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {availability.hasHr && (
            <button
              type="button"
              onClick={() => setShowHr((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 font-medium transition ${
                showHr
                  ? "border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-300"
                  : "border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900"
              }`}
            >
              ● FC (bpm)
            </button>
          )}
          {availability.hasPower && (
            <button
              type="button"
              onClick={() => setShowPower((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 font-medium transition ${
                showPower
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                  : "border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900"
              }`}
            >
              ● Puissance (W)
            </button>
          )}
          {availability.hasSpeed && (
            <button
              type="button"
              onClick={() => setShowSpeed((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 font-medium transition ${
                showSpeed
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900"
              }`}
            >
              ● {speedLabel}
            </button>
          )}
          {availability.hasElevation && (
            <button
              type="button"
              onClick={() => setShowElevation((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 font-medium transition ${
                showElevation
                  ? "border-slate-400/50 bg-slate-200/80 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  : "border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900"
              }`}
            >
              ▮ Altitude (m)
            </button>
          )}
          {(availability.hasHr || (sport === "bike" && availability.hasPower)) && (
            <button
              type="button"
              onClick={() => setShowZones((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 font-medium transition ${
                showZones
                  ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                  : "border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900"
              }`}
            >
              Zones Z1–Z3
            </button>
          )}
        </div>
      </div>

      <div className="h-64 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 5, right: 12, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#20242b" : "#dce5ee"} />
            <XAxis
              dataKey="timeLabel"
              tick={{ fill: isDark ? "#a3b8cc" : "#52657a", fontSize: 11 }}
              minTickGap={35}
            />

            {/* Axe FC dédié (visible à gauche sauf si seule la puissance est active) */}
            <YAxis
              yAxisId="hr"
              hide={!activeHr}
              domain={["dataMin - 10", "dataMax + 8"]}
              tick={{ fill: isDark ? "#ff7849" : "#c2410c", fontSize: 10 }}
              width={activeHr ? 36 : 0}
            />

            {/* Axe Puissance indépendant (visible à gauche si pas de FC, sinon caché avec échelle propre) */}
            <YAxis
              yAxisId="power"
              hide={!leftAxisIsPower}
              domain={[0, "dataMax + 30"]}
              tick={{ fill: isDark ? "#60a5fa" : "#0e5fa8", fontSize: 10 }}
              width={leftAxisIsPower ? 40 : 0}
            />

            {/* Axe Allure / Vitesse dédié à droite (inversé en course/natation pour lire plus vite = plus haut) */}
            <YAxis
              yAxisId="speed"
              orientation="right"
              hide={!activeSpeed}
              reversed={isRun || isSwim}
              domain={isRun || isSwim ? paceDomain : [0, "dataMax + 5"]}
              tickFormatter={(v: number) =>
                isRun ? formatPaceShort(v) : isSwim ? formatSwim100m(v).replace("/100m", "") : `${v}`
              }
              tick={{ fill: isDark ? "#34d399" : "#047857", fontSize: 10 }}
              width={activeSpeed ? 44 : 0}
            />

            {/* Axe Altitude indépendant (jamais partagé avec la vitesse/allure) */}
            <YAxis
              yAxisId="elev"
              orientation="right"
              hide={activeSpeed || !activeElev}
              domain={elevDomain}
              tick={{ fill: isDark ? "#94a3b8" : "#64748b", fontSize: 10 }}
              width={!activeSpeed && activeElev ? 40 : 0}
            />

            {/* Bandes 3 zones Z1 / Z2 / Z3 */}
            {zoneOverlayBasis === "hr" && (
              <>
                <ReferenceArea
                  yAxisId="hr"
                  y1={hrZoneBands[0].minBpm}
                  y2={hrZoneBands[0].maxBpm}
                  fill={isDark ? ZONE_STYLES.Z1.darkHex : ZONE_STYLES.Z1.hex}
                  fillOpacity={0.07}
                />
                <ReferenceArea
                  yAxisId="hr"
                  y1={hrZoneBands[1].minBpm}
                  y2={hrZoneBands[1].maxBpm}
                  fill={isDark ? ZONE_STYLES.Z2.darkHex : ZONE_STYLES.Z2.hex}
                  fillOpacity={0.08}
                />
                <ReferenceArea
                  yAxisId="hr"
                  y1={hrZoneBands[2].minBpm}
                  y2={hrZoneBands[2].maxBpm}
                  fill={isDark ? ZONE_STYLES.Z3.darkHex : ZONE_STYLES.Z3.hex}
                  fillOpacity={0.08}
                />
              </>
            )}

            {zoneOverlayBasis === "power" && (
              <>
                <ReferenceArea
                  yAxisId="power"
                  y1={zones.bikePower[0].minWatts}
                  y2={zones.bikePower[0].maxWatts}
                  fill={isDark ? ZONE_STYLES.Z1.darkHex : ZONE_STYLES.Z1.hex}
                  fillOpacity={0.07}
                />
                <ReferenceArea
                  yAxisId="power"
                  y1={zones.bikePower[1].minWatts}
                  y2={zones.bikePower[1].maxWatts}
                  fill={isDark ? ZONE_STYLES.Z2.darkHex : ZONE_STYLES.Z2.hex}
                  fillOpacity={0.08}
                />
                <ReferenceArea
                  yAxisId="power"
                  y1={zones.bikePower[2].minWatts}
                  y2={zones.bikePower[2].maxWatts}
                  fill={isDark ? ZONE_STYLES.Z3.darkHex : ZONE_STYLES.Z3.hex}
                  fillOpacity={0.08}
                />
              </>
            )}

            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? "#0f1115" : "#ffffff",
                borderColor: isDark ? "#303640" : "#d5dfe9",
                color: isDark ? "#ffffff" : "#0c1722",
                borderRadius: "0.5rem",
                fontSize: "12px",
              }}
              formatter={(value, name) => {
                const num = Number(value);
                if (!Number.isFinite(num)) return ["—", String(name)];
                if (name === "Allure (/km)") return [`${formatPaceShort(num)}/km`, String(name)];
                if (name === "Allure (/100m)") return [formatSwim100m(num), String(name)];
                if (name === "Vitesse (km/h)") return [`${num.toFixed(1)} km/h`, String(name)];
                if (name === "FC (bpm)") return [`${Math.round(num)} bpm`, String(name)];
                if (name === "Puissance (W)") return [`${Math.round(num)} W`, String(name)];
                if (name === "Altitude (m)") return [`${Math.round(num)} m`, String(name)];
                return [String(value), String(name)];
              }}
            />

            {activeElev && (
              <Area
                yAxisId="elev"
                type="monotone"
                dataKey="elevation"
                name="Altitude (m)"
                fill={isDark ? "#263c52" : "#cbd9e6"}
                stroke={isDark ? "#526c85" : "#8aa2b8"}
                fillOpacity={0.35}
                dot={false}
                isAnimationActive={false}
              />
            )}
            {activeHr && (
              <Line
                yAxisId="hr"
                type="monotone"
                dataKey="hr"
                name="FC (bpm)"
                stroke={isDark ? "#ff7849" : "#f25c2a"}
                strokeWidth={1.9}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            )}
            {activePower && (
              <Line
                yAxisId="power"
                type="monotone"
                dataKey="power"
                name="Puissance (W)"
                stroke={isDark ? "#3b82f6" : "#0e5fa8"}
                strokeWidth={1.7}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            )}
            {activeSpeed && (
              <Line
                yAxisId="speed"
                type="monotone"
                dataKey={isRun || isSwim ? "paceSec" : "speedKmh"}
                name={speedLabel}
                stroke={isDark ? "#10b981" : "#0d9468"}
                strokeWidth={1.7}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
