// Generates src/data/map.json: region outlines, labels, adjacency, rivers, invasion zones.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoAlbers } from 'd3-geo';
import pc from 'polygon-clipping';

const require = createRequire(import.meta.url);
const topo = require('us-atlas/states-albers-10m.json');
const proj = geoAlbers().scale(1300).translate([487.5, 305]);
const P = (lon, lat) => proj([lon, lat]);

const states = feature(topo, topo.objects.states).features;
const byName = Object.fromEntries(states.map(f => [f.properties.name, f]));

function toMulti(geom) {
  return geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
}
function maskPoly([lo0, lo1, la0, la1]) {
  const pts = [];
  const N = 40;
  for (let i = 0; i <= N; i++) pts.push(P(lo0 + (lo1 - lo0) * i / N, la0));
  for (let i = 0; i <= N; i++) pts.push(P(lo1, la0 + (la1 - la0) * i / N));
  for (let i = 0; i <= N; i++) pts.push(P(lo1 - (lo1 - lo0) * i / N, la1));
  for (let i = 0; i <= N; i++) pts.push(P(lo0, la1 - (la1 - la0) * i / N));
  pts.push(pts[0]);
  return [[pts]];
}

// Region definitions --------------------------------------------------------
// sector: W (West), R (Rockies), S (South), P (Plains), E (East)
const R = [];
function add(id, name, sector, geom, extra = {}) { R.push({ id, name, sector, geom, ...extra }); }
const G = n => toMulti(byName[n].geometry);

const splits = {
  Washington: [['WAW', 'Puget Sound', [-130, -120.7, 40, 52]], ['WAE', 'Columbia Plateau']],
  California: [['CAN', 'Northern California', [-130, -110, 37.15, 45]], ['CAS', 'Southern California', [-130, -110, 30, 35.0]], ['CAC', 'Sierra Nevada']],
  Texas: [['TXW', 'Trans-Pecos', [-110, -101, 25, 37]], ['TXN', 'North Texas', [-110, -90, 31.3, 37]], ['TXE', 'Gulf Coast', [-96.6, -90, 24, 31.3]], ['TXS', 'South Texas']],
  Florida: [['FLS', 'South Florida', [-90, -78, 24, 27.3]], ['FLN', 'North Florida']],
  'New York': [['NYC', 'New York City', [-74.3, -71, 40, 41.3]], ['NYU', 'Upstate New York']],
  Pennsylvania: [['PAW', 'Allegheny', [-81, -77.5, 39, 43]], ['PAE', 'Delaware Valley']],
  Illinois: [['ILN', 'Northern Illinois', [-92, -87, 40.0, 43]], ['ILS', 'Southern Illinois']],
  Montana: [['MTW', 'Bitterroot', [-117, -110.5, 44, 50]], ['MTE', 'Eastern Montana']],
  Colorado: [['COW', 'Colorado Rockies', [-110, -105.3, 36, 42]], ['COE', 'Front Range']],
  Ohio: [['OHN', 'Northern Ohio', [-85, -80, 40.4, 42.5]], ['OHS', 'Southern Ohio']],
};
const sectorOf = {};
const S = (s, ids) => ids.forEach(i => (sectorOf[i] = s));
S('W', ['WAW', 'WAE', 'OR', 'CAN', 'CAC', 'CAS', 'NV', 'AZ']);
S('R', ['ID', 'MTW', 'MTE', 'WY', 'UT', 'COW', 'COE', 'NM']);
S('S', ['TXW', 'TXN', 'TXE', 'TXS', 'OK', 'AR', 'LA', 'MS', 'AL', 'TN', 'GA', 'FLN', 'FLS', 'SC']);
S('P', ['ND', 'SD', 'NE', 'KS', 'MN', 'IA', 'MO', 'WI', 'ILN', 'ILS', 'MIU', 'MIL', 'IN']);
S('E', ['OHN', 'OHS', 'KY', 'WV', 'VA', 'NC', 'CHES', 'PAW', 'PAE', 'NJ', 'NYC', 'NYU', 'CTRI', 'MA', 'NNE', 'ME']);

const abbr = { Alabama: 'AL', Arizona: 'AZ', Arkansas: 'AR', Georgia: 'GA', Idaho: 'ID', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Massachusetts: 'MA', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Nebraska: 'NE', Nevada: 'NV', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'North Carolina': 'NC', 'North Dakota': 'ND', Oklahoma: 'OK', Oregon: 'OR', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Utah: 'UT', Virginia: 'VA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY' };
const displayName = { VA: 'Virginia', WV: 'West Virginia' };

for (const [name, a] of Object.entries(abbr)) add(a, displayName[a] || name, sectorOf[a], G(name));
for (const [name, parts] of Object.entries(splits)) {
  let rest = G(name);
  for (const [id, label, box] of parts) {
    if (box) {
      const m = maskPoly(box);
      add(id, label, sectorOf[id], pc.intersection(rest, m));
      rest = pc.difference(rest, m);
    } else add(id, label, sectorOf[id], rest);
  }
}
// Michigan: split by polygon part
{
  const parts = G('Michigan');
  const up = [], lp = [];
  for (const poly of parts) {
    const ys = poly[0].map(p => p[1]);
    const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    (proj.invert(poly[0][0])[1] > 45.6 && cy < 200 ? up : lp).push(poly);
  }
  add('MIU', 'Upper Peninsula', 'P', up);
  add('MIL', 'Lower Michigan', 'P', lp);
}
add('CTRI', 'Connecticut & Rhode Island', 'E', pc.union(G('Connecticut'), G('Rhode Island')));
add('NNE', 'Vermont & New Hampshire', 'E', pc.union(G('Vermont'), G('New Hampshire')));
add('CHES', 'Chesapeake', 'E', pc.union(G('Maryland'), G('Delaware'), G('District of Columbia')));

// Terrain, cities ------------------------------------------------------------
const mountains = new Set(['CAC', 'ID', 'MTW', 'WY', 'UT', 'COW', 'WV', 'PAW', 'NNE', 'WAE']);
const cities = {
  WAW: ['Seattle', -122.33, 47.6], OR: ['Portland', -122.68, 45.52], CAN: ['San Francisco', -122.42, 37.77],
  CAS: ['Los Angeles', -118.24, 34.05], AZ: ['Phoenix', -112.07, 33.45], UT: ['Salt Lake City', -111.89, 40.76],
  COE: ['Denver', -104.99, 39.74], NM: ['Albuquerque', -106.65, 35.08], TXW: ['El Paso', -106.0, 31.5],
  TXN: ['Dallas', -96.8, 32.78], TXE: ['Houston', -95.37, 29.76], TXS: ['San Antonio', -98.49, 29.42],
  OK: ['Oklahoma City', -97.52, 35.47], KS: ['Kansas City', -95.0, 39.0], MO: ['St. Louis', -90.6, 38.63],
  MN: ['Minneapolis', -93.27, 44.98], ILN: ['Chicago', -87.9, 41.88], MIL: ['Detroit', -83.3, 42.4],
  WI: ['Milwaukee', -88.1, 43.04], OHN: ['Cleveland', -81.69, 41.4], OHS: ['Cincinnati', -84.3, 39.2],
  PAW: ['Pittsburgh', -80.0, 40.44], PAE: ['Philadelphia', -75.3, 40.0], NYC: ['New York', -73.9, 40.85],
  NYU: ['Buffalo', -78.75, 42.85], MA: ['Boston', -71.2, 42.36], CHES: ['Washington', -77.04, 38.95],
  GA: ['Atlanta', -84.39, 33.75], FLS: ['Miami', -80.4, 25.85], FLN: ['Tampa', -82.3, 28.0],
};
// Rivers: pairs of regions separated by a major river
const riverPairs = [
  // Mississippi
  ['MN', 'WI'], ['IA', 'WI'], ['IA', 'ILN'], ['MO', 'ILS'], ['MO', 'KY'], ['MO', 'TN'], ['AR', 'TN'], ['AR', 'MS'], ['LA', 'MS'],
  // Ohio
  ['OHS', 'KY'], ['IN', 'KY'], ['ILS', 'KY'], ['WV', 'OHS'], ['WV', 'OHN'],
  // Missouri
  ['NE', 'IA'], ['NE', 'MO'], ['KS', 'MO'], ['SD', 'NE'],
  // Columbia / Colorado / Red
  ['WAE', 'OR'], ['WAW', 'OR'], ['AZ', 'CAS'], ['AZ', 'NV'], ['OK', 'TXN'],
];

// Geometry helpers --------------------------------------------------------------
const r2 = v => Math.round(v * 100) / 100;
function ringArea(r) { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; }
function pointInRing(pt, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function inside(pt, multi) {
  for (const poly of multi) {
    if (pointInRing(pt, poly[0]) && !poly.slice(1).some(h => pointInRing(pt, h))) return true;
  }
  return false;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function edgeDist(pt, multi) {
  let d = Infinity;
  for (const poly of multi) for (const ring of poly) for (let i = 0; i < ring.length - 1; i++) d = Math.min(d, segDist(pt, ring[i], ring[i + 1]));
  return d;
}
function poleOfInaccessibility(multi) {
  let xs = [], ys = [];
  for (const poly of multi) for (const p of poly[0]) { xs.push(p[0]); ys.push(p[1]); }
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = null, bestD = -1;
  let step = Math.max(x1 - x0, y1 - y0) / 30;
  for (let x = x0; x <= x1; x += step) for (let y = y0; y <= y1; y += step) {
    if (!inside([x, y], multi)) continue;
    const d = edgeDist([x, y], multi);
    if (d > bestD) { bestD = d; best = [x, y]; }
  }
  // refine
  for (let k = 0; k < 3 && best; k++) {
    step /= 4;
    const [bx, by] = best;
    for (let x = bx - step * 4; x <= bx + step * 4; x += step) for (let y = by - step * 4; y <= by + step * 4; y += step) {
      if (!inside([x, y], multi)) continue;
      const d = edgeDist([x, y], multi);
      if (d > bestD) { bestD = d; best = [x, y]; }
    }
  }
  return { pt: best, r: bestD, bbox: [x0, y0, x1, y1] };
}
function pathOf(multi) {
  let d = '';
  for (const poly of multi) for (const ring of poly) {
    let last = null; let s = '';
    for (const [x, y] of ring) {
      const k = `${x.toFixed(1)},${y.toFixed(1)}`;
      if (k === last) continue;
      s += (s ? 'L' : 'M') + k; last = k;
    }
    d += s + 'Z';
  }
  return d;
}

// Build regions -----------------------------------------------------------------
const edgeOwners = new Map(); // edge key -> set of region ids
const regions = R.map(r => {
  const multi = r.geom.filter(poly => Math.abs(ringArea(poly[0])) > 0.5 || r.geom.length === 1);
  for (const poly of multi) for (const ring of poly) for (let i = 0; i < ring.length - 1; i++) {
    const a = `${r2(ring[i][0])},${r2(ring[i][1])}`, b = `${r2(ring[i + 1][0])},${r2(ring[i + 1][1])}`;
    if (a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!edgeOwners.has(key)) edgeOwners.set(key, new Set());
    edgeOwners.get(key).add(r.id);
  }
  const area = multi.reduce((s, p) => s + Math.abs(ringArea(p[0])), 0);
  const pole = poleOfInaccessibility(multi);
  const out = {
    id: r.id, name: r.name, sector: r.sector, terrain: mountains.has(r.id) ? 'mountain' : 'plain',
    path: pathOf(multi), area: Math.round(area), label: pole.pt.map(v => Math.round(v * 10) / 10), inner: Math.round(pole.r * 10) / 10,
    bbox: pole.bbox.map(v => Math.round(v)),
  };
  if (cities[r.id]) {
    const [cn, lon, lat] = cities[r.id];
    const p = P(lon, lat);
    out.city = { name: cn, x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10 };
    if (!inside(p, multi)) console.warn('city outside region', r.id, cn);
  }
  return out;
});

// Adjacency by shared boundary length
const shared = new Map();
for (const [key, owners] of edgeOwners) {
  if (owners.size < 2) continue;
  const ids = [...owners].sort();
  const [a, b] = key.split('|').map(s => s.split(',').map(Number));
  const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const k = ids[i] + '|' + ids[j];
    shared.set(k, (shared.get(k) || 0) + len);
  }
}
const adj = {};
for (const r of regions) adj[r.id] = new Set();
for (const [k, len] of shared) {
  if (len < 1.5) continue;
  const [a, b] = k.split('|');
  adj[a].add(b); adj[b].add(a);
}
const link = (a, b) => { adj[a].add(b); adj[b].add(a); };
link('MIU', 'MIL'); // Mackinac Bridge

// River paths: collect shared edges between river pairs
const rivers = [];
const riverSet = new Set(riverPairs.map(([a, b]) => [a, b].sort().join('|')));
const riverSegs = {};
for (const [key, owners] of edgeOwners) {
  if (owners.size !== 2) continue;
  const k = [...owners].sort().join('|');
  if (!riverSet.has(k)) continue;
  (riverSegs[k] ||= []).push(key.split('|'));
}
for (const [k, segs] of Object.entries(riverSegs)) {
  rivers.push({ pair: k.split('|'), path: segs.map(([a, b]) => `M${a}L${b}`).join('') });
}
for (const k of riverSet) if (!riverSegs[k]) console.warn('river pair without border', k);

// Invasion zones (hand placed, projected px) --------------------------------------
function band(pts) { return 'M' + pts.map(p => p.map(v => v.toFixed(1)).join(',')).join('L') + 'Z'; }
const zones = [];
function zone(id, faction, pts, touches, label) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  zones.push({ id, faction, path: band(pts), label: label || [Math.round(cx), Math.round(cy)], touches });
}
const regionById = Object.fromEntries(regions.map(r => [r.id, r]));
console.log('coastal bboxes');
for (const id of ['WAW', 'OR', 'CAN', 'CAC', 'CAS', 'AZ', 'NM', 'TXW', 'TXS', 'TXE', 'ME', 'NNE', 'MA', 'CTRI', 'NYC', 'NJ', 'CHES', 'VA', 'NC', 'FLS', 'FLN', 'GA', 'SC']) console.log(id, regionById[id].bbox, regionById[id].label);

const outFile = new URL('../src/data/map.json', import.meta.url);
mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
const zoneDefs = JSON.parse(readFileSync(new URL('./zones.json', import.meta.url), 'utf8'));
for (const z of zoneDefs) zone(z.id, z.faction, z.pts, z.touches);
for (const z of zones) for (const t of z.touches) if (!regionById[t]) throw new Error('bad zone touch ' + t);

writeFileSync(outFile, JSON.stringify({
  regions,
  adjacency: Object.fromEntries(Object.entries(adj).map(([k, v]) => [k, [...v].sort()])),
  rivers, zones,
}));
console.log('regions', regions.length, 'cities', regions.filter(r => r.city).length);
for (const r of regions) console.log(r.id.padEnd(5), r.terrain[0], r.area.toString().padStart(6), r.inner.toString().padStart(5), [...adj[r.id]].join(' '));
