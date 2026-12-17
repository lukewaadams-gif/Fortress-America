import { REGION, REGIONS, RIVERS, ZONE, ZONES, isZone, stackLimit } from '../game/map';
import { FACTIONS, UNITS, UNIT_ORDER } from '../game/rules';
import type { Faction, GameState, UnitType } from '../game/types';
import { miniMarkup } from './minis';

const NS = 'http://www.w3.org/2000/svg';
const VB = { x: -150, y: -20, w: 1280, h: 680 };
const LAND = '#b7ab84';

function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export interface Highlights {
  sel?: string | null;
  move?: Set<string>;
  target?: Set<string>;
  place?: Set<string>;
  focus?: Set<string>;
  selUnits?: Set<number>;
}

// Unit anchors for very small regions (placed just off the coast with a leader line)
const OFFSET: Record<string, [number, number]> = {
  NYC: [895, 232], NJ: [870, 262], CTRI: [903, 196], MA: [920, 168], CHES: [842, 274],
};

export class MapView {
  svg: SVGSVGElement;
  vb = { ...VB };
  onClick: (id: string) => void = () => {};
  onHover: (id: string | null, ev: MouseEvent) => void = () => {};
  private layers: Record<string, SVGGElement> = {};
  private regionEls: Record<string, SVGPathElement> = {};
  private drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;

  constructor(host: HTMLElement) {
    this.svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
    this.svg.id = 'map';
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    host.appendChild(this.svg);
    for (const n of ['ocean', 'zones', 'regions', 'terrain', 'rivers', 'hl', 'cities', 'sites', 'battles', 'units', 'arrows', 'fx']) {
      const g = document.createElementNS(NS, 'g') as SVGGElement;
      g.setAttribute('class', 'layer-' + n);
      this.svg.appendChild(g);
      this.layers[n] = g;
    }
    this.buildStatic();
    this.applyVB();
    this.bindPanZoom();
  }

  private buildStatic() {
    const L = this.layers;
    L.ocean.innerHTML = `<rect x="${VB.x - 400}" y="${VB.y - 400}" width="${VB.w + 800}" height="${VB.h + 800}" fill="#16232b"/>
      <rect x="${VB.x - 400}" y="${VB.y - 400}" width="${VB.w + 800}" height="${VB.h + 800}" fill="url(#grid)"/>
      <text x="-120" y="640" class="map-caption">PACIFIC OCEAN</text><text x="900" y="480" class="map-caption">ATLANTIC OCEAN</text><text x="640" y="640" class="map-caption">GULF OF MEXICO</text>`;
    L.zones.innerHTML = ZONES.map(z => `<path d="${z.path}" data-id="${z.id}" class="zone" fill="url(#zp-${z.faction})" stroke="${FACTIONS[z.faction].color}" stroke-opacity=".5"/>
      <text x="${z.label[0]}" y="${z.label[1] - 18}" class="zone-label" fill="${FACTIONS[z.faction].light}">${z.id}</text>`).join('');
    for (const r of REGIONS) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', r.path);
      p.setAttribute('data-id', r.id);
      p.setAttribute('class', 'region');
      L.regions.appendChild(p);
      this.regionEls[r.id] = p;
    }
    L.terrain.innerHTML = REGIONS.filter(r => r.terrain === 'mountain').map(r => `<path d="${r.path}" fill="url(#mtn)" pointer-events="none"/>`).join('');
    L.rivers.innerHTML = RIVERS.map(r => `<path d="${r.path}" class="river"/>`).join('');
    L.cities.innerHTML = REGIONS.filter(r => r.city).map(r => {
      const c = r.city!;
      return `<g class="city" transform="translate(${c.x},${c.y})"><rect x="-3.2" y="-3.2" width="6.4" height="6.4" rx="1"/><path d="M-1.8 1.8 v-2.4 h1 v-1 h1.2 v1.6 h0.8 v1.8 z" fill="#1a1a1a"/>
        <text y="10.5" text-anchor="middle">${c.name.toUpperCase()}</text></g>`;
    }).join('');
    this.svg.addEventListener('click', ev => {
      if (this.drag?.moved) return;
      const id = (ev.target as Element).closest('[data-id]')?.getAttribute('data-id');
      if (id) this.onClick(id);
    });
    this.svg.addEventListener('mousemove', ev => {
      const id = (ev.target as Element).closest('[data-id]')?.getAttribute('data-id') ?? null;
      this.onHover(id, ev);
    });
    this.svg.addEventListener('mouseleave', ev => this.onHover(null, ev));
  }

  private applyVB() { this.svg.setAttribute('viewBox', `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`); }
  resetView() { this.vb = { ...VB }; this.applyVB(); }

  private bindPanZoom() {
    this.svg.addEventListener('wheel', ev => {
      ev.preventDefault();
      const r = this.svg.getBoundingClientRect();
      const scale = Math.max(this.vb.w / r.width, this.vb.h / r.height);
      const mx = this.vb.x + (ev.clientX - r.left - (r.width - this.vb.w / scale) / 2) * scale;
      const my = this.vb.y + (ev.clientY - r.top - (r.height - this.vb.h / scale) / 2) * scale;
      const k = ev.deltaY > 0 ? 1.15 : 1 / 1.15;
      const nw = Math.min(VB.w, Math.max(VB.w / 5, this.vb.w * k));
      const kk = nw / this.vb.w;
      this.vb = { x: mx - (mx - this.vb.x) * kk, y: my - (my - this.vb.y) * kk, w: nw, h: this.vb.h * kk };
      this.clampVB(); this.applyVB();
    }, { passive: false });
    this.svg.addEventListener('mousedown', ev => { if (ev.button === 0 || ev.button === 1) this.drag = { x: ev.clientX, y: ev.clientY, vx: this.vb.x, vy: this.vb.y, moved: false }; });
    window.addEventListener('mousemove', ev => {
      if (!this.drag || !(ev.buttons & 5)) return;
      const r = this.svg.getBoundingClientRect();
      const scale = Math.max(this.vb.w / r.width, this.vb.h / r.height);
      const dx = (ev.clientX - this.drag.x) * scale, dy = (ev.clientY - this.drag.y) * scale;
      if (Math.abs(ev.clientX - this.drag.x) + Math.abs(ev.clientY - this.drag.y) > 4) this.drag.moved = true;
      if (!this.drag.moved) return;
      this.vb.x = this.drag.vx - dx; this.vb.y = this.drag.vy - dy;
      this.clampVB(); this.applyVB();
    });
    window.addEventListener('mouseup', () => setTimeout(() => (this.drag = null), 0));
  }
  private clampVB() {
    this.vb.x = Math.min(VB.x + VB.w - this.vb.w, Math.max(VB.x, this.vb.x));
    this.vb.y = Math.min(VB.y + VB.h - this.vb.h, Math.max(VB.y, this.vb.y));
  }

  anchor(id: string): [number, number] {
    if (OFFSET[id]) return OFFSET[id];
    if (isZone(id)) return ZONE[id].label;
    return REGION[id].label;
  }

  update(g: GameState, h: Highlights) {
    // region colors
    for (const r of REGIONS) {
      const o = g.owner[r.id];
      const base = r.terrain === 'mountain' ? '#9c8a63' : LAND;
      const fill = o === 'US' ? base : mix(base, FACTIONS[o].color, 0.62);
      const el = this.regionEls[r.id];
      el.setAttribute('fill', fill);
      el.classList.toggle('enemy-owned', o !== 'US');
    }
    // highlights
    const hl: string[] = [];
    const outline = (id: string, cls: string) => {
      const d = isZone(id) ? ZONE[id].path : REGION[id].path;
      hl.push(`<path d="${d}" class="hl ${cls}"/>`);
    };
    h.place?.forEach(id => outline(id, 'hl-place'));
    h.move?.forEach(id => outline(id, 'hl-move'));
    h.target?.forEach(id => outline(id, 'hl-target'));
    h.focus?.forEach(id => outline(id, 'hl-focus'));
    if (h.sel) outline(h.sel, 'hl-sel');
    this.layers.hl.innerHTML = hl.join('');
    // sites
    const sites: string[] = [];
    for (const id of g.missiles) { const c = REGION[id].city!; sites.push(`<g class="site" transform="translate(${c.x - 11},${c.y - 6})"><title>Missile defense site</title><circle r="4.6" fill="#0d1a22" stroke="#7fe0ff" stroke-width=".8"/><use href="#m-missile" x="-3.4" y="-3.4" width="6.8" height="6.8" fill="${g.firedSites.includes(id) ? '#4b6b78' : '#7fe0ff'}"/></g>`); }
    for (const id of g.airbases) { const c = REGION[id].city!; sites.push(`<g class="site" transform="translate(${c.x + 11},${c.y - 6})"><title>Air base</title><circle r="4.6" fill="#0d1a22" stroke="#ffd97f" stroke-width=".8"/><use href="#m-airbase" x="-3.4" y="-3.4" width="6.8" height="6.8" fill="#ffd97f"/></g>`); }
    this.layers.sites.innerHTML = sites.join('');
    // battles
    this.layers.battles.innerHTML = g.battles.filter(b => b.status !== 'cancelled').map(b => {
      const [x, y] = this.anchor(b.target);
      const col = b.status === 'pending' ? '#ff5a4a' : b.status === 'won' || b.status === 'vacant' ? '#ffe58a' : '#9aa';
      return `<g class="battle-marker ${b.status}" transform="translate(${x},${y - 20})" data-id="${b.target}"><circle r="6.5" fill="#1b0f0e" stroke="${col}" stroke-width="1.2"/><use href="#m-battle" x="-4.6" y="-4.6" width="9.2" height="9.2" fill="${col}"/></g>`;
    }).join('');
    // units
    const out: string[] = [];
    const spaces = new Map<string, Map<Faction, Map<UnitType, number>>>();
    for (const u of g.units) {
      if (!spaces.has(u.loc)) spaces.set(u.loc, new Map());
      const m = spaces.get(u.loc)!;
      if (!m.has(u.f)) m.set(u.f, new Map());
      m.get(u.f)!.set(u.t, (m.get(u.f)!.get(u.t) || 0) + 1);
    }
    for (const [id, byF] of spaces) {
      const [ax, ay] = this.anchor(id);
      const small = !isZone(id) && (REGION[id].inner < 13 || OFFSET[id]);
      if (OFFSET[id]) { const l = REGION[id].label; out.push(`<line x1="${l[0]}" y1="${l[1]}" x2="${ax}" y2="${ay}" class="leader"/>`); }
      const facs = [...byF.keys()];
      facs.forEach((f, fi) => {
        const types = UNIT_ORDER.filter(t => byF.get(f)!.has(t));
        const s = small ? 15 : isZone(id) ? 19 : 20;
        const yOff = facs.length > 1 ? (fi === 0 ? -s * 0.8 : s * 0.8) : 0;
        if (small) {
          const tot = types.reduce((a, t) => a + byF.get(f)!.get(t)!, 0);
          const top = [...types].sort((a, b) => UNITS[b].value - UNITS[a].value)[0];
          out.push(`<g data-id="${id}">${miniMarkup(f, top, tot, ax, ay + yOff, s)}</g>`);
          return;
        }
        const perRow = isZone(id) ? 5 : 3;
        const rows = Math.ceil(types.length / perRow);
        types.forEach((t, i) => {
          const row = Math.floor(i / perRow), inRow = Math.min(perRow, types.length - row * perRow);
          const col = i % perRow;
          const x = ax + (col - (inRow - 1) / 2) * s * 1.05;
          const y = ay + yOff + (row - (rows - 1) / 2) * s * 1.1;
          out.push(`<g data-id="${id}">${miniMarkup(f, t, byF.get(f)!.get(t)!, x, y, s)}</g>`);
        });
      });
    }
    this.layers.units.innerHTML = out.join('');
  }

  arrows(list: [string, string][], color = '#ffe58a') {
    this.layers.arrows.innerHTML = list.map(([a, b]) => {
      const [x1, y1] = this.anchor(a), [x2, y2] = this.anchor(b);
      const mx = (x1 + x2) / 2 - (y2 - y1) * 0.18, my = (y1 + y2) / 2 + (x2 - x1) * 0.18;
      return `<path d="M${x1},${y1} Q${mx},${my} ${x2},${y2}" class="arrow" stroke="${color}" marker-end="url(#arrowhead)"/>`;
    }).join('');
  }
  clearArrows() { this.layers.arrows.innerHTML = ''; }

  flash(id: string, color: string, text = '') {
    const [x, y] = this.anchor(id);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'flash');
    g.innerHTML = `<circle cx="${x}" cy="${y}" r="10" fill="none" stroke="${color}" stroke-width="3"/>${text ? `<text x="${x}" y="${y - 16}" text-anchor="middle" fill="${color}" class="flash-text">${text}</text>` : ''}`;
    this.layers.fx.appendChild(g);
    setTimeout(() => g.remove(), 1400);
  }

  /** Bounding box of a space in screen coordinates (for tutorial pointers). */
  screenPoint(id: string) {
    const [x, y] = this.anchor(id);
    const pt = this.svg.createSVGPoint(); pt.x = x; pt.y = y;
    const m = this.svg.getScreenCTM();
    return m ? pt.matrixTransform(m) : { x: 0, y: 0 };
  }
}

export { stackLimit };
