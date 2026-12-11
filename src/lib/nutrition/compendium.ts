import rawCompendium from "./compendium-activities.json";

export interface CompendiumActivity {
  code: string;
  category: string;
  label: string;
  met: number;
}

export const COMPENDIUM_CATEGORIES: string[] = rawCompendium.categories;

export const COMPENDIUM_ACTIVITIES: CompendiumActivity[] = rawCompendium.activities;

function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const INDEXED_ACTIVITIES = COMPENDIUM_ACTIVITIES.map((item) => ({
  item,
  searchKey: normalizeSearch(`${item.category} ${item.label} ${item.code} ${item.met}`),
}));

const EXACT_LOOKUP = new Map<string, CompendiumActivity>();
const LABEL_LOOKUP = new Map<string, CompendiumActivity>();
for (const act of COMPENDIUM_ACTIVITIES) {
  EXACT_LOOKUP.set(`${act.category}|||${act.label}`, act);
  if (!LABEL_LOOKUP.has(act.label)) {
    LABEL_LOOKUP.set(act.label, act);
  }
}

export function findCompendiumActivity(
  category: string,
  activityLabel: string
): CompendiumActivity | undefined {
  return (
    EXACT_LOOKUP.get(`${category}|||${activityLabel}`) ??
    LABEL_LOOKUP.get(activityLabel)
  );
}

export function searchCompendiumActivities(
  query: string,
  category?: string | null,
  limit = 80
): CompendiumActivity[] {
  const cleanCat = category && category !== "all" ? category : null;
  const tokens = normalizeSearch(query)
    .split(/\s+/)
    .filter(Boolean);

  const results: CompendiumActivity[] = [];
  for (const entry of INDEXED_ACTIVITIES) {
    if (cleanCat && entry.item.category !== cleanCat) continue;
    if (tokens.length > 0 && !tokens.every((tok) => entry.searchKey.includes(tok))) {
      continue;
    }
    results.push(entry.item);
    if (results.length >= limit) break;
  }
  return results;
}
