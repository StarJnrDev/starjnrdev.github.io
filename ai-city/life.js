// Street life: city buses, cars and people walking, so the city never feels empty, even when every
// agent is asleep. Purely decorative: they are not agents and the city does not track them.
// Everything here moves in world units (2.5 m each) at real sizes and speeds (A14): a 10.5 m bus and
// real cars, vans and lorries (A17, public/vehicles.js) in 3.5 m lanes, driving on the right, rounding the
// corners, keeping their distance and stopping for people in the road, their wheels turning as they go.
import * as THREE from 'three';
import { contactShadow } from './shadow.js';
import { LANE } from './layout.js';
import { loadVehicles, makeBus, makeModelVehicle } from './vehicles.js';
import { CRAFT, loadCraft, makeCraft } from './craft.js';
import { METRE } from './layout.js';

const WALK_SPEED = 0.55; // 1.4 m/s
/** The Shore Road and the airfield's road (Q18), as rows of squares beyond the board's south edge (public/transport.js). */
export const SHORE_ROAD = 30, AIRPORT_ROAD = 59;
const UMBRELLAS = [0x1d1f22, 0x24395c, 0x9b2226, 0xe9c46a, 0x2f6f62, 0xf2f2ef, 0x6b4c9a, 0xd36b2e];

/** An umbrella (W1): a canopy about a metre across, held just over the head; it shows when it rains. */
function makeUmbrella(i) {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.085, 10, 1, true), new THREE.MeshStandardMaterial({ color: UMBRELLAS[i % UMBRELLAS.length], roughness: 0.55, side: THREE.DoubleSide }));
  canopy.position.y = 0.86;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 5), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6 }));
  pole.position.y = 0.66;
  canopy.castShadow = true;
  g.add(canopy, pole);
  g.position.set(0.05, 0, 0.03);
  g.visible = false;
  return g;
}
const CLOTH = [0xc0563b, 0x3b6ea5, 0xd9a441, 0x6a8f4e, 0x8e5aa8, 0xe2ddd3, 0x2f9c95, 0xb8475c];
const BUS_COLORS = [0x2f9c95, 0xe07a5f, 0x5fa8d3];
const CAR_COLORS = [0xc9ccd1, 0xf2f2ef, 0x1d1f22, 0x24395c, 0x9b2226, 0x6b7077, 0x2f4f3a, 0xd6c7a1];

/** Routes along the road centres, in squares. Loops repeat; through-routes run from far outside town to far outside town. */
const ROUTES = [
  { loop: true, points: [[13, 8], [26, 8], [26, 15], [13, 15]] },
  { loop: true, points: [[13, 15], [26, 15], [26, 8], [13, 8]] },
  { loop: false, points: [[-45, 15], [85, 15]] },
  { loop: false, points: [[85, 8], [-45, 8]] },
  // The streets running south out of town turn onto the Shore Road along the waterfront (Q18: the sea there is a
  // channel now, with Starling Airfield on its far shore).
  { loop: false, points: [[26, -40], [26, SHORE_ROAD], [85, SHORE_ROAD]] },
  { loop: false, points: [[-45, SHORE_ROAD], [13, SHORE_ROAD], [13, -40]] },
  { loop: false, points: [[-45, 8], [13, 8], [13, SHORE_ROAD], [-45, SHORE_ROAD]] },
  // Tidewater Road through Lumen Bay, both ways: over the causeway to the airfield, and along its terminal.
  { loop: false, points: [[51, -40], [51, AIRPORT_ROAD], [85, AIRPORT_ROAD]] },
  { loop: false, points: [[85, AIRPORT_ROAD], [51, AIRPORT_ROAD], [51, -40]] },
  // The Shore Road, both ways.
  { loop: false, points: [[85, SHORE_ROAD], [-45, SHORE_ROAD]] },
  { loop: false, points: [[-45, SHORE_ROAD], [85, SHORE_ROAD]] },
];
/** Where the roads beyond the board cross (in squares): one vehicle in each crossing at a time, as in town. */
const OUT_OF_TOWN_CROSSINGS = [[13, SHORE_ROAD], [26, SHORE_ROAD], [51, SHORE_ROAD], [51, AIRPORT_ROAD]];
/** Who drives where: a bus or a car on a route, starting a little way along it. */
const VEHICLES = [
  { route: 0, kind: 'bus', at: 0 }, { route: 2, kind: 'bus', at: 30, stops: [[19.5, 15]] }, { route: 5, kind: 'bus', at: 20 },
  { route: 0, kind: 'sedan', at: 22 }, { route: 1, kind: 'suv', at: 5 }, { route: 1, kind: 'taxi', at: 30 },
  { route: 2, kind: 'hatchback-sports', at: 70 }, { route: 3, kind: 'delivery', at: 12 }, { route: 3, kind: 'sedan', at: 55 },
  { route: 4, kind: 'van', at: 8 }, { route: 4, kind: 'suv-luxury', at: 45 }, { route: 5, kind: 'sedan-sports', at: 60 },
  { route: 6, kind: 'police', at: 16 }, { route: 2, kind: 'truck', at: 105 }, { route: 3, kind: 'taxi', at: 95 },
  { route: 0, kind: 'suv', at: 48 }, { route: 5, kind: 'garbage-truck', at: 95 }, { route: 4, kind: 'sedan', at: 85 },
  { route: 7, kind: 'sedan', at: 10 }, { route: 7, kind: 'van', at: 60 }, { route: 8, kind: 'suv', at: 25 },
  { route: 8, kind: 'ambulance', at: 80 }, { route: 2, kind: 'sedan', at: 140 }, { route: 3, kind: 'hatchback-sports', at: 140 },
  // Q18: a fire engine, flatbeds, and traffic on the Shore Road and to the airfield.
  { route: 9, kind: 'firetruck', at: 40 }, { route: 10, kind: 'delivery-flat', at: 20 }, { route: 4, kind: 'truck-flat', at: 60 },
];
/**
 * The roads as a network (Q19), in squares, for vehicles sent somewhere (a cab to you, the police, an ambulance, a
 * fire engine): the avenues and the Shore Road and the airfield's road (rows), the streets (columns), where each runs.
 */
const NET = {
  rows: [{ y: 8, x0: -45, x1: 85 }, { y: 15, x0: -45, x1: 85 }, { y: SHORE_ROAD, x0: -45, x1: 85 }, { y: AIRPORT_ROAD, x0: 51, x1: 85 }],
  cols: [{ x: 13, y0: -40, y1: SHORE_ROAD }, { x: 26, y0: -40, y1: SHORE_ROAD }, { x: 51, y0: -40, y1: AIRPORT_ROAD }],
};
/** Where the roads leave the map: sent vehicles come in from (and go back out to) the nearest of these. */
const ENTRIES = [[-45, 8], [85, 8], [-45, 15], [85, 15], [13, -40], [26, -40], [51, -40], [-45, SHORE_ROAD], [85, SHORE_ROAD]];
/** The nearest point on a road to a square. */
export function snapToRoad([x, y]) {
  let best = null;
  for (const r of NET.rows) { const p = [Math.max(r.x0, Math.min(r.x1, x)), r.y]; const d = Math.hypot(p[0] - x, p[1] - y); if (!best || d < best.d) best = { p, d }; }
  for (const c of NET.cols) { const p = [c.x, Math.max(c.y0, Math.min(c.y1, y))]; const d = Math.hypot(p[0] - x, p[1] - y); if (!best || d < best.d) best = { p, d }; }
  return best.p;
}
/** The shortest way by road from one point on a road to another (both from snapToRoad), as corner points. */
export function planRoute(a, b) {
  const key = (p) => `${p[0]},${p[1]}`;
  const nodes = new Map();
  const lines = [...NET.rows.map((r) => ({ along: 'x', at: r.y, lo: r.x0, hi: r.x1 })), ...NET.cols.map((c) => ({ along: 'y', at: c.x, lo: c.y0, hi: c.y1 }))];
  const on = (l, p) => (l.along === 'x' ? p[1] === l.at && p[0] >= l.lo && p[0] <= l.hi : p[0] === l.at && p[1] >= l.lo && p[1] <= l.hi);
  const stops = lines.map((l) => {
    const s = new Set([l.lo, l.hi]);
    for (const m of lines) if (m.along !== l.along && m.at >= l.lo && m.at <= l.hi && l.at >= m.lo && l.at <= m.hi) s.add(m.at);
    for (const p of [a, b]) if (on(l, p)) s.add(l.along === 'x' ? p[0] : p[1]);
    return [...s].sort((u, v) => u - v).map((t) => (l.along === 'x' ? [t, l.at] : [l.at, t]));
  });
  for (const list of stops) for (let i = 0; i < list.length; i++) {
    for (const p of list) if (!nodes.has(key(p))) nodes.set(key(p), { p, next: [] });
    if (i) { const u = nodes.get(key(list[i - 1])), w = nodes.get(key(list[i])), d = Math.hypot(list[i][0] - list[i - 1][0], list[i][1] - list[i - 1][1]); u.next.push([w, d]); w.next.push([u, d]); }
  }
  const start = nodes.get(key(a)), goal = nodes.get(key(b));
  if (!start || !goal) return null;
  const dist = new Map([[start, 0]]), prev = new Map(), open = new Set([start]);
  while (open.size) {
    let u = null;
    for (const n of open) if (!u || dist.get(n) < dist.get(u)) u = n;
    open.delete(u);
    if (u === goal) break;
    for (const [w, d] of u.next) { const nd = dist.get(u) + d; if (nd < (dist.get(w) ?? Infinity)) { dist.set(w, nd); prev.set(w, u); open.add(w); } }
  }
  if (!dist.has(goal)) return null;
  const out = [];
  for (let n = goal; n; n = prev.get(n)) out.unshift(n.p);
  return { points: out, length: dist.get(goal) };
}

/** Two-wheelers (Q18), ridden: they keep near the kerb, so cars pass them. They come out once their models are in. */
// (On the longer roads: the little block round Signal Plaza is full with its own traffic; more there and its four
// crossings lock up, each queue waiting on the next.)
const TWO_WHEELERS = [
  { route: 7, kind: 'motorbike', at: 40 }, { route: 8, kind: 'motorbike', at: 70 }, { route: 2, kind: 'bicycle', at: 50 },
  { route: 10, kind: 'bicycle', at: 80 }, { route: 9, kind: 'scooter', at: 100 }, { route: 9, kind: 'bicycle', at: 30 },
];
/** Their paint: each one its own colours (by the model's material names). */
const TWO_PAINT = {
  motorbike: (i) => ({ LightPurple: ['#b3261e', '#1f4fa8', '#e8e8e8', '#2b2d31', '#e0a030'][i % 5], DarkPurple: '#232529' }),
  bicycle: (i) => ({ FF5722: ['#ff5722', '#2f6fd6', '#2e9e5b', '#e2c044', '#d6d6d6', '#8e44ad'][i % 6] }),
  scooter: (i) => ({ '009688': ['#009688', '#1d1f22', '#e04f5f', '#f2f2ef'][i % 4] }),
};
/** How far nearer the kerb than a car a two-wheeler rides: 1.1 m. */
const KERB = 0.45;

/** Sidewalks, in squares: people stroll back and forth along these. */
const WALKS = [
  [[1, 9], [12, 9]], [[14, 9], [25, 9]], [[27, 9], [38, 9]],
  [[1, 14], [12, 14]], [[15, 14], [24, 14]], [[27, 16], [38, 16]],
  [[12, 1], [12, 7]], [[25, 1], [25, 7]], [[25, 16], [25, 22]], [[12, 16], [12, 22]],
];

const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };

/** A simple car, 4.4 m long, 1.8 m wide and 1.45 m high, facing +z: drawn until the real models arrive. */
function makeCar(color) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.55 });
  const black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.75 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x111b22, roughness: 0.06, metalness: 0.5 });
  const L = 1.76, Wd = 0.72;
  const body = box(Wd, 0.24, L, paint, 0, 0.27, 0);
  const cabin = box(Wd - 0.06, 0.2, 0.95, glass, 0, 0.49, -0.1);
  const roof = box(Wd - 0.1, 0.03, 0.78, paint, 0, 0.6, -0.12);
  const wheel = new THREE.CylinderGeometry(0.13, 0.13, 0.1, 12);
  for (const [x, z] of [[0.33, 0.56], [-0.33, 0.56], [0.33, -0.56], [-0.33, -0.56]]) {
    const w = new THREE.Mesh(wheel, black);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.13, z);
    g.add(w);
  }
  const head = new THREE.MeshBasicMaterial({ color: 0x555555, toneMapped: false });
  const tail = new THREE.MeshBasicMaterial({ color: 0x3a1212, toneMapped: false });
  for (const x of [0.25, -0.25]) g.add(box(0.13, 0.05, 0.02, head, x, 0.32, L / 2 + 0.01), box(0.12, 0.05, 0.02, tail, x, 0.33, -L / 2 - 0.01));
  for (const m of [body, cabin, roof]) m.castShadow = true;
  g.add(body, cabin, roof, contactShadow(1.0, L + 0.4));
  return { group: g, head, tail, length: L, width: Wd, speed: 4.2, wheels: [], wheelR: 0.13 };
}

function makePerson(i) {
  const g = new THREE.Group();
  g.scale.setScalar(1.45); // people 1.75 m tall (A13), until the real bodies arrive
  const cloth = new THREE.MeshStandardMaterial({ color: CLOTH[i % CLOTH.length], roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: [0x5a3825, 0x6b4430, 0x3f2a1d, 0x7a4f35][i % 4], roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.2, 4, 8), cloth);
  body.position.y = 0.2;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), skin);
  head.position.y = 0.42;
  body.castShadow = true;
  g.add(body, head);
  return g;
}

/**
 * A route in the world, in its lane: the road's centre line moved over to the driver's right, with the
 * corners rounded off. Points are [x, z].
 */
function lanePath(points, loop, LANE_AT = LANE) {
  const n = points.length;
  const seg = (i) => { const a = points[i], b = points[(i + 1) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const right = (d) => [-d[1], d[0]]; // heading east (+x), the right is south (+z)
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const din = loop || i > 0 ? seg((i - 1 + n) % n) : null, dout = loop || i < n - 1 ? seg(i) : null;
    if (!din || !dout) { const r = right(din ?? dout); out.push([p[0] + r[0] * LANE_AT, p[1] + r[1] * LANE_AT]); continue; }
    const r0 = right(din), r1 = right(dout);
    const m = [r0[0] + r1[0], r0[1] + r1[1]];
    const ml = Math.hypot(m[0], m[1]) || 1;
    const k = LANE_AT / ((m[0] / ml) * r1[0] + (m[1] / ml) * r1[1]);
    const c = [p[0] + (m[0] / ml) * k, p[1] + (m[1] / ml) * k];
    // Round the corner: a curve from a little before it to a little after.
    const t = 1.1 + (r1[0] * din[0] + r1[1] * din[1] > 0 ? 0.9 : 0); // wider for a left turn
    const a = [c[0] - din[0] * t, c[1] - din[1] * t], b = [c[0] + dout[0] * t, c[1] + dout[1] * t];
    for (let s = 0; s <= 6; s++) {
      const u = s / 6;
      out.push([(1 - u) ** 2 * a[0] + 2 * (1 - u) * u * c[0] + u * u * b[0], (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * c[1] + u * u * b[1]]);
    }
  }
  return out;
}

/** A route's points with the length of each stretch worked out once (not every frame). */
function measure(points, loop) {
  const pts = loop ? [...points, points[0]] : points;
  const lengths = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); lengths.push(l); total += l; }
  return { pts, lengths, total, loop };
}

/** How far along a measured route its nearest point to (x, z) is. */
function nearestAlong(route, [x, z]) {
  let best = Infinity, at = 0, run = 0;
  for (let i = 0; i < route.lengths.length; i++) {
    const [x0, z0] = route.pts[i], [x1, z1] = route.pts[i + 1], l = route.lengths[i] || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / (l * l)));
    const d = Math.hypot(x0 + (x1 - x0) * t - x, z0 + (z1 - z0) * t - z);
    if (d < best) { best = d; at = run + t * l; }
    run += route.lengths[i];
  }
  return at;
}

/** Point along a measured route, by distance travelled. */
function along(route, dist) {
  const { pts, lengths, total, loop } = route;
  let d = loop ? ((dist % total) + total) % total : Math.min(dist, total);
  for (let i = 0; i < lengths.length; i++) {
    if (d <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? Math.min(1, d / lengths[i]) : 0;
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const dx = (x1 - x0) / (lengths[i] || 1), dz = (z1 - z0) / (lengths[i] || 1);
      return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, dx, dz, total };
    }
    d -= lengths[i];
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0, total };
}

/**
 * `residents()`: everyone out walking ({ x, z, name }); `onHit(vehicle, who)`: a moving car reached someone (an
 * accident: the page knocks them back); `onHorn(vehicle)`: a car held up by someone standing in the road honks.
 */
export function createStreetLife({ scene, toWorld, animated, lit, layout: L, density = () => 1, residents = () => [], onHit = () => {}, onHorn = () => {}, seen = () => true }) {
  // (Q21: a walker or a rider out of view doesn't animate, nor update its bones; its time waits till it is seen.)
  const baseMW = THREE.Object3D.prototype.updateMatrixWorld;
  function frozenMW(force) { if (this.userData.frozen) return; baseMW.call(this, force); }
  const looked = (group, p) => {
    if (group.updateMatrixWorld !== frozenMW) group.updateMatrixWorld = frozenMW;
    const s = seen(p);
    group.userData.frozen = !s;
    return s;
  };
  const world = (p) => { const v = toWorld(p[0], p[1]); return [v.x, v.z]; };
  const routes = ROUTES.map((r) => measure(lanePath(r.points.map(world), r.loop), r.loop));
  // Two-wheelers keep nearer the kerb, in the same lanes.
  const kerbRoutes = ROUTES.map((r) => measure(lanePath(r.points.map(world), r.loop, LANE + KERB), r.loop));
  const vary = (i) => 0.9 + ((i * 7) % 5) * 0.05;
  const vehicles = VEHICLES.map((spec, i) => {
    const made = spec.kind === 'bus' ? makeBus(BUS_COLORS[i % BUS_COLORS.length]) : makeCar(CAR_COLORS[(i * 5) % CAR_COLORS.length]);
    scene.add(made.group);
    const route = routes[spec.route];
    // Bus stops (A17): how far along its route each one is (the nearest point of the lane to it).
    const stops = (spec.stops ?? []).map((p) => nearestAlong(route, world(p)));
    return { ...made, spec, i, route, stops, served: -1, dwell: 0, dist: spec.at, cruise: made.speed * vary(i), now: 0, yaw: 0, x: 0, z: 0, dx: 0, dz: 1 };
  });
  const people = [];
  for (let i = 0; i < 18; i++) {
    const walk = WALKS[i % WALKS.length].map(world);
    const g = new THREE.Group();
    const figure = makePerson(i);
    const umbrella = makeUmbrella(i);
    g.add(figure, contactShadow(0.45), umbrella); // A10.45
    scene.add(g);
    people.push({ group: g, figure, umbrella, walk, dist: (i * 3.7) % 15, speed: WALK_SPEED * (0.8 + (i % 5) * 0.1), dir: i % 2 ? 1 : -1, phase: i * 0.7, body: null, off: { x: 0, z: 0 }, hx: 0, hz: 0 });
  }

  const night = new THREE.Color(0xfff2c0), off = new THREE.Color(0x555555);
  const redOn = new THREE.Color(0xff3030), redOff = new THREE.Color(0x3a1212);

  // Junctions (where an avenue meets a street): one vehicle in the box at a time, like a four-way stop. The box
  // takes in the rounded corners; whoever is nearest goes first and the rest wait at its edge. With that and
  // keeping their distance in the lane, no two vehicles ever touch.
  const junctions = [];
  for (const [c, r] of [...[...(L.roadRows ?? [])].flatMap((r) => [...(L.roadCols ?? [])].map((c) => [c, r])), ...OUT_OF_TOWN_CROSSINGS]) {
    const box = L.rect({ x: c, y: r, w: 1, h: 1 }), m = 1.1;
    junctions.push({ x0: box.x0 - m, x1: box.x1 + m, z0: box.z0 - m, z1: box.z1 + m, claim: null, holders: new Set() });
  }
  const inBox = (j, x, z) => x > j.x0 && x < j.x1 && z > j.z0 && z < j.z1;
  /** Points along a vehicle's own route (round the bends), from its back bumper to a little way past its front. */
  const LOOK = 2.6;
  function pathAhead(v) {
    const out = [];
    for (let s = -v.length / 2; s <= v.length / 2 + LOOK; s += 0.25) {
      if (!v.route.loop && v.dist + s > v.route.total) break;
      const p = along(v.route, v.dist + s);
      out.push({ x: p.x, z: p.z, s });
    }
    return out;
  }

  /** Is anything in the way, just ahead in this vehicle's lane? */
  function inFront(v, x, z, reach, width) {
    const rx = x - v.x, rz = z - v.z;
    const ahead = rx * v.dx + rz * v.dz, side = Math.abs(-rx * v.dz + rz * v.dx);
    return ahead > 0 && ahead < reach && side < width ? ahead : 0;
  }

  animated.push((t, dt) => {
    const lights = Math.max(lit.lightsOn ?? 1, (lit.rain ?? 0) * 0.9); // headlights on in the rain too
    const dayShare = lit.day ?? 0;
    const walkers = residents();
    for (const v of vehicles) {
      const p = along(v.route, v.dist);
      Object.assign(v, { x: p.x, z: p.z, dx: p.dx, dz: p.dz });
    }
    const paths = vehicles.map(pathAhead);
    // Who is in each junction's box now (any part of them), and the next box each vehicle comes to.
    for (const j of junctions) {
      j.holders.clear();
      vehicles.forEach((v, i) => { if (paths[i].some((p) => p.s <= v.length / 2 && inBox(j, p.x, p.z))) j.holders.add(v); });
      if (j.claim && (j.holders.has(j.claim) || Math.hypot(j.claim.x - (j.x0 + j.x1) / 2, j.claim.z - (j.z0 + j.z1) / 2) > 8)) j.claim = null;
    }
    const nextJunction = vehicles.map((v, i) => {
      for (const p of paths[i]) {
        if (p.s <= v.length / 2) continue;
        const j = junctions.find((q) => inBox(q, p.x, p.z));
        if (j && !j.holders.has(v)) return { j, s: p.s };
        if (j) return null; // already in it
      }
      return null;
    });
    // The nearest to its junction decides first.
    const order = vehicles.map((_, i) => i).sort((a, b) => (nextJunction[a]?.s ?? 99) - (nextJunction[b]?.s ?? 99));
    order.forEach((i) => {
      const v = vehicles[i];
      // Brake for anyone standing or walking in front (A13), and keep a car's length behind the one ahead. Never
      // through anyone: someone level with any part of it stops it dead; someone stepping out close in front, an
      // emergency stop; a moving car that still reaches someone is an accident (they are knocked back: onHit).
      const front = v.length / 2;
      const half = (v.width ?? 0.8) / 2 + 0.12;
      const rel = (x, z) => ({ a: (x - v.x) * v.dx + (z - v.z) * v.dz, s: Math.abs(-(x - v.x) * v.dz + (z - v.z) * v.dx) });
      const everyone = [...walkers.map((q) => ({ x: q.x, z: q.z, who: q.name ?? null })), ...people.filter((q) => q.group.visible).map((q) => ({ x: q.group.position.x, z: q.group.position.z, who: null }))];
      let stop = false, emergency = false, hit = null;
      for (const q of everyone) {
        const { a, s } = rel(q.x, q.z);
        if (s >= half + 0.6) continue;
        if (s < half && a > -front - 0.1 && a < front + 0.06) { stop = true; emergency = true; if (!hit && v.now > 0.35) hit = q; continue; } // touching it
        if (s < 0.75 && a > 0 && a < front + 1.6) { stop = true; if (a < front + 0.7) emergency = true; }
      }
      if (hit) { onHit(v, hit.who, { x: hit.x, z: hit.z }); v.hazard = 3.5; }
      // Held up by someone standing in the road: a toot of the horn now and then.
      v.heldBy = stop && !hit ? (v.heldBy ?? 0) + dt : 0;
      if (v.heldBy > 2.5) { v.heldBy = -4; onHorn(v); }
      // Room: how far this one may still go. The next one in its lane (keep a few metres back), and the next junction.
      let room = Infinity;
      for (const o of vehicles) {
        if (o === v || Math.abs(o.x - v.x) > 7 || Math.abs(o.z - v.z) > 7) continue;
        if (o.two && !v.two) continue; // a car passes a bike or a scooter by the kerb (there is room in a 3.5 m lane)
        if (o.job?.state === 'there') continue; // and drives round a vehicle pulled in at the kerb
        // Any part of it on this one's own lane just ahead (round the bend too; the other lane doesn't count).
        const near = ((v.width ?? 0.8) + (o.width ?? 0.8)) / 2 - 0.05;
        for (const p of paths[i]) {
          if (p.s < front - 0.1) continue;
          if ([-0.45, 0, 0.45].some((k) => Math.hypot(o.x + o.dx * o.length * k - p.x, o.z + o.dz * o.length * k - p.z) < near)) { room = Math.min(room, p.s - front - 0.35); break; }
        }
      }
      const next = nextJunction[i];
      if (next) {
        const { j, s: at } = next;
        const someoneElse = [...j.holders].some((o) => o !== v) || (j.claim && j.claim !== v);
        // Waiting: at a stop line a little back from the box, clear of a long bus's tail swinging round the corner.
        if (someoneElse) room = Math.min(room, at - front - 0.8);
        else if (at - front < 1.4) {
          // Clear to go: but only if there is room on the far side, so it never stops in the box.
          // (Its own lane only: a car waiting the other way at that side is no reason to wait.)
          const clear = [];
          let past = null;
          for (let k = at; k < at + 9 && clear.length < 12; k += 0.3) {
            if (!v.route.loop && v.dist + k > v.route.total) break;
            const p = along(v.route, v.dist + k);
            if (past === null && !inBox(j, p.x, p.z)) past = k;
            if (past !== null && k <= past + v.length + 0.3) clear.push(p);
          }
          const blocked = clear.length > 0 && vehicles.some((o) => o !== v && !j.holders.has(o) && clear.some((p) => [-0.45, 0, 0.45].some((k) => Math.hypot(o.x + o.dx * o.length * k - p.x, o.z + o.dz * o.length * k - p.z) < ((v.width ?? 0.8) + (o.width ?? 0.8)) / 2 - 0.05)));
          if (blocked) room = Math.min(room, at - front - 0.8);
          else j.claim = v;
        }
      }
      // Sent somewhere (Q19): slow to a stop at the end of the way, and stay there till it is sent off.
      if (v.job?.state === 'driving') { const left = v.route.total - v.dist; if (left < 0.2) jobEnd(v); else room = Math.min(room, left); }
      if (v.job?.state === 'there') stop = true;
      if (room < 0.15) stop = true;
      v.waiting = !stop ? '' : next && ([...next.j.holders].some((o) => o !== v) || (next.j.claim && next.j.claim !== v)) ? 'junction' : room < 0.15 ? 'traffic' : 'people'; // (for checking)
      // A bus pulls in at its stops: slows over the last few metres, waits, then goes on.
      let want = stop ? 0 : Math.min(v.cruise, Number.isFinite(room) ? room * 2.2 : v.cruise);
      for (const at of v.stops) {
        const ahead = at - (v.route.loop ? ((v.dist % v.route.total) + v.route.total) % v.route.total : v.dist);
        if (v.dwell > 0 && v.served === at) { want = 0; v.dwell -= dt; if (v.dwell <= 0) v.dwell = 0; }
        else if (v.served !== at && ahead > 0 && ahead < 2.2) {
          want = Math.min(want, v.cruise * Math.max(0.05, ahead / 2.2));
          if (ahead < 0.08) { v.served = at; v.dwell = 6; }
        } else if (v.served === at && Math.abs(ahead) > 4) v.served = -1;
      }
      const braking = want < v.now;
      v.now += (want - v.now) * Math.min(1, dt * (braking ? (emergency ? 16 : 4) : 0.8));
      if (emergency && hit) v.now = 0;
      if (v.hazard > 0) { v.hazard -= dt; v.now = Math.min(v.now, 0); } // stopped a moment after a bump, hazards on
      if (room < 0.05) v.now = 0; // never into the car in front
      if (v.dwell > 0) v.now = 0;
      v.dist += v.now * dt;
      // The wheels turn with the distance covered.
      for (const w of v.wheels) w.rotation.x += (v.now * dt) / v.wheelR;
      const p = along(v.route, v.dist);
      if (!v.route.loop && v.dist >= p.total - 0.02 && v.job) jobEnd(v);
      else if (!v.route.loop && v.dist >= p.total) { v.dist = 0; v.now = v.cruise; } // through-routes start again far outside town
      // Like a real vehicle, both axles keep to the lane: the body sits along the line between them, so round a
      // corner a long bus cuts in a little instead of swinging its back out over the next lane.
      const axle = v.length * 0.3;
      const fa = along(v.route, v.dist + axle), ra = along(v.route, v.dist - axle);
      v.group.position.set((fa.x + ra.x) / 2, 0, (fa.z + ra.z) / 2);
      v.yaw = Math.hypot(fa.x - ra.x, fa.z - ra.z) > 1e-4 ? Math.atan2(fa.x - ra.x, fa.z - ra.z) : Math.atan2(p.dx, p.dz);
      v.group.rotation.y = v.yaw;
      // Riders (Q18): seated with hands on the bars, or standing on a scooter; leaning into the bends.
      if (v.two) {
        const turn = v.lastYaw === undefined ? 0 : Math.atan2(Math.sin(v.yaw - v.lastYaw), Math.cos(v.yaw - v.lastYaw)) / Math.max(dt, 1e-3);
        v.lastYaw = v.yaw;
        v.leanNow = (v.leanNow ?? 0) + (THREE.MathUtils.clamp(-turn * v.now * 0.12, -0.35, 0.35) - (v.leanNow ?? 0)) * Math.min(1, dt * 4);
        v.lean.rotation.z = v.leanNow;
        v.bodyDt = Math.min(0.5, (v.bodyDt ?? 0) + dt);
        if (looked(v.group, v.group.position)) { rideFrame(v, v.bodyDt); v.bodyDt = 0; }
      }
      if (v.job) jobFrame(v, t, dt);
      v.head.color.copy(off).lerp(night, lights);
      v.tail.color.copy(redOff).lerp(redOn, v.hazard > 0 ? (Math.sin(t * 9) > 0 ? 1 : 0.1) : Math.max(lights, stop || braking || v.dwell > 0 ? 0.8 : 0));
    });
    for (let k = vehicles.length - 1; k >= 0; k--) if (vehicles[k].gone) vehicles.splice(k, 1);
    // Rain (W1): fewer people out, quicker steps, umbrellas up; headlights on (above).
    const rain = lit.rain ?? 0;
    const visible = Math.round(people.length * (0.45 + 0.55 * dayShare) * density() * (1 - 0.45 * rain));
    people.forEach((person, i) => {
      person.group.visible = !waiting && i < visible;
      if (!person.group.visible) return;
      const [[x0, z0], [x1, z1]] = person.walk;
      const len = Math.hypot(x1 - x0, z1 - z0) || 1;
      person.umbrella.visible = rain > 0.15;
      person.dist += person.speed * (1 + 0.35 * rain) * dt * person.dir;
      if (person.dist > len) { person.dist = len; person.dir = -1; }
      if (person.dist < 0) { person.dist = 0; person.dir = 1; }
      const f = person.dist / len;
      // Stepped aside for someone (crowd.js): drift back onto their line once the way is clear.
      const back = Math.exp(-dt * 0.8);
      person.off.x *= back; person.off.z *= back;
      person.hx = ((x1 - x0) / len) * person.dir; person.hz = ((z1 - z0) / len) * person.dir;
      person.group.position.set(x0 + (x1 - x0) * f + person.off.x, person.body ? 0 : Math.abs(Math.sin(t * 7 + person.phase)) * 0.03, z0 + (z1 - z0) * f + person.off.z);
      person.group.rotation.y = Math.atan2((x1 - x0) * person.dir, (z1 - z0) * person.dir);
      person.bodyDt = Math.min(0.5, (person.bodyDt ?? 0) + dt);
      if (person.body && looked(person.group, person.group.position)) { person.body.update(person.bodyDt, { moving: true, speed: person.speed / scale }); person.bodyDt = 0; }
    });
  });
  let scale = 1;
  // The walkers step out only in their real bodies (or in the simple figures, if those can't load): never one, then the other.
  let waiting = true;

  /** The real vehicles (A17): once the kit has loaded, each car becomes its model, and the buses get their wheels. */
  async function upgradeVehicles() {
    await loadVehicles();
    for (const v of vehicles) {
      const made = v.spec.kind === 'bus' ? makeBus(BUS_COLORS[v.i % BUS_COLORS.length]) : makeModelVehicle(v.spec.kind, v.i);
      if (!made) continue;
      made.group.position.copy(v.group.position);
      made.group.rotation.y = v.yaw;
      scene.remove(v.group);
      scene.add(made.group);
      Object.assign(v, { group: made.group, head: made.head, tail: made.tail, wheels: made.wheels, wheelR: made.wheelR, length: made.length, width: made.width ?? v.width, cruise: made.speed * vary(v.i) });
    }
  }

  /** A ridden two-wheeler (Q18), facing +z: the model and its rider lean together; a lamp at each end. */
  function makeTwoWheeler(kind, i) {
    const c = makeCraft(kind, { paint: TWO_PAINT[kind]?.(i) ?? {} });
    if (!c) return null;
    const spec = CRAFT[kind];
    const lean = new THREE.Group();
    lean.add(c.group);
    const P = c.points;
    const rider = new THREE.Group();
    // Seated: placed each frame so the hips sit over the saddle (rideFrame); standing: feet on the deck.
    rider.position.copy(P.saddle ?? P.deck);
    lean.add(rider);
    // Small lamps on the bike itself: the front one on the handlebar, the back one under the saddle (or on the deck).
    const head = new THREE.MeshBasicMaterial({ color: 0x555555, toneMapped: false });
    const tail = new THREE.MeshBasicMaterial({ color: 0x3a1212, toneMapped: false });
    const lamp = (m, at) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.07 * METRE, 0.05 * METRE, 0.04 * METRE), m); b.position.copy(at); lean.add(b); };
    lamp(head, P.gripL.clone().add(P.gripR).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.07 * METRE, 0.06 * METRE)));
    lamp(tail, P.saddle ? P.saddle.clone().add(new THREE.Vector3(0, -0.12 * METRE, -0.14 * METRE)) : P.deck.clone().add(new THREE.Vector3(0, 0.04 * METRE, -spec.l * 0.45 * METRE)));
    const group = new THREE.Group();
    group.add(lean, contactShadow(0.5 * METRE + spec.w * METRE, spec.l * METRE + 0.4 * METRE));
    return { group, lean, rider, points: P, head, tail, wheels: [], wheelR: 1, length: spec.l * METRE, width: spec.w * METRE, speed: spec.speed, kind, two: true };
  }
  /**
   * A rider on their bike or scooter (Q19): hips just over the saddle (or feet on the deck), hands on the grips,
   * feet on the pedals going round with the wheels (or on a motorbike's pegs).
   */
  const at = new THREE.Vector3();
  function rideFrame(v, dt) {
    const P = v.points, body = v.riderBody;
    if (!P || !body) return;
    const seated = CRAFT[v.spec.kind].ride === 'seated';
    v.group.updateMatrixWorld(true);
    if (seated) {
      body.pelvis.getWorldPosition(at);
      v.lean.worldToLocal(at);
      const k = Math.min(1, dt * 12);
      v.rider.position.x += (0 - at.x) * k;
      v.rider.position.y += (P.saddle.y + 0.07 * METRE - at.y) * k;
      v.rider.position.z += (P.saddle.z - 0.02 * METRE - at.z) * k;
      v.group.updateMatrixWorld(true);
    }
    let pedals = null;
    if (P.crank) {
      // About 2.2 wheel turns to a turn of the cranks; the left pedal half a turn from the right.
      v.crankA = (v.crankA ?? 0) + (v.now * dt) / (0.34 * METRE) / 2.2;
      // (The ankle rides about 7 cm above the pedal, so the sole is on it.)
      pedals = [0, Math.PI].map((ph, i) => P.crank.clone().add(new THREE.Vector3((i ? -0.12 : 0.12) * METRE, Math.cos(v.crankA + ph) * P.crankR + 0.07 * METRE, Math.sin(v.crankA + ph) * P.crankR)));
    } else if (P.pegs) pedals = P.pegs;
    const W = (p) => v.lean.localToWorld(p.clone());
    body.update(dt, { ride: seated ? 'seated' : 'stand', moving: v.now > 0.05, speed: v.now, grips: [W(P.gripL), W(P.gripR)], pedals: pedals?.map(W) });
  }
  let makeBody = null, bodySize = 1;
  const seat = (v) => {
    if (!makeBody || v.riderBody) return;
    const body = makeBody(40 + v.i);
    const holder = new THREE.Group();
    holder.scale.setScalar(bodySize);
    holder.add(body.root);
    v.rider.add(holder);
    v.riderBody = body;
  };
  /** The two-wheelers take to the roads once their models are in (until then, nothing: never a car-shaped bike). */
  loadCraft().then(() => {
    TWO_WHEELERS.forEach((spec, k) => {
      const made = makeTwoWheeler(spec.kind, k);
      if (!made) return;
      scene.add(made.group);
      const i = VEHICLES.length + k;
      const v = { ...made, spec, i, route: kerbRoutes[spec.route], stops: [], served: -1, dwell: 0, dist: spec.at, cruise: made.speed * vary(i), now: 0, yaw: 0, x: 0, z: 0, dx: 0, dz: 1 };
      vehicles.push(v);
      allVehicles.push(v);
      seat(v);
    });
  }).catch(() => {});

  // ---------------------------------------------------------------- vehicles sent somewhere (Q19)
  const jobs = new Set();
  let jobSeq = 0;
  const BEACON = { blue: 0x2f6bff, red: 0xff2a2a, amber: 0xffa31a };
  /** A light bar on the roof: blue and red for the police, blue for an ambulance, red and blue for a fire engine, amber for works. */
  function lightBar(v, kind) {
    v.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(v.group);
    const top = box.max.y - v.group.position.y;
    const colors = { police: ['blue', 'red'], ambulance: ['blue', 'blue'], fire: ['red', 'blue'], works: ['amber', 'amber'] }[kind];
    if (!colors) return [];
    return colors.map((c, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.2 * METRE, 0.1 * METRE, 0.16 * METRE), new THREE.MeshBasicMaterial({ color: BEACON[c], toneMapped: false }));
      m.position.set((i ? -1 : 1) * 0.22 * METRE, top + 0.05 * METRE, (v.length ?? 1) * 0.1);
      v.group.add(m);
      return { m, color: new THREE.Color(BEACON[c]), phase: i * Math.PI };
    });
  }
  /** Moves a dispatch point off a crossroads (a vehicle pulled in there would hold everyone up). */
  function offCrossing(p) {
    for (const r of NET.rows) for (const c of NET.cols) {
      if (Math.abs(p[0] - c.x) < 2.5 && Math.abs(p[1] - r.y) < 2.5) {
        return p[1] === r.y ? [c.x + (p[0] >= c.x ? 3 : -3), p[1]] : [p[0], r.y + (p[1] >= r.y ? 3 : -3)];
      }
    }
    return p;
  }
  /**
   * Sends a vehicle by road to a square (Q19): a cab to someone who hailed it, the police, an ambulance, a fire engine,
   * a works van. It comes in from the nearest way into the map (out of sight), drives in the traffic, and pulls in at
   * the kerb there, its beacons going (lights: police, ambulance, fire, works). Returns its job: { v, arrived (a
   * promise), leave() (off out of town, gone at the edge), at (where it stops, in squares) }.
   */
  function dispatch(kind, to, { lights = null, seed = 0 } = {}) {
    const dest = offCrossing(snapToRoad([to.x, to.y]));
    let best = null;
    for (const e of ENTRIES) { const r = planRoute(snapToRoad(e), dest); if (r && r.length > 18 && (!best || r.length < best.length)) best = r; }
    if (!best) return null;
    const made = makeModelVehicle(kind, seed) ?? makeCar(CAR_COLORS[seed % CAR_COLORS.length]);
    if (!made) return null;
    scene.add(made.group);
    const job = { state: 'driving', kind, lights, at: { x: dest[0], y: dest[1] }, pull: 0 };
    job.arrived = new Promise((res) => { job.resolve = res; });
    const v = { ...made, spec: { kind, route: -1 }, i: 900 + jobSeq++, route: measure(lanePath(best.points.map(world), false), false), stops: [], served: -1, dwell: 0, dist: 0, now: made.speed, yaw: 0, x: 0, z: 0, dx: 0, dz: 1, job };
    v.cruise = made.speed * (lights && lights !== 'works' ? 1.3 : 1); // on a call: a little quicker
    job.v = v;
    job.beacons = lights ? lightBar(v, lights) : [];
    job.leave = () => {
      if (job.state === 'leaving' || job.state === 'gone') return;
      // Out by the way that goes on ahead if there is one (no U-turn in the street).
      const here = snapToRoad([Math.round(L.gx(v.x)), Math.round(L.gy(v.z))]);
      let out = null;
      for (const e of ENTRIES) {
        const r = planRoute(here, snapToRoad(e));
        if (!r || r.points.length < 2) continue;
        const [a, b] = r.points, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ahead = ((b[0] - a[0]) / d) * v.dx + ((b[1] - a[1]) / d) * v.dz > 0;
        const score = r.length + (ahead ? 0 : 60);
        if (!out || score < out.score) out = { r, score };
      }
      if (!out) { jobGone(v); return; }
      v.route = measure(lanePath(out.r.points.map(world), false), false);
      v.dist = 0;
      job.state = 'leaving';
    };
    /** On to another square (a cab with its fare aboard): resolves when it has pulled in there. */
    job.goTo = (to2) => {
      const here = snapToRoad([Math.round(L.gx(v.x)), Math.round(L.gy(v.z))]);
      const r = planRoute(here, offCrossing(snapToRoad([to2.x, to2.y])));
      if (!r) return null;
      v.route = measure(lanePath(r.points.map(world), false), false);
      v.dist = 0;
      job.state = 'driving';
      job.at = { x: r.points[r.points.length - 1][0], y: r.points[r.points.length - 1][1] };
      job.arrived = new Promise((res) => { job.resolve = res; });
      return job.arrived;
    };
    jobs.add(job);
    vehicles.push(v);
    return job;
  }
  function jobEnd(v) {
    const job = v.job;
    if (job.state === 'driving') { job.state = 'there'; v.dist = along(v.route, 0).total; v.now = 0; job.resolve(job); }
    else if (job.state === 'leaving') jobGone(v);
  }
  function jobGone(v) {
    v.job.state = 'gone';
    scene.remove(v.group);
    v.gone = true; // taken off the road after this frame's loop (not in the middle of it)
    jobs.delete(v.job);
  }
  /** Pulled in to the kerb (moved over toward it), beacons flashing while on the job. */
  function jobFrame(v, t, dt) {
    const job = v.job;
    job.pull += ((job.state === 'there' ? 0.72 : 0) - job.pull) * Math.min(1, dt * 1.5);
    v.group.position.x += -v.dz * job.pull;
    v.group.position.z += v.dx * job.pull;
    for (const b of job.beacons) {
      const on = job.state !== 'leaving' && Math.sin(t * 9 + b.phase) > 0;
      b.m.material.color.copy(b.color).multiplyScalar(on ? 1.6 : 0.15);
    }
  }

  // Fewer cars about (a fuel shortage, Q12.4): some cars leave the roads altogether (out of the traffic, not just
  // hidden, so nobody waits for a car that isn't there); the buses keep running.
  const allVehicles = vehicles.slice();
  let trafficShare = 1;
  function setTraffic(share) {
    if (share === trafficShare) return;
    trafficShare = share;
    const keep = allVehicles.filter((v, k) => v.spec.kind === 'bus' || share >= 1 || (k % 10) < share * 10);
    vehicles.length = 0;
    vehicles.push(...keep, ...[...jobs].map((j) => j.v)); // (vehicles sent somewhere stay out)
    for (const v of allVehicles) v.group.visible = keep.includes(v);
  }

  return {
    buses: vehicles, people, upgradeVehicles, setTraffic, dispatch, get jobs() { return jobs; },
    /** Real bodies (A12) for the people walking the streets: make(i) gives a body 1.2 tall, drawn at `size`. */
    upgrade(make, size) {
      scale = size;
      makeBody = make; bodySize = size;
      for (const v of vehicles) if (v.two) seat(v);
      people.forEach((person, i) => {
        const body = make(i);
        const holder = new THREE.Group();
        holder.scale.setScalar(size);
        holder.add(body.root);
        person.group.remove(person.figure);
        person.group.add(holder);
        person.figure = holder;
        person.body = body;
      });
      waiting = false;
    },
    /** The real bodies couldn't load: the simple figures walk instead. */
    showSimple() { waiting = false; },
  };
}
