// Original SVG artwork for unit miniatures, emblems and map markers.
import { FACTIONS } from '../game/rules';
import type { Faction, UnitType } from '../game/types';

export const UNIT_PATHS: Record<UnitType, string> = {
  inf: 'M8.1 1.9 C8.4 0.6 11.6 0.6 11.9 1.9 L12.4 3.2 L7.6 3.2 Z M8.4 3.6 h3.2 v1.6 a1.6 1.6 0 0 1 -3.2 0 Z M7.4 6.4 h5.2 l1.3 5.6 h-1.4 l-0.5 -2.6 l-0.2 3.3 l0.3 6.6 h-1.8 l-0.5 -5.6 l-0.5 5.6 h-1.8 l0.3 -6.6 l-0.2 -3.3 l-0.5 2.6 h-1.4 Z M12.2 8.1 L18.3 4.6 L18.8 5.4 L12.8 9.2 Z',
  res: 'M7.1 4.3 C7.3 3.1 10.1 3.1 10.4 4.3 L10.8 5.3 L6.6 5.3 Z M7.4 5.7 h2.8 v1.3 a1.4 1.4 0 0 1 -2.8 0 Z M6.4 8.3 h4.7 l0.9 5.2 h-6.4 Z M11.2 12.6 h4.2 v6.2 h-1.7 v-4.4 h-2.5 Z M5.4 13.5 h3.2 l-1.1 3.9 h3.4 v1.4 h-6 Z M10.4 10.4 L18.6 7.6 L18.9 8.5 L10.8 11.4 Z',
  tank: 'M5.2 7.3 h8.1 l1.4 3.3 h-10.9 Z M13.6 8.2 h6.2 v1.3 h-6.2 Z M1 11.1 h18 l-1.8 3.2 h-14.4 Z M2.5 14.8 h15 a2 2 0 0 1 0 4 h-15 a2 2 0 0 1 0 -4 Z',
  art: 'M4.3 9.6 h5 v4.2 h-5 Z M5.4 11.4 L17.7 3.6 L18.5 4.8 L6.5 13 Z M7.6 15.1 L1.4 18.4 L1.9 19.3 L8.3 16.4 Z M8.2 11.6 a4 4 0 1 1 -0.01 0 Z M8.2 13.4 a2.2 2.2 0 1 0 0.01 0 Z',
  heli: 'M1 5.6 h17.5 v1 h-17.5 Z M9 6.4 h1.2 v2.2 h-1.2 Z M4.2 11.2 C4.2 8.6 7 8.2 9.6 8.2 C12.6 8.2 14.2 9.4 14.4 10.4 L19.4 9.2 L19.4 11.2 L14.2 12.4 C13.6 13.8 11.4 14.2 9.4 14.2 C6.4 14.2 4.2 13.6 4.2 11.2 Z M6.5 14 h1 v2 h-1 Z M11 14 h1 v2 h-1 Z M4.4 16 h9.8 v1 h-9.8 Z',
  bomb: 'M10 1 L11.3 6 L19 12 L19 13.6 L11.3 11.5 L11 16 L13.5 18 L13.5 19 L10 18.2 L6.5 19 L6.5 18 L9 16 L8.7 11.5 L1 13.6 L1 12 L8.7 6 Z',
};

export const EMBLEM_PATHS: Record<Faction, string> = {
  US: 'M10 1.5 L12.3 7.4 L18.6 7.6 L13.6 11.5 L15.4 17.6 L10 14.1 L4.6 17.6 L6.4 11.5 L1.4 7.6 L7.7 7.4 Z',
  W: 'M10 2 A8 8 0 1 1 9.99 2 Z M10 5 A5 5 0 1 0 10.01 5 Z M2 11 h16 v2.2 h-16 Z',
  S: 'M10 1 L19 10 L10 19 L1 10 Z M10 5.5 L5.5 10 L10 14.5 L14.5 10 Z',
  E: 'M10 2 L18.5 16 H1.5 Z M10 7.5 L6.2 13.6 H13.8 Z M2 17.5 h16 v1.6 h-16 Z',
};

export function defsMarkup(): string {
  const sym = Object.entries(UNIT_PATHS).map(([k, d]) => `<symbol id="u-${k}" viewBox="0 0 20 20"><path d="${d}" fill-rule="evenodd"/></symbol>`).join('');
  const emb = Object.entries(EMBLEM_PATHS).map(([k, d]) => `<symbol id="e-${k}" viewBox="0 0 20 20"><path d="${d}" fill-rule="evenodd"/></symbol>`).join('');
  const zonePatterns = (['W', 'S', 'E'] as const).map(f => `
    <pattern id="zp-${f}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
      <rect width="14" height="14" fill="${FACTIONS[f].dark}" fill-opacity="0.32"/>
      <rect width="3" height="14" fill="${FACTIONS[f].color}" fill-opacity="0.28"/>
    </pattern>`).join('');
  return `
  <linearGradient id="shade" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".55"/>
    <stop offset=".45" stop-color="#fff" stop-opacity="0"/>
    <stop offset=".6" stop-color="#000" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity=".55"/>
  </linearGradient>
  <radialGradient id="base" cx=".5" cy=".4" r=".6">
    <stop offset="0" stop-color="#4a5560"/><stop offset="1" stop-color="#111820"/>
  </radialGradient>
  <filter id="drop" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0.6" dy="1.1" stdDeviation="0.7" flood-color="#000" flood-opacity=".75"/>
  </filter>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
  <pattern id="mtn" width="9" height="7" patternUnits="userSpaceOnUse">
    <path d="M0 6.5 L2.6 2.5 L4.2 4.6 L5.6 3 L8.6 6.5" fill="none" stroke="#3b2f1e" stroke-opacity=".45" stroke-width=".7"/>
  </pattern>
  <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
    <path d="M40 0 H0 V40" fill="none" stroke="#6fa3b8" stroke-opacity=".08" stroke-width="1"/>
  </pattern>
  <marker id="arrowhead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
    <path d="M0 0 L10 5 L0 10 Z" fill="#ffe58a"/>
  </marker>
  ${zonePatterns}${sym}${emb}
  <symbol id="m-missile" viewBox="0 0 20 20"><path d="M10 1 L13 7 V15 L15.5 18.5 H4.5 L7 15 V7 Z" /></symbol>
  <symbol id="m-airbase" viewBox="0 0 20 20"><path d="M9 1 h2 v6 l8 4 v2 l-8 -2 v5 l3 2 v1 l-4 -1 l-4 1 v-1 l3 -2 v-5 l-8 2 v-2 l8 -4 Z"/></symbol>
  <symbol id="m-battle" viewBox="0 0 20 20"><path d="M3 2 L11 10 L9.6 11.4 L1.6 3.4 Z M17 2 L18.4 3.4 L10.4 11.4 L9 10 Z M2 15.5 L5.5 12 L8 14.5 L4.5 18 Z M18 15.5 L14.5 12 L12 14.5 L15.5 18 Z"/></symbol>
  `;
}

/** A pseudo-3D miniature with base, shaded figure and count badge (SVG markup). */
export function miniMarkup(f: Faction, t: UnitType, count: number, x: number, y: number, s: number, extra = ''): string {
  const c = FACTIONS[f];
  const half = s / 2;
  const badge = count > 1 || extra ? `<g transform="translate(${(half * 0.78).toFixed(1)},${(-half * 0.85).toFixed(1)})">
      <circle r="${(s * 0.27).toFixed(1)}" fill="${c.dark}" stroke="${c.light}" stroke-width="${(s * 0.05).toFixed(2)}"/>
      <text y="${(s * 0.1).toFixed(1)}" font-size="${(s * 0.34).toFixed(1)}" text-anchor="middle" fill="#fff" font-weight="700">${count}${extra}</text></g>` : '';
  return `<g class="mini" transform="translate(${x.toFixed(1)},${y.toFixed(1)})" filter="url(#drop)">
    <ellipse cx="0" cy="${(half * 0.78).toFixed(1)}" rx="${(half * 0.95).toFixed(1)}" ry="${(half * 0.36).toFixed(1)}" fill="url(#base)" stroke="${c.color}" stroke-width="${(s * 0.06).toFixed(2)}"/>
    <use href="#u-${t}" x="${-half}" y="${-half * 1.05}" width="${s}" height="${s}" fill="${c.color}" stroke="${c.dark}" stroke-width="0.6"/>
    <use href="#u-${t}" x="${-half}" y="${-half * 1.05}" width="${s}" height="${s}" fill="url(#shade)"/>
    ${badge}</g>`;
}

/** Stand-alone HTML <svg> for panels and dialogs. */
export function miniSVG(f: Faction, t: UnitType, size = 34, count = 1, opts: { cls?: string; extra?: string } = {}) {
  return `<svg class="mini-svg ${opts.cls ?? ''}" width="${size}" height="${size}" viewBox="-12 -12 24 24">${miniMarkup(f, t, count, 0, 0, 17, opts.extra ?? '')}</svg>`;
}
export function emblemSVG(f: Faction, size = 18) {
  return `<svg class="emblem" width="${size}" height="${size}" viewBox="0 0 20 20"><use href="#e-${f}" fill="${FACTIONS[f].color}"/></svg>`;
}
