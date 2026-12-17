import { ADJ, ALL_SPACES, CITY_IDS, DIST, ZONES, isCity, isZone, shortName, stackLimit } from './map';
import {
  autoBattle, autoPlace, battleAt, battleRound, build, canBuildAt, canDeclare, citiesHeld, clone, cls, countAt, declare,
  defendersAt, eligibleAttackers, endPhase, estimateOdds, finishSetupStep, fireMissile, isEnemySpace, isFriendly, isHardTarget,
  missilesReady, moveGroup, moveOptions, place, random, startBattle, threatAt, unitsAt, unitsOf, vacantFor, withdraw,
  type BattleSession,
} from './engine';
import { UNITS } from './rules';
import type { Faction, GameState, Unit, UnitType } from './types';

export interface AIHooks {
  step(msg: string, opts?: { focus?: string[]; arrows?: [string, string][] }): Promise<void>;
  battle(s: BattleSession, phase: 'start' | 'round' | 'end'): Promise<void>;
  missile(target: string, hit: boolean): Promise<void>;
}
export const silentHooks: AIHooks = { step: async () => {}, battle: async () => {}, missile: async () => {} };

interface Params { threshold: number; sims: number; maxTargets: number; sloppy: number; combined: boolean; grabEmpty: number }
const PARAMS: Record<string, Params> = {
  easy: { threshold: 0.4, sims: 60, maxTargets: 4, sloppy: 0.35, combined: false, grabEmpty: 2 },
  medium: { threshold: 0.6, sims: 120, maxTargets: 8, sloppy: 0.08, combined: true, grabEmpty: 4 },
  hard: { threshold: 0.66, sims: 160, maxTargets: 12, sloppy: 0, combined: true, grabEmpty: 6 },
};

interface Assignment { target: string; units: number[]; moves: { id: number; dest: string }[]; odds: number; empty: boolean }

// ---------------------------------------------------------------------------
// Setup helpers (also used by the human "Auto" button)

export function usSetupAuto(g: GameState) {
  const p = g.placement; if (!p) return;
  const distToZone = (id: string) => Math.min(...ZONES.map(z => DIST[z.id][id] ?? 99));
  const cities = CITY_IDS.filter(c => countAt(g, c, 'US') < 2).sort((a, b) => distToZone(a) - distToZone(b) + (random() - 0.5) * 0.6);
  const seq: UnitType[] = [];
  const push = (t: UnitType[], n: number) => { for (let i = 0; i < n; i++) seq.push(...t); };
  push(['tank', 'inf'], 12); push(['inf', 'art'], 9); push(['inf', 'heli'], 3); push(['heli', 'bomb'], 6);
  let k = 0;
  for (const c of cities) {
    while (countAt(g, c, 'US') < 2 && p.left > 0) {
      let t = seq[k++] ?? 'inf';
      if ((p.pool[t] || 0) <= 0) t = (Object.keys(p.pool) as UnitType[]).find(x => p.pool[x] > 0)!;
      if (!t || !place(g, t, c)) break;
    }
  }
  autoPlace(g);
}

export function invaderPlaceAuto(g: GameState) {
  const f = g.current;
  const score = (id: string) => {
    let s = 0;
    for (const n of ADJ[id]) {
      if (isZone(n)) continue;
      if (isEnemySpace(g, f, n)) s += isCity(n) ? 3 + defendersAt(g, n).length * 0.2 : 1;
      else if (isFriendly(g, f, n) && ADJ[n].some(m => !isZone(m) && g.owner[m] === 'US')) s += 1.5;
    }
    return s - countAt(g, id, f) * 0.7;
  };
  // Pick a balanced mix: cycle through types in proportion to the pool
  const p = g.placement; if (!p) return;
  const order: UnitType[] = ['tank', 'inf', 'heli', 'art', 'inf', 'bomb', 'tank', 'inf'];
  let k = 0, guard = 100;
  while (p.left > 0 && guard-- > 0) {
    const spots = ALL_SPACES.filter(id => isZone(id) && id[0] === f && countAt(g, id, f) < 5);
    if (!spots.length) break;
    spots.sort((a, b) => score(b) - score(a));
    let t = order[k++ % order.length];
    if ((p.pool[t] || 0) <= 0) t = (Object.keys(p.pool) as UnitType[]).filter(x => p.pool[x] > 0).sort((a, b) => p.pool[b] - p.pool[a])[0];
    if (!t || !place(g, t, spots[0])) break;
  }
  autoPlace(g);
}

// ---------------------------------------------------------------------------
// Attack planning

function targetValue(g: GameState, f: Faction, id: string) {
  const defs = defendersAt(g, id);
  if (f === 'US') {
    let v = isCity(id) ? 14 : 3;
    v += defs.reduce((s, u) => s + UNITS[u.t].value * 0.6, 0);
    // cutting supply lines: regions adjacent to invader zones are less useful, deep ones more
    return v;
  }
  let v = isCity(id) ? 12 : 2.5;
  if (g.missiles.includes(id)) v += 4;
  if (g.airbases.includes(id)) v += 3;
  v -= defs.length * 0.4;
  return v;
}

function planAttacks(g: GameState, f: Faction, P: Params): Assignment[] {
  // Work on a copy where every candidate battle is declared and we are in First Movement
  const sim = clone(g);
  const candidates = ALL_SPACES.filter(id => canDeclare(sim, id));
  for (const id of candidates) declare(sim, id);
  sim.phase = 'move1';
  const occ: Record<string, number> = {};
  for (const id of ALL_SPACES) occ[id] = countAt(sim, id, f);
  const used = new Set<number>();
  const plan: Assignment[] = [];
  const myUnits = unitsOf(sim, f);
  const opts = new Map<number, Map<string, number>>();
  for (const u of myUnits) opts.set(u.id, moveOptions(sim, u));

  const ranked = candidates
    .map(id => ({ id, v: targetValue(sim, f, id) + (random() - 0.5) * P.sloppy * 20 }))
    .sort((a, b) => b.v - a.v);

  let fights = 0, grabs = 0;
  for (const { id } of ranked) {
    const defs = defendersAt(sim, id).map(u => u.t);
    if (!defs.length) {
      if (grabs >= P.grabEmpty) continue;
      // empty region: just need someone adjacent to walk in during Second Movement
      const walker = myUnits.find(u => !used.has(u.id) && ADJ[u.loc].includes(id) && isFriendly(sim, f, u.loc) && UNITS[u.t].m2 > 0 && u.t !== 'bomb'
        && (unitsAt(sim, u.loc, f).filter(x => !used.has(x.id)).length > 1 || isZone(u.loc) || f === 'US' || !ADJ[u.loc].some(n => !isZone(n) && isEnemySpace(sim, f, n) && defendersAt(sim, n).length > 0)));
      if (walker) {
        used.add(walker.id); grabs++;
        plan.push({ target: id, units: [walker.id], moves: [], odds: 1, empty: true });
        continue;
      }
      // a helicopter may land there (not a city)
      if (f !== 'US' && !isCity(id) && P.sloppy < 0.3) {
        const heli = myUnits.find(u => u.t === 'heli' && !used.has(u.id) && opts.get(u.id)?.has(id) && ADJ[id].some(n => isFriendly(sim, f, n)));
        if (heli) { used.add(heli.id); grabs++; plan.push({ target: id, units: [heli.id], moves: [{ id: heli.id, dest: id }], odds: 1, empty: true }); }
      }
      continue;
    }
    if (fights >= P.maxTargets) continue;
    // candidate attackers: (unit, staging space)
    const pool: { u: Unit; from: string; move: boolean }[] = [];
    for (const u of myUnits) {
      if (used.has(u.id)) continue;
      if (isFriendly(sim, f, u.loc) && ADJ[u.loc].includes(id)) { pool.push({ u, from: u.loc, move: false }); continue; }
      const o = opts.get(u.id)!;
      if (u.t === 'bomb' && o.has(id)) { pool.push({ u, from: id, move: true }); continue; }
      if (u.t === 'heli') {
        const st = ADJ[id].filter(n => o.has(n) && isFriendly(sim, f, n) && occ[n] < stackLimit(n));
        if (st.length) pool.push({ u, from: st[0], move: true });
        continue;
      }
      if (cls(u.t) === 'mech') {
        const st = ADJ[id].filter(n => o.has(n) && isFriendly(sim, f, n) && occ[n] < stackLimit(n)).sort((a, b) => occ[a] - occ[b]);
        if (st.length) pool.push({ u, from: st[0], move: true });
      }
    }
    if (!pool.length) continue;
    // greedily add strongest units, favouring combined arms on hard targets
    pool.sort((a, b) => (a.move ? 1 : 0) - (b.move ? 1 : 0) || UNITS[b.u.t].atk - UNITS[a.u.t].atk);
    const chosen: typeof pool = [];
    const want = Math.min(0.92, P.threshold + (isCity(id) ? 0.08 : 0));
    let odds = 0;
    const hardT = isHardTarget(id, pool.map(p => ({ t: p.u.t, from: p.from })));
    if (P.combined && hardT) {
      for (const c of ['air', 'mech', 'foot'] as const) {
        const pick = pool.find(p => cls(p.u.t) === c && !chosen.includes(p));
        if (pick) chosen.push(pick);
      }
    }
    const stagedHere: Record<string, number> = {};
    const canStage = (p: (typeof pool)[number]) => !p.move || p.u.t === 'bomb' || occ[p.from] + (stagedHere[p.from] || 0) < stackLimit(p.from);
    for (const p of pool) {
      if (chosen.length && (odds = estimateOdds(id, chosen.map(c => ({ t: c.u.t, from: c.from })), defs, 3, P.sims)) >= want) break;
      if (chosen.includes(p)) continue;
      if (!canStage(p)) continue;
      chosen.push(p);
      if (p.move && p.u.t !== 'bomb') stagedHere[p.from] = (stagedHere[p.from] || 0) + 1;
      if (chosen.length >= 14) break;
    }
    // someone has to be able to walk in afterwards: bombers alone cannot capture
    if (chosen.length && chosen.every(c => c.u.t === 'bomb')) {
      const holder = pool.find(p => p.u.t !== 'bomb' && !chosen.includes(p) && canStage(p));
      if (!holder) continue;
      chosen.push(holder);
      if (holder.move) stagedHere[holder.from] = (stagedHere[holder.from] || 0) + 1;
    }
    odds = estimateOdds(id, chosen.map(c => ({ t: c.u.t, from: c.from })), defs, 3, P.sims);
    const accept = P.threshold - (isCity(id) ? 0 : 0.05);
    if (odds < accept) continue;
    fights++;
    for (const c of chosen) {
      used.add(c.u.id);
      if (c.move) {
        if (c.u.t !== 'bomb') { occ[c.from]++; occ[c.u.loc]--; }
      }
    }
    plan.push({ target: id, units: chosen.map(c => c.u.id), moves: chosen.filter(c => c.move).map(c => ({ id: c.u.id, dest: c.from })), odds, empty: false });
  }
  return plan;
}

// ---------------------------------------------------------------------------
// Turn runner

export async function runAITurn(g: GameState, hooks: AIHooks = silentHooks) {
  const f = g.current;
  const P = PARAMS[g.settings.difficulty];
  let plan: Assignment[] = [];
  let guard = 20;
  while (g.current === f && g.phase !== 'over' && guard-- > 0) {
    const ph = g.phase;
    if (ph === 'setup') {
      if (f === 'US') usSetupAuto(g); else invaderPlaceAuto(g);
      await hooks.step(f === 'US' ? 'U.S. forces deploy to the cities.' : 'Invasion fleet takes position.');
      finishSetupStep(g);
      return;
    }
    if (ph === 'reinforce') {
      if (f === 'US') {
        usBuild(g);
        autoPlace(g);
      } else invaderPlaceAuto(g);
      await hooks.step(f === 'US' ? 'Reinforcements arrive.' : 'A new wave lands in the invasion zones.');
      endPhase(g);
      continue;
    }
    if (ph === 'declare') {
      plan = planAttacks(g, f, P);
      for (const a of plan) declare(g, a.target);
      if (plan.length) await hooks.step(`${plan.length} battle${plan.length > 1 ? 's' : ''} declared.`, { focus: plan.map(a => a.target) });
      endPhase(g);
      continue;
    }
    if (ph === 'move1') {
      const arrows: [string, string][] = [];
      for (const a of plan) for (const m of a.moves) {
        const u = g.units.find(x => x.id === m.id);
        if (!u) continue;
        const from = u.loc;
        if (moveGroup(g, [m.id], m.dest)) arrows.push([from, m.dest]);
      }
      if (arrows.length) await hooks.step('Units move into combat position.', { arrows: dedupe(arrows) });
      endPhase(g);
      continue;
    }
    if (ph === 'missiles') {
      await aiMissiles(g, P, plan, hooks);
      endPhase(g);
      continue;
    }
    if (ph === 'combat') {
      for (const b of g.battles) {
        if (b.status !== 'pending') continue;
        const a = plan.find(x => x.target === b.target);
        const elig = new Set(eligibleAttackers(g, b.target).map(u => u.id));
        let ids = (a?.units ?? []).filter(id => elig.has(id));
        if (!ids.length) ids = [...elig];
        if (!ids.length) continue;
        const s = startBattle(g, b.target, ids);
        if (!s) continue;
        await hooks.battle(s, 'start');
        while (!s.done) {
          battleRound(g, s);
          await hooks.battle(s, 'round');
          if (!s.done && !keepFighting(s, P)) withdraw(g, s);
        }
        await hooks.battle(s, 'end');
        if ((g.phase as string) === 'over') return;
      }
      endPhase(g);
      continue;
    }
    if (ph === 'move2') {
      const arrows = secondMovement(g, f, P);
      if (arrows.length) await hooks.step('Forces advance and regroup.', { arrows: dedupe(arrows) });
      endPhase(g);
      continue;
    }
    endPhase(g);
  }
}

function dedupe(a: [string, string][]) {
  const s = new Set<string>();
  return a.filter(([x, y]) => { const k = x + '>' + y; if (s.has(k)) return false; s.add(k); return true; });
}

function keepFighting(s: BattleSession, P: Params) {
  const att = s.attackers.filter(x => !x.out).map(x => ({ t: x.t, from: x.from }));
  const def = s.defenders.filter(x => !x.out).map(x => x.t);
  if (P.sloppy > 0.3) return true;
  return estimateOdds(s.target, att, def, 1, 80) >= 0.2 || att.length >= def.length * 1.5;
}

function usBuild(g: GameState) {
  const safety = (c: string) => -threatAt(g, c) * 3 + Math.min(...ZONES.map(z => DIST[z.id][c] ?? 9)) + (g.owner[c] === 'US' ? 0 : -99);
  if (g.build.missile) {
    const c = CITY_IDS.filter(id => canBuildAt(g, 'missile', id)).sort((a, b) => safety(b) - safety(a));
    if (c.length) build(g, 'missile', c[Math.floor(random() * Math.min(2, c.length))]);
  }
  if (g.build.airbase) {
    const c = CITY_IDS.filter(id => canBuildAt(g, 'airbase', id)).sort((a, b) => safety(b) - safety(a));
    if (c.length) build(g, 'airbase', c[0]);
  }
}

async function aiMissiles(g: GameState, P: Params, plan: Assignment[], hooks: AIHooks) {
  let guard = 20;
  while (missilesReady(g).length && guard-- > 0) {
    const cands = g.units.filter(u => u.f !== 'US' && !g.firedInto.includes(u.loc));
    if (!cands.length) return;
    const score = (u: Unit) => {
      let s = UNITS[u.t].value;
      if (plan.some(a => a.target === u.loc)) s += 4 / Math.max(1, unitsAt(g, u.loc).length);
      if (ADJ[u.loc].some(n => isCity(n) && g.owner[n] === 'US')) s += 1.5;
      if (isCity(u.loc)) s += 1;
      return s + random() * (P.sloppy * 10);
    };
    cands.sort((a, b) => score(b) - score(a));
    const u = cands[0];
    const r = fireMissile(g, u.loc, u.id);
    if (r) await hooks.missile(u.loc, r.hit);
    if (g.phase === 'over') return;
  }
}

/** Move units into every region the current faction has won (used by the human helper button). */
export function autoOccupy(g: GameState) {
  occupyWon(g, g.current, PARAMS.medium, (u, dest) => moveGroup(g, [u.id], dest));
}

function occupyWon(g: GameState, f: Faction, P: Params, mv: (u: Unit, dest: string) => boolean) {
  const wins = g.battles.filter(b => b.attacker === f && vacantFor(g, f, b.target)).sort((a, b) => (isCity(b.target) ? 1 : 0) - (isCity(a.target) ? 1 : 0));
  for (const b of wins) {
    const id = b.target;
    const movers = unitsOf(g, f).filter(u => !u.moved && moveOptions(g, u).has(id) && u.t !== 'bomb')
      .sort((a, c) => (UNITS[c.t].def - UNITS[a.t].def));
    const want = isCity(id) ? (P.sloppy > 0.3 ? 2 : 4) : (P.sloppy > 0.3 ? 1 : 2);
    let n = 0;
    for (const u of movers) {
      if (n >= want) break;
      // keep at least one unit in an origin that still faces the enemy (not zones)
      const origin = u.loc;
      if (!isZone(origin) && unitsAt(g, origin, f).length <= 1 && ADJ[origin].some(x => !isZone(x) && isEnemySpace(g, f, x) && defendersAt(g, x).length)) continue;
      if (mv(u, id)) n++;
    }
  }
}

function secondMovement(g: GameState, f: Faction, P: Params): [string, string][] {
  const arrows: [string, string][] = [];
  const mv = (u: Unit, dest: string) => { const from = u.loc; if (moveGroup(g, [u.id], dest)) { arrows.push([from, dest]); return true; } return false; };
  // 1. occupy won / vacant regions
  occupyWon(g, f, P, mv);
  if (random() < P.sloppy) return arrows;
  // 2. shore up threatened holdings (U.S.: its cities; invaders: captured cities)
  const mine = ALL_SPACES.filter(id => !isZone(id) && g.owner[id] === f);
  const pressure = (id: string) => {
    let s = 0;
    for (const n of ADJ[id]) for (const u of unitsAt(g, n)) if (u.f !== f && (f === 'US' || u.f === 'US')) s += UNITS[u.t].value;
    return s;
  };
  const strength = (id: string) => unitsAt(g, id, f).reduce((s, u) => s + UNITS[u.t].def, 0) / 6;
  const priorities = mine.filter(id => pressure(id) > 0).sort((a, b) => (pressure(b) + (isCity(b) ? 5 : 0)) - (pressure(a) + (isCity(a) ? 5 : 0)));
  for (const id of priorities) {
    let guard = 6;
    while (strength(id) < pressure(id) * 0.8 && countAt(g, id, f) < stackLimit(id) && guard-- > 0) {
      const helper = unitsOf(g, f).filter(u => !u.moved && u.loc !== id && u.t !== 'bomb' && moveOptions(g, u).has(id))
        .filter(u => pressure(u.loc) === 0 || unitsAt(g, u.loc, f).length > 2 || isZone(u.loc))
        .sort((a, b) => UNITS[b.t].def - UNITS[a.t].def)[0];
      if (!helper || !mv(helper, id)) break;
    }
  }
  // 3. advance idle invader units from zones/rear toward U.S. cities
  if (f !== 'US') {
    const targets = CITY_IDS.filter(c => g.owner[c] === 'US');
    const dist = (id: string) => Math.min(...targets.map(c => DIST[id][c] ?? 99));
    for (const u of unitsOf(g, f)) {
      if (u.moved || u.t === 'bomb') continue;
      if (!isZone(u.loc) && pressure(u.loc) > 0) continue;
      const o = moveOptions(g, u);
      let best = u.loc, bd = dist(u.loc);
      for (const d of o.keys()) if (isFriendly(g, f, d) && dist(d) < bd && countAt(g, d, f) < stackLimit(d)) { best = d; bd = dist(d); }
      if (best !== u.loc) mv(u, best);
    }
  } else {
    // U.S.: pull idle interior units one step toward the nearest invader
    const foes = g.units.filter(u => u.f !== 'US').map(u => u.loc);
    if (foes.length) {
      const dist = (id: string) => Math.min(...foes.map(c => DIST[id][c] ?? 99));
      for (const u of unitsOf(g, 'US')) {
        if (u.moved || cls(u.t) === 'air' || dist(u.loc) <= 2) continue;
        if (isCity(u.loc) && unitsAt(g, u.loc, 'US').length <= 2) continue;
        const o = moveOptions(g, u);
        let best = u.loc, bd = dist(u.loc);
        for (const d of o.keys()) if (isFriendly(g, 'US', d) && dist(d) < bd && countAt(g, d, 'US') < stackLimit(d) - 1) { best = d; bd = dist(d); }
        if (best !== u.loc) mv(u, best);
      }
    }
  }
  return arrows;
}

// ---------------------------------------------------------------------------
// Advisor (for the human player)

export function advise(g: GameState): string[] {
  const f = g.current;
  const P = PARAMS.hard;
  const out: string[] = [];
  switch (g.phase) {
    case 'setup':
      return f === 'US'
        ? ['Put armor in coastal and border cities — they will be hit first.', 'Keep bombers and helicopters in interior cities, out of reach of the first wave.', 'Artillery defends weakly (d6); keep it inland for counterattacks.']
        : ['Stack zones next to cities you want on turn 1.', 'Mix infantry, armor and aircraft so you have combined arms against cities and mountains.', 'Remember: no more than 5 units per zone.'];
    case 'reinforce': {
      if (f === 'US') {
        const safe = CITY_IDS.filter(c => canBuildAt(g, 'missile', c)).sort((a, b) => threatAt(g, a) - threatAt(g, b))[0];
        if (g.build.missile && safe) out.push(`Build the missile site somewhere safe, e.g. ${shortName(safe)} — a captured site is lost forever.`);
        const hot = CITY_IDS.filter(c => g.owner[c] === 'US').sort((a, b) => threatAt(g, b) - threatAt(g, a))[0];
        if (hot) out.push(`${shortName(hot)} is under the most pressure — redeploy units there.`);
      } else out.push('Land reinforcements in zones beside cities you plan to attack.', 'Zones next to your captured regions let units march inland.');
      return out;
    }
    case 'declare': {
      const plan = planAttacks(g, f, P);
      if (!plan.length) return ['No attacks look favourable right now. Consider declaring nothing and regrouping.'];
      for (const a of plan.slice(0, 5)) out.push(a.empty ? `Declare ${shortName(a.target)} — it is undefended; walk in during Second Movement.` : `Declare ${shortName(a.target)} — about ${Math.round(a.odds * 100)}% to win with ${a.units.length} units.`);
      return out;
    }
    case 'move1':
      return ['Move armor, artillery and helicopters next to declared targets.', 'Bombers can fly straight into a declared, occupied region to strike from above.', 'Helicopters can land in an empty declared region (not a city) to seize it.'];
    case 'missiles': {
      const best = g.units.filter(u => u.f !== 'US' && !g.firedInto.includes(u.loc)).sort((a, b) => UNITS[b.t].value - UNITS[a.t].value)[0];
      return best ? [`Strike the ${UNITS[best.t].name.toLowerCase()} in ${shortName(best.loc)} — high-value targets first.`] : ['No targets.'];
    }
    case 'combat': {
      for (const b of g.battles.filter(b => b.status === 'pending')) {
        const att = eligibleAttackers(g, b.target).map(u => ({ t: u.t, from: u.loc }));
        const o = estimateOdds(b.target, att, defendersAt(g, b.target).map(u => u.t), 3, 200);
        out.push(`${shortName(b.target)}: ${Math.round(o * 100)}% with everything available.`);
      }
      return out.length ? out : ['All battles resolved — end the phase.'];
    }
    case 'move2':
      return ['Move at least one non-bomber unit into each won region to capture it.', f === 'US' ? 'Reinforce cities that border enemy stacks.' : 'Keep units in captured cities — the U.S. will counterattack.', f === 'US' ? 'Rail lines give your ground units +1 movement now.' : 'Stay connected to your zones or units will be cut off at the supply check.'];
  }
  return out;
}

export { citiesHeld };
