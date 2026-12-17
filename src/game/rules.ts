import type { Faction, Invader, UClass, UnitType } from './types';

export interface UnitSpec {
  name: string;
  plural: string;
  cls: UClass;
  atk: number; // die sides when attacking
  def: number; // die sides when defending
  m1: number;
  m2: number;
  targets: UClass[][]; // groups in priority order; each group may be chosen freely
  value: number;
  blurb: string;
}

export const UNITS: Record<UnitType, UnitSpec> = {
  inf: { name: 'Infantry', plural: 'Infantry', cls: 'foot', atk: 6, def: 6, m1: 0, m2: 1, targets: [['foot'], ['mech'], ['air']], value: 1, blurb: 'Cheap and steady. Cannot move during First Movement.' },
  res: { name: 'Resistance', plural: 'Resistance', cls: 'foot', atk: 6, def: 6, m1: 0, m2: 1, targets: [['foot'], ['mech'], ['air']], value: 1, blurb: 'Defender only. Appears behind enemy lines. Rolls a d8 when fighting alone.' },
  tank: { name: 'Armor', plural: 'Armor', cls: 'mech', atk: 8, def: 8, m1: 2, m2: 2, targets: [['foot', 'mech'], ['air']], value: 3, blurb: 'Main battle tanks. Strong on attack and defense, moves 2.' },
  art: { name: 'Artillery', plural: 'Artillery', cls: 'mech', atk: 10, def: 6, m1: 1, m2: 1, targets: [['foot', 'mech'], ['air']], value: 2.5, blurb: 'Devastating on the attack (d10), vulnerable on defense (d6).' },
  heli: { name: 'Helicopter', plural: 'Helicopters', cls: 'air', atk: 8, def: 8, m1: 2, m2: 2, targets: [['foot', 'mech', 'air']], value: 4, blurb: 'Flies 2 over anything. Can land in an empty, declared enemy region (not a city) to seize it.' },
  bomb: { name: 'Bomber', plural: 'Bombers', cls: 'air', atk: 10, def: 10, m1: 4, m2: 4, targets: [['foot', 'mech', 'air']], value: 5, blurb: 'Flies 4 over anything. Can strike from directly above a declared, occupied enemy region.' },
};

export const UNIT_ORDER: UnitType[] = ['inf', 'res', 'art', 'tank', 'heli', 'bomb'];

export const FACTIONS: Record<Faction, { name: string; short: string; color: string; dark: string; light: string; blurb: string }> = {
  US: { name: 'United States', short: 'U.S.', color: '#6f9a3e', dark: '#3c5a1c', light: '#b9d68f', blurb: 'Hold the homeland. Defend your cities until the invasion breaks.' },
  W: { name: 'Pacific Concord', short: 'Concord', color: '#e0a526', dark: '#8a5f07', light: '#f5d68c', blurb: 'A trans-Pacific bloc striking the West Coast.' },
  S: { name: 'Meridian Alliance', short: 'Meridian', color: '#2f94c6', dark: '#145673', light: '#9fd4ee', blurb: 'A southern federation pushing north over the border.' },
  E: { name: 'Atlantic Combine', short: 'Combine', color: '#cf3f34', dark: '#7a1a12', light: '#f0a39c', blurb: 'A European pact landing on the Atlantic seaboard.' },
};

export const INVADERS: Invader[] = ['W', 'S', 'E'];
export const TURN_ORDER: Faction[] = ['W', 'S', 'E', 'US'];

export const STARTING_FORCE: Record<UnitType, number> = { inf: 24, res: 0, tank: 12, art: 9, heli: 9, bomb: 6 };
export const FIRST_WAVE: Record<UnitType, number> = { inf: 8, res: 0, tank: 4, art: 3, heli: 3, bomb: 2 };
export const WAVE_SIZE = 8; // turns 2-6
export const LAST_WAVE_TURN = 6;
export const INVADER_CITY_GOAL = 18;
export const MAX_MISSILES = 12;
export const MAX_AIRBASES = 4;
export const AIRBASE_TURNS = [1, 3, 5, 7];
export const RESISTANCE_TOTAL = 24;
export const MAX_ROUNDS = 3;
export const MISSILE_HIT = 5; // d10

export const SECTORS: Record<string, string> = { W: 'West', R: 'Rocky Mountains', S: 'South', P: 'Plains', E: 'East' };

export const PHASE_INFO: Record<string, { title: string; inv: string; us: string }> = {
  setup: { title: 'Deployment', inv: 'Place your first wave in your invasion zones (max 5 per zone).', us: 'Place 2 units in each of your 30 cities.' },
  reinforce: { title: 'Reinforcements', inv: 'Bring this turn’s wave into your invasion zones (max 5 per zone).', us: 'Resolve resistance reports, build a missile site and redeploy units.' },
  declare: { title: 'Declare Battles', inv: 'Click enemy regions to declare battles this turn.', us: 'Click enemy-held regions to declare counterattacks.' },
  move1: { title: 'First Movement', inv: 'Move units into combat position. Helicopters and bombers may use special moves.', us: 'Move units into combat position.' },
  missiles: { title: 'Missile Strikes', inv: '', us: 'Each missile site may strike one invader unit anywhere (60%).' },
  combat: { title: 'Combat', inv: 'Fight each declared battle.', us: 'Fight each declared battle.' },
  move2: { title: 'Second Movement', inv: 'Advance into won regions to capture them. Regroup.', us: 'Retake won regions and reinforce your lines.' },
};
export const PHASES_INV = ['reinforce', 'declare', 'move1', 'combat', 'move2'] as const;
export const PHASES_US = ['reinforce', 'declare', 'move1', 'missiles', 'combat', 'move2'] as const;
