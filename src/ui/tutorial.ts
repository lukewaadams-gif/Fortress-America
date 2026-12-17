import { newGame } from '../game/engine';
import type { GameState } from '../game/types';
import type { App } from './app';

interface Step {
  title: string;
  text: string;
  focus?: (g: GameState) => string[]; // map spaces to pulse
  glow?: string; // CSS selector of a UI element to glow
  done?: (g: GameState) => boolean; // advance automatically when true
  on?: string[]; // advance on these UI events
  next?: boolean; // show a Next button
  holdAI?: boolean; // keep the AI paused while this step is shown
}

const US_STEPS: Step[] = [
  { title: 'Welcome, Commander', text: 'Three foreign armies are about to invade the United States. You command the defense. If the invaders ever hold <b>18 of the 30 cities</b> at the end of your turn, the nation falls. Survive the last turn — or destroy two of the three armies — to win.', next: true, holdAI: true },
  { title: 'Reading the map', text: 'Each <b>white square</b> is a city — the only regions that count for victory. Brown hatched regions are <b>mountains</b>; <b>blue borders</b> are major rivers. Both make attacks harder. Hover any region for details, scroll to zoom and drag to pan.', focus: () => ['ILN', 'COW', 'MO'], next: true, holdAI: true },
  { title: 'The invasion zones', text: 'The striped areas offshore and across the border are <b>invasion zones</b>. Gold: Pacific Concord (west). Blue: Meridian Alliance (south). Red: Atlantic Combine (east). Enemy units land there and attack the regions they touch.', focus: () => ['W3', 'S3', 'E4'], next: true, holdAI: true },
  { title: 'Deploy your army', text: 'Place <b>2 units in each city</b>. Tip: armor in exposed coastal and border cities, aircraft and artillery inland where the first wave can’t reach them. Press <b>Auto-place the rest</b> for a sensible deployment, then <b>Finish deployment</b>.', glow: '[data-act="autoplace"], [data-act="endphase"]', done: g => g.phase !== 'setup' || g.current !== 'US' },
  { title: 'The first wave', text: 'All three invaders now land and attack. Watch the arrows and battle windows — each battle shows the odds and hits as units are destroyed. Defenders always fire first. (You can change AI speed in the top bar.)', done: g => g.current === 'US' && g.phase === 'reinforce' },
  { title: 'Resistance reports', text: 'At the start of each turn you receive two <b>resistance reports</b>. They raise resistance fighters — sometimes behind enemy lines, where they cut supply — or return destroyed units to service. Results are listed on the right.', glow: '.report', next: true },
  { title: 'Build defenses', text: 'Build a <b>missile site</b> (and this turn an <b>air base</b>): click the button on the right, then a highlighted city. Pick cities <b>far from the front</b> — if a city falls its site is lost for good.', glow: '[data-act="buildmode"]', done: g => !g.build.missile && !g.build.airbase },
  { title: 'Redeploy and continue', text: 'You redeploy one destroyed unit for every 10 cities you still hold. Place them in threatened cities (or let auto-place decide), then press <b>Next phase</b>.', glow: '[data-act="endphase"]', done: g => g.phase === 'declare' },
  { title: 'Counterattack!', text: 'Red outlines mark invader regions you can attack. <b>Click one to declare a battle.</b> Undefended ones can simply be walked into later. Stuck? Press <b>Advisor</b> (or A) for suggestions.', glow: '[data-act="advisor"]', on: ['declare'], next: true },
  { title: 'To First Movement', text: 'Declare as many battles as you like, then press <b>Next phase</b>.', glow: '[data-act="endphase"]', done: g => g.phase === 'move1' },
  { title: 'Move into position', text: 'Click one of your stacks: its movable units are selected (click chips to change). Green outlines show where they can go — click one to move. Infantry can’t move now; armor, artillery and aircraft can. Get units <b>next to</b> your targets. Then press <b>Next phase</b>.', on: ['move'], next: true },
  { title: 'Missile strikes next', text: 'Press <b>Next phase</b> to reach Missile Strikes.', glow: '[data-act="endphase"]', done: g => g.phase === 'missiles' || g.phase === 'combat' },
  { title: 'Fire your missiles', text: 'Click a region with invader units (red outline), then click a unit in the panel to strike it. 60% to destroy. Bombers and helicopters are the juiciest targets. Then press <b>Next phase</b>.', done: g => g.phase === 'combat', on: ['missile'] },
  { title: 'Combat', text: 'Click <b>Fight</b> next to each battle. Choose your attackers and check the <b>odds bar</b>. Against cities, mountains and river crossings, bring <b>combined arms</b> (a foot, a mechanized and an air unit) or you hit less often. You may fight up to 3 rounds or withdraw.', glow: '[data-act="openbattle"]', done: g => g.phase === 'combat' && !g.battles.some(b => b.status === 'pending') },
  { title: 'To Second Movement', text: 'Press <b>Next phase</b>.', glow: '[data-act="endphase"]', done: g => g.phase === 'move2' },
  { title: 'Retake and reinforce', text: 'Move at least one unit into each won region to <b>capture</b> it. Liberating a city earns a bonus resistance report. Your ground units get <b>+1 movement by rail</b> now — use it to reinforce threatened cities. Then press <b>End turn</b>.', glow: '[data-act="endphase"]', done: g => g.current !== 'US' || g.turn > 1 },
  { title: 'You’re ready', text: 'That’s a full turn! The invaders get 8 more units per turn until turn 6, then must win with what they have. Keep your cities strong, keep firing missiles and pick your counterattacks. The game continues on Easy — good luck.', next: true },
];

const INV_STEPS: Step[] = [
  { title: 'Welcome, General', text: 'You lead the <b>Pacific Concord</b>, landing on the West Coast. Your allies — the Meridian Alliance (south) and the Atlantic Combine (east) — are run by the computer. Together you must hold <b>18 of the 30 cities</b> at the end of any U.S. turn.', next: true },
  { title: 'Your invasion zones', text: 'Your units land in the gold striped zones <b>W1–W6</b>. Each zone holds at most <b>5 units</b> and attacks the coastal regions it touches. Cities (white squares) are what count.', focus: () => ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'], next: true },
  { title: 'Land the first wave', text: 'Place your 20 units: pick a type on the right, then click a zone. Mix infantry, armor and aircraft — you’ll need <b>combined arms</b> against cities. Or press <b>Auto-place the rest</b>, then <b>Finish deployment</b>.', glow: '[data-act="autoplace"], [data-act="endphase"]', done: g => g.phase !== 'setup' || g.current !== 'W' },
  { title: 'Declare battles', text: 'Red outlines show U.S. regions you can attack. <b>Click several to declare battles</b>: coastal cities first, and empty regions your helicopters can grab. Use the <b>Advisor</b> for suggestions.', glow: '[data-act="advisor"]', done: g => g.current === 'W' && g.phase === 'declare' && g.battles.length >= 2, next: true },
  { title: 'Hard targets', text: 'Cities, mountains and attacks across rivers are <b>hard targets</b>: you only hit on a 6 unless you attack with <b>combined arms</b> — at least one foot, one mechanized and one air unit. Press <b>Next phase</b> when done declaring.', glow: '[data-act="endphase"]', done: g => g.phase === 'move1' },
  { title: 'Air power', text: 'Units in zones already touch the coast, so many need not move. Aircraft have special moves: <b>bombers</b> can fly directly into a declared, occupied region to strike from above; <b>helicopters</b> can land in an empty declared region (not a city) to seize it. Select a zone stack and try it, then press <b>Next phase</b>.', on: ['move'], next: true },
  { title: 'To combat', text: 'Press <b>Next phase</b>.', glow: '[data-act="endphase"]', done: g => g.phase === 'combat' },
  { title: 'Fight!', text: 'Click <b>Fight</b> for each battle. Check the odds bar, then attack. Defenders fire first; destroyed units are removed before they can shoot back. Rolls of 1 force units to disengage or retreat.', glow: '[data-act="openbattle"]', done: g => g.phase === 'combat' && !g.battles.some(b => b.status === 'pending') },
  { title: 'To Second Movement', text: 'Press <b>Next phase</b>.', glow: '[data-act="endphase"]', done: g => g.phase === 'move2' },
  { title: 'Capture', text: 'Regions you cleared (gold markers) are only <b>captured if a non-bomber unit moves in</b> now. Bombers must fly back to friendly ground. Keep a chain of your regions back to your zones — at the end of your turn, cut-off units are destroyed in the <b>supply check</b>. Press <b>End turn</b> when ready.', glow: '[data-act="endphase"]', done: g => g.current !== 'W' || g.turn > 1 },
  { title: 'You’re ready', text: 'Your allies now attack, then the U.S. strikes back with missiles, resistance fighters and counterattacks. You get 8 new units per turn until turn 6 — push hard early! The game continues on Easy.', next: true },
];

export class Tutorial {
  i = 0;
  el: HTMLElement;
  constructor(public app: App, public steps: Step[]) {
    this.el = app.$('#tut');
    this.el.classList.remove('hidden');
    this.el.addEventListener('click', this.onClick);
    this.render();
  }

  static start(app: App, track: 'US' | 'INV') {
    app.tutorial?.end();
    const g = newGame({ humanFactions: track === 'US' ? ['US'] : ['W'], difficulty: 'easy', maxTurns: 10, tutorial: track });
    app.speed = 'slow';
    (app.$('#speed') as HTMLSelectElement).value = 'slow';
    app.tutorial = new Tutorial(app, track === 'US' ? US_STEPS : INV_STEPS);
    app.startGame(g.settings, g);
  }

  get step() { return this.steps[this.i]; }
  blocksAI() { return !!this.step?.holdAI; }
  suppressCards() { return true; }
  focusIds(): string[] { return this.step?.focus?.(this.app.g!) ?? []; }

  onClick = (ev: Event) => {
    const a = (ev.target as HTMLElement).closest('[data-t]')?.getAttribute('data-t');
    if (a === 'next') this.advance();
    if (a === 'skip') this.end();
    if (a === 'menu') { this.end(); this.app.g = null; this.app.showMenu(); }
  };

  advance() {
    if (this.i >= this.steps.length - 1) return this.end();
    this.i++;
    this.render();
    this.check();
    this.app.render();
    if (!this.blocksAI()) this.app.pump();
  }

  event(name: string) {
    if (this.step?.on?.includes(name)) this.advance();
  }
  check() {
    const g = this.app.g;
    let guard = 5;
    while (g && this.step?.done?.(g) && guard-- > 0) {
      if (this.i >= this.steps.length - 1) break;
      this.i++;
    }
    this.render();
  }

  end() {
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
    this.el.removeEventListener('click', this.onClick);
    document.querySelectorAll('.tut-glow').forEach(e => e.classList.remove('tut-glow'));
    if (this.app.tutorial === this) this.app.tutorial = null;
    if (this.app.g?.settings.tutorial) { this.app.g.settings.tutorial = null; this.app.save(); }
    this.app.render();
    this.app.pump();
  }

  render() {
    const s = this.step; if (!s) return;
    const last = this.i === this.steps.length - 1;
    this.el.innerHTML = `<div class="tut-card-box">
      <div class="tut-progress"><span style="width:${((this.i + 1) / this.steps.length) * 100}%"></span></div>
      <div class="tut-step">Step ${this.i + 1} of ${this.steps.length}</div>
      <h3>${s.title}</h3><p>${s.text}</p>
      <div class="tut-actions">
        <button class="btn small" data-t="skip">${last ? 'Close' : 'Skip tutorial'}</button>
        ${last ? '<button class="btn small" data-t="menu">Main menu</button><button class="btn small primary" data-t="next">Keep playing</button>' : s.next ? '<button class="btn small primary" data-t="next">Next ›</button>' : '<span class="tut-wait">Do the highlighted action to continue</span>'}
      </div></div>`;
    this.position();
  }

  position() {
    document.querySelectorAll('.tut-glow').forEach(e => e.classList.remove('tut-glow'));
    const s = this.step;
    if (s?.glow) document.querySelectorAll(s.glow).forEach(e => e.classList.add('tut-glow'));
  }
}
