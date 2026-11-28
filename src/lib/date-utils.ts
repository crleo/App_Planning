export function toISODateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(referenceDateStr?: string): string {
  let base =
    referenceDateStr && /^\d{4}-\d{2}-\d{2}$/.test(referenceDateStr)
      ? new Date(`${referenceDateStr}T12:00:00`)
      : new Date();

  if (Number.isNaN(base.getTime())) {
    base = new Date();
  }

  const day = base.getDay(); // 0 = Dimanche, 1 = Lundi ... 6 = Samedi
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(base);
  monday.setDate(base.getDate() + diff);
  return toISODateLocal(monday);
}

export function addDaysISO(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toISODateLocal(d);
}

export function getWeekDates(mondayStr: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(mondayStr, i));
}

export function formatDuration(totalSec: number | null | undefined): string {
  if (!totalSec || totalSec <= 0) return "0m";
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.round(totalSec % 60);
  if (h > 0) {
    return `${h}h${String(m).padStart(2, "0")}`;
  }
  if (m > 0) {
    return s > 0 && m < 10 ? `${m}m${String(s).padStart(2, "0")}s` : `${m}m`;
  }
  return `${s}s`;
}

export function formatPace(secPerKm: number | null | undefined): string {
  if (!secPerKm || secPerKm <= 0 || !Number.isFinite(secPerKm)) return "—";
  const rounded = Math.round(secPerKm);
  const min = Math.floor(rounded / 60);
  const sec = rounded % 60;
  return `${min}:${String(sec).padStart(2, "0")}/km`;
}

export function formatDistanceKm(meters: number | null | undefined): string {
  if (!meters || meters <= 0) return "0.0 km";
  return `${(meters / 1000).toFixed(2)} km`;
}