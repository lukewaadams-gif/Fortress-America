// Headless AI-vs-AI games for testing rules and balance.
import { newGame } from '../src/game/engine';
import { runAITurn } from '../src/game/ai';
import { citiesHeld } from '../src/game/engine';
import type { Difficulty } from '../src/game/types';

async function play(diff: Difficulty, maxTurns = 10) {
  const g = newGame({ humanFactions: [], difficulty: diff, maxTurns });
  let guard = 400;
  while (g.phase !== 'over' && guard-- > 0) await runAITurn(g);
  return g;
}
const diffs = (process.argv[2] ?? 'easy,medium,hard').split(',') as Difficulty[];
const N = +(process.argv[3] ?? 10);
for (const d of diffs) {
  let us = 0, inv = 0, turns = 0; const t0 = Date.now();
  const reasons: Record<string, number> = {};
  for (let i = 0; i < N; i++) {
    const g = await play(d);
    if (g.winner === 'US') us++; else if (g.winner === 'INV') inv++;
    turns += g.turn;
    const r = (g.winReason ?? 'none').replace(/\d+/g, '#');
    reasons[r] = (reasons[r] || 0) + 1;
    if (i === 0) console.log(d, 'sample city history', g.cityHistory.join(' '), 'units', g.units.length, 'US held', citiesHeld(g, 'US'));
  }
  console.log(`${d}: US ${us} / INV ${inv} of ${N}, avg turn ${(turns / N).toFixed(1)}, ${((Date.now() - t0) / N).toFixed(0)}ms/game`, reasons);
}
