import { store } from './store';
import { advise, autoOccupy, invaderPlaceAuto, runAITurn, usSetupAuto, type AIHooks } from '../game/ai';
import {
  battleAt, battleRound, build, canBuildAt, canDeclare, canFireAt, canMoveGroup, canPlaceAt, citiesHeld, clone, controller,
  declare, defendersAt, eligibleAttackers, endPhase, estimateOdds, finishSetupStep, fireMissile, invaderCities, invaderVP,
  isFriendly, isHardTarget, isHuman, missilesReady, moveGroup, moveOptions, newGame, place, placementDone, startBattle, total,
  undeclare, unitsAt, withdraw, type BattleSession, type FireEvent,
} from '../game/engine';
import { ALL_SPACES, REGION, crossesRiver, isCity, isMountain, isZone, shortName, spaceName, stackLimit } from '../game/map';
import { FACTIONS, INVADERS, INVADER_CITY_GOAL, MAX_ROUNDS, PHASE_INFO, SECTORS, UNITS, UNIT_ORDER } from '../game/rules';
import type { Faction, GameState, Invader, Settings, Unit, UnitType } from '../game/types';
import { MapView, type Highlights } from './mapview';
import { emblemSVG, miniSVG } from './minis';
import { recordGame } from './stats';
import { Tutorial } from './tutorial';
import * as screens from './screens';

export type Speed = 'slow' | 'normal' | 'fast' | 'instant';
const DELAY: Record<Speed, number> = { slow: 1400, normal: 800, fast: 260, instant: 0 };
const SAVE_KEY = 'lsa-save-v1';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export class App {
  g: GameState | null = null;
  map!: MapView;
  root: HTMLElement;
  sel: string | null = null;
  selUnits = new Set<number>();
  placeType: UnitType | null = null;
  buildMode: 'missile' | 'airbase' | null = null;
  undo: string[] = [];
  speed: Speed = (store.get('lsa-speed') as Speed) || 'normal';
  busy = false;
  logOpen = store.get('lsa-log') !== 'closed';
  aiFocus = new Set<string>();
  shownCards = '';
  battle: { s: BattleSession | null; target: string; picked: Set<number>; watch: boolean; skip: boolean } | null = null;
  tutorial: Tutorial | null = null;
  recorded = false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
      <div id="game" class="hidden">
        <header id="topbar">
          <div class="brand" data-act="menu" title="Main menu">LAST STAND<span>: AMERICA</span></div>
          <div id="turninfo"></div>
          <div id="phasebar"></div>
          <div id="meter"></div>
          <div class="tb-buttons">
            <button data-act="advisor" title="Suggest a move (A)">Advisor</button>
            <button data-act="rules" title="Rules reference (R)">Rules</button>
            <button data-act="log" title="Battle log (L)">Log</button>
            <label class="speed">AI speed <select id="speed"><option value="slow">Slow</option><option value="normal">Normal</option><option value="fast">Fast</option><option value="instant">Instant</option></select></label>
            <button data-act="menu">Menu</button>
          </div>
        </header>
        <main>
          <div id="mapwrap">
            <div id="banner"></div><div id="tooltip"></div>
            <div id="zoomctl"><button data-act="zoomreset" title="Reset view">Reset view</button><span>Scroll to zoom · drag to pan</span></div>
            <div id="legend"></div>
          </div>
          <aside id="side"></aside>
        </main>
        <section id="logpanel"></section>
      </div>
      <div id="overlay"></div>
      <div id="modal" class="hidden"></div>
      <div id="tut" class="hidden"></div>`;
    this.map = new MapView(root.querySelector('#mapwrap')!);
    this.map.onClick = id => this.clickSpace(id);
    this.map.onHover = (id, ev) => this.hover(id, ev);
    root.addEventListener('click', ev => {
      const el = (ev.target as Element).closest('[data-act]') as HTMLElement | null;
      if (el) this.act(el.dataset.act!, el);
    });
    const sp = root.querySelector('#speed') as HTMLSelectElement;
    sp.value = this.speed;
    sp.addEventListener('change', () => { this.speed = sp.value as Speed; store.set('lsa-speed', this.speed); });
    window.addEventListener('keydown', ev => this.key(ev));
    this.legend();
    this.showMenu();
  }

  $(sel: string) { return this.root.querySelector(sel) as HTMLElement; }

  // -------------------------------------------------------------------------
  // Screens

  showMenu() {
    this.$('#game').classList.add('hidden');
    screens.menu(this, !!store.get(SAVE_KEY));
  }
  hasSave() { return !!store.get(SAVE_KEY); }

  startGame(settings: Settings, prepared?: GameState) {
    this.g = prepared ?? newGame(settings);
    this.afterLoad();
  }
  continueGame() {
    const raw = store.get(SAVE_KEY);
    if (!raw) return;
    try { this.g = JSON.parse(raw); } catch { store.del(SAVE_KEY); return this.showMenu(); }
    this.afterLoad();
  }
  private afterLoad() {
    this.$('#overlay').innerHTML = '';
    this.$('#game').classList.remove('hidden');
    this.sel = null; this.selUnits.clear(); this.undo = []; this.recorded = this.g!.phase === 'over'; this.shownCards = '';
    this.map.resetView();
    this.render();
    this.pump();
  }
  save() {
    if (!this.g || this.g.settings.tutorial) return;
    if (this.g.phase === 'over') store.del(SAVE_KEY);
    else store.set(SAVE_KEY, JSON.stringify(this.g));
  }

  // -------------------------------------------------------------------------
  // Turn pump

  async pump() {
    if (this.busy || !this.g) return;
    this.busy = true;
    try {
      const g = this.g;
      while (g.phase !== 'over' && !isHuman(g, g.current) && this.g === g) {
        if (this.tutorial?.blocksAI()) break;
        this.render();
        await runAITurn(g, this.hooks());
        this.$('#banner').classList.remove('show');
        this.map.clearArrows(); this.aiFocus.clear();
        this.save();
      }
    } finally { this.busy = false; }
    if (!this.g) return;
    this.resetSelection();
    this.render();
    this.save();
    this.tutorial?.check();
    if (this.g.phase === 'over') this.gameOver();
    else this.maybeShowCards();
  }

  hooks(): AIHooks {
    return {
      step: async (msg, opts) => {
        const g = this.g!;
        this.banner(`${emblemSVG(g.current, 16)} <b>${FACTIONS[g.current].name}</b> · ${esc(msg)}`);
        this.aiFocus = new Set(opts?.focus ?? []);
        if (opts?.arrows) this.map.arrows(opts.arrows, FACTIONS[g.current].light);
        this.render();
        await sleep(DELAY[this.speed] + (opts?.arrows?.length ? DELAY[this.speed] * 0.4 : 0));
        this.map.clearArrows(); this.aiFocus.clear();
      },
      battle: async (s, phase) => {
        if (this.speed === 'instant') return;
        if (this.speed === 'fast') { if (phase === 'end') { this.render(); this.map.flash(s.target, s.result === 'won' ? '#ffe58a' : '#9fd'); } return; }
        if (phase === 'start') {
          this.banner(`${emblemSVG(this.g!.current, 16)} <b>${FACTIONS[this.g!.current].name}</b> · Battle for ${esc(shortName(s.target))}`);
          this.battle = { s, target: s.target, picked: new Set(), watch: true, skip: false };
          this.renderBattle();
          await sleep(DELAY[this.speed] * 0.8);
        } else if (phase === 'round') {
          if (this.battle && !this.battle.skip) await this.animateRound(s.rounds[s.rounds.length - 1].events);
          this.render();
        } else {
          if (this.battle && !this.battle.skip) { this.renderBattle(); await sleep(DELAY[this.speed] * 1.2); }
          this.closeModal(); this.battle = null;
        }
      },
      missile: async (target, hit) => {
        this.render();
        this.map.flash(target, hit ? '#ff6a4a' : '#7fe0ff', hit ? 'HIT' : 'MISS');
        await sleep(DELAY[this.speed] * 0.7);
      },
    };
  }

  banner(html: string) { const b = this.$('#banner'); b.innerHTML = html; b.classList.add('show'); }

  // -------------------------------------------------------------------------
  // Rendering

  render() {
    const g = this.g; if (!g) return;
    this.map.update(g, this.highlights());
    this.topbar();
    this.side();
    this.logPanel();
    this.tutorial?.position();
  }

  highlights(): Highlights {
    const g = this.g!;
    const h: Highlights = { sel: this.sel, focus: new Set([...this.aiFocus, ...(this.tutorial?.focusIds() ?? [])]) };
    if (!isHuman(g, g.current) || this.busy) return h;
    const ph = g.phase;
    if ((ph === 'setup' || ph === 'reinforce')) {
      if (this.buildMode) h.place = new Set(ALL_SPACES.filter(id => canBuildAt(g, this.buildMode!, id)));
      else if (g.placement && !placementDone(g)) h.place = new Set(ALL_SPACES.filter(id => canPlaceAt(g, id)));
    }
    if (ph === 'declare') h.target = new Set(ALL_SPACES.filter(id => canDeclare(g, id)));
    if (ph === 'move1' || ph === 'move2') h.move = this.moveTargets();
    if (ph === 'missiles' && missilesReady(g).length) h.target = new Set(ALL_SPACES.filter(id => canFireAt(g, id)));
    if (ph === 'combat') h.target = new Set(g.battles.filter(b => b.status === 'pending').map(b => b.target));
    return h;
  }

  moveTargets() {
    const g = this.g!;
    const ids = [...this.selUnits];
    const out = new Set<string>();
    if (!ids.length) return out;
    const units = g.units.filter(u => ids.includes(u.id));
    if (!units.length) return out;
    const lists = units.map(u => new Set<string>(moveOptions(g, u).keys()));
    const common = lists.reduce((a, b) => new Set([...a].filter(x => b.has(x))));
    for (const id of common) if (canMoveGroup(g, ids, id)) out.add(id);
    return out;
  }

  topbar() {
    const g = this.g!;
    const f = g.current;
    const human = isHuman(g, f);
    this.$('#turninfo').innerHTML = `<div class="turn">TURN <b>${g.turn}</b>${g.settings.maxTurns < 99 ? `<small>/${g.settings.maxTurns}</small>` : ''}</div>
      <div class="who" style="--fc:${FACTIONS[f].color}">${emblemSVG(f, 18)} ${FACTIONS[f].name} <span class="tag ${human ? 'you' : 'ai'}">${g.phase === 'over' ? 'GAME OVER' : human ? 'YOU' : 'AI'}</span></div>`;
    const seq = g.phase === 'setup' ? ['setup'] : f === 'US' ? ['reinforce', 'declare', 'move1', 'missiles', 'combat', 'move2'] : ['reinforce', 'declare', 'move1', 'combat', 'move2'];
    const idx = seq.indexOf(g.phase);
    const SHORT: Record<string, string> = { setup: 'Deployment', reinforce: 'Reinforce', declare: 'Declare', move1: 'Move 1', missiles: 'Missiles', combat: 'Combat', move2: 'Move 2' };
    this.$('#phasebar').innerHTML = seq.map((p, i) => `<span class="ph ${i === idx ? 'cur' : i < idx ? 'done' : ''}" title="${PHASE_INFO[p].title}">${SHORT[p]}</span>`).join('<i>›</i>');
    const inv = invaderCities(g);
    const pct = Math.min(100, (inv / INVADER_CITY_GOAL) * 100);
    this.$('#meter').innerHTML = `<div class="meter-label">Invaders hold <b>${inv}</b> / ${INVADER_CITY_GOAL} cities</div>
      <div class="meter-bar"><span style="width:${pct}%"></span>${INVADERS.map(x => `<em style="color:${FACTIONS[x].color}">${citiesHeld(g, x)}</em>`).join('')}</div>`;
  }

  legend() {
    this.$('#legend').innerHTML = `<div class="lg-row"><span class="sw city"></span>City (objective)</div>
      <div class="lg-row"><span class="sw mtn"></span>Mountains</div>
      <div class="lg-row"><span class="sw river"></span>Major river</div>
      <div class="lg-row">${(['US', 'W', 'S', 'E'] as Faction[]).map(f => emblemSVG(f, 14)).join('')} Factions</div>`;
  }

  side() {
    const g = this.g!;
    const f = g.current;
    const human = isHuman(g, f) && !this.busy;
    const info = g.phase === 'over' ? null : PHASE_INFO[g.phase];
    let html = `<div class="side-head" style="--fc:${FACTIONS[f].color}">
      <div class="sh-title">${info ? info.title : 'Game over'}</div>
      <div class="sh-sub">${human ? esc(info ? (f === 'US' ? info.us : info.inv) : '') : g.phase === 'over' ? '' : `${FACTIONS[f].name} is acting…`}</div></div>`;
    if (g.phase === 'over') {
      html += `<div class="card"><h3>${g.winner === 'US' ? 'U.S. Victory' : 'Invader Victory'}</h3><p>${esc(g.winReason ?? '')}</p><button class="btn primary" data-act="gameover">Results</button></div>`;
    } else if (!human) {
      html += `<div class="card thinking"><div class="spinner"></div><p>Watch the map — arrows show movements and battles appear as they are fought.</p><p class="hint">Change AI speed in the top bar.</p></div>`;
    } else {
      html += this.phasePanel();
    }
    html += this.selectionPanel();
    this.$('#side').innerHTML = html;
  }

  phasePanel(): string {
    const g = this.g!;
    const f = g.current;
    let h = '';
    switch (g.phase) {
      case 'setup':
      case 'reinforce': {
        if (g.phase === 'reinforce' && f === 'US' && g.cardDraws.length) {
          h += `<div class="card"><h4>Resistance reports</h4>${g.cardDraws.map(c => `<div class="report"><b>${esc(c.title)}</b><span>${esc(c.result)}</span></div>`).join('')}</div>`;
        }
        if (g.build.missile || g.build.airbase) {
          h += `<div class="card"><h4>Construction</h4>`;
          if (g.build.missile) h += `<button class="btn ${this.buildMode === 'missile' ? 'on' : ''}" data-act="buildmode" data-kind="missile">Place missile site <small>(${g.missilesLeft} left)</small></button>`;
          if (g.build.airbase) h += `<button class="btn ${this.buildMode === 'airbase' ? 'on' : ''}" data-act="buildmode" data-kind="airbase">Place air base <small>(${g.airbasesLeft} left)</small></button>`;
          h += `<p class="hint">Click a highlighted friendly city.</p></div>`;
        }
        const p = g.placement;
        if (p && !placementDone(g)) {
          const where = p.where === 'zone' ? 'your invasion zones (max 5 each)' : p.where === 'setupCity' ? 'cities (2 per city)' : 'friendly cities';
          h += `<div class="card"><h4>${p.source === 'destroyed' ? 'Redeploy lost units' : 'Place units'} <span class="pill">${p.left} left</span></h4>
            <div class="chips">${UNIT_ORDER.filter(t => (p.pool[t] || 0) > 0).map(t => `<button class="tchip ${this.placeType === t ? 'on' : ''}" data-act="placetype" data-t="${t}" title="${UNITS[t].blurb}">${miniSVG(f, t, 30, p.pool[t])}<span>${UNITS[t].name}</span></button>`).join('')}</div>
            <p class="hint">Pick a unit type, then click ${where}.</p>
            <button class="btn" data-act="autoplace">Auto-place the rest</button></div>`;
        } else if (p && g.phase === 'reinforce' && f !== 'US') h += `<div class="card"><p>Wave placed.</p></div>`;
        break;
      }
      case 'declare': {
        const list = g.battles;
        h += `<div class="card"><h4>Declared battles <span class="pill">${list.length}</span></h4>
          ${list.length ? list.map(b => `<div class="row"><span>${esc(shortName(b.target))}${defendersAt(g, b.target).length ? ` <small>${defendersAt(g, b.target).length} defenders</small>` : ' <small>undefended</small>'}</span><button class="x" data-act="undeclare" data-id="${b.target}">✕</button></div>`).join('') : '<p class="hint">Click highlighted enemy regions to declare battles. Undefended regions can be taken by moving in during Second Movement.</p>'}
          </div>`;
        break;
      }
      case 'move1':
      case 'move2': {
        h += `<div class="card"><h4>Orders</h4><p class="hint">${g.phase === 'move1'
          ? 'Click one of your stacks, choose units, then click a green destination. Only friendly regions — except special air moves into declared regions.'
          : 'Move into won regions (gold markers) to capture them. Bombers that struck from above must fly home.'}</p>
          <button class="btn" data-act="undo" ${this.undo.length ? '' : 'disabled'}>Undo move</button></div>`;
        if (g.phase === 'move2') {
          const open = g.battles.filter(b => b.attacker === f && (b.status === 'won' || b.status === 'vacant') && !b.bombersOnly);
          if (open.length) h += `<div class="card"><h4>Regions to occupy</h4>${open.map(b => `<div class="row"><span>${esc(shortName(b.target))}</span><small>${unitsAt(g, b.target, f).filter(u => u.t !== 'bomb').length ? '✔ occupied' : 'needs a unit'}</small></div>`).join('')}
            <button class="btn" data-act="autooccupy">Auto-occupy won regions</button></div>`;
        }
        break;
      }
      case 'missiles': {
        const ready = missilesReady(g);
        h += `<div class="card"><h4>Missile sites ready <span class="pill">${ready.length}</span></h4><p class="hint">Click a region with invader units, then pick a target. Each strike hits 60% of the time; one strike per region per turn.</p></div>`;
        break;
      }
      case 'combat': {
        h += `<div class="card"><h4>Battles</h4>${g.battles.map(b => {
          const label = { pending: 'Fight', won: 'Won', vacant: 'Undefended', held: 'Repulsed', withdrew: 'Withdrew', cancelled: 'Cancelled' }[b.status];
          const ready = b.status === 'pending' ? eligibleAttackers(g, b.target).length : 0;
          return `<div class="row"><span>${esc(shortName(b.target))}</span>${b.status === 'pending' ? (ready ? `<button class="btn small primary" data-act="openbattle" data-id="${b.target}">Fight</button>` : `<small title="Move units next to this region during First Movement">no units in position</small>`) : `<small class="st-${b.status}">${label}</small>`}</div>`;
        }).join('') || '<p class="hint">No battles declared.</p>'}</div>`;
        break;
      }
    }
    h += `<button class="btn primary end" data-act="endphase">${this.endLabel()}</button>`;
    return h;
  }

  endLabel() {
    const g = this.g!;
    if (g.phase === 'setup') return 'Finish deployment ›';
    if (g.phase === 'move2') return 'End turn ›';
    if (g.phase === 'combat' && g.battles.some(b => b.status === 'pending')) return 'Auto-fight remaining & continue ›';
    return 'Next phase ›';
  }

  selectionPanel(): string {
    const g = this.g!;
    const id = this.sel;
    if (!id) return '';
    const units = unitsAt(g, id);
    const human = isHuman(g, g.current) && !this.busy;
    const mine = units.filter(u => u.f === g.current);
    let h = `<div class="card sel"><h4>${esc(spaceName(id))}</h4>${this.spaceTags(id)}`;
    if (!units.length) h += '<p class="hint">No units here.</p>';
    const byF = new Map<Faction, Unit[]>();
    for (const u of units) { if (!byF.has(u.f)) byF.set(u.f, []); byF.get(u.f)!.push(u); }
    for (const [f, us] of byF) {
      const canAct = human && f === g.current && (g.phase === 'move1' || g.phase === 'move2');
      const canFire = human && g.phase === 'missiles' && f !== 'US' && canFireAt(g, id);
      h += `<div class="ugroup"><div class="ug-head">${emblemSVG(f, 14)} ${FACTIONS[f].short} <small>${us.length}/${stackLimit(id)}</small></div><div class="chips">`;
      for (const u of us.sort((a, b) => UNIT_ORDER.indexOf(a.t) - UNIT_ORDER.indexOf(b.t))) {
        const movable = canAct && moveOptions(g, u).size > 0;
        const flags = [u.moved ? 'moved' : '', u.disengaged ? 'disengaged' : '', u.special ? 'special' : ''].filter(Boolean).join(' ');
        const act = canFire ? 'fire' : movable ? 'toggleunit' : '';
        h += `<button class="uchip ${this.selUnits.has(u.id) ? 'on' : ''} ${movable || canFire ? '' : 'static'} ${flags}" ${act ? `data-act="${act}"` : ''} data-uid="${u.id}" title="${esc(UNITS[u.t].blurb)}">${miniSVG(f, u.t, 28)}<span>${UNITS[u.t].name}${u.disengaged ? ' ⨯' : ''}</span></button>`;
      }
      h += '</div>';
      if (canAct && mine.some(u => moveOptions(g, u).size)) h += `<div class="mini-actions"><button class="btn small" data-act="selall">All</button><button class="btn small" data-act="selnone">None</button><span class="hint">${this.selUnits.size} selected</span></div>`;
      if (canFire) h += '<p class="hint">Click a unit to strike it.</p>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  }

  spaceTags(id: string) {
    const g = this.g!;
    const tags: string[] = [];
    if (isZone(id)) tags.push(`Invasion zone · ${FACTIONS[controller(g, id)].name}`);
    else {
      const r = REGION[id];
      tags.push(`Held by ${FACTIONS[g.owner[id]].short}`);
      if (r.city) tags.push('City');
      if (isMountain(id)) tags.push('Mountains');
      tags.push(`${SECTORS[r.sector]} sector`);
      if (g.missiles.includes(id)) tags.push('Missile site');
      if (g.airbases.includes(id)) tags.push('Air base');
    }
    tags.push(`Stack limit ${stackLimit(id)}`);
    return `<div class="tags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>`;
  }

  logPanel() {
    const g = this.g!;
    const lp = this.$('#logpanel');
    lp.classList.toggle('closed', !this.logOpen);
    if (!this.logOpen) { lp.innerHTML = ''; return; }
    const items = g.log.slice(-60).reverse();
    lp.innerHTML = `<div class="log-head">BATTLE LOG <button data-act="log">Hide</button></div><div class="log-items">${items.map(e => `<div class="le ${e.kind ?? ''}"><span class="lt">T${e.turn}</span>${emblemSVG(e.f, 12)}<span>${esc(e.text)}</span></div>`).join('')}</div>`;
  }

  hover(id: string | null, ev: MouseEvent) {
    const tip = this.$('#tooltip');
    const g = this.g;
    if (!id || !g) { tip.classList.remove('show'); return; }
    const units = unitsAt(g, id);
    const counts = new Map<string, number>();
    for (const u of units) counts.set(u.f + ':' + u.t, (counts.get(u.f + ':' + u.t) || 0) + 1);
    const b = battleAt(g, id);
    tip.innerHTML = `<b>${esc(spaceName(id))}</b>${this.spaceTags(id)}
      ${units.length ? `<div class="tt-units">${[...counts].map(([k, n]) => { const [f, t] = k.split(':'); return `<span style="color:${FACTIONS[f as Faction].light}">${n}× ${UNITS[t as UnitType].name}</span>`; }).join('')}</div>` : '<div class="hint">Empty</div>'}
      ${b ? `<div class="tt-battle">Battle: ${b.status}</div>` : ''}`;
    const wrap = this.$('#mapwrap').getBoundingClientRect();
    let x = ev.clientX - wrap.left + 16, y = ev.clientY - wrap.top + 16;
    if (x > wrap.width - 260) x -= 280;
    if (y > wrap.height - 160) y -= 170;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    tip.classList.add('show');
  }

  // -------------------------------------------------------------------------
  // Input

  pushUndo() { this.undo.push(JSON.stringify(this.g)); if (this.undo.length > 40) this.undo.shift(); }
  resetSelection() { this.sel = null; this.selUnits.clear(); this.buildMode = null; this.placeType = null; }

  clickSpace(id: string) {
    const g = this.g; if (!g || this.busy) return;
    const human = isHuman(g, g.current);
    if (!human || g.phase === 'over') { this.sel = id; this.selUnits.clear(); return this.render(); }
    const ph = g.phase;
    if (ph === 'setup' || ph === 'reinforce') {
      if (this.buildMode) {
        if (build(g, this.buildMode, id)) { this.map.flash(id, '#7fe0ff'); this.buildMode = g.build.missile ? 'missile' : g.build.airbase ? 'airbase' : null; this.tutorial?.event('build'); }
      } else if (g.placement && canPlaceAt(g, id)) {
        const p = g.placement;
        let t = this.placeType && p.pool[this.placeType] > 0 ? this.placeType : UNIT_ORDER.find(x => p.pool[x] > 0) ?? null;
        if (t && place(g, t, id)) { this.tutorial?.event('place'); if (p.pool[t] <= 0) this.placeType = null; }
      }
      this.sel = id;
    } else if (ph === 'declare') {
      if (battleAt(g, id)) { this.pushUndo(); undeclare(g, id); }
      else if (canDeclare(g, id)) { this.pushUndo(); declare(g, id); this.tutorial?.event('declare'); }
      this.sel = id;
    } else if (ph === 'move1' || ph === 'move2') {
      const targets = this.moveTargets();
      if (this.selUnits.size && targets.has(id)) {
        this.pushUndo();
        const from = this.sel!;
        if (moveGroup(g, [...this.selUnits], id)) { this.map.arrows([[from, id]], FACTIONS[g.current].light); setTimeout(() => this.map.clearArrows(), 700); this.tutorial?.event('move'); }
        this.sel = id; this.selUnits.clear();
        this.autoSelect(id);
      } else {
        this.sel = id; this.selUnits.clear();
        this.autoSelect(id);
      }
    } else if (ph === 'missiles') {
      this.sel = id;
    } else if (ph === 'combat') {
      const b = battleAt(g, id);
      if (b && b.status === 'pending') return this.openBattle(id);
      this.sel = id;
    }
    this.render();
    this.tutorial?.check();
  }

  autoSelect(id: string) {
    const g = this.g!;
    for (const u of unitsAt(g, id, g.current)) if (moveOptions(g, u).size) this.selUnits.add(u.id);
  }

  act(a: string, el: HTMLElement) {
    const g = this.g;
    switch (a) {
      case 'menu': return screens.pauseMenu(this);
      case 'rules': return screens.rules(this);
      case 'advisor': return this.showAdvisor();
      case 'log': this.logOpen = !this.logOpen; store.set('lsa-log', this.logOpen ? 'open' : 'closed'); return this.render();
      case 'zoomreset': return this.map.resetView();
      case 'closemodal': return this.closeModal();
      case 'gameover': return this.gameOver();
    }
    if (!g || this.busy) return;
    switch (a) {
      case 'placetype': this.placeType = el.dataset.t as UnitType; this.buildMode = null; break;
      case 'buildmode': this.buildMode = this.buildMode === el.dataset.kind ? null : (el.dataset.kind as 'missile'); break;
      case 'autoplace':
        if (g.placement?.where === 'setupCity') usSetupAuto(g);
        else if (g.placement?.where === 'zone') invaderPlaceAuto(g);
        else { const { autoPlace } = engineAuto; autoPlace(g); }
        this.tutorial?.event('place');
        break;
      case 'undeclare': this.pushUndo(); undeclare(g, el.dataset.id!); break;
      case 'autooccupy': this.pushUndo(); autoOccupy(g); this.tutorial?.event('move'); break;
      case 'toggleunit': { const id = +el.dataset.uid!; this.selUnits.has(id) ? this.selUnits.delete(id) : this.selUnits.add(id); break; }
      case 'selall': this.selUnits.clear(); if (this.sel) this.autoSelect(this.sel); break;
      case 'selnone': this.selUnits.clear(); break;
      case 'undo': {
        const s = this.undo.pop();
        if (s) { this.g = JSON.parse(s); this.selUnits.clear(); }
        break;
      }
      case 'fire': {
        const uid = +el.dataset.uid!;
        const r = fireMissile(g, this.sel!, uid);
        if (r) { this.map.flash(this.sel!, r.hit ? '#ff6a4a' : '#7fe0ff', r.hit ? 'HIT' : 'MISS'); this.tutorial?.event('missile'); }
        if (!missilesReady(g).length) this.sel = null;
        if (g.phase === 'over') { this.render(); return this.gameOver(); }
        break;
      }
      case 'openbattle': return this.openBattle(el.dataset.id!);
      case 'endphase': return void this.endPhaseClicked();
      case 'b-toggle': { const id = +el.dataset.uid!; const p = this.battle!.picked; p.has(id) ? p.delete(id) : p.add(id); return this.renderBattle(); }
      case 'b-all': { this.battle!.picked = new Set(eligibleAttackers(g, this.battle!.target).map(u => u.id)); return this.renderBattle(); }
      case 'b-fight': return void this.fightRound();
      case 'b-withdraw': { const s = this.battle!.s!; withdraw(g, s); this.renderBattle(); this.render(); return; }
      case 'b-close': this.closeModal(); this.battle = null; this.tutorial?.event('battle'); if (g.phase === 'over') return this.gameOver(); break;
      case 'b-skip': if (this.battle) this.battle.skip = true; this.closeModal(); return;
    }
    this.render();
    this.tutorial?.check();
  }

  key(ev: KeyboardEvent) {
    if ((ev.target as HTMLElement)?.tagName === 'INPUT' || (ev.target as HTMLElement)?.tagName === 'SELECT') return;
    if (!this.g || this.$('#game').classList.contains('hidden')) return;
    if (ev.key === 'Escape') { if (!this.$('#modal').classList.contains('hidden') && !this.battle) this.closeModal(); else { this.resetSelection(); this.render(); } }
    if (ev.key === 'r' || ev.key === 'R') screens.rules(this);
    if (ev.key === 'a' || ev.key === 'A') this.showAdvisor();
    if (ev.key === 'l' || ev.key === 'L') { this.logOpen = !this.logOpen; this.render(); }
    if ((ev.key === 'z' || ev.key === 'Z') && (ev.ctrlKey || ev.metaKey)) this.act('undo', document.body);
  }

  /** In-page replacement for window.confirm (blocked in sandboxed frames). */
  ask(text: string, ok = 'Continue', cancel = 'Go back'): Promise<boolean> {
    return new Promise(resolve => {
      const m = this.$('#modal');
      m.innerHTML = `<div class="modal-back"></div><div class="dlg confirm"><p>${esc(text)}</p><div class="actions"><button class="btn" data-ask="0">${esc(cancel)}</button><button class="btn primary" data-ask="1">${esc(ok)}</button></div></div>`;
      m.classList.remove('hidden');
      m.querySelectorAll<HTMLElement>('[data-ask]').forEach(b => b.addEventListener('click', ev => { ev.stopPropagation(); this.closeModal(); resolve(b.dataset.ask === '1'); }));
    });
  }

  async endPhaseClicked() {
    const g = this.g!;
    if (g.phase === 'reinforce' && (g.build.missile || g.build.airbase || (g.placement && !placementDone(g)))) {
      if (!(await this.ask('You still have construction or units to place. Skip them?', 'Skip them'))) return;
    }
    if (g.phase === 'move2') {
      const empty = g.battles.filter(b => b.attacker === g.current && (b.status === 'won' || b.status === 'vacant') && !b.bombersOnly && !unitsAt(g, b.target, g.current).some(u => u.t !== 'bomb'));
      if (empty.length && !(await this.ask(`${empty.map(b => shortName(b.target)).join(', ')} will not be captured — no unit moved in. End turn anyway?`, 'End turn'))) return;
    }
    if (g.phase === 'combat') {
      for (const b of g.battles.filter(b => b.status === 'pending')) {
        const ids = eligibleAttackers(g, b.target).map(u => u.id);
        if (!ids.length) continue;
        const s = startBattle(g, b.target, ids);
        while (s && !s.done) battleRound(g, s);
      }
    }
    if (g.phase === 'setup') {
      if (!placementDone(g)) { if (g.placement?.where === 'setupCity') usSetupAuto(g); else invaderPlaceAuto(g); }
      finishSetupStep(g);
    } else endPhase(g);
    this.undo = [];
    this.resetSelection();
    this.save();
    this.tutorial?.event('phase');
    this.render();
    if (g.phase === 'over') return this.gameOver();
    this.pump();
  }

  maybeShowCards() {
    const g = this.g!;
    if (g.current !== 'US' || g.phase !== 'reinforce' || !isHuman(g, 'US') || !g.cardDraws.length) return;
    const key = `${g.turn}`;
    if (this.shownCards === key) return;
    this.shownCards = key;
    if (this.tutorial?.suppressCards()) return;
    this.modal(`<div class="dlg cards"><h2>Resistance Reports — Turn ${g.turn}</h2>
      <div class="tv-grid">${g.cardDraws.map(c => `<div class="tv"><div class="tv-screen"><div class="tv-tag">BREAKING</div><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></div><div class="tv-result">${esc(c.result)}</div></div>`).join('')}</div>
      <div class="actions"><button class="btn primary" data-act="closemodal">Continue</button></div></div>`);
  }

  showAdvisor() {
    const g = this.g; if (!g || g.phase === 'over') return;
    const tips = isHuman(g, g.current) ? advise(g) : ['The AI is taking its turn — watch and learn.'];
    this.modal(`<div class="dlg advisor"><h2>Advisor</h2><div class="adv-face">${emblemSVG(g.current, 40)}</div><ul>${tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      <div class="actions"><button class="btn primary" data-act="closemodal">Got it</button></div></div>`);
  }

  // -------------------------------------------------------------------------
  // Modals & battles

  modal(html: string) { const m = this.$('#modal'); m.innerHTML = `<div class="modal-back"></div>${html}`; m.classList.remove('hidden'); }
  closeModal() { this.$('#modal').classList.add('hidden'); this.$('#modal').innerHTML = ''; }

  openBattle(target: string) {
    const g = this.g!;
    const elig = eligibleAttackers(g, target);
    this.battle = { s: null, target, picked: new Set(elig.map(u => u.id)), watch: false, skip: false };
    this.renderBattle();
  }

  renderBattle() {
    const g = this.g!;
    const B = this.battle; if (!B) return;
    const s = B.s;
    const target = B.target;
    const attF = g.current;
    const defF = controller(g, target);
    const attackers: { id: number; t: UnitType; from: string; out?: string | null }[] = s
      ? s.attackers.map(a => ({ id: a.id, t: a.t, from: a.from ?? target, out: a.out }))
      : eligibleAttackers(g, target).map(u => ({ id: u.id, t: u.t, from: u.loc }));
    const defenders = s ? s.defenders.map(d => ({ id: d.id, t: d.t, out: d.out })) : defendersAt(g, target).map(u => ({ id: u.id, t: u.t, out: null as string | null }));
    const chosen = s ? attackers.filter(a => !a.out) : attackers.filter(a => B.picked.has(a.id));
    const odds = estimateOdds(target, chosen.map(a => ({ t: a.t, from: a.from })), defenders.filter(d => !d.out).map(d => d.t), s ? MAX_ROUNDS - s.rounds.length : MAX_ROUNDS, 400);
    const hard = isHardTarget(target, chosen.map(a => ({ t: a.t, from: a.from })));
    const reasons = [isCity(target) ? 'city' : '', isMountain(target) ? 'mountains' : '', chosen.some(a => UNITS[a.t].cls !== 'air' && a.from !== target && crossesRiver(a.from, target)) ? 'river crossing' : ''].filter(Boolean);
    const combined = new Set(chosen.map(a => UNITS[a.t].cls)).size === 3;
    const chip = (f: Faction, u: { id: number; t: UnitType; out?: string | null }, toggle: boolean) => {
      const on = s || !toggle ? !u.out : B.picked.has(u.id);
      const st = u.out === 'dead' ? 'dead' : u.out === 'diseng' ? 'diseng' : u.out === 'retreat' ? 'retreat' : '';
      return `<button class="uchip bchip ${on ? 'on' : ''} ${st}" data-uid="${u.id}" ${toggle && !s ? 'data-act="b-toggle"' : ''}>${miniSVG(f, u.t, 30)}<span>${UNITS[u.t].name}</span>${st ? `<em>${st === 'dead' ? 'DESTROYED' : st === 'diseng' ? 'DISENGAGED' : 'RETREATED'}</em>` : ''}</button>`;
    };
    const groups = new Map<string, typeof attackers>();
    for (const a of attackers) { if (!groups.has(a.from)) groups.set(a.from, []); groups.get(a.from)!.push(a); }
    const humanAttacker = isHuman(g, attF) && !B.watch;
    let actions = '';
    if (B.watch) actions = s?.done ? '' : `<button class="btn" data-act="b-skip">Skip animation</button>`;
    else if (!s) actions = `<button class="btn" data-act="b-close">Not now</button><button class="btn primary" data-act="b-fight" ${chosen.length ? '' : 'disabled'}>Attack ›</button>`;
    else if (!s.done) actions = `<button class="btn" data-act="b-withdraw">Withdraw</button><button class="btn primary" data-act="b-fight">Fight round ${s.rounds.length + 1} of ${MAX_ROUNDS} ›</button>`;
    else actions = `<button class="btn primary" data-act="b-close">Close</button>`;
    const resultLine = s?.done ? `<div class="b-result ${s.result}">${s.result === 'won' ? `${FACTIONS[attF].short} clears ${esc(shortName(target))}!${g.battles.find(b => b.target === target)?.bombersOnly ? ' (bombers alone cannot capture)' : ' Move in during Second Movement to capture.'}` : s.result === 'held' ? `${FACTIONS[defF].short} holds ${esc(shortName(target))}.` : 'Attack called off.'}</div>` : '';
    const html = `<div class="dlg battle">
      <h2>${emblemSVG(attF, 22)} Battle for ${esc(spaceName(target))}</h2>
      <div class="b-terrain">${hard ? (combined ? `<span class="ok">Hard target (${reasons.join(', ')}) — your combined arms cancel the penalty.</span>` : `<span class="warn">Hard target (${reasons.join(', ')}): without combined arms (foot + mechanized + air) attackers only hit on a 6.</span>`) : '<span>Open ground — normal hit chances.</span>'}</div>
      <div class="b-cols">
        <div class="b-col"><h3 style="color:${FACTIONS[defF].light}">${emblemSVG(defF, 16)} Defenders · ${FACTIONS[defF].name}</h3><p class="hint">Defenders fire first each round.</p><div class="chips">${defenders.map(d => chip(defF, d, false)).join('')}</div></div>
        <div class="b-col"><h3 style="color:${FACTIONS[attF].light}">${emblemSVG(attF, 16)} Attackers · ${FACTIONS[attF].name}</h3>
          ${[...groups].map(([from, list]) => `<div class="b-from">from ${esc(shortName(from))}${from === target ? ' (overhead)' : ''}</div><div class="chips">${list.map(a => chip(attF, a, humanAttacker || !!s)).join('')}</div>`).join('')}
          ${humanAttacker && !s ? `<button class="btn small" data-act="b-all">Select all</button>` : ''}</div>
      </div>
      <div class="odds"><div class="odds-bar"><span style="width:${Math.round(odds * 100)}%"></span><b>${Math.round(odds * 100)}%</b></div><div class="odds-label">Attacker’s chance to clear the region${s && !s.done ? ' (remaining rounds)' : ''}</div></div>
      <div class="b-events" id="bevents">${s ? s.rounds.map((r, i) => `<div class="b-round">Round ${i + 1}: ${this.roundSummary(r.events, attF, defF)}</div>`).join('') : ''}</div>
      ${resultLine}
      <div class="actions">${actions}</div></div>`;
    this.modal(html);
  }

  roundSummary(ev: FireEvent[], attF: Faction, defF: Faction) {
    const k = (side: 'A' | 'D', e: string) => ev.filter(x => x.side === side && x.effect === e).length;
    const parts = [
      `${FACTIONS[defF].short}: ${k('D', 'kill')} hit${k('D', 'kill') === 1 ? '' : 's'}${k('D', 'diseng') ? `, ${k('D', 'diseng')} disengaged` : ''}`,
      `${FACTIONS[attF].short}: ${k('A', 'kill')} hit${k('A', 'kill') === 1 ? '' : 's'}${k('A', 'retreat') ? `, ${k('A', 'retreat')} forced back` : ''}`,
    ];
    return parts.join(' · ');
  }

  async animateRound(events: FireEvent[]) {
    const step = this.speed === 'slow' ? 260 : 150;
    for (const e of events) {
      if (e.effect === 'miss' || !e.target) continue;
      const el = this.$('#modal').querySelector(`[data-uid="${e.target}"]`);
      if (el) { el.classList.add('flash-' + e.effect); }
      await sleep(step);
    }
    this.renderBattle();
  }

  async fightRound() {
    const g = this.g!;
    const B = this.battle!;
    if (!B.s) {
      B.s = startBattle(g, B.target, [...B.picked]);
      if (!B.s) return;
      this.tutorial?.event('fight');
    }
    const s = B.s;
    battleRound(g, s);
    this.renderBattle();
    await this.animateRound(s.rounds[s.rounds.length - 1].events);
    this.render();
  }

  // -------------------------------------------------------------------------
  // End of game

  gameOver() {
    const g = this.g!;
    if (!this.recorded && !g.settings.tutorial) { recordGame(g); this.recorded = true; this.save(); }
    screens.gameOver(this);
  }
}

// late import to avoid circular reference in the switch above
import * as engineAuto from '../game/engine';
export { total, clone, INVADERS, invaderVP };
export type { Invader };
