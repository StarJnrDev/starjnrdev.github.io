// The city map (M1 of the map): a game's map, in three parts.
// - The mini-map: round, centred on you (or on what the camera is looking at), turning as you turn so the way you
//   face is always up. The city is drawn from above as a real map (asphalt with its markings and crossings,
//   pavements, squares and lawns, buildings standing out with their shadows and doors, the canal and the bay,
//   the bridges, trees and every house), with everyone, the traffic, needs, problems, stalls and your waypoint
//   live on top, a compass ring, zoom, and where you are written underneath.
// - The compass bar across the top at street level: your heading, and your waypoint with how far it is.
// - The full map (M, or a tap on the mini-map): pan and zoom, places and streets named, grid squares (A1 to H3),
//   a legend whose layers switch on and off, and a card for whatever you pick, with Set waypoint, Walk there and
//   Look there. A waypoint shows in the city as a beam of light you can walk to.
// Everything from the city is set with textContent. Sizes are in world units (2.5 m each) unless said.
import * as THREE from 'three';

const METRES = 2.5;
const C = {
  outside: '#0a1117', grid: 'rgba(120,160,190,0.06)', grass: '#1f2f26', grassDot: 'rgba(120,170,120,0.07)', pavement: '#2c343a',
  square: '#343d44', floor: '#262e34', road: '#3c4349', kerb: '#59636b', dash: '#c7b267', zebra: 'rgba(230,234,236,0.55)',
  water: '#12405e', waterEdge: '#3f8db3', stone: '#8a847a', deck: '#8a6744', rail: '#d9d2c4', tree: '#2d5638', treeTop: '#3f7a4c',
  building: '#404c56', roof: '#4d5b66', wall: '#9fb2bf', door: '#00e5a0', house: '#5a4c46', houseEdge: '#b39a8a', shadow: 'rgba(0,0,0,0.42)',
  lamp: '#ffcf7a', plot: 'rgba(150,170,185,0.35)', sea: '#0d2f46', hatch: 'rgba(0,0,0,0.5)',
};
const GRID = 8; // grid squares are 8 by 8 board squares: A1 is the north-west corner
const ZOOMS = [10, 18, 30, 52]; // the mini-map's reach (world units from its middle to its edge)

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const inArea = (a, x, y) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;
const metres = (u) => { const m = u * METRES; return m < 1000 ? `${Math.max(1, Math.round(m / 5) * 5)} m` : `${(m / 1000).toFixed(1)} km`; };

/** What each board square is, for drawing: road, water, bridge, wall, door, floor, pavement, square or grass (trees stand on grass). */
function tileKinds(map) {
  const { rows, places } = map;
  const at = (x, y) => rows[y]?.[x];
  const near = (x, y, set) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([dx, dy]) => set.includes(at(x + dx, y + dy) ?? ''));
  return rows.map((row, y) => [...row].map((ch, x) => {
    if (ch === '=') return 'road';
    if (ch === '~') return 'water';
    if (ch === '%') return 'bridge';
    if (ch === '#') return 'wall';
    if (ch === 'D') return 'door';
    const place = places.find((p) => inArea(p.area, x, y));
    if (place?.building) return 'floor';
    if (near(x, y, '=#D')) return 'pavement';
    if (place && !place.homes && !/homes|gardens/.test(place.id)) return 'square';
    return 'grass';
  }));
}

/**
 * @param {{ map: any, L: any, scene: THREE.Scene, toWorld: Function, makeLabel: (text: string) => THREE.Object3D & { element: HTMLElement },
 *   root: HTMLElement, mini: HTMLCanvasElement, where: HTMLElement, compass: HTMLElement,
 *   live: () => { agents: any[], views: Map<string, any>, me: string | null, needs: any[], problems: any[], stalls: any[], vehicles: any[], houses: { x0: number, x1: number, z0: number, z1: number }[] },
 *   here: () => THREE.Vector3, heading: () => number, streetLevel: () => boolean, closedAt: (x: number, y: number) => boolean,
 *   onLook: (gx: number, gy: number) => void, onWalk: null | ((target: { x: number, y: number, place?: string }) => Promise<void>),
 *   colorOf: (c: string) => string, severityColors: string[], animated: Function[], calm: () => boolean, onArrive?: () => void }} opts
 */
export function createCityMap(opts) {
  const { map, L, scene, toWorld, root, mini, where, compass, live, here, heading, streetLevel, closedAt, colorOf, severityColors, animated, calm } = opts;
  const W = map.width, H = map.height;
  const kinds = tileKinds(map);
  // Every square's edges in the world, worked out once.
  const xs = Array.from({ length: W + 1 }, (_, i) => L.x(i - 0.5)), zs = Array.from({ length: H + 1 }, (_, i) => L.z(i - 0.5));
  const rect = (x, y, w = 1, h = 1) => ({ x0: xs[x], z0: zs[y], x1: xs[x + w] ?? L.x(x + w - 0.5), z1: zs[y + h] ?? L.z(y + h - 0.5) });
  // The world the map shows: the city and a margin of the land round it, down to the sea in the south.
  const B = { x0: L.left - 12, x1: L.right + 12, z0: L.top - 10, z1: L.bottom + 36 };
  const seaZ = L.bottom + 25;

  // ---------------------------------------------------------------- settings (remembered in this browser)
  const saved = (() => { try { return JSON.parse(localStorage.getItem('aicity-map') || '{}'); } catch { return {}; } })();
  const layers = { people: saved.people !== false, traffic: saved.traffic !== false, needs: saved.needs !== false, problems: saved.problems !== false, stalls: saved.stalls !== false, labels: saved.labels !== false };
  let rotate = saved.rotate !== false;
  let zoom = Number.isInteger(saved.zoom) ? Math.max(0, Math.min(ZOOMS.length - 1, saved.zoom)) : 1;
  let waypoint = saved.waypoint && Number.isFinite(saved.waypoint.x) ? saved.waypoint : null;
  const save = () => { try { localStorage.setItem('aicity-map', JSON.stringify({ ...layers, rotate, zoom, waypoint })); } catch { /* private mode */ } };

  // ---------------------------------------------------------------- drawing the city (world units; ctx already transformed)
  function paintCity(g, px, { detail = false } = {}) {
    const line = (w) => w / px; // a line w pixels wide, whatever the zoom
    g.fillStyle = C.outside;
    g.fillRect(B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0);
    // Faint survey grid outside the city, every 4 units.
    g.strokeStyle = C.grid; g.lineWidth = line(1);
    g.beginPath();
    for (let x = Math.ceil(B.x0 / 4) * 4; x < B.x1; x += 4) { g.moveTo(x, B.z0); g.lineTo(x, B.z1); }
    for (let z = Math.ceil(B.z0 / 4) * 4; z < B.z1; z += 4) { g.moveTo(B.x0, z); g.lineTo(B.x1, z); }
    g.stroke();
    // The sea, and the roads running out of town.
    g.fillStyle = C.sea; g.fillRect(B.x0, seaZ, B.x1 - B.x0, B.z1 - seaZ);
    g.strokeStyle = 'rgba(90,150,190,0.18)'; g.lineWidth = line(1);
    for (let z = seaZ + 1.5; z < B.z1; z += 2.2) { g.beginPath(); for (let x = B.x0; x < B.x1; x += 1.2) g.lineTo(x, z + Math.sin(x * 0.9 + z) * 0.18); g.stroke(); }
    for (const y of L.roadRows) {
      const r = rect(0, y);
      g.fillStyle = C.road; g.fillRect(B.x0, r.z0, L.left - B.x0, r.z1 - r.z0); g.fillRect(L.right, r.z0, B.x1 - L.right, r.z1 - r.z0);
    }
    for (const x of L.roadCols) {
      const r = rect(x, 0);
      if (map.rows[0][x] === '=') { g.fillStyle = C.road; g.fillRect(r.x0, B.z0, r.x1 - r.x0, L.top - B.z0); }
      if (map.rows[H - 1][x] === '=') { g.fillStyle = C.road; g.fillRect(r.x0, L.bottom, r.x1 - r.x0, seaZ - 2 - L.bottom); }
    }
    // The ground, square by square.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = kinds[y][x], r = rect(x, y);
      g.fillStyle = k === 'road' ? C.road : k === 'water' ? C.water : k === 'bridge' ? C.water : k === 'floor' || k === 'wall' || k === 'door' ? C.floor : C[k] ?? C.grass;
      g.fillRect(r.x0, r.z0, r.x1 - r.x0 + line(0.6), r.z1 - r.z0 + line(0.6));
      if (k === 'grass' && detail) { g.fillStyle = C.grassDot; for (let i = 0; i < 3; i++) g.fillRect(r.x0 + ((x * 7 + i * 5) % 13) / 13 * (r.x1 - r.x0), r.z0 + ((y * 5 + i * 3) % 11) / 11 * (r.z1 - r.z0), line(1.5), line(1.5)); }
    }
    // The canal runs on out of town to its sea lock.
    if (map.canal) {
      const c = rect(map.canal.x, map.canal.y0, map.canal.w, 1);
      g.fillStyle = C.water; g.fillRect(c.x0, L.bottom, c.x1 - c.x0, seaZ - L.bottom);
      g.fillStyle = C.stone; g.fillRect(c.x0 - 0.1, seaZ - 0.2, c.x1 - c.x0 + 0.2, 0.4);
    }
    // Kerbs where the road meets the pavement, and the water's edge.
    g.lineWidth = line(1.2);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = kinds[y][x];
      if (k !== 'road' && k !== 'water') continue;
      const r = rect(x, y);
      g.strokeStyle = k === 'road' ? C.kerb : map.canal && x >= map.canal.x && x < map.canal.x + map.canal.w ? C.stone : C.waterEdge;
      g.beginPath();
      const other = (dx, dy) => { const o = kinds[y + dy]?.[x + dx]; return o !== undefined && o !== k && !(k === 'water' && o === 'bridge') && !(k === 'road' && o === 'bridge'); };
      if (other(0, -1)) { g.moveTo(r.x0, r.z0); g.lineTo(r.x1, r.z0); }
      if (other(0, 1)) { g.moveTo(r.x0, r.z1); g.lineTo(r.x1, r.z1); }
      if (other(-1, 0)) { g.moveTo(r.x0, r.z0); g.lineTo(r.x0, r.z1); }
      if (other(1, 0)) { g.moveTo(r.x1, r.z0); g.lineTo(r.x1, r.z1); }
      g.stroke();
    }
    // Road markings: a dashed line down the middle, and zebra crossings beside each junction.
    const junction = (x, y) => L.roadRows.has(y) && L.roadCols.has(x);
    g.strokeStyle = C.dash; g.lineWidth = line(1.4); g.setLineDash([0.9, 0.9]);
    for (const y of L.roadRows) { const r = rect(0, y), mid = (r.z0 + r.z1) / 2; g.beginPath(); g.moveTo(B.x0, mid); g.lineTo(B.x1, mid); g.stroke(); }
    for (const x of L.roadCols) { const r = rect(x, 0), mid = (r.x0 + r.x1) / 2; g.beginPath(); g.moveTo(mid, B.z0); g.lineTo(mid, seaZ - 2); g.stroke(); }
    g.setLineDash([]);
    // Junction boxes cleared of the dashes, then the crossings.
    for (const y of L.roadRows) for (const x of L.roadCols) {
      const r = rect(x, y);
      g.fillStyle = C.road; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
      g.fillStyle = C.zebra;
      const stripes = (alongX, a0, a1, b0, b1) => { for (let t = a0 + 0.15; t < a1 - 0.2; t += 0.42) alongX ? g.fillRect(t, b0, 0.2, b1 - b0) : g.fillRect(b0, t, b1 - b0, 0.2); };
      if (kinds[y - 1]?.[x] === 'road' && !junction(x, y - 1)) stripes(true, r.x0, r.x1, r.z0 - 0.9, r.z0 - 0.15);
      if (kinds[y + 1]?.[x] === 'road' && !junction(x, y + 1)) stripes(true, r.x0, r.x1, r.z1 + 0.15, r.z1 + 0.9);
      if (kinds[y]?.[x - 1] === 'road' && !junction(x - 1, y)) stripes(false, r.z0, r.z1, r.x0 - 0.9, r.x0 - 0.15);
      if (kinds[y]?.[x + 1] === 'road' && !junction(x + 1, y)) stripes(false, r.z0, r.z1, r.x1 + 0.15, r.x1 + 0.9);
    }
    // Land plots, dashed.
    g.strokeStyle = C.plot; g.lineWidth = line(1); g.setLineDash([line(4), line(3)]);
    for (const p of map.plots ?? []) { if (!p.area) continue; const r = rect(p.area.x, p.area.y, p.area.w, p.area.h); g.strokeRect(r.x0 + 0.1, r.z0 + 0.1, r.x1 - r.x0 - 0.2, r.z1 - r.z0 - 0.2); }
    g.setLineDash([]);
    // Bridges: stone parapets on the road bridges, timber decks and rails on the footbridges.
    for (const b of map.bridges ?? []) {
      const r = rect(b.x, b.y, b.w, b.h);
      if (b.kind === 'road') {
        g.strokeStyle = C.rail; g.lineWidth = line(2);
        g.beginPath(); g.moveTo(r.x0 - 0.5, r.z0 + 0.1); g.lineTo(r.x1 + 0.5, r.z0 + 0.1); g.moveTo(r.x0 - 0.5, r.z1 - 0.1); g.lineTo(r.x1 + 0.5, r.z1 - 0.1); g.stroke();
      } else {
        const along = b.axis === 'x';
        const inset = along ? 0.05 : Math.max(0.05, (r.x1 - r.x0 - 1.4) / 2);
        const d = along ? { x0: r.x0 - 0.25, x1: r.x1 + 0.25, z0: r.z0 + inset, z1: r.z1 - inset } : { x0: r.x0 + inset, x1: r.x1 - inset, z0: r.z0 - 0.2, z1: r.z1 + 0.2 };
        g.fillStyle = C.shadow; g.fillRect(d.x0 + 0.15, d.z0 + 0.15, d.x1 - d.x0, d.z1 - d.z0);
        g.fillStyle = C.deck; g.fillRect(d.x0, d.z0, d.x1 - d.x0, d.z1 - d.z0);
        g.strokeStyle = 'rgba(40,25,12,0.5)'; g.lineWidth = line(0.8);
        g.beginPath();
        if (along) for (let x = d.x0 + 0.25; x < d.x1; x += 0.25) { g.moveTo(x, d.z0); g.lineTo(x, d.z1); }
        else for (let z = d.z0 + 0.25; z < d.z1; z += 0.25) { g.moveTo(d.x0, z); g.lineTo(d.x1, z); }
        g.stroke();
        g.strokeStyle = C.rail; g.lineWidth = line(1.6);
        g.strokeRect(d.x0, d.z0, d.x1 - d.x0, d.z1 - d.z0);
      }
    }
    // Buildings stand out: a shadow to the south-east, the walls as a lighter rim, a roof, and the doors lit.
    const buildings = map.places.filter((p) => p.building).map((p) => ({ p, r: rect(p.area.x - 1, p.area.y - 1, p.area.w + 2, p.area.h + 2) }));
    for (const p of map.places.filter((q) => q.flats)) buildings.push({ p, r: rect(p.area.x, Math.round(p.flats.door.y - 3), p.area.w, 3) });
    for (const { r } of buildings) { g.fillStyle = C.shadow; g.fillRect(r.x0 + 0.45, r.z0 + 0.45, r.x1 - r.x0, r.z1 - r.z0); }
    for (const { p, r } of buildings) {
      g.fillStyle = C.building; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
      g.fillStyle = C.roof; g.fillRect(r.x0 + 0.35, r.z0 + 0.35, r.x1 - r.x0 - 0.7, r.z1 - r.z0 - 0.7);
      g.strokeStyle = p.opensLater ? '#5b6670' : C.wall; g.lineWidth = line(1.6);
      g.strokeRect(r.x0 + line(1), r.z0 + line(1), r.x1 - r.x0 - line(2), r.z1 - r.z0 - line(2));
      if (detail) { // roof plant: a couple of vents
        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(r.x0 + (r.x1 - r.x0) * 0.2, r.z0 + (r.z1 - r.z0) * 0.3, 0.8, 0.5);
        g.fillRect(r.x0 + (r.x1 - r.x0) * 0.65, r.z0 + (r.z1 - r.z0) * 0.55, 0.6, 0.6);
      }
    }
    g.strokeStyle = C.door; g.lineWidth = line(2.4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (kinds[y][x] !== 'door') continue;
      const r = rect(x, y);
      const vertical = kinds[y - 1]?.[x] === 'wall' || kinds[y + 1]?.[x] === 'wall';
      g.beginPath();
      if (vertical) { g.moveTo((r.x0 + r.x1) / 2, r.z0); g.lineTo((r.x0 + r.x1) / 2, r.z1); } else { g.moveTo(r.x0, (r.z0 + r.z1) / 2); g.lineTo(r.x1, (r.z0 + r.z1) / 2); }
      g.stroke();
    }
    // Trees: a crown with the light on its north-west side, and its shadow.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (map.rows[y][x] !== 'T') continue;
      const cx = L.x(x), cz = L.z(y), rr = 0.55 + ((x * 13 + y * 7) % 5) * 0.05;
      g.fillStyle = C.shadow; g.beginPath(); g.arc(cx + 0.3, cz + 0.3, rr, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.tree; g.beginPath(); g.arc(cx, cz, rr, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.treeTop; g.beginPath(); g.arc(cx - rr * 0.25, cz - rr * 0.25, rr * 0.55, 0, Math.PI * 2); g.fill();
    }
    // Street lamps (close up).
    if (detail) { g.fillStyle = C.lamp; for (const l of map.lamps ?? []) { const p = toWorld(l.x, l.y); g.beginPath(); g.arc(p.x, p.z, 0.09, 0, Math.PI * 2); g.fill(); } }
    // Districts not open yet: shaded and hatched.
    for (const d of map.districts ?? []) {
      if (!closedAt(d.area.x, d.area.y)) continue;
      const r = rect(d.area.x, d.area.y, d.area.w, d.area.h);
      g.fillStyle = 'rgba(3,6,9,0.6)'; g.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0);
      g.save(); g.beginPath(); g.rect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); g.clip();
      g.strokeStyle = C.hatch; g.lineWidth = line(2);
      g.beginPath(); for (let t = r.x0 - (r.z1 - r.z0); t < r.x1; t += 1.2) { g.moveTo(t, r.z1); g.lineTo(t + (r.z1 - r.z0), r.z0); } g.stroke();
      g.restore();
    }
  }

  /** Each house, as its roof seen from above (they come and go, so drawn live). */
  function paintHouses(g, px, houses) {
    for (const h of houses) { g.fillStyle = C.shadow; g.fillRect(h.x0 + 0.25, h.z0 + 0.25, h.x1 - h.x0, h.z1 - h.z0); }
    for (const h of houses) {
      g.fillStyle = C.house; g.fillRect(h.x0, h.z0, h.x1 - h.x0, h.z1 - h.z0);
      g.strokeStyle = C.houseEdge; g.lineWidth = 1.2 / px; g.strokeRect(h.x0, h.z0, h.x1 - h.x0, h.z1 - h.z0);
      // The ridge of the roof, along its longer side.
      g.beginPath();
      if (h.x1 - h.x0 >= h.z1 - h.z0) { g.moveTo(h.x0 + 0.15, (h.z0 + h.z1) / 2); g.lineTo(h.x1 - 0.15, (h.z0 + h.z1) / 2); } else { g.moveTo((h.x0 + h.x1) / 2, h.z0 + 0.15); g.lineTo((h.x0 + h.x1) / 2, h.z1 - 0.15); }
      g.stroke();
    }
  }

  // The mini-map's picture of the city, drawn once (and again if a district opens).
  const BASE_PX = 9;
  let base = null, baseKey = '';
  function ensureBase() {
    const key = (map.districts ?? []).map((d) => closedAt(d.area.x, d.area.y)).join();
    if (base && key === baseKey) return;
    baseKey = key;
    base = document.createElement('canvas');
    base.width = Math.ceil((B.x1 - B.x0) * BASE_PX);
    base.height = Math.ceil((B.z1 - B.z0) * BASE_PX);
    const g = base.getContext('2d');
    g.setTransform(BASE_PX, 0, 0, BASE_PX, -B.x0 * BASE_PX, -B.z0 * BASE_PX);
    paintCity(g, BASE_PX, { detail: true });
  }

  // ---------------------------------------------------------------- a view: where its middle is, how big, which way up
  function viewOf(w, h, cx, cz, scale, rot) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return {
      w, h, cx, cz, scale, rot,
      toScreen: (x, z) => { const dx = (x - cx) * scale, dz = (z - cz) * scale; return [w / 2 + dx * c - dz * s, h / 2 + dx * s + dz * c]; },
      toWorld: (sx, sy) => { const dx = sx - w / 2, dy = sy - h / 2; return [cx + (dx * c + dy * s) / scale, cz + (-dx * s + dy * c) / scale]; },
      apply: (g, dpr = 1) => { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(w / 2, h / 2); g.rotate(rot); g.scale(scale, scale); g.translate(-cx, -cz); },
    };
  }

  /** Everything that moves, drawn on a view: traffic, houses (world-sized), then people and markers (screen-sized). */
  function paintLive(g, v, dpr, { big = false } = {}) {
    const d = live();
    v.apply(g, dpr);
    paintHouses(g, v.scale, d.houses);
    if (layers.traffic) {
      for (const car of d.vehicles) {
        const hl = car.length / 2, hw = (car.width ?? 0.8) / 2;
        g.save(); g.translate(car.x, car.z); g.rotate(-car.yaw);
        g.fillStyle = car.bus ? '#2fb6a8' : '#c9d1d6'; g.fillRect(-hw, -hl, hw * 2, hl * 2);
        g.fillStyle = 'rgba(10,20,28,0.65)'; g.fillRect(-hw * 0.75, hl * 0.15, hw * 1.5, hl * 0.4); // windscreen at the front
        g.restore();
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const icon = big ? 1.25 : 1;
    const dot = (x, z) => v.toScreen(x, z);
    if (layers.stalls) for (const st of d.stalls) {
      const p = toWorld(st.site.x, st.site.y), [x, y] = dot(p.x, p.z);
      g.fillStyle = '#ff8a3d'; g.strokeStyle = '#1b0d03'; g.lineWidth = 1;
      g.fillRect(x - 3.2 * icon, y - 3.2 * icon, 6.4 * icon, 6.4 * icon); g.strokeRect(x - 3.2 * icon, y - 3.2 * icon, 6.4 * icon, 6.4 * icon);
    }
    if (layers.needs) for (const n of d.needs) {
      if (n.status !== 'open') continue;
      const p = toWorld(n.x, n.y), [x, y] = dot(p.x, p.z), r = 5 * icon;
      g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
      g.fillStyle = '#8fd3ff'; g.fill(); g.strokeStyle = '#04121c'; g.lineWidth = 1.2; g.stroke();
    }
    if (layers.problems) {
      const pulse = calm() ? 0 : (Math.sin(performance.now() / 260) + 1) / 2;
      for (const pr of d.problems) {
        const p = toWorld(pr.x, pr.y), [x, y] = dot(p.x, p.z), r = 5.2 * icon;
        const col = severityColors[pr.severity] ?? '#ff4d4d';
        g.beginPath(); g.arc(x, y, r + 3 + pulse * 4, 0, Math.PI * 2); g.strokeStyle = col; g.globalAlpha = 0.45 * (1 - pulse); g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1;
        g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.9, y + r * 0.65); g.lineTo(x - r * 0.9, y + r * 0.65); g.closePath();
        g.fillStyle = col; g.fill(); g.strokeStyle = '#1a0505'; g.lineWidth = 1.2; g.stroke();
      }
    }
    if (layers.people) for (const a of d.agents) {
      if (a.name === d.me) continue;
      const view = d.views.get(a.name);
      if (!view?.group.visible) continue;
      const p = view.group.position, [x, y] = dot(p.x, p.z);
      const col = a.status === 'asleep' ? '#4e6070' : colorOf(a.color);
      g.beginPath(); g.arc(x, y, 3.3 * icon, 0, Math.PI * 2);
      if (a.kind === 'human') { g.fillStyle = 'rgba(5,10,14,0.8)'; g.fill(); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); }
      else { g.fillStyle = col; g.fill(); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.stroke(); }
    }
    // Your waypoint.
    if (waypoint) {
      const p = toWorld(waypoint.x, waypoint.y), [x, y] = dot(p.x, p.z);
      pin(g, x, y, 1.1 * icon);
    }
  }

  /** A waypoint pin: a gold drop with a dark dot, its point on the spot. */
  function pin(g, x, y, s = 1) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-7, -9, -7, -17, 0, -17); g.bezierCurveTo(7, -17, 7, -9, 0, 0); g.closePath();
    g.fillStyle = '#ffd166'; g.fill(); g.strokeStyle = '#3a2a00'; g.lineWidth = 1.4; g.stroke();
    g.beginPath(); g.arc(0, -11, 2.6, 0, Math.PI * 2); g.fillStyle = '#3a2a00'; g.fill();
    g.restore();
  }

  /** You (or the camera): an arrow the way you face. */
  function arrow(g, x, y, ang, s = 1) {
    g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6.5, 7); g.lineTo(0, 3.5); g.lineTo(-6.5, 7); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = '#00c8ff'; g.lineWidth = 1.6; g.stroke();
    g.restore();
  }

  // ---------------------------------------------------------------- where am I (in words)
  function whereIs(gx, gy) {
    const x = Math.round(gx), y = Math.round(gy);
    const bridge = (map.bridges ?? []).find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
    const place = map.places.find((p) => inArea(p.area, x, y) || (p.building && inArea({ x: p.area.x - 1, y: p.area.y - 1, w: p.area.w + 2, h: p.area.h + 2 }, x, y)));
    const streets = (map.streets ?? []).filter((s) => (s.axis === 'row' ? s.at === y : s.at === x) && map.rows[y]?.[x] === '=');
    const district = (map.districts ?? []).find((d) => inArea(d.area, x, y));
    const name = bridge ? bridge.name.replace(/^the /, 'The ') : place?.name ?? (streets.length === 2 ? `${streets[0].name} & ${streets[1].name}` : streets[0]?.name)
      ?? (map.canal && x >= map.canal.x && x < map.canal.x + map.canal.w ? map.canal.name.replace(/^the /, 'The ') : null);
    const area = district?.name ?? 'Old Town';
    const grid = `${String.fromCharCode(65 + Math.max(0, Math.min(7, Math.floor(x / GRID))))}${Math.max(1, Math.min(3, Math.floor(y / GRID) + 1))}`;
    return { name: name ?? (x < 0 || y < 0 || x >= W || y >= H ? 'Outside the city' : area), area, grid, place, street: streets[0] ?? null };
  }

  // ---------------------------------------------------------------- the mini-map
  const miniG = mini.getContext('2d');
  let whereText = '';
  function drawMini() {
    ensureBase();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = Math.round(mini.clientWidth || 180);
    if (mini.width !== size * dpr) { mini.width = mini.height = size * dpr; }
    const c = here();
    const head = heading();
    const reach = ZOOMS[zoom];
    const v = viewOf(size, size, c.x, c.z, (size / 2) / reach, rotate ? -head : 0);
    const g = miniG;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, mini.width, mini.height);
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2); g.clip();
    v.apply(g, dpr);
    g.imageSmoothingQuality = 'high';
    g.drawImage(base, B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0);
    paintLive(g, v, dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // A soft vignette toward the rim.
    const vg = g.createRadialGradient(size / 2, size / 2, size * 0.32, size / 2, size / 2, size / 2);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = vg; g.fillRect(0, 0, size, size);
    g.restore();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // You: in the middle, facing up (or your way, north up). Watching, the camera's view as a cone.
    const ang = rotate ? 0 : head;
    if (!streetLevel()) {
      g.save(); g.translate(size / 2, size / 2); g.rotate(ang);
      const cone = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.42);
      cone.addColorStop(0, 'rgba(0,200,255,0.28)'); cone.addColorStop(1, 'rgba(0,200,255,0)');
      g.fillStyle = cone; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, size * 0.42, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.closePath(); g.fill();
      g.restore();
    }
    arrow(g, size / 2, size / 2, ang, 0.95);
    // The waypoint off the edge: an arrow on the rim pointing to it, with how far.
    if (waypoint) {
      const p = toWorld(waypoint.x, waypoint.y), [sx, sy] = v.toScreen(p.x, p.z);
      const dx = sx - size / 2, dy = sy - size / 2, r = Math.hypot(dx, dy);
      if (r > size / 2 - 10) {
        const a = Math.atan2(dy, dx), rr = size / 2 - 11;
        g.save(); g.translate(size / 2 + Math.cos(a) * rr, size / 2 + Math.sin(a) * rr); g.rotate(a + Math.PI / 2);
        g.beginPath(); g.moveTo(0, -7); g.lineTo(6, 5); g.lineTo(-6, 5); g.closePath(); g.fillStyle = '#ffd166'; g.fill(); g.strokeStyle = '#3a2a00'; g.lineWidth = 1.2; g.stroke();
        g.restore();
      }
    }
    // The rim and its compass letters.
    g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1.5, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(160,220,255,0.45)'; g.lineWidth = 2; g.stroke();
    g.font = `700 ${Math.round(size * 0.065)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [k, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) {
      const t = a + (rotate ? -head : 0), rr = size / 2 - size * 0.07;
      const x = size / 2 + Math.sin(t) * rr, y = size / 2 - Math.cos(t) * rr;
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.arc(x, y, size * 0.055, 0, Math.PI * 2); g.fill();
      g.fillStyle = k === 'N' ? '#ff5d5d' : '#e6eef3'; g.fillText(k, x, y + 0.5);
    }
    // Where you are, in words (changes rarely, so only set when it does).
    const w = whereIs(L.gx(c.x), L.gy(c.z));
    const text = `${w.name}${w.name !== w.area && w.area !== 'Old Town' ? ` · ${w.area}` : ''}`;
    if (text !== whereText) { whereText = text; where.replaceChildren(el('b', '', w.name), el('span', '', ` ${w.grid}${w.name !== w.area ? ` · ${w.area}` : ''}`)); }
    drawCompass(head);
  }

  // ---------------------------------------------------------------- the compass bar (street level)
  const strip = el('canvas', 'compass-strip');
  compass.replaceChildren(strip);
  const sg = strip.getContext('2d');
  function drawCompass(head) {
    compass.hidden = !streetLevel();
    if (compass.hidden) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(strip.clientWidth || 360), h = Math.round(strip.clientHeight || 34);
    if (strip.width !== w * dpr || strip.height !== h * dpr) { strip.width = w * dpr; strip.height = h * dpr; }
    const g = sg;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const span = Math.PI * 0.75; // 135 degrees across the bar
    const deg = ((head * 180 / Math.PI) % 360 + 360) % 360;
    const xOf = (a) => { let d = a - head; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d) > span / 2 ? null : w / 2 + (d / span) * w; };
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    // Where the waypoint sits on the bar (its distance takes the place of the numbers there).
    let wx = null, wOff = false, wDist = '';
    if (waypoint) {
      const c = here(), p = toWorld(waypoint.x, waypoint.y);
      const a = Math.atan2(p.x - c.x, -(p.z - c.z));
      wx = xOf(a);
      if (wx === null) { wOff = true; let d = a - head; d = Math.atan2(Math.sin(d), Math.cos(d)); wx = d > 0 ? w - 12 : 12; }
      wDist = metres(Math.hypot(p.x - c.x, p.z - c.z));
    }
    for (let a = 0; a < 360; a += 5) {
      const x = xOf(a * Math.PI / 180);
      if (x === null) continue;
      const card = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[a];
      const fade = 1 - Math.abs(x - w / 2) / (w / 2);
      g.globalAlpha = 0.25 + 0.75 * fade;
      g.fillStyle = '#e6eef3';
      const clear = wx === null || Math.abs(x - wx) > 24;
      if (card && clear) { g.font = `700 ${card.length === 1 ? 13 : 11}px system-ui, sans-serif`; g.fillStyle = card === 'N' ? '#ff6b6b' : '#ffffff'; g.fillText(card, x, h - 8); }
      else if (a % 15 === 0 && clear) { g.font = '600 9px system-ui, sans-serif'; g.fillText(String(a), x, h - 9); }
      g.fillRect(x - 0.5, 3, 1, a % 15 === 0 ? 7 : 4);
    }
    g.globalAlpha = 1;
    // The waypoint on the bar, with its distance.
    if (wx !== null) {
      g.fillStyle = '#ffd166';
      g.beginPath(); g.moveTo(wx, 14); g.lineTo(wx + 5, 8); g.lineTo(wx, 2); g.lineTo(wx - 5, 8); g.closePath(); g.fill();
      g.font = '800 10px system-ui, sans-serif'; g.fillText(wDist, Math.max(18, Math.min(w - 18, wx)), h - 8);
      if (wOff) { g.font = '800 13px system-ui, sans-serif'; g.fillText(wx > w / 2 ? '›' : '‹', wx + (wx > w / 2 ? 9 : -9), 13); }
    }
    // The heading in the middle.
    g.fillStyle = '#00e1ff'; g.fillRect(w / 2 - 1, 0, 2, 12);
    compass.dataset.heading = String(Math.round(deg) % 360);
  }

  // ---------------------------------------------------------------- the 3D waypoint: a beam of light, a ring, how far
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 16, 16, 1, true), beamMat);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
  const marker = new THREE.Group();
  marker.add(beam, ring);
  beam.position.y = 8;
  ring.position.y = 0.03;
  const tag = opts.makeLabel('');
  tag.element.className = 'waypoint-tag';
  tag.position.y = 1.6;
  marker.add(tag);
  marker.visible = false;
  scene.add(marker);
  let arrivedAt = 0;
  animated.push((t) => {
    marker.visible = !!waypoint;
    if (!waypoint) return;
    const p = toWorld(waypoint.x, waypoint.y);
    marker.position.set(p.x, 0, p.z);
    const s = 1 + (calm() ? 0 : 0.15 * Math.sin(t * 3));
    ring.scale.set(s, 1, s);
    const c = here(), d = Math.hypot(p.x - c.x, p.z - c.z);
    tag.element.textContent = `◆ ${waypoint.label ?? 'Waypoint'} · ${metres(d)}`;
    // Walked there: done.
    if (streetLevel() && d < 0.9 && performance.now() - arrivedAt > 2000) { arrivedAt = performance.now(); opts.onArrive?.(waypoint); setWaypoint(null); }
  });

  function setWaypoint(w) {
    waypoint = w ? { x: Math.round(w.x), y: Math.round(w.y), label: w.label ?? null } : null;
    save();
    if (bigOpen) drawBig();
  }

  // ---------------------------------------------------------------- the full map
  let bigOpen = false;
  const big = el('div', 'city-map');
  big.setAttribute('role', 'dialog');
  big.setAttribute('aria-label', 'City map');
  big.hidden = true;
  const head = el('div', 'cm-head');
  const title = el('div', 'cm-title');
  title.append(el('b', '', 'AI CITY'), el('span', '', 'City map'));
  const closeBtn = el('button', 'cm-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close the map (M)');
  closeBtn.title = 'Close (M or Esc)';
  head.append(title, el('span', 'cm-keys', 'Drag to move · scroll or pinch to zoom · click a place'), closeBtn);
  const stage = el('div', 'cm-stage');
  const bigCanvas = el('canvas', 'cm-canvas');
  bigCanvas.setAttribute('aria-label', 'The city from above');
  const zoomBox = el('div', 'cm-zoom');
  const zin = el('button', '', '+'), zout = el('button', '', '−'), zfit = el('button', '', '⤢');
  for (const [b, t] of [[zin, 'Zoom in'], [zout, 'Zoom out'], [zfit, 'The whole city']]) { b.type = 'button'; b.title = t; b.setAttribute('aria-label', t); zoomBox.append(b); }
  const legend = el('div', 'cm-legend');
  const LAYERS = [['people', 'People', 'mk-circle'], ['traffic', 'Traffic', 'mk-car'], ['needs', 'Needs', 'mk-diamond'], ['problems', 'Problems', 'mk-triangle'], ['stalls', 'Stalls', 'mk-square'], ['labels', 'Names', 'mk-text']];
  const layerBtns = LAYERS.map(([k, label, mk]) => {
    const b = el('button', 'cm-layer');
    b.type = 'button';
    b.append(el('span', `mk ${mk}`), el('span', '', label));
    b.setAttribute('aria-pressed', String(layers[k]));
    b.addEventListener('click', () => { layers[k] = !layers[k]; b.setAttribute('aria-pressed', String(layers[k])); save(); drawBig(); });
    return b;
  });
  const rotBtn = el('button', 'cm-layer cm-rotate');
  rotBtn.type = 'button';
  const showRot = () => { rotBtn.replaceChildren(el('span', 'mk mk-compass'), el('span', '', rotate ? 'Mini-map turns with you' : 'Mini-map: north up')); rotBtn.setAttribute('aria-pressed', String(rotate)); };
  showRot();
  rotBtn.addEventListener('click', () => { rotate = !rotate; save(); showRot(); });
  const wpBtn = el('button', 'cm-layer cm-clear');
  wpBtn.type = 'button';
  wpBtn.append(el('span', 'mk mk-pin'), el('span', '', 'Clear waypoint'));
  wpBtn.addEventListener('click', () => { setWaypoint(null); showCard(null); });
  legend.append(el('b', 'cm-legend-title', 'Show'), ...layerBtns, el('b', 'cm-legend-title', 'Map'), rotBtn, wpBtn);
  const card = el('div', 'cm-card');
  card.hidden = true;
  stage.append(bigCanvas, zoomBox, legend, card);
  big.append(head, stage);
  root.append(big);

  const bigView = { cx: (L.left + L.right) / 2, cz: (L.top + L.bottom) / 2, scale: 0 };
  const fitScale = () => Math.min(bigCanvas.clientWidth / (L.width + 8), bigCanvas.clientHeight / (L.depth + 8));
  function clampView() {
    const min = fitScale() * 0.85, max = fitScale() * 7;
    bigView.scale = Math.max(min, Math.min(max, bigView.scale || fitScale()));
    bigView.cx = Math.max(B.x0 + 4, Math.min(B.x1 - 4, bigView.cx));
    bigView.cz = Math.max(B.z0 + 4, Math.min(B.z1 - 4, bigView.cz));
  }
  const bigG = bigCanvas.getContext('2d');
  let picked = null; // { x, y } on the board

  function drawBig() {
    if (!bigOpen) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = bigCanvas.clientWidth, h = bigCanvas.clientHeight;
    if (bigCanvas.width !== Math.round(w * dpr) || bigCanvas.height !== Math.round(h * dpr)) { bigCanvas.width = Math.round(w * dpr); bigCanvas.height = Math.round(h * dpr); }
    clampView();
    const v = viewOf(w, h, bigView.cx, bigView.cz, bigView.scale, 0);
    const g = bigG;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = C.outside; g.fillRect(0, 0, bigCanvas.width, bigCanvas.height);
    v.apply(g, dpr);
    paintCity(g, bigView.scale * dpr, { detail: bigView.scale > fitScale() * 1.6 });
    paintLive(g, v, dpr, { big: true });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Grid squares: faint lines and their letters and numbers on the edges.
    g.strokeStyle = 'rgba(160,220,255,0.12)'; g.lineWidth = 1;
    g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= W / GRID; i++) {
      const [x] = v.toScreen(xs[Math.min(W, i * GRID)], 0);
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
      if (i < W / GRID) { const [mx] = v.toScreen((xs[i * GRID] + xs[Math.min(W, (i + 1) * GRID)]) / 2, 0); g.fillStyle = 'rgba(200,230,250,0.75)'; g.fillText(String.fromCharCode(65 + i), mx, 12); }
    }
    for (let j = 0; j <= H / GRID; j++) {
      const [, y] = v.toScreen(0, zs[Math.min(H, j * GRID)]);
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      if (j < H / GRID) { const [, my] = v.toScreen(0, (zs[j * GRID] + zs[Math.min(H, (j + 1) * GRID)]) / 2); g.fillStyle = 'rgba(200,230,250,0.75)'; g.fillText(String(j + 1), 12, my); }
    }
    // Names: districts large and faint, places, streets along their roads.
    if (layers.labels) {
      // Names never sit on each other: one that would overlap a name already written waits for a closer look.
      const taken = [];
      const label = (text, x, y, size, color, rot = 0, spacing = 1.5) => {
        g.font = `800 ${size}px system-ui, sans-serif`;
        const tw = g.measureText(text).width + text.length * spacing, along = rot ? size + 4 : tw + 6, across = rot ? tw + 6 : size + 4;
        const box = [x - along / 2, y - across / 2, along, across];
        if (taken.some((b) => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1])) return;
        taken.push(box);
        g.save(); g.translate(x, y); g.rotate(rot);
        g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
        g.lineWidth = 3.5; g.strokeStyle = 'rgba(4,8,12,0.85)'; g.strokeText(text, 0, 0);
        g.fillStyle = color; g.fillText(text, 0, 0);
        g.restore();
      };
      const k = bigView.scale / fitScale();
      for (const d of map.districts ?? []) {
        const r = rect(d.area.x, d.area.y, d.area.w, d.area.h), [x, y] = v.toScreen((r.x0 + r.x1) / 2, r.z0 + 1.2);
        label(`${d.name.toUpperCase()}${closedAt(d.area.x, d.area.y) ? ' · OPENS LATER' : ''}`, x, y, Math.round(12 + 3 * Math.min(2, k)), 'rgba(150,215,255,0.55)', 0, 4);
      }
      for (const p of [...map.places].sort((a, b) => (b.building ? 1 : 0) - (a.building ? 1 : 0) || b.area.w * b.area.h - a.area.w * a.area.h)) {
        const r = rect(p.area.x, p.area.y, p.area.w, p.area.h), [x, y] = v.toScreen((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
        label(p.name.toUpperCase(), x, y, Math.round(9 + 1.5 * Math.min(3, k)), p.building ? '#ffffff' : '#d8f3ff', 0, 1.5);
      }
      if (k > 1.3) {
        for (const s of map.streets ?? []) {
          const r = s.axis === 'row' ? rect(0, s.at) : rect(s.at, 0);
          const spots = s.axis === 'row' ? [6, 20, 33, 45, 58] : [4, 19];
          for (const t of spots) {
            const [x, y] = s.axis === 'row' ? v.toScreen(L.x(t), (r.z0 + r.z1) / 2) : v.toScreen((r.x0 + r.x1) / 2, L.z(t));
            if (x < 40 || x > w - 40 || y < 30 || y > h - 30) continue;
            label(s.name, x, y, 10, '#f1e3a6', s.axis === 'row' ? 0 : -Math.PI / 2, 1);
          }
        }
        if (map.canal) { const [x, y] = v.toScreen(L.x(map.canal.x + 0.5), L.z(4.5)); label(map.canal.name.replace(/^the /, 'The '), x, y, 10, '#9fd8ff', Math.PI / 2, 1); }
      }
    }
    // You, and the camera.
    const c = here(), [mx, my] = v.toScreen(c.x, c.z);
    arrow(g, mx, my, heading(), 1.1);
    if (picked) {
      const p = toWorld(picked.x, picked.y), [x, y] = v.toScreen(p.x, p.z);
      g.strokeStyle = '#00e1ff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x - 15, y); g.lineTo(x - 6, y); g.moveTo(x + 6, y); g.lineTo(x + 15, y); g.moveTo(x, y - 15); g.lineTo(x, y - 6); g.moveTo(x, y + 6); g.lineTo(x, y + 15); g.stroke();
    }
    // A scale bar: 50 metres.
    const bar = (50 / METRES) * bigView.scale;
    g.fillStyle = 'rgba(4,8,12,0.7)'; g.fillRect(w - bar - 34, h - 34, bar + 22, 24);
    g.fillStyle = '#e6eef3'; g.fillRect(w - bar - 23, h - 18, bar, 3); g.fillRect(w - bar - 23, h - 22, 2, 7); g.fillRect(w - 25, h - 22, 2, 7);
    g.font = '700 10px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('50 m', w - bar / 2 - 23, h - 27 + 0);
  }

  /** The card for what you picked: what it is, who is there, and what you can do. */
  function showCard(at) {
    picked = at;
    if (!at) { card.hidden = true; drawBig(); return; }
    const w = whereIs(at.x, at.y);
    const d = live();
    const present = w.place ? d.agents.filter((a) => a.place === w.place.name && a.status !== 'asleep').map((a) => a.name) : [];
    card.replaceChildren();
    card.append(el('b', 'cm-card-name', w.name), el('span', 'cm-card-grid', `Grid ${w.grid} · ${w.area}`));
    if (w.place?.about) card.append(el('p', 'cm-card-about', w.place.about));
    if (present.length) card.append(el('p', 'cm-card-who', `Here now: ${present.slice(0, 6).join(', ')}${present.length > 6 ? ` and ${present.length - 6} more` : ''}`));
    const c = here(), p = toWorld(at.x, at.y);
    card.append(el('p', 'cm-card-far', `${metres(Math.hypot(p.x - c.x, p.z - c.z))} from you`));
    const acts = el('div', 'cm-card-acts');
    const btn = (text, fn, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); acts.append(b); return b; };
    const label = w.place?.name ?? w.street?.name ?? w.name;
    btn('◆ Set waypoint', () => { setWaypoint({ ...at, label }); showCard(at); }, 'primary');
    if (opts.onWalk && (opts.canWalk?.() ?? true)) {
      const go = btn('Walk there', async () => {
        go.disabled = true;
        try { setWaypoint({ ...at, label }); await opts.onWalk({ ...at, place: w.place && !w.place.building ? undefined : w.place?.name }); close(); }
        catch (err) { go.disabled = false; card.append(el('p', 'cm-card-err', err.message)); }
      });
    }
    btn('Look there', () => { opts.onLook(at.x, at.y); close(); });
    card.append(acts);
    card.hidden = false;
    drawBig();
  }

  // Panning, zooming and picking on the full map.
  const pointers = new Map();
  let dragFrom = null, moved = 0, pinchFrom = null;
  bigCanvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { bigCanvas.setPointerCapture(e.pointerId); } catch { /* not every pointer can be captured */ }
    if (pointers.size === 1) { dragFrom = { x: e.clientX, y: e.clientY, cx: bigView.cx, cz: bigView.cz }; moved = 0; }
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchFrom = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: bigView.scale }; }
  });
  bigCanvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinchFrom) {
      const [a, b] = [...pointers.values()];
      bigView.scale = pinchFrom.scale * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinchFrom.d);
      moved = 99; drawBig(); return;
    }
    if (!dragFrom) return;
    const dx = e.clientX - dragFrom.x, dy = e.clientY - dragFrom.y;
    moved = Math.max(moved, Math.hypot(dx, dy));
    bigView.cx = dragFrom.cx - dx / bigView.scale;
    bigView.cz = dragFrom.cz - dy / bigView.scale;
    drawBig();
  });
  const up = (e) => {
    const was = pointers.has(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchFrom = null;
    if (!was || pointers.size) return;
    if (moved < 6) {
      const r = bigCanvas.getBoundingClientRect();
      const v = viewOf(r.width, r.height, bigView.cx, bigView.cz, bigView.scale, 0);
      const [x, z] = v.toWorld(e.clientX - r.left, e.clientY - r.top);
      const gx = Math.round(L.gx(x)), gy = Math.round(L.gy(z));
      if (gx >= 0 && gy >= 0 && gx < W && gy < H) showCard({ x: gx, y: gy }); else showCard(null);
    }
    dragFrom = null;
  };
  bigCanvas.addEventListener('pointerup', up);
  bigCanvas.addEventListener('pointercancel', up);
  const zoomAt = (k, sx, sy) => {
    const r = bigCanvas.getBoundingClientRect();
    const v = viewOf(r.width, r.height, bigView.cx, bigView.cz, bigView.scale, 0);
    const [wx, wz] = v.toWorld(sx ?? r.width / 2, sy ?? r.height / 2);
    bigView.scale *= k;
    clampView();
    // Keep the point under the pointer where it was.
    const v2 = viewOf(r.width, r.height, bigView.cx, bigView.cz, bigView.scale, 0);
    const [wx2, wz2] = v2.toWorld(sx ?? r.width / 2, sy ?? r.height / 2);
    bigView.cx += wx - wx2; bigView.cz += wz - wz2;
    drawBig();
  };
  bigCanvas.addEventListener('wheel', (e) => { e.preventDefault(); const r = bigCanvas.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  bigCanvas.addEventListener('dblclick', (e) => { const r = bigCanvas.getBoundingClientRect(); zoomAt(1.8, e.clientX - r.left, e.clientY - r.top); });
  zin.addEventListener('click', () => zoomAt(1.5));
  zout.addEventListener('click', () => zoomAt(1 / 1.5));
  zfit.addEventListener('click', () => { bigView.scale = fitScale(); bigView.cx = (L.left + L.right) / 2; bigView.cz = (L.top + L.bottom) / 2; drawBig(); });
  closeBtn.addEventListener('click', () => close());
  window.addEventListener('resize', () => drawBig());
  big.addEventListener('keydown', (e) => {
    const step = 60 / bigView.scale;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === '+' || e.key === '=') zoomAt(1.4);
    else if (e.key === '-') zoomAt(1 / 1.4);
    else if (e.key === 'ArrowLeft') { bigView.cx -= step; drawBig(); }
    else if (e.key === 'ArrowRight') { bigView.cx += step; drawBig(); }
    else if (e.key === 'ArrowUp') { bigView.cz -= step; drawBig(); }
    else if (e.key === 'ArrowDown') { bigView.cz += step; drawBig(); }
    else return;
    e.stopPropagation();
  });
  // The live layer moves: redraw the open map a few times a second.
  let lastBig = 0;
  animated.push(() => { if (bigOpen && performance.now() - lastBig > 250 && !dragFrom) { lastBig = performance.now(); drawBig(); } });

  let returnFocus = null;
  function open() {
    if (bigOpen) return;
    bigOpen = true;
    big.hidden = false;
    returnFocus = document.activeElement;
    const c = here();
    bigView.scale = 0; clampView();
    bigView.scale = Math.max(fitScale() * 1.05, Math.min(9, fitScale() * 3));
    bigView.cx = c.x; bigView.cz = c.z;
    clampView();
    drawBig();
    closeBtn.focus({ preventScroll: true });
  }
  function close() {
    if (!bigOpen) return;
    bigOpen = false;
    big.hidden = true;
    showCard(null);
    if (returnFocus?.focus) returnFocus.focus({ preventScroll: true });
  }

  // The mini-map: tap or click opens the full map; + and − zoom it; the wheel over it zooms too.
  mini.addEventListener('click', () => open());
  mini.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + (e.deltaY > 0 ? 1 : -1))); save(); }, { passive: false });

  return {
    drawMini, open, close, setWaypoint,
    get isOpen() { return bigOpen; },
    toggle: () => (bigOpen ? close() : open()),
    zoomIn: () => { zoom = Math.max(0, zoom - 1); save(); },
    zoomOut: () => { zoom = Math.min(ZOOMS.length - 1, zoom + 1); save(); },
    whereIs,
    /** A district opened or closed: draw the city again. */
    refresh: () => { base = null; },
  };
}
