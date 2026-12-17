import data from '../data/map.json';
import type { Faction } from './types';

export interface Region {
  id: string; name: string; sector: string; terrain: 'mountain' | 'plain'; path: string; area: number;
  label: [number, number]; inner: number; bbox: number[]; city?: { name: string; x: number; y: number };
}
export interface Zone { id: string; faction: 'W' | 'S' | 'E'; path: string; label: [number, number]; touches: string[] }

export const REGIONS = data.regions as unknown as Region[];
export const ZONES = data.zones as unknown as Zone[];
export const RIVERS = data.rivers as { pair: string[]; path: string }[];
export const REGION: Record<string, Region> = Object.fromEntries(REGIONS.map(r => [r.id, r]));
export const ZONE: Record<string, Zone> = Object.fromEntries(ZONES.map(z => [z.id, z]));
export const CITY_IDS = REGIONS.filter(r => r.city).map(r => r.id);

export const ADJ: Record<string, string[]> = {};
for (const [k, v] of Object.entries(data.adjacency as Record<string, string[]>)) ADJ[k] = [...v];
for (const z of ZONES) {
  ADJ[z.id] = [...z.touches];
  for (const t of z.touches) ADJ[t].push(z.id);
}
// zones of the same faction connect to the next zone in sequence
for (const z of ZONES) {
  const n = +z.id.slice(1);
  for (const o of ZONES) if (o.faction === z.faction && Math.abs(+o.id.slice(1) - n) === 1) ADJ[z.id].push(o.id);
}

const riverSet = new Set(RIVERS.map(r => [...r.pair].sort().join('|')));
export const crossesRiver = (a: string, b: string) => riverSet.has([a, b].sort().join('|'));
export const isZone = (id: string) => !!ZONE[id];
export const zoneFaction = (id: string): Faction | null => ZONE[id]?.faction ?? null;
export const isCity = (id: string) => !!REGION[id]?.city;
export const isMountain = (id: string) => REGION[id]?.terrain === 'mountain';
export const spaceName = (id: string) => REGION[id] ? (REGION[id].city ? `${REGION[id].city!.name} (${REGION[id].name})` : REGION[id].name) : `Zone ${id}`;
export const shortName = (id: string) => REGION[id]?.city?.name ?? REGION[id]?.name ?? `Zone ${id}`;
export function stackLimit(id: string) {
  if (isZone(id)) return 5;
  const m = isMountain(id), c = isCity(id);
  if (m && c) return 5;
  if (m) return 4;
  if (c) return 6;
  return 5;
}
export const ALL_SPACES = [...REGIONS.map(r => r.id), ...ZONES.map(z => z.id)];

// hop distances between all spaces (ignoring ownership)
export const DIST: Record<string, Record<string, number>> = {};
for (const s of ALL_SPACES) {
  const d: Record<string, number> = { [s]: 0 };
  const q = [s];
  while (q.length) {
    const c = q.shift()!;
    for (const n of ADJ[c]) if (d[n] === undefined) { d[n] = d[c] + 1; q.push(n); }
  }
  DIST[s] = d;
}
