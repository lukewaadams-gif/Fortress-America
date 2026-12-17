// "Medium player" vs each AI difficulty, both sides.
import { newGame } from '../src/game/engine';
import { runAITurn } from '../src/game/ai';
import type { Difficulty } from '../src/game/types';

async function play(us: Difficulty, inv: Difficulty, humanSide: 'US' | 'INV') {
  const g = newGame({ humanFactions: humanSide === 'US' ? ['US'] : ['W', 'S', 'E'], difficulty: humanSide === 'US' ? inv : us, maxTurns: 10 });
  let guard = 400;
  while (g.phase !== 'over' && guard-- > 0) {
    const aiDiff = humanSide === 'US' ? inv : us;
    const isHumanSide = (g.current === 'US') === (humanSide === 'US');
    g.settings.difficulty = isHumanSide ? 'medium' : aiDiff;
    // bonuses key off humanFactions, so the stand-in player gets none
    await runAITurn(g);
  }
  return g.winner;
}
const N = +(process.argv[2] ?? 10);
for (const side of ['US', 'INV'] as const) for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
  let w = 0;
  for (let i = 0; i < N; i++) if ((await play(d, d, side)) === side) w++;
  console.log(`player=${side} vs AI ${d}: player wins ${w}/${N}`);
}
