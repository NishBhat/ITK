import type { SoloRankEntry } from './types';

export const SOLO_RANKINGS_KEY = 'snake_ts_solo_top10_v1';
export const MAX_SOLO_RANKINGS = 10;

/** Inserts a completed solo run into the Top 10 all-time leaderboard (sorted descending). */
export function recordSoloScore(
  existing: readonly SoloRankEntry[],
  entry: SoloRankEntry,
  limit = MAX_SOLO_RANKINGS,
): SoloRankEntry[] {
  if (entry.score <= 0) {
    return [...existing].slice(0, limit);
  }

  const next = [...existing, entry].sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return b.dateIso.localeCompare(a.dateIso);
  });

  return next.slice(0, limit);
}

/** Loads the Top 10 all-time solo rankings from localStorage safely. */
export function loadSoloTopTen(): SoloRankEntry[] {
  try {
    const raw = window.localStorage.getItem(SOLO_RANKINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SoloRankEntry =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as SoloRankEntry).name === 'string' &&
          typeof (item as SoloRankEntry).score === 'number',
      )
      .slice(0, MAX_SOLO_RANKINGS);
  } catch {
    return [];
  }
}

/** Saves the Top 10 all-time solo rankings to localStorage safely. */
export function saveSoloTopTen(entries: readonly SoloRankEntry[]): void {
  try {
    window.localStorage.setItem(
      SOLO_RANKINGS_KEY,
      JSON.stringify(entries.slice(0, MAX_SOLO_RANKINGS)),
    );
  } catch {
    // Ignore storage quota or privacy mode errors.
  }
}
