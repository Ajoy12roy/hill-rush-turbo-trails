// Save-game persistence in localStorage.
// One versioned key + a safe-parse fallback: if the save is missing or
// corrupted we quietly start fresh instead of crashing the game.
import type { BestRun, GhostRecord, Lang, UpgradeSet } from './types';

export interface SaveData {
  version: number;
  coins: number;
  unlockedVehicles: string[];
  unlockedMaps: string[];
  vehicleId: string;
  mapId: string;
  paint: Record<string, string>; // vehicleId -> chosen colour
  upgrades: Record<string, UpgradeSet>; // vehicleId -> levels
  bestPerMap: Record<string, number>;
  missionsDone: string[];
  achievements: string[];
  dailyBest: Record<string, number>; // 'YYYY-MM-DD' -> metres
  stats: {
    totalDistance: number;
    totalCoins: number;
    totalFlips: number;
    playSeconds: number;
    runs: number;
    bestAir: number;
    refuels: number; // lifetime fuel-station refills
    deliveries: number; // lifetime completed deliveries
    ghostWins: number;
  };
  ghosts: Record<string, GhostRecord>; // mapId -> best recorded run
  championship: { stage: number; points: number; results: number[]; trophies: number; bestPoints: number; active: boolean };
  leaderboard: BestRun[];
  settings: { sound: boolean; music: boolean; lang: Lang; quality: 'high' | 'low' };
  seenTutorial: boolean;
}

const KEY = 'hill-rush-turbo-trails-save-v1';

export function defaultSave(): SaveData {
  return {
    version: 2,
    coins: 500, // a little starter cash so the garage feels alive
    unlockedVehicles: ['jeep'],
    unlockedMaps: ['hills'],
    vehicleId: 'jeep',
    mapId: 'hills',
    paint: {},
    upgrades: {},
    bestPerMap: {},
    missionsDone: [],
    achievements: [],
    dailyBest: {},
    stats: { totalDistance: 0, totalCoins: 0, totalFlips: 0, playSeconds: 0, runs: 0, bestAir: 0, refuels: 0, deliveries: 0, ghostWins: 0 },
    ghosts: {},
    championship: { stage: 0, points: 0, results: [], trophies: 0, bestPoints: 0, active: false },
    leaderboard: [],
    settings: { sound: true, music: true, lang: 'en', quality: 'high' },
    seenTutorial: false,
  };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = defaultSave();
    // Shallow-merge over defaults so new fields appear after updates.
    // Migration: v1 saves (version 1, no ghosts/championship/extra stats)
    // merge over v2 defaults — coins, unlocks and upgrades are preserved.
    return {
      ...base,
      ...parsed,
      version: 2,
      ghosts: parsed.ghosts ?? {},
      championship: { ...base.championship, ...(parsed.championship ?? {}) },
      stats: { ...base.stats, ...(parsed.stats ?? {}) },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      paint: parsed.paint ?? {},
      upgrades: parsed.upgrades ?? {},
      bestPerMap: parsed.bestPerMap ?? {},
      dailyBest: parsed.dailyBest ?? {},
      leaderboard: parsed.leaderboard ?? [],
    };
  } catch {
    return defaultSave();
  }
}

export function storeSave(save: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage full/blocked (private mode): game still runs, just unsaved.
  }
}

export function wipeSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function upgradesFor(save: SaveData, vehicleId: string): UpgradeSet {
  return save.upgrades[vehicleId] ?? { engine: 0, tires: 0, suspension: 0, fuel: 0 };
}
