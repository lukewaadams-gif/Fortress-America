import { citiesHeld, invaderCities, invaderVP, total } from '../game/engine';
import { INVADERS, UNIT_ORDER } from '../game/rules';
import type { Difficulty, Faction, FactionStats, GameState, UnitType } from '../game/types';

export interface GameRecord {
  date: number;
  side: 'US' | 'INV';
  factions: Faction[];
  difficulty: Difficulty;
  maxTurns: number;
  won: boolean;
  winner: 'US' | 'INV';
  reason: string;
  turns: number;
  minutes: number;
  mine: FactionStats;
  theirs: FactionStats;
  cityHistory: number[];
  usCities: number;
  invCities: number;
  vp?: Record<string, number>;
}
const KEY = 'lsa-stats-v1';

function sum(list: FactionStats[]): FactionStats {
  const z = (): Record<UnitType, number> => ({ inf: 0, res: 0, tank: 0, art: 0, heli: 0, bomb: 0 });
  const out: FactionStats = { lost: z(), kills: 0, battlesWon: 0, battlesLost: 0, citiesTaken: 0, missileShots: 0, missileHits: 0, sitesDestroyed: 0 };
  for (const s of list) {
    for (const t of UNIT_ORDER) out.lost[t] += s.lost[t];
    out.kills += s.kills; out.battlesWon += s.battlesWon; out.battlesLost += s.battlesLost; out.citiesTaken += s.citiesTaken;
    out.missileShots += s.missileShots; out.missileHits += s.missileHits; out.sitesDestroyed += s.sitesDestroyed;
  }
  return out;
}

export function recordGame(g: GameState) {
  if (!g.winner) return;
  const human = g.settings.humanFactions;
  const side = human.includes('US') ? 'US' : 'INV';
  const enemy: Faction[] = side === 'US' ? ['W', 'S', 'E'] : ['US'];
  const rec: GameRecord = {
    date: Date.now(), side, factions: human, difficulty: g.settings.difficulty, maxTurns: g.settings.maxTurns,
    won: (g.winner === 'US') === (side === 'US'), winner: g.winner, reason: g.winReason ?? '', turns: g.turn,
    minutes: Math.round((Date.now() - g.startedAt) / 60000),
    mine: sum(human.map(f => g.stats[f])), theirs: sum(enemy.map(f => g.stats[f])),
    cityHistory: g.cityHistory, usCities: citiesHeld(g, 'US'), invCities: invaderCities(g),
    vp: Object.fromEntries(INVADERS.map(f => [f, invaderVP(g, f)])),
  };
  const all = loadRecords();
  all.push(rec);
  localStorage.setItem(KEY, JSON.stringify(all.slice(-200)));
}
export function loadRecords(): GameRecord[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function clearRecords() { localStorage.removeItem(KEY); }
export { total };
