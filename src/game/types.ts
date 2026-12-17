export type Faction = 'US' | 'W' | 'S' | 'E';
export type Invader = 'W' | 'S' | 'E';
export type UnitType = 'inf' | 'res' | 'tank' | 'art' | 'heli' | 'bomb';
export type UClass = 'foot' | 'mech' | 'air';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Phase = 'setup' | 'reinforce' | 'declare' | 'move1' | 'missiles' | 'combat' | 'move2' | 'over';

export interface Unit {
  id: number;
  f: Faction;
  t: UnitType;
  loc: string;
  moved?: boolean; // moved during the current movement phase
  special?: 'heli' | 'bomb' | null; // used a special first-movement ability
  disengaged?: boolean;
  committed?: string | null; // battle target this unit fought in
}

export interface Battle {
  target: string;
  attacker: Faction;
  status: 'pending' | 'held' | 'won' | 'withdrew' | 'vacant' | 'cancelled';
  bombersOnly?: boolean;
  rounds: number;
  wasCity?: boolean;
}

export interface Placement {
  pool: Record<UnitType, number>; // types still available to place
  left: number; // how many more may be placed
  where: 'zone' | 'setupCity' | 'friendlyCity';
  source: 'pool' | 'setup' | 'destroyed';
}

export interface FactionStats {
  lost: Record<UnitType, number>;
  kills: number;
  battlesWon: number;
  battlesLost: number;
  citiesTaken: number;
  missileShots: number;
  missileHits: number;
  sitesDestroyed: number;
}

export interface LogEntry { turn: number; f: Faction; text: string; kind?: 'battle' | 'capture' | 'missile' | 'card' | 'info' | 'win' }

export interface Settings {
  humanFactions: Faction[];
  difficulty: Difficulty;
  maxTurns: number; // 99 = unlimited
  tutorial?: 'US' | 'INV' | null;
}

export interface CardDraw { title: string; text: string; result: string }

export interface GameState {
  version: 1;
  settings: Settings;
  turn: number;
  current: Faction;
  phase: Phase;
  units: Unit[];
  nextId: number;
  owner: Record<string, Faction>;
  battles: Battle[];
  missiles: string[];
  airbases: string[];
  missilesLeft: number;
  airbasesLeft: number;
  firedSites: string[];
  firedInto: string[];
  pool: Record<Invader, Record<UnitType, number>>;
  usDestroyed: Record<UnitType, number>;
  resLeft: number;
  deck: number[];
  discard: number[];
  bonusCards: number;
  placement: Placement | null;
  build: { missile: boolean; airbase: boolean };
  cardDraws: CardDraw[];
  setupQueue: Faction[];
  log: LogEntry[];
  stats: Record<Faction, FactionStats>;
  cityHistory: number[]; // US-held cities at end of each US turn
  winner?: 'US' | 'INV';
  winReason?: string;
  startedAt: number;
}
