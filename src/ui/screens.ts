import { citiesHeld, invaderCities, invaderVP } from '../game/engine';
import { FACTIONS, INVADERS, INVADER_CITY_GOAL, UNITS, UNIT_ORDER } from '../game/rules';
import type { Difficulty, Faction, FactionStats, Settings } from '../game/types';
import type { App } from './app';
import { emblemSVG, miniSVG } from './minis';
import { clearRecords, loadRecords, type GameRecord } from './stats';
import { Tutorial } from './tutorial';

const overlay = (app: App, html: string) => {
  const o = app.$('#overlay');
  o.innerHTML = `<div class="screen">${html}</div>`;
  o.querySelectorAll<HTMLElement>('[data-go]').forEach(el => el.addEventListener('click', () => handlers[el.dataset.go!]?.(app, el)));
};

const handlers: Record<string, (app: App, el: HTMLElement) => void | Promise<void>> = {
  continue: app => app.continueGame(),
  new: app => newGame(app),
  tutorial: app => tutorialPick(app),
  rules: app => rules(app, true),
  stats: app => stats(app),
  menu: app => { app.g = null; app.tutorial?.end(); app.showMenu(); },
  back: app => { if (app.g && !app.$('#game').classList.contains('hidden')) app.$('#overlay').innerHTML = ''; else menu(app, app.hasSave()); },
  start: app => {
    const o = app.$('#overlay');
    const val = (n: string) => (o.querySelector(`input[name="${n}"]:checked`) as HTMLInputElement).value;
    const side = val('side');
    const ctl = val('ctl');
    const human: Faction[] = side === 'US' ? ['US'] : ctl === 'all' ? ['W', 'S', 'E'] : [ctl as Faction];
    const s: Settings = { humanFactions: human, difficulty: val('diff') as Difficulty, maxTurns: +val('turns') };
    app.tutorial?.end();
    app.startGame(s);
  },
  tutUS: app => Tutorial.start(app, 'US'),
  tutINV: app => Tutorial.start(app, 'INV'),
  clearstats: async app => { if (await app.ask('Erase all recorded games?', 'Erase')) { clearRecords(); stats(app); } },
  resume: app => { app.$('#overlay').innerHTML = ''; },
  restart: async app => { const s = app.g?.settings; if (s && (await app.ask('Restart this game from the beginning?', 'Restart'))) app.startGame({ ...s, tutorial: null }); },
};

export function menu(app: App, canContinue: boolean) {
  overlay(app, `<div class="menu">
    <div class="title-block">
      <div class="title-emblems">${(['W', 'S', 'E'] as Faction[]).map(f => emblemSVG(f, 30)).join('')}<span class="vs">vs</span>${emblemSVG('US', 38)}</div>
      <h1>LAST STAND<span>: AMERICA</span></h1>
      <p class="tagline">Three invading armies. Thirty cities. Ten turns to decide the fate of a nation.</p>
    </div>
    <div class="menu-buttons">
      ${canContinue ? '<button class="btn big primary" data-go="continue">Continue game</button>' : ''}
      <button class="btn big ${canContinue ? '' : 'primary'}" data-go="new">New game</button>
      <button class="btn big" data-go="tutorial">Tutorial</button>
      <button class="btn big" data-go="rules">Rules</button>
      <button class="btn big" data-go="stats">Statistics</button>
    </div>
    <div class="menu-units">${(['inf', 'tank', 'art', 'heli', 'bomb'] as const).map((t, i) => miniSVG((['US', 'W', 'S', 'E', 'US'] as Faction[])[i], t, 54)).join('')}</div>
    <p class="fine">A strategy game of continental invasion and defense. Single player against the computer.</p>
  </div>`);
}

function newGame(app: App) {
  overlay(app, `<div class="setup">
    <h2>New Game</h2>
    <div class="setup-grid">
      <fieldset><legend>Your side</legend>
        <label class="opt"><input type="radio" name="side" value="US" checked><span>${emblemSVG('US', 22)}<b>Defender</b><small>Command the United States. Hold out against three invasions.</small></span></label>
        <label class="opt"><input type="radio" name="side" value="INV"><span>${INVADERS.map(f => emblemSVG(f, 18)).join('')}<b>Invader</b><small>Lead the invasion. Capture ${INVADER_CITY_GOAL} cities.</small></span></label>
      </fieldset>
      <fieldset id="ctlset"><legend>As invader, control</legend>
        <label class="opt"><input type="radio" name="ctl" value="all" checked><span><b>All three armies</b><small>You command every invading force.</small></span></label>
        ${INVADERS.map(f => `<label class="opt"><input type="radio" name="ctl" value="${f}"><span>${emblemSVG(f, 18)}<b>${FACTIONS[f].name}</b><small>${FACTIONS[f].blurb} AI allies run the others.</small></span></label>`).join('')}
      </fieldset>
      <fieldset><legend>Difficulty</legend>
        <label class="opt"><input type="radio" name="diff" value="easy"><span><b>Easy</b><small>Cautious, sloppy AI. Good for learning.</small></span></label>
        <label class="opt"><input type="radio" name="diff" value="medium" checked><span><b>Medium</b><small>Solid AI that weighs the odds.</small></span></label>
        <label class="opt"><input type="radio" name="diff" value="hard"><span><b>Hard</b><small>Aggressive, coordinated AI with a small bonus each turn.</small></span></label>
      </fieldset>
      <fieldset><legend>Game length</legend>
        ${[8, 10, 12, 15].map(n => `<label class="opt inline"><input type="radio" name="turns" value="${n}" ${n === 10 ? 'checked' : ''}><span><b>${n} turns</b></span></label>`).join('')}
        <label class="opt inline"><input type="radio" name="turns" value="99"><span><b>Unlimited</b></span></label>
        <p class="hint">The defender wins by surviving the last turn, or by wiping out two invading armies. Invaders win by holding ${INVADER_CITY_GOAL} cities at the end of a U.S. turn.</p>
      </fieldset>
    </div>
    <div class="actions"><button class="btn" data-go="back">Back</button><button class="btn primary big" data-go="start">Start game ›</button></div>
  </div>`);
  const o = app.$('#overlay');
  const upd = () => { (o.querySelector('#ctlset') as HTMLElement).classList.toggle('disabled', (o.querySelector('input[name="side"]:checked') as HTMLInputElement).value === 'US'); };
  o.querySelectorAll('input[name="side"]').forEach(i => i.addEventListener('change', upd));
  upd();
}

function tutorialPick(app: App) {
  overlay(app, `<div class="setup tut-pick">
    <h2>Tutorial</h2>
    <p>Learn by playing a guided turn. Each lesson takes about five minutes and continues into a normal Easy game.</p>
    <div class="tut-cards">
      <button class="tut-card" data-go="tutUS">${emblemSVG('US', 44)}<b>Defender basics</b><span>Deployment, resistance reports, missile sites, counterattacks and rail movement.</span></button>
      <button class="tut-card" data-go="tutINV">${emblemSVG('W', 44)}<b>Invader basics</b><span>Landing waves, declaring battles, special air moves, combined arms, capture and supply.</span></button>
    </div>
    <div class="actions"><button class="btn" data-go="back">Back</button></div>
  </div>`);
}

export function pauseMenu(app: App) {
  overlay(app, `<div class="setup pause">
    <h2>Paused</h2>
    <div class="menu-buttons">
      <button class="btn big primary" data-go="resume">Resume</button>
      <button class="btn big" data-go="rules">Rules</button>
      <button class="btn big" data-go="restart">Restart game</button>
      <button class="btn big" data-go="menu">Main menu</button>
    </div>
    <p class="hint">Your game is saved automatically after every phase.</p>
  </div>`);
}

export function rules(app: App, fromMenu = false) {
  const unitRows = UNIT_ORDER.map(t => {
    const u = UNITS[t];
    return `<tr><td>${miniSVG('US', t, 30)}</td><td><b>${u.name}</b></td><td>${u.cls}</td><td>${u.atk === u.def ? `${u.atk}` : `${u.atk} / ${u.def}`}</td><td>${u.m1} / ${u.m2}</td><td>${u.targets.map(g => g.join(' or ')).join(' → ')}</td><td class="small">${u.blurb}</td></tr>`;
  }).join('');
  const html = `<div class="rules">
    <div class="rules-head"><h2>Rules Reference</h2><button class="btn" ${fromMenu ? 'data-go="back"' : 'data-go="resume"'}>Close</button></div>
    <div class="rules-body">
      <nav>${['Goal', 'Turn order', 'Units', 'Movement', 'Combat', 'Terrain', 'Defender tools', 'Supply & capture', 'Stacking'].map(s => `<a href="#r-${s.split(' ')[0].toLowerCase()}">${s}</a>`).join('')}</nav>
      <div class="rules-text">
      <section id="r-goal"><h3>Goal</h3>
        <p><b>Invaders</b> (Pacific Concord from the west, Meridian Alliance from the south, Atlantic Combine from the east) win if together they hold <b>${INVADER_CITY_GOAL} of the 30 cities</b> at the end of any U.S. turn.</p>
        <p>The <b>United States</b> wins by holding out until the last turn ends, or by wiping out two of the three invading armies (no units on the map and none left to land).</p>
        <p>Invader “victory points” are shown at the end: 10 per city held, 5 per missile site or air base destroyed.</p></section>
      <section id="r-turn"><h3>Turn order</h3>
        <p>Setup: the U.S. places 2 units in every city, then each invader lands a first wave of 20 units in its six invasion zones.</p>
        <p>Each turn: Pacific Concord → Meridian Alliance → Atlantic Combine → United States. Each faction plays these phases:</p>
        <ol><li><b>Reinforcements</b> — invaders land 8 more units on turns 2–6. The U.S. draws two resistance reports, builds a missile site, sometimes an air base, and redeploys lost units (one per 10 cities still held).</li>
        <li><b>Declare battles</b> — mark the enemy regions you will attack this turn.</li>
        <li><b>First movement</b> — move into combat position. Infantry cannot move in this phase.</li>
        <li><b>Missile strikes</b> (U.S. only) — each site fires once at any invader unit anywhere.</li>
        <li><b>Combat</b> — fight each declared battle.</li>
        <li><b>Second movement</b> — move into won regions to capture them, and regroup.</li>
        <li><b>Supply &amp; capture</b> — automatic.</li></ol></section>
      <section id="r-units"><h3>Units</h3>
        <table class="utable"><tr><th></th><th>Unit</th><th>Class</th><th>Die (atk/def)</th><th>Move (1st/2nd)</th><th>Must target</th><th></th></tr>${unitRows}</table>
        <p>Each invader and the U.S. start with 60 units: 24 infantry, 12 armor, 9 artillery, 9 helicopters, 6 bombers. The U.S. also has 24 resistance fighters that appear through resistance reports.</p></section>
      <section id="r-movement"><h3>Movement</h3>
        <p>Ground units move through friendly regions only. Armor moves 2, artillery 1, infantry 0 in First Movement and 1 in Second.</p>
        <p><b>Rivers</b> (blue borders): a ground unit that crosses a major river stops there.</p>
        <p><b>Rail lines</b>: U.S. ground units get +1 movement in Second Movement.</p>
        <p><b>Air units</b> fly over anything: helicopters 2, bombers 4 (+1 when starting at a U.S. air base). They must land in a friendly region, except:</p>
        <ul><li>A <b>helicopter</b> may land in an <i>empty</i> declared enemy region that is not a city. It seizes it but cannot attack or move again this turn, so it may be cut off.</li>
        <li><b>Bombers</b> may fly straight into a declared, occupied enemy region and attack from above (up to 5, ignoring the stack limit). They must fly home in Second Movement, and bombers alone can never capture a region.</li></ul></section>
      <section id="r-combat"><h3>Combat</h3>
        <p>Units attack from regions next to the target (or from above, for bombers). Each unit fights in one battle per turn. A battle lasts up to ${3} rounds; after each round the attacker may press on or withdraw.</p>
        <p><b>Defenders fire first.</b> In each round, defending air units fire, then mechanized units, then foot units. Casualties are removed at once, then the surviving attackers fire in the same order.</p>
        <p>Each unit rolls its own die. Defenders hit on 5 or more. Attackers hit on 5 or more, or need a 6 against a <b>hard target</b> unless they have <b>combined arms</b> (at least one foot, one mechanized and one air unit still fighting).</p>
        <p>A defending roll of 1 <b>disengages</b> an attacker (it stops fighting and cannot move this turn). An attacking roll of 1 forces a defender to <b>retreat</b> to a friendly neighbour, or be destroyed if it cannot.</p>
        <p>Who gets hit: infantry and resistance must hit foot units first, then mechanized, then air; armor and artillery hit foot or mechanized before air; aircraft choose any target. The battle window shows your odds before you commit.</p>
        <p>Resistance fighting completely alone roll a d8 instead of a d6.</p></section>
      <section id="r-terrain"><h3>Terrain</h3>
        <p><b>Cities</b> and <b>mountains</b> are hard targets. Attacking across a <b>major river</b> with ground units is also a hard target. Bring combined arms!</p></section>
      <section id="r-defender"><h3>Defender tools</h3>
        <p><b>Missile defense sites</b>: one per turn (up to 12), built in a friendly city. Each fires once per U.S. turn at any invader unit on the map and destroys it 60% of the time. One strike per region per turn. A site is destroyed for good if its city falls.</p>
        <p><b>Air bases</b>: built on turns 1, 3, 5 and 7 (up to 4). Each returns one destroyed helicopter or bomber per turn and gives aircraft starting there +1 range.</p>
        <p><b>Resistance reports</b>: two per turn, plus one bonus for each city liberated last turn. They raise resistance fighters, often behind enemy lines where they can cut supply, return destroyed units to factories, or strike enemy units directly.</p></section>
      <section id="r-supply"><h3>Supply &amp; capture</h3>
        <p>At the end of an invader turn, every invader unit must trace a path of its own regions back to one of its invasion zones. Cut-off units are destroyed.</p>
        <p>A won or undefended declared region is captured only if at least one non-bomber unit moves in during Second Movement. Invaders who take a city with a missile site or air base destroy it.</p>
        <p>The three invaders are allies of convenience: they never fight each other, but cannot enter each other’s regions either.</p></section>
      <section id="r-stacking"><h3>Stacking</h3>
        <p>Maximum units per region: <b>5</b> in open regions and invasion zones, <b>6</b> in cities, <b>4</b> in mountains (5 in a mountain city). Bombers striking from above don’t count.</p></section>
      </div></div></div>`;
  overlay(app, html);
}

export function stats(app: App) {
  const rec = loadRecords();
  const diffs: Difficulty[] = ['easy', 'medium', 'hard'];
  const cell = (side: 'US' | 'INV', d: Difficulty) => {
    const r = rec.filter(x => x.side === side && x.difficulty === d);
    const w = r.filter(x => x.won).length;
    return `<td>${r.length ? `<b>${w}</b>–${r.length - w}<small>${Math.round((w / r.length) * 100)}%</small>` : '—'}</td>`;
  };
  const agg = (k: keyof FactionStats) => rec.reduce((s, r) => s + (r.mine[k] as number), 0);
  const lost = (t: string) => rec.reduce((s, r) => s + r.mine.lost[t as 'inf'], 0);
  const killed = rec.reduce((s, r) => s + r.mine.kills, 0);
  const shots = agg('missileShots'), hits = agg('missileHits');
  overlay(app, `<div class="setup statsscreen">
    <h2>Statistics</h2>
    ${rec.length ? `
    <table class="wl"><tr><th></th>${diffs.map(d => `<th>${d}</th>`).join('')}</tr>
      <tr><th>${emblemSVG('US', 16)} Defender</th>${diffs.map(d => cell('US', d)).join('')}</tr>
      <tr><th>${INVADERS.map(f => emblemSVG(f, 14)).join('')} Invader</th>${diffs.map(d => cell('INV', d)).join('')}</tr></table>
    <div class="stat-tiles">
      <div class="tile"><b>${rec.length}</b><span>games played</span></div>
      <div class="tile"><b>${killed}</b><span>enemy units destroyed</span></div>
      <div class="tile"><b>${agg('battlesWon')}</b><span>battles won</span></div>
      <div class="tile"><b>${agg('citiesTaken')}</b><span>cities captured / liberated</span></div>
      <div class="tile"><b>${shots ? Math.round((hits / shots) * 100) + '%' : '—'}</b><span>missile accuracy (${hits}/${shots})</span></div>
      <div class="tile"><b>${agg('sitesDestroyed')}</b><span>defense sites destroyed</span></div>
    </div>
    <h3>Your losses by unit</h3>
    <div class="loss-row">${UNIT_ORDER.map(t => `<div>${miniSVG('US', t, 34)}<b>${lost(t)}</b><span>${UNITS[t].plural}</span></div>`).join('')}</div>
    <h3>Recent games</h3>
    <table class="recent"><tr><th>Date</th><th>Side</th><th>Difficulty</th><th>Result</th><th>Turns</th><th>U.S. cities</th><th>Battles won</th></tr>
      ${rec.slice(-12).reverse().map(r => `<tr><td>${new Date(r.date).toLocaleDateString()}</td><td>${r.side === 'US' ? 'Defender' : r.factions.length === 3 ? 'All invaders' : FACTIONS[r.factions[0]].name}</td><td>${r.difficulty}</td><td class="${r.won ? 'win' : 'loss'}">${r.won ? 'Victory' : 'Defeat'}</td><td>${r.turns}</td><td>${sparkline(r.cityHistory)}</td><td>${r.mine.battlesWon}</td></tr>`).join('')}
    </table>` : '<p class="hint">No finished games yet. Statistics appear here after your first game.</p>'}
    <div class="actions"><button class="btn" data-go="back">Back</button>${rec.length ? '<button class="btn" data-go="clearstats">Clear</button>' : ''}</div>
  </div>`);
}

function sparkline(h: number[], w = 90, ht = 22) {
  if (h.length < 2) return String(h[0] ?? '');
  const pts = h.map((v, i) => `${((i / (h.length - 1)) * w).toFixed(1)},${(ht - (v / 30) * ht).toFixed(1)}`).join(' ');
  const goal = ht - ((30 - INVADER_CITY_GOAL) / 30) * ht;
  return `<svg width="${w}" height="${ht}" class="spark"><line x1="0" x2="${w}" y1="${goal}" y2="${goal}" class="goal"/><polyline points="${pts}"/></svg>`;
}

function cityChart(h: number[]) {
  const w = 420, ht = 140, pad = 26;
  const n = Math.max(h.length - 1, 1);
  const x = (i: number) => pad + (i / n) * (w - pad - 10);
  const y = (v: number) => 10 + (1 - v / 30) * (ht - 30);
  const goal = 30 - INVADER_CITY_GOAL;
  return `<svg class="citychart" viewBox="0 0 ${w} ${ht}" width="${w}" height="${ht}">
    ${[0, 10, 20, 30].map(v => `<line x1="${pad}" x2="${w - 10}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${pad - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
    <line x1="${pad}" x2="${w - 10}" y1="${y(goal)}" y2="${y(goal)}" class="goal"/><text x="${w - 12}" y="${y(goal) - 4}" text-anchor="end" class="goal-t">invaders win below this line</text>
    <polyline points="${h.map((v, i) => `${x(i)},${y(v)}`).join(' ')}" class="line"/>
    ${h.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" class="dot"/>`).join('')}
    <text x="${w / 2}" y="${ht - 2}" text-anchor="middle">U.S.-held cities by turn</text></svg>`;
}

export function gameOver(app: App) {
  const g = app.g!;
  const humanUS = g.settings.humanFactions.includes('US');
  const won = (g.winner === 'US') === humanUS;
  const mine = g.settings.humanFactions;
  const row = (f: Faction) => {
    const s = g.stats[f];
    const lost = UNIT_ORDER.reduce((a, t) => a + s.lost[t], 0);
    return `<tr class="${mine.includes(f) ? 'me' : ''}"><td>${emblemSVG(f, 16)} ${FACTIONS[f].name}</td><td>${s.kills}</td><td>${lost}</td><td>${s.battlesWon}</td><td>${s.citiesTaken}</td><td>${f === 'US' ? `${s.missileHits}/${s.missileShots}` : invaderVP(g, f as 'W')}</td></tr>`;
  };
  app.modal(`<div class="dlg gameover ${won ? 'won' : 'lost'}">
    <div class="go-banner">${won ? 'VICTORY' : 'DEFEAT'}</div>
    <h2>${g.winner === 'US' ? 'The United States stands' : 'America has fallen'}</h2>
    <p>${g.winReason ?? ''}</p>
    <div class="go-grid">
      <div>${cityChart(g.cityHistory)}</div>
      <div><table class="go-table"><tr><th>Faction</th><th>Kills</th><th>Lost</th><th>Battles won</th><th>Cities taken</th><th>Missiles / VP</th></tr>${(['US', 'W', 'S', 'E'] as Faction[]).map(row).join('')}</table>
      <p class="hint">Final cities — U.S. ${citiesHeld(g, 'US')} · invaders ${invaderCities(g)} · after ${g.turn} turns.</p></div>
    </div>
    <div class="actions"><button class="btn" data-act="closemodal">View map</button><button class="btn" data-go2="stats">Statistics</button><button class="btn primary" data-go2="menu">Main menu</button></div>
  </div>`);
  app.$('#modal').querySelectorAll<HTMLElement>('[data-go2]').forEach(el => el.addEventListener('click', () => { app.closeModal(); handlers[el.dataset.go2!](app, el); if (el.dataset.go2 === 'stats') app.$('#game').classList.add('hidden'); }));
}

export type { GameRecord };
