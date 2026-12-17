import { ADJ, ALL_SPACES, CITY_IDS, DIST, REGION, REGIONS, ZONES, crossesRiver, isCity, isMountain, isZone, shortName, stackLimit, zoneFaction } from './map';
import { CARDS, type Card } from './cards';
import {
  AIRBASE_TURNS, FIRST_WAVE, INVADERS, INVADER_CITY_GOAL, LAST_WAVE_TURN, MAX_AIRBASES, MAX_MISSILES, MAX_ROUNDS,
  MISSILE_HIT, RESISTANCE_TOTAL, STARTING_FORCE, TURN_ORDER, UNITS, UNIT_ORDER, WAVE_SIZE, FACTIONS, SECTORS,
} from './rules';
import type { Battle, CardDraw, Faction, FactionStats, GameState, Invader, Phase, Settings, UClass, Unit, UnitType } from './types';

// ---------------------------------------------------------------------------
// Basics

export let random: () => number = Math.random;
export function setRandom(fn: () => number) { random = fn; }
export const roll = (sides: number) => 1 + Math.floor(random() * sides);
export const isInvader = (f: Faction): f is Invader => f !== 'US';
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const zeroTypes = (): Record<UnitType, number> => ({ inf: 0, res: 0, tank: 0, art: 0, heli: 0, bomb: 0 });
const emptyStats = (): FactionStats => ({ lost: zeroTypes(), kills: 0, battlesWon: 0, battlesLost: 0, citiesTaken: 0, missileShots: 0, missileHits: 0, sitesDestroyed: 0 });
export const total = (r: Record<UnitType, number>) => UNIT_ORDER.reduce((s, t) => s + (r[t] || 0), 0);
export const cls = (t: UnitType): UClass => UNITS[t].cls;
function shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function log(g: GameState, text: string, kind: GameState['log'][number]['kind'] = 'info', f: Faction = g.current) {
  g.log.push({ turn: g.turn, f, text, kind });
  if (g.log.length > 600) g.log.splice(0, g.log.length - 600);
}

export function newGame(settings: Settings): GameState {
  const g: GameState = {
    version: 1, settings, turn: 1, current: 'US', phase: 'setup', units: [], nextId: 1,
    owner: Object.fromEntries(REGIONS.map(r => [r.id, 'US' as Faction])),
    battles: [], missiles: [], airbases: [], missilesLeft: MAX_MISSILES, airbasesLeft: MAX_AIRBASES,
    firedSites: [], firedInto: [],
    pool: { W: { ...STARTING_FORCE }, S: { ...STARTING_FORCE }, E: { ...STARTING_FORCE } },
    usDestroyed: zeroTypes(), resLeft: RESISTANCE_TOTAL,
    deck: shuffle(CARDS.map((_, i) => i)), discard: [], bonusCards: 0,
    placement: null, build: { missile: false, airbase: false }, cardDraws: [],
    setupQueue: ['US', 'W', 'S', 'E'], log: [],
    stats: { US: emptyStats(), W: emptyStats(), S: emptyStats(), E: emptyStats() },
    cityHistory: [30], startedAt: Date.now(),
  };
  beginSetup(g);
  return g;
}

export function isHuman(g: GameState, f: Faction) { return g.settings.humanFactions.includes(f); }

// ---------------------------------------------------------------------------
// Queries

export const unitsAt = (g: GameState, id: string, f?: Faction) => g.units.filter(u => u.loc === id && (!f || u.f === f));
export const unitsOf = (g: GameState, f: Faction) => g.units.filter(u => u.f === f);

/** Who controls the space (zones belong to their invader). */
export const controller = (g: GameState, id: string): Faction => (isZone(id) ? zoneFaction(id)! : g.owner[id]);
export const isFriendly = (g: GameState, f: Faction, id: string) => controller(g, id) === f;
/** Spaces faction f may attack. Invaders only fight the U.S.; the U.S. fights any invader-held region. */
export function isEnemySpace(g: GameState, f: Faction, id: string) {
  if (isZone(id)) return false;
  return f === 'US' ? g.owner[id] !== 'US' : g.owner[id] === 'US';
}
export const defendersAt = (g: GameState, id: string) => unitsAt(g, id).filter(u => u.f === controller(g, id));
export const citiesHeld = (g: GameState, f: Faction) => CITY_IDS.filter(c => g.owner[c] === f).length;
export const invaderCities = (g: GameState) => CITY_IDS.filter(c => g.owner[c] !== 'US').length;
export const battleAt = (g: GameState, id: string) => g.battles.find(b => b.target === id);
export function factionAlive(g: GameState, f: Faction) {
  if (f === 'US') return true;
  return unitsOf(g, f).length > 0 || total(g.pool[f as Invader]) > 0 || (g.phase === 'setup' && g.setupQueue.includes(f));
}
export function countAt(g: GameState, id: string, f: Faction) {
  // bombers striking from above do not count against the stack limit
  return g.units.filter(u => u.loc === id && u.f === f && !(u.special === 'bomb' && !isFriendly(g, f, id))).length;
}
export const roomAt = (g: GameState, id: string, f: Faction) => stackLimit(id) - countAt(g, id, f);

/** Vacant region that faction f has won this turn and may move into. */
export function vacantFor(g: GameState, f: Faction, id: string) {
  const b = battleAt(g, id);
  return !!b && b.attacker === f && (b.status === 'won' || b.status === 'vacant') && !b.bombersOnly && defendersAt(g, id).length === 0;
}

// ---------------------------------------------------------------------------
// Placement (setup & reinforcements)

function beginSetup(g: GameState) {
  const f = g.setupQueue[0];
  g.current = f;
  g.phase = 'setup';
  if (f === 'US') g.placement = { pool: { ...STARTING_FORCE }, left: total(STARTING_FORCE), where: 'setupCity', source: 'setup' };
  else g.placement = { pool: { ...FIRST_WAVE }, left: total(FIRST_WAVE), where: 'zone', source: 'pool' };
}

export function canPlaceAt(g: GameState, id: string): boolean {
  const p = g.placement; if (!p || p.left <= 0) return false;
  const f = g.current;
  if (p.where === 'zone') return zoneFaction(id) === f && roomAt(g, id, f) > 0;
  if (p.where === 'setupCity') return isCity(id) && countAt(g, id, 'US') < 2;
  return isCity(id) && g.owner[id] === 'US' && roomAt(g, id, 'US') > 0;
}

export function addUnit(g: GameState, f: Faction, t: UnitType, loc: string): Unit {
  const u: Unit = { id: g.nextId++, f, t, loc };
  g.units.push(u);
  return u;
}

export function place(g: GameState, t: UnitType, id: string): boolean {
  const p = g.placement;
  if (!p || !canPlaceAt(g, id) || (p.pool[t] || 0) <= 0) return false;
  p.pool[t]--; p.left--;
  if (p.source === 'pool') g.pool[g.current as Invader][t]--;
  if (p.source === 'destroyed') g.usDestroyed[t]--;
  addUnit(g, g.current, t, id);
  return true;
}

export function placementDone(g: GameState) {
  const p = g.placement;
  if (!p || p.left <= 0 || total(p.pool) <= 0) return true;
  return !ALL_SPACES.some(id => canPlaceAt(g, id));
}

/** Fill the remaining placement automatically (used by AI and the Auto button). */
export function autoPlace(g: GameState, score?: (id: string) => number) {
  const p = g.placement; if (!p) return;
  let guard = 200;
  while (!placementDone(g) && guard-- > 0) {
    const spots = ALL_SPACES.filter(id => canPlaceAt(g, id));
    if (!spots.length) break;
    const s = score ?? defaultPlaceScore(g);
    spots.sort((a, b) => s(b) - s(a) + (random() - 0.5) * 0.01);
    // choose type: keep a mix — take the type with most remaining relative to its share
    const types = UNIT_ORDER.filter(t => (p.pool[t] || 0) > 0);
    const t = types.sort((a, b) => p.pool[b] - p.pool[a])[0];
    // spread: prefer spots with fewer of our units
    const best = spots.slice(0, 4).sort((a, b) => countAt(g, a, g.current) - countAt(g, b, g.current))[0];
    place(g, t, best);
  }
}

function defaultPlaceScore(g: GameState) {
  const f = g.current;
  return (id: string) => {
    if (isZone(id)) {
      // value of the adjacent enemy regions
      return ADJ[id].reduce((s, n) => s + (isZone(n) ? 0 : isEnemySpace(g, f, n) ? (isCity(n) ? 3 : 1) : 0), 0) - countAt(g, id, f) * 0.6;
    }
    // U.S. city: threatened cities score higher
    return threatAt(g, id) - countAt(g, id, f) * 0.5;
  };
}

/** Rough enemy pressure on a U.S. space: invader strength within 2 hops. */
export function threatAt(g: GameState, id: string) {
  let s = 0;
  for (const u of g.units) {
    if (u.f === 'US') continue;
    const d = DIST[u.loc][id];
    if (d === 1) s += UNITS[u.t].value;
    else if (d === 2) s += UNITS[u.t].value * (cls(u.t) === 'foot' ? 0.1 : 0.5);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Turn flow

export function finishSetupStep(g: GameState) {
  if (g.phase !== 'setup') return;
  const f = g.setupQueue.shift()!;
  log(g, f === 'US' ? 'The U.S. deploys its forces to defend 30 cities.' : `${FACTIONS[f].name} masses its first wave offshore.`, 'info', f);
  if (g.setupQueue.length) beginSetup(g);
  else { g.turn = 1; startFactionTurn(g, 'W'); }
}

export function startFactionTurn(g: GameState, f: Faction) {
  g.current = f;
  g.phase = 'reinforce';
  g.battles = [];
  g.firedSites = []; g.firedInto = [];
  g.cardDraws = [];
  g.placement = null;
  g.build = { missile: false, airbase: false };
  for (const u of g.units) { u.moved = false; u.special = null; u.disengaged = false; u.committed = null; }
  if (isInvader(f)) {
    if (!factionAlive(g, f)) return nextFaction(g);
    if (g.turn >= 2 && g.turn <= LAST_WAVE_TURN && total(g.pool[f]) > 0) {
      g.placement = { pool: { ...g.pool[f] }, left: Math.min(WAVE_SIZE, total(g.pool[f])), where: 'zone', source: 'pool' };
      // Hard AI: small bonus wave
      if (g.settings.difficulty === 'hard' && !isHuman(g, f)) {
        const z = ZONES.filter(z => z.faction === f).map(z => z.id);
        const spot = z.find(id => roomAt(g, id, f) > 1);
        if (spot) { addUnit(g, f, 'tank', spot); addUnit(g, f, 'inf', spot); log(g, `${FACTIONS[f].short} receives veteran reinforcements (Hard).`, 'info', f); }
      }
    }
    if (!g.placement) g.phase = 'declare';
  } else {
    usReinforcements(g);
  }
}

function usReinforcements(g: GameState) {
  // Air bases return one lost aircraft each
  for (const ab of g.airbases) {
    const t: UnitType | null = g.usDestroyed.bomb > 0 ? 'bomb' : g.usDestroyed.heli > 0 ? 'heli' : null;
    if (t && g.owner[ab] === 'US' && roomAt(g, ab, 'US') > 0) {
      g.usDestroyed[t]--; addUnit(g, 'US', t, ab);
      log(g, `Air base at ${shortName(ab)} returns a ${UNITS[t].name.toLowerCase()} to service.`, 'info', 'US');
    }
  }
  // Resistance reports
  let draws = 2 + g.bonusCards + (g.settings.difficulty === 'hard' && !isHuman(g, 'US') ? 1 : 0);
  g.bonusCards = 0;
  for (let i = 0; i < draws; i++) {
    if (!g.deck.length) { g.deck = shuffle(g.discard); g.discard = []; }
    const idx = g.deck.shift();
    if (idx === undefined) break;
    const card = CARDS[idx];
    const result = resolveCard(g, card);
    g.discard.push(idx);
    g.cardDraws.push({ title: card.title, text: card.text, result });
    log(g, `Report: “${card.title}” — ${result}`, 'card', 'US');
  }
  const freeCity = CITY_IDS.some(c => g.owner[c] === 'US' && !g.missiles.includes(c));
  g.build.missile = g.missilesLeft > 0 && freeCity;
  g.build.airbase = AIRBASE_TURNS.includes(g.turn) && g.airbasesLeft > 0;
  const redeploy = Math.min(Math.floor(citiesHeld(g, 'US') / 10), total(g.usDestroyed) - g.usDestroyed.res);
  if (redeploy > 0) {
    const pool = { ...g.usDestroyed, res: 0 };
    g.placement = { pool, left: redeploy, where: 'friendlyCity', source: 'destroyed' };
  }
}

export function canBuildAt(g: GameState, kind: 'missile' | 'airbase', id: string) {
  if (!g.build[kind] || !isCity(id) || g.owner[id] !== 'US') return false;
  return kind === 'missile' ? !g.missiles.includes(id) : !g.airbases.includes(id);
}
export function build(g: GameState, kind: 'missile' | 'airbase', id: string) {
  if (!canBuildAt(g, kind, id)) return false;
  if (kind === 'missile') { g.missiles.push(id); g.missilesLeft--; }
  else { g.airbases.push(id); g.airbasesLeft--; }
  g.build[kind] = false;
  log(g, `${kind === 'missile' ? 'Missile defense site' : 'Air base'} commissioned at ${shortName(id)}.`, 'info', 'US');
  return true;
}

export function reinforceDone(g: GameState) {
  return placementDone(g) && !g.build.missile && !g.build.airbase;
}

const nextPhaseOf = (g: GameState): Phase | 'end' => {
  const seq: Phase[] = g.current === 'US' ? ['reinforce', 'declare', 'move1', 'missiles', 'combat', 'move2'] : ['reinforce', 'declare', 'move1', 'combat', 'move2'];
  const i = seq.indexOf(g.phase);
  return i < 0 || i === seq.length - 1 ? 'end' : seq[i + 1];
};

/** Advance to the next phase, performing all automatic steps. */
export function endPhase(g: GameState) {
  if (g.phase === 'over') return;
  if (g.phase === 'setup') { autoPlace(g); finishSetupStep(g); return; }
  if (g.phase === 'reinforce') { g.placement = null; g.build = { missile: false, airbase: false }; }
  if (g.phase === 'move1') enforceStacking(g);
  if (g.phase === 'combat') finishCombat(g);
  const nxt = nextPhaseOf(g);
  if (nxt === 'end') return endTurn(g);
  g.phase = nxt;
  for (const u of g.units) u.moved = false;
  if (g.phase === 'missiles' && !g.missiles.some(m => !g.firedSites.includes(m))) g.phase = 'combat';
  if (g.phase === 'combat') beginCombat(g);
}

function endTurn(g: GameState) {
  const f = g.current;
  returnBombers(g, f);
  if (isInvader(f)) supplyCheck(g, f);
  capture(g, f);
  enforceStacking(g);
  if (f === 'US') {
    g.cityHistory.push(citiesHeld(g, 'US'));
    if (invaderCities(g) >= INVADER_CITY_GOAL) return win(g, 'INV', `The invaders hold ${invaderCities(g)} cities at the end of the U.S. turn.`);
    if (g.turn >= g.settings.maxTurns) return win(g, 'US', `The U.S. held out for ${g.settings.maxTurns} turns.`);
  }
  if (checkElimination(g)) return;
  nextFaction(g);
}

function nextFaction(g: GameState) {
  if (g.phase === 'over') return;
  const i = TURN_ORDER.indexOf(g.current);
  if (i === TURN_ORDER.length - 1) { g.turn++; startFactionTurn(g, TURN_ORDER[0]); }
  else startFactionTurn(g, TURN_ORDER[i + 1]);
}

export function checkElimination(g: GameState) {
  if (g.phase === 'over' || g.phase === 'setup') return false;
  const dead = INVADERS.filter(f => !factionAlive(g, f));
  if (dead.length >= 2) {
    win(g, 'US', dead.length === 3 ? 'Every invading army has been destroyed.' : `${dead.map(f => FACTIONS[f].name).join(' and ')} have been wiped out.`);
    return true;
  }
  return false;
}

function win(g: GameState, w: 'US' | 'INV', reason: string) {
  g.winner = w; g.winReason = reason; g.phase = 'over';
  log(g, (w === 'US' ? 'U.S. VICTORY — ' : 'INVADER VICTORY — ') + reason, 'win');
}

export function invaderVP(g: GameState, f: Invader) {
  return CITY_IDS.filter(c => g.owner[c] === f).length * 10 + g.stats[f].sitesDestroyed * 5;
}

// ---------------------------------------------------------------------------
// Declaring battles

export function declareReach(u: Unit) {
  const s = UNITS[u.t];
  return s.cls === 'air' ? s.m1 + 1 : s.m1 + 1;
}
export function canDeclare(g: GameState, id: string) {
  const f = g.current;
  if (g.phase !== 'declare' || !isEnemySpace(g, f, id) || battleAt(g, id)) return false;
  return unitsOf(g, f).some(u => (DIST[u.loc][id] ?? 99) <= declareReach(u));
}
export function declare(g: GameState, id: string) {
  if (!canDeclare(g, id)) return false;
  g.battles.push({ target: id, attacker: g.current, status: 'pending', rounds: 0, wasCity: isCity(id) });
  return true;
}
export function undeclare(g: GameState, id: string) {
  if (g.phase !== 'declare') return;
  g.battles = g.battles.filter(b => b.target !== id);
}

// ---------------------------------------------------------------------------
// Movement

export function moveRange(g: GameState, u: Unit) {
  const s = UNITS[u.t];
  const phase = g.phase;
  let mp = phase === 'move1' ? s.m1 : s.m2;
  if (u.f === 'US' && phase === 'move2' && s.cls !== 'air' && u.t !== 'res') mp += 1; // rail lines
  if (u.f === 'US' && s.cls === 'air' && g.airbases.includes(u.loc)) mp += 1;
  return mp;
}

/** Destinations available to a unit this phase → hop count. */
export function moveOptions(g: GameState, u: Unit): Map<string, number> {
  const out = new Map<string, number>();
  const ph = g.phase;
  if ((ph !== 'move1' && ph !== 'move2') || u.f !== g.current || u.moved) return out;
  const air = cls(u.t) === 'air';
  if (ph === 'move2') {
    if (u.special === 'heli') return out;
    if (u.disengaged && !(u.special === 'bomb')) return out;
  }
  if (ph === 'move1' && u.special) return out;
  const mp = moveRange(g, u);
  if (mp <= 0) return out;
  const f = u.f;
  if (air) {
    const d = DIST[u.loc];
    for (const id of ALL_SPACES) {
      const h = d[id];
      if (h === undefined || h === 0 || h > mp) continue;
      if (isFriendly(g, f, id)) out.set(id, h);
      else if (ph === 'move2' && vacantFor(g, f, id)) out.set(id, h);
      else if (ph === 'move1') {
        const b = battleAt(g, id);
        if (!b || b.attacker !== f || isZone(id)) continue;
        const occupied = defendersAt(g, id).length > 0;
        if (u.t === 'heli' && !occupied && !isCity(id)) out.set(id, h);
        if (u.t === 'bomb' && occupied && unitsAt(g, id, f).filter(x => x.t === 'bomb').length < 5) out.set(id, h);
      }
    }
    return out;
  }
  // ground units: step through friendly spaces; rivers end movement
  const best = new Map<string, number>([[u.loc, mp]]);
  const q: [string, number, number][] = [[u.loc, mp, 0]];
  while (q.length) {
    const [cur, left, hops] = q.shift()!;
    for (const n of ADJ[cur]) {
      const friendly = isFriendly(g, f, n);
      const vacant = ph === 'move2' && !friendly && vacantFor(g, f, n);
      if (!friendly && !vacant) continue;
      const remain = crossesRiver(cur, n) ? 0 : left - 1;
      if (!out.has(n) || out.get(n)! > hops + 1) out.set(n, hops + 1);
      if (friendly && remain > 0 && (best.get(n) ?? -1) < remain) { best.set(n, remain); q.push([n, remain, hops + 1]); }
    }
  }
  out.delete(u.loc);
  return out;
}

export function canMoveGroup(g: GameState, ids: number[], dest: string) {
  const us = g.units.filter(u => ids.includes(u.id));
  if (!us.length) return false;
  if (!us.every(u => moveOptions(g, u).has(dest))) return false;
  const f = us[0].f;
  if (!isFriendly(g, f, dest) && !vacantFor(g, f, dest)) {
    // special air moves into enemy space
    return true;
  }
  const incoming = us.filter(u => u.loc !== dest).length;
  return countAt(g, dest, f) + incoming <= stackLimit(dest);
}

export function moveGroup(g: GameState, ids: number[], dest: string) {
  if (!canMoveGroup(g, ids, dest)) return false;
  for (const u of g.units.filter(x => ids.includes(x.id))) {
    const special = g.phase === 'move1' && !isFriendly(g, u.f, dest);
    u.loc = dest; u.moved = true;
    if (special) u.special = u.t === 'heli' ? 'heli' : 'bomb';
    if (g.phase === 'move2' && u.special === 'bomb') u.special = null;
  }
  return true;
}

/** Destroy (or bounce) units that exceed a stack limit. */
function enforceStacking(g: GameState) {
  for (const id of ALL_SPACES) {
    for (const f of TURN_ORDER) {
      let extra = countAt(g, id, f) - stackLimit(id);
      if (extra <= 0) continue;
      const list = unitsAt(g, id, f).filter(u => !(u.special === 'bomb' && !isFriendly(g, f, id))).sort((a, b) => UNITS[a.t].value - UNITS[b.t].value);
      for (const u of list) {
        if (extra <= 0) break;
        const dest = ADJ[id].find(n => isFriendly(g, f, n) && roomAt(g, n, f) > 0);
        if (dest) u.loc = dest; else killUnit(g, u, null);
        extra--;
      }
    }
  }
}

function returnBombers(g: GameState, f: Faction) {
  for (const u of unitsOf(g, f)) {
    if (cls(u.t) !== 'air') continue;
    if (isFriendly(g, f, u.loc)) continue;
    // still in an enemy or vacant region: if the region is going to be captured by other units it is fine
    if (vacantFor(g, f, u.loc) && unitsAt(g, u.loc, f).some(x => x.t !== 'bomb')) continue;
    const d = DIST[u.loc];
    const dest = ALL_SPACES.filter(id => isFriendly(g, f, id) && (d[id] ?? 99) <= UNITS[u.t].m2 && roomAt(g, id, f) > 0).sort((a, b) => d[a] - d[b])[0];
    if (dest) { u.loc = dest; u.special = null; }
    else { killUnit(g, u, null); log(g, `A ${UNITS[u.t].name.toLowerCase()} could not find a place to land and was lost.`, 'info', f); }
  }
}

// ---------------------------------------------------------------------------
// Missiles

export function missilesReady(g: GameState) { return g.missiles.filter(m => g.owner[m] === 'US' && !g.firedSites.includes(m)); }
export function canFireAt(g: GameState, id: string) {
  return g.phase === 'missiles' && missilesReady(g).length > 0 && !g.firedInto.includes(id) && unitsAt(g, id).some(u => u.f !== 'US');
}
export function fireMissile(g: GameState, id: string, unitId: number): { hit: boolean; roll: number; t: UnitType } | null {
  if (!canFireAt(g, id)) return null;
  const u = g.units.find(x => x.id === unitId && x.loc === id && x.f !== 'US');
  if (!u) return null;
  const site = missilesReady(g)[0];
  g.firedSites.push(site); g.firedInto.push(id);
  const r = roll(10);
  const hit = r >= MISSILE_HIT;
  g.stats.US.missileShots++;
  if (hit) { g.stats.US.missileHits++; killUnit(g, u, 'US'); }
  log(g, `Missile strike on ${FACTIONS[u.f].short} ${UNITS[u.t].name.toLowerCase()} in ${shortName(id)} — ${hit ? 'DESTROYED' : 'missed'}.`, 'missile', 'US');
  checkElimination(g);
  return { hit, roll: r, t: u.t };
}

// ---------------------------------------------------------------------------
// Combat

export interface SimUnit { id: number; t: UnitType; out: null | 'dead' | 'diseng' | 'retreat'; from?: string }
export interface FireEvent { side: 'D' | 'A'; shooter: number; st: UnitType; sides: number; roll: number; need: number; effect: 'kill' | 'diseng' | 'retreat' | 'miss'; target?: number; tt?: UnitType }
export interface RoundResult { events: FireEvent[]; hard: boolean; combined: boolean }

const alive = (x: SimUnit) => !x.out;
function pickTarget(shooter: UnitType, cands: SimUnit[]): SimUnit | null {
  for (const group of UNITS[shooter].targets) {
    const c = cands.filter(x => alive(x) && group.includes(cls(x.t)));
    if (c.length) {
      const mx = Math.max(...c.map(x => UNITS[x.t].value));
      const top = c.filter(x => UNITS[x.t].value === mx);
      return top[Math.floor(random() * top.length)];
    }
  }
  return null;
}
export function hasCombinedArms(list: SimUnit[]) {
  const c = new Set(list.filter(alive).map(x => cls(x.t)));
  return c.has('foot') && c.has('mech') && c.has('air');
}

/** One round: defender fires first by class (air, mech, foot), then surviving attackers. */
export function fightRound(att: SimUnit[], def: SimUnit[], hardTerrain: boolean): RoundResult {
  const events: FireEvent[] = [];
  for (const c of ['air', 'mech', 'foot'] as UClass[]) {
    const shooters = def.filter(x => alive(x) && cls(x.t) === c);
    const rolls = shooters.map(s => {
      const sides = s.t === 'res' && def.filter(alive).length === 1 ? 8 : UNITS[s.t].def;
      return { s, sides, r: roll(sides) };
    });
    for (const { s, sides, r } of rolls) if (r >= 5) {
      const t = pickTarget(s.t, att); if (t) t.out = 'dead';
      events.push({ side: 'D', shooter: s.id, st: s.t, sides, roll: r, need: 5, effect: t ? 'kill' : 'miss', target: t?.id, tt: t?.t });
    }
    for (const { s, sides, r } of rolls) if (r < 5) {
      if (r === 1) { const t = pickTarget(s.t, att); if (t) t.out = 'diseng'; events.push({ side: 'D', shooter: s.id, st: s.t, sides, roll: r, need: 5, effect: t ? 'diseng' : 'miss', target: t?.id, tt: t?.t }); }
      else events.push({ side: 'D', shooter: s.id, st: s.t, sides, roll: r, need: 5, effect: 'miss' });
    }
  }
  const combined = hasCombinedArms(att);
  const need = hardTerrain && !combined ? 6 : 5;
  for (const c of ['air', 'mech', 'foot'] as UClass[]) {
    const shooters = att.filter(x => alive(x) && cls(x.t) === c);
    const rolls = shooters.map(s => {
      const sides = s.t === 'res' && att.filter(alive).length === 1 ? 8 : UNITS[s.t].atk;
      return { s, sides, r: roll(sides) };
    });
    for (const { s, sides, r } of rolls) if (r >= need) {
      const t = pickTarget(s.t, def); if (t) t.out = 'dead';
      events.push({ side: 'A', shooter: s.id, st: s.t, sides, roll: r, need, effect: t ? 'kill' : 'miss', target: t?.id, tt: t?.t });
    }
    for (const { s, sides, r } of rolls) if (r < need) {
      if (r === 1) { const t = pickTarget(s.t, def); if (t) t.out = 'retreat'; events.push({ side: 'A', shooter: s.id, st: s.t, sides, roll: r, need, effect: t ? 'retreat' : 'miss', target: t?.id, tt: t?.t }); }
      else events.push({ side: 'A', shooter: s.id, st: s.t, sides, roll: r, need, effect: 'miss' });
    }
  }
  return { events, hard: hardTerrain, combined };
}

export function isHardTarget(target: string, attackers: { t: UnitType; from?: string }[]) {
  if (isCity(target) || isMountain(target)) return true;
  return attackers.some(a => cls(a.t) !== 'air' && a.from && a.from !== target && crossesRiver(a.from, target));
}

/** Monte-Carlo odds that the attacker clears the region within the remaining rounds. */
export function estimateOdds(target: string, att: { t: UnitType; from?: string }[], def: UnitType[], rounds = MAX_ROUNDS, n = 300) {
  if (!def.length) return 1;
  if (!att.length) return 0;
  const hard = isHardTarget(target, att);
  let wins = 0;
  for (let i = 0; i < n; i++) {
    const A: SimUnit[] = att.map((a, k) => ({ id: k, t: a.t, out: null }));
    const D: SimUnit[] = def.map((t, k) => ({ id: 1000 + k, t, out: null }));
    for (let r = 0; r < rounds; r++) {
      fightRound(A, D, hard);
      if (!D.some(alive)) { wins++; break; }
      if (!A.some(alive)) break;
    }
  }
  return wins / n;
}

/** Units of the current faction that may join the battle at `target`. */
export function eligibleAttackers(g: GameState, target: string) {
  const f = g.current;
  return unitsOf(g, f).filter(u => {
    if (u.disengaged || u.committed || u.special === 'heli') return false;
    if (u.loc === target) return u.special === 'bomb';
    if (!isFriendly(g, f, u.loc)) return false;
    return ADJ[u.loc].includes(target);
  });
}

function beginCombat(g: GameState) {
  for (const b of g.battles) {
    if (b.status !== 'pending') continue;
    if (defendersAt(g, b.target).length === 0) {
      b.status = 'vacant';
    }
  }
}

export interface BattleSession {
  target: string;
  attackers: SimUnit[];
  defenders: SimUnit[];
  hard: boolean;
  rounds: RoundResult[];
  done: boolean;
  result?: Battle['status'];
}

export function startBattle(g: GameState, target: string, attackerIds: number[]): BattleSession | null {
  const b = battleAt(g, target);
  if (!b || b.status !== 'pending' || g.phase !== 'combat') return null;
  const elig = new Set(eligibleAttackers(g, target).map(u => u.id));
  // bombers striking from above must take part
  for (const u of unitsAt(g, target, g.current)) if (u.special === 'bomb' && elig.has(u.id) && !attackerIds.includes(u.id)) attackerIds.push(u.id);
  const ids = attackerIds.filter(id => elig.has(id));
  if (!ids.length) return null;
  const A: SimUnit[] = ids.map(id => { const u = g.units.find(x => x.id === id)!; u.committed = target; return { id, t: u.t, out: null, from: u.loc }; });
  const D: SimUnit[] = defendersAt(g, target).map(u => ({ id: u.id, t: u.t, out: null }));
  return { target, attackers: A, defenders: D, hard: isHardTarget(target, A), rounds: [], done: false };
}

/** Fight one round and apply the results to the game. */
export function battleRound(g: GameState, s: BattleSession): RoundResult {
  const b = battleAt(g, s.target)!;
  const res = fightRound(s.attackers, s.defenders, s.hard);
  s.rounds.push(res);
  b.rounds++;
  const att = g.current;
  const defF = controller(g, s.target);
  for (const a of s.attackers) {
    const u = g.units.find(x => x.id === a.id); if (!u) continue;
    if (a.out === 'dead') killUnit(g, u, defF);
    if (a.out === 'diseng') u.disengaged = true;
  }
  for (const d of s.defenders) {
    const u = g.units.find(x => x.id === d.id); if (!u) continue;
    if (d.out === 'dead') killUnit(g, u, att);
    if (d.out === 'retreat' && u.loc === s.target) retreatUnit(g, u);
  }
  const defLeft = s.defenders.some(alive);
  const attLeft = s.attackers.some(alive);
  if (!defLeft) endBattle(g, s, 'won');
  else if (!attLeft) endBattle(g, s, 'held');
  else if (b.rounds >= MAX_ROUNDS) endBattle(g, s, 'held');
  return res;
}

export function withdraw(g: GameState, s: BattleSession) { endBattle(g, s, 'withdrew'); }

function endBattle(g: GameState, s: BattleSession, status: Battle['status']) {
  const b = battleAt(g, s.target)!;
  s.done = true; s.result = status;
  b.status = status;
  const att = g.current, defF = controller(g, s.target);
  if (status === 'won') {
    const survivors = s.attackers.filter(alive);
    b.bombersOnly = survivors.every(x => x.t === 'bomb');
    g.stats[att].battlesWon++; g.stats[defF].battlesLost++;
  } else { g.stats[att].battlesLost++; g.stats[defF].battlesWon++; }
  const words = { won: 'cleared', held: 'held', withdrew: 'attack called off' } as Record<string, string>;
  log(g, `Battle for ${shortName(s.target)}: ${status === 'won' ? `${FACTIONS[att].short} ${words.won} the region${b.bombersOnly ? ' (bombers alone cannot capture)' : ''}` : status === 'held' ? `${FACTIONS[defF].short} held` : words.withdrew} after ${b.rounds} round${b.rounds > 1 ? 's' : ''}.`, 'battle', att);
  checkElimination(g);
}

function retreatUnit(g: GameState, u: Unit) {
  const f = u.f;
  const opts = ADJ[u.loc].filter(n => isFriendly(g, f, n) && !battleAt(g, n) && roomAt(g, n, f) > 0);
  if (!opts.length) { killUnit(g, u, g.current); return; }
  opts.sort((a, b) => (isCity(b) ? 1 : 0) - (isCity(a) ? 1 : 0));
  u.loc = opts[0];
}

export function killUnit(g: GameState, u: Unit, by: Faction | null) {
  g.units = g.units.filter(x => x.id !== u.id);
  g.stats[u.f].lost[u.t]++;
  if (by) g.stats[by].kills++;
  if (u.f === 'US') { if (u.t === 'res') g.resLeft++; else g.usDestroyed[u.t]++; }
}

/** Auto-resolve a battle with every eligible attacker (used for leftovers). */
export function autoBattle(g: GameState, target: string, ids?: number[], keepGoing: (s: BattleSession) => boolean = () => true) {
  const s = startBattle(g, target, ids ?? eligibleAttackers(g, target).map(u => u.id));
  if (!s) { const b = battleAt(g, target); if (b && b.status === 'pending') b.status = 'cancelled'; return null; }
  while (!s.done) {
    battleRound(g, s);
    if (!s.done && !keepGoing(s)) withdraw(g, s);
  }
  return s;
}

function finishCombat(g: GameState) {
  for (const b of g.battles) {
    if (b.status !== 'pending') continue;
    if (defendersAt(g, b.target).length === 0) { b.status = 'vacant'; continue; }
    b.status = 'cancelled';
  }
  // helicopters that used the special landing hold the region
}

// ---------------------------------------------------------------------------
// Supply and capture

function supplyCheck(g: GameState, f: Invader) {
  const ok = new Set<string>();
  const q: string[] = ZONES.filter(z => z.faction === f).map(z => z.id);
  q.forEach(id => ok.add(id));
  const passable = (id: string) => isFriendly(g, f, id) || (vacantFor(g, f, id) && unitsAt(g, id, f).length > 0);
  while (q.length) {
    const c = q.shift()!;
    for (const n of ADJ[c]) if (!ok.has(n) && passable(n)) { ok.add(n); q.push(n); }
  }
  const cut = unitsOf(g, f).filter(u => !ok.has(u.loc));
  if (cut.length) {
    for (const u of cut) killUnit(g, u, 'US');
    log(g, `Supply check: ${cut.length} ${FACTIONS[f].short} unit${cut.length > 1 ? 's were' : ' was'} cut off and lost.`, 'info', f);
  }
}

function capture(g: GameState, f: Faction) {
  for (const b of g.battles) {
    if (b.attacker !== f) continue;
    const id = b.target;
    const here = unitsAt(g, id, f);
    const holders = here.filter(u => u.t !== 'bomb' || here.some(x => x.t !== 'bomb'));
    const ok = (b.status === 'won' || b.status === 'vacant') && !b.bombersOnly && holders.length > 0 && defendersAt(g, id).length === 0;
    if (!ok) continue;
    const prev = g.owner[id];
    g.owner[id] = f;
    for (const u of here) u.special = null;
    if (isCity(id)) {
      g.stats[f].citiesTaken++;
      if (f !== 'US') {
        const lostSites = [g.missiles.includes(id) ? 'missile site' : '', g.airbases.includes(id) ? 'air base' : ''].filter(Boolean);
        if (lostSites.length) {
          g.missiles = g.missiles.filter(m => m !== id); g.airbases = g.airbases.filter(m => m !== id);
          g.stats[f].sitesDestroyed += lostSites.length;
          log(g, `${FACTIONS[f].short} destroys the ${lostSites.join(' and ')} at ${shortName(id)}.`, 'capture', f);
        }
      } else g.bonusCards++;
      log(g, f === 'US' ? `The U.S. liberates ${shortName(id)}! (bonus resistance report next turn)` : `${FACTIONS[f].name} captures ${shortName(id)}.`, 'capture', f);
    } else if (prev !== f) log(g, `${FACTIONS[f].short} takes ${shortName(id)}.`, 'capture', f);
  }
}

// ---------------------------------------------------------------------------
// Resistance reports

function placeUS(g: GameState, t: UnitType, id: string): boolean {
  if (t === 'res') { if (g.resLeft <= 0) { if (g.usDestroyed.inf <= 0) return false; g.usDestroyed.inf--; t = 'inf'; } else g.resLeft--; }
  else { if (g.usDestroyed[t] <= 0) return false; g.usDestroyed[t]--; }
  if (g.owner[id] !== 'US') g.owner[id] = 'US';
  addUnit(g, 'US', t, id);
  return true;
}
const unoccupiedEnemy = (g: GameState, id: string) => !isZone(id) && g.owner[id] !== 'US' && unitsAt(g, id).length === 0;
const frontScore = (g: GameState, id: string) => ADJ[id].filter(n => unitsAt(g, n).some(u => u.f !== 'US')).length + (isCity(id) ? 0.5 : 0);

function resolveCard(g: GameState, c: Card): string {
  const placeIn = (cands: string[], n: number, t: UnitType, allowEnemy: boolean) => {
    let placed = 0;
    const enemy = allowEnemy ? cands.filter(id => unoccupiedEnemy(g, id) && !isCity(id)) : [];
    for (const id of enemy) { if (placed >= n) break; if (placeUS(g, t, id)) placed++; }
    const friendly = cands.filter(id => g.owner[id] === 'US' && !isZone(id)).sort((a, b) => frontScore(g, b) - frontScore(g, a));
    let guard = 50;
    while (placed < n && guard-- > 0) {
      const spot = friendly.find(id => roomAt(g, id, 'US') > 0 && unitsAt(g, id, 'US').filter(u => u.t === t).length < 2) ?? friendly.find(id => roomAt(g, id, 'US') > 0);
      if (!spot || !placeUS(g, t, spot)) break;
      placed++;
    }
    return placed;
  };
  switch (c.kind) {
    case 'resSector': {
      const ids = REGIONS.filter(r => r.sector === c.sector).map(r => r.id);
      const n = placeIn(ids, c.n, 'res', true);
      return n ? `${n} resistance unit${n > 1 ? 's' : ''} rise in the ${SECTORS[c.sector]} sector.` : 'No room for new cells — report unplayable.';
    }
    case 'resNear': {
      const ids = [c.region, ...ADJ[c.region].filter(x => !isZone(x))];
      const n = placeIn(ids, c.n, 'res', true);
      return n ? `${n} resistance unit${n > 1 ? 's' : ''} appear near ${shortName(c.region)}.` : 'The area is overrun — report unplayable.';
    }
    case 'units': {
      if (g.owner[c.region] !== 'US') return `${shortName(c.region)} is in enemy hands — report unplayable.`;
      const got: string[] = [];
      for (const t of c.types) if (roomAt(g, c.region, 'US') > 0 && placeUS(g, t, c.region)) got.push(UNITS[t].name.toLowerCase());
      return got.length ? `Redeployed ${got.join(', ')} at ${shortName(c.region)}.` : 'No matching losses to replace — report unplayable.';
    }
    case 'vets': {
      const ids = [c.region, ...ADJ[c.region].filter(x => !isZone(x))];
      const before = g.usDestroyed.inf;
      let n = 0;
      if (before > 0) n = placeIn(ids, Math.min(c.n, before), 'inf', false);
      return n ? `${n} infantry rejoin the line near ${shortName(c.region)}.` : 'No veterans available — report unplayable.';
    }
    case 'airlift': {
      const target = CITY_IDS.filter(id => unoccupiedEnemy(g, id))[0] ?? CITY_IDS.filter(id => g.owner[id] === 'US').sort((a, b) => threatAt(g, b) - threatAt(g, a))[0];
      if (!target) return 'No landing zone — report unplayable.';
      const prefer: UnitType[] = ['tank', 'heli', 'art', 'inf', 'bomb'];
      let n = 0;
      for (let i = 0; i < c.n; i++) {
        const t = prefer.find(t => g.usDestroyed[t] > 0);
        if (!t || roomAt(g, target, 'US') <= 0 || !placeUS(g, t, target)) break;
        n++;
      }
      return n ? `${n} unit${n > 1 ? 's' : ''} airlifted into ${shortName(target)}.` : 'No units to airlift — report unplayable.';
    }
    case 'strike': {
      const foes = g.units.filter(u => u.f !== 'US' && !isZone(u.loc) && REGION[u.loc]?.sector === c.sector).sort((a, b) => UNITS[b.t].value - UNITS[a.t].value);
      const hit = foes.slice(0, c.n);
      for (const u of hit) killUnit(g, u, 'US');
      checkElimination(g);
      return hit.length ? `Destroyed ${hit.map(u => `${FACTIONS[u.f].short} ${UNITS[u.t].name.toLowerCase()}`).join(' and ')}.` : 'No targets in the sector — report unplayable.';
    }
  }
}
