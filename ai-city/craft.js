// Aircraft and two-wheelers (Q18, Sir: "upgrade the car and even create airport and helicopter and all sort of
// vehicles"): free models from Poly Pizza (public/models/craft, see its LICENSE.txt: two CC0, five CC-BY 3.0 by
// jeremy), each turned to face +z and scaled to a real size in metres, drawn at the city's scale (1 unit = 2.5 m).
// A helicopter's main rotor is cut out of its model and spun about its hub, with a faint disc while it turns fast.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METRE } from './layout.js';

const BASE = './models/craft/';
/**
 * Each model: its file; its real length in metres (its longest side, nose to tail, rotor included); the turn that
 * makes it face +z; and for two-wheelers, cruising speed (units a second), seat height (m) and how one rides it.
 */
export const CRAFT = {
  motorbike: { file: 'motorbike-alicecassie.glb', l: 2.1, yaw: Math.PI, speed: 4.2, seat: 0.8, ride: 'seated', w: 0.8, pegs: true },
  scooter: { file: 'scooter-jeremy.glb', l: 1.15, yaw: Math.PI, speed: 2.0, seat: 0.12, ride: 'standing', w: 0.5 },
  bicycle: { file: 'bicycle-jeremy.glb', l: 1.75, yaw: Math.PI, speed: 2.1, seat: 0.9, ride: 'seated', w: 0.6 },
  dumper: { file: 'dumptruck-jeremy.glb', l: 3.6, yaw: 0, w: 2.0 },
  airliner: { file: 'airplane-jeremy.glb', l: 37.6, yaw: -Math.PI / 2, w: 35.8 },
  'heli-blue': { file: 'helicopter-jeremy.glb', l: 12.5, yaw: -Math.PI / 2, w: 3, rotor: true },
  'heli-red': { file: 'helicopter-kazuma.glb', l: 8.6, yaw: 0, w: 3, rotor: true }, // (its longest side is its three-bladed rotor: about 11 m across)
};

let loading = null;
const models = new Map(); // kind -> { meshes: [{ geo, mat, rotor }], hub, rotorR, size }

/** Bakes a model into one space (facing +z, in metres, standing on y = 0, centred), its rotor apart if it has one. */
function prepare(kind, scene) {
  const spec = CRAFT[kind];
  const root = new THREE.Group();
  root.add(scene);
  scene.rotation.y = spec.yaw;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const k = spec.l / Math.max(size.x, size.z);
  const centre = box.getCenter(new THREE.Vector3());
  const fix = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z));
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(fix, o.matrixWorld));
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal'].includes(key)) g.deleteAttribute(key);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    // (A mesh with several materials comes as groups of triangles.)
    if (g.groups.length && mats.length > 1) for (const gr of g.groups) parts.push({ geo: slice(g, gr.start, gr.count), mat: mats[gr.materialIndex] });
    else parts.push({ geo: g, mat: mats[0] });
  });
  const height = size.y * k;
  let hub = null, rotorR = 0;
  if (spec.rotor) {
    // The main rotor (Sir's screenshot: the cabin roof spun and faded with the blades): the blades are what reaches
    // far out from the mast near the top. Their slab (from the lowest of those far triangles up) is the rotor; the
    // roof and the mast below it stay with the body.
    const tri = [];
    parts.forEach((p, pi) => { const a = p.geo.attributes.position; for (let t = 0; t < a.count; t += 3) { const ys = [a.getY(t), a.getY(t + 1), a.getY(t + 2)]; tri.push({ pi, t, x: (a.getX(t) + a.getX(t + 1) + a.getX(t + 2)) / 3, z: (a.getZ(t) + a.getZ(t + 1) + a.getZ(t + 2)) / 3, lo: Math.min(...ys), hi: Math.max(...ys) }); } });
    // The blades are flat (under 12 cm from their lowest corner to their highest), reach more than 1.6 m out from
    // the middle, and lie in the top part of the model; a tail fin is tall, so it never counts. The height where most
    // such triangles lie is the blades' slab; everything flat within it (and no further out than the blades) spins.
    const mx = tri.reduce((n, q) => n + q.x, 0) / (tri.length || 1), mz = tri.reduce((n, q) => n + q.z, 0) / (tri.length || 1);
    const flat = tri.filter((q) => q.hi - q.lo < 0.12 && q.hi > height * 0.6 && Math.hypot(q.x - mx, q.z - mz) > 1.6);
    const bins = new Map();
    for (const q of flat) { const k = Math.round(((q.lo + q.hi) / 2) / 0.1); bins.set(k, (bins.get(k) ?? 0) + 1); }
    let best = null;
    for (const [k, n] of bins) if (!best || n + (bins.get(k - 1) ?? 0) + (bins.get(k + 1) ?? 0) > best.n) best = { k, n: n + (bins.get(k - 1) ?? 0) + (bins.get(k + 1) ?? 0) };
    const slab = best ? [best.k * 0.1 - 0.18, best.k * 0.1 + 0.18] : null;
    const reachR = slab ? Math.max(...flat.filter((q) => q.lo >= slab[0] && q.hi <= slab[1]).map((q) => Math.hypot(q.x - mx, q.z - mz))) + 0.3 : 0;
    const floor = slab ? slab[0] : Infinity;
    const inSlab = (q) => slab && q.lo >= slab[0] && q.hi <= slab[1] && q.hi - q.lo < 0.12 && Math.hypot(q.x - mx, q.z - mz) <= reachR;
    const spinning = new Set(floor < Infinity ? tri.filter(inSlab).map((q) => `${q.pi}:${q.t}`) : []);
    const rotorParts = [];
    for (const [pi, p] of parts.splice(0).entries()) {
      const [keep, spin] = split(p.geo, (t) => spinning.has(`${pi}:${t}`));
      if (keep) parts.push({ geo: keep, mat: p.mat });
      if (spin) rotorParts.push({ geo: spin, mat: p.mat });
    }
    const sum = new THREE.Vector3();
    let n = 0;
    for (const p of rotorParts) { const a = p.geo.attributes.position; for (let i = 0; i < a.count; i++) { sum.x += a.getX(i); sum.y += a.getY(i); sum.z += a.getZ(i); n++; } }
    hub = n ? sum.divideScalar(n) : new THREE.Vector3(0, height, 0);
    for (const p of rotorParts) {
      p.geo.translate(-hub.x, -hub.y, -hub.z);
      const a = p.geo.attributes.position;
      for (let i = 0; i < a.count; i++) rotorR = Math.max(rotorR, Math.hypot(a.getX(i), a.getZ(i)));
      parts.push({ ...p, rotor: true });
    }
  }
  for (const p of parts) p.geo.computeVertexNormals();
  return { parts, hub, rotorR, size: new THREE.Vector3(size.x * k, height, size.z * k), points: spec.ride ? ridePoints(parts, height, spec) : null };
}

/**
 * Where a rider touches a two-wheeler (Q19), found in its shape (metres, facing +z): the grips are the ends of the
 * handlebar (the highest part at the front), the saddle the highest part at the back; the pedals turn round a crank
 * below and a little ahead of the saddle (a motorbike's pegs and a scooter's deck are fixed).
 */
function ridePoints(parts, H, spec) {
  const vs = [];
  for (const p of parts) { const a = p.geo.attributes.position; for (let i = 0; i < a.count; i++) vs.push(new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i))); }
  const Lz = spec.l;
  const bars = vs.filter((v) => v.z > Lz * 0.12 && v.y > H * 0.8);
  const gl = bars.reduce((m, v) => (v.x > m.x ? v : m), bars[0] ?? new THREE.Vector3(0.25, H, Lz * 0.3));
  const gr = bars.reduce((m, v) => (v.x < m.x ? v : m), bars[0] ?? new THREE.Vector3(-0.25, H, Lz * 0.3));
  const grip = (v) => new THREE.Vector3(v.x - Math.sign(v.x) * 0.05, v.y - 0.01, v.z);
  const rear = vs.filter((v) => v.z < 0.05 && Math.abs(v.x) < 0.1);
  const top = rear.reduce((m, v) => (v.y > m.y ? v : m), rear[0] ?? new THREE.Vector3(0, H * 0.8, -Lz * 0.2));
  const saddle = new THREE.Vector3(0, top.y, top.z);
  if (spec.ride === 'standing') {
    const deck = vs.filter((v) => Math.abs(v.z) < Lz * 0.25 && v.y < H * 0.3).reduce((m, v) => Math.max(m, v.y), 0.1);
    return { gripL: grip(gl), gripR: grip(gr), deck: new THREE.Vector3(0, deck, -0.05), feet: [new THREE.Vector3(0.06, deck, 0.08), new THREE.Vector3(-0.06, deck, -0.14)] };
  }
  const crank = spec.pegs ? null : new THREE.Vector3(0, 0.29, saddle.z + 0.2);
  const pegs = spec.pegs ? [new THREE.Vector3(0.2, 0.34, saddle.z + 0.32), new THREE.Vector3(-0.2, 0.34, saddle.z + 0.32)] : null;
  return { gripL: grip(gl), gripR: grip(gr), saddle, crank, crankR: 0.17, pegs };
}

/** Triangles [start, start + count) of a non-indexed geometry. */
function slice(g, start, count) {
  const out = new THREE.BufferGeometry();
  for (const [key, a] of Object.entries(g.attributes)) out.setAttribute(key, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
  return out;
}
/** A non-indexed geometry's triangles in two: those not / picked out by test(the triangle's first corner's index). */
function split(g, test) {
  const a = g.attributes.position;
  const keep = [], spin = [];
  for (let t = 0; t < a.count; t += 3) (test(t) ? spin : keep).push(t);
  const make = (list) => {
    if (!list.length) return null;
    const out = new THREE.BufferGeometry();
    for (const [key, attr] of Object.entries(g.attributes)) {
      const arr = new Float32Array(list.length * 3 * attr.itemSize);
      list.forEach((t, i) => arr.set(attr.array.subarray(t * attr.itemSize, (t + 3) * attr.itemSize), i * 3 * attr.itemSize));
      out.setAttribute(key, new THREE.BufferAttribute(arr, attr.itemSize));
    }
    return out;
  };
  return [make(keep), make(spin)];
}

/** Loads every model once; resolves when they are in (or rejects, and the city goes on without them). */
export function loadCraft() {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(Object.entries(CRAFT).map(async ([kind, spec]) => {
      const gltf = await loader.loadAsync(BASE + spec.file);
      models.set(kind, prepare(kind, gltf.scene));
    }));
    return models;
  })();
  return loading;
}
export const craftReady = () => models.size === Object.keys(CRAFT).length;

/**
 * One of them, at the city's scale, facing +z with its middle at the origin on the ground. `paint` swaps colours
 * by the model's material name (a livery). Returns { group, inner, rotor, disc, size (units), spec }.
 */
export function makeCraft(kind, { paint = {}, shadow = true } = {}) {
  const m = models.get(kind);
  if (!m) return null;
  const inner = new THREE.Group();
  let rotor = null, disc = null;
  const own = new Map();
  // (The rotor has materials of its own: it fades as it spins, the body never does.)
  const matFor = (mat, spinning) => {
    const key = `${mat.uuid}|${spinning ? 1 : 0}`;
    if (!own.has(key)) {
      const c = mat.clone();
      const swap = paint[mat.name];
      if (swap !== undefined) c.color.set(swap);
      c.roughness = Math.min(c.roughness ?? 0.6, 0.55);
      own.set(key, c);
    }
    return own.get(key);
  };
  for (const p of m.parts) {
    const mesh = new THREE.Mesh(p.geo, matFor(p.mat, p.rotor));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (p.rotor) {
      if (!rotor) { rotor = new THREE.Group(); rotor.position.copy(m.hub); inner.add(rotor); }
      rotor.add(mesh);
    } else inner.add(mesh);
  }
  if (rotor) {
    // A turning rotor blurs into a faint disc.
    disc = new THREE.Mesh(new THREE.CircleGeometry(m.rotorR, 32), new THREE.MeshBasicMaterial({ color: 0x20262c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.copy(m.hub);
    inner.add(disc);
  }
  inner.scale.setScalar(METRE);
  const group = new THREE.Group();
  group.add(inner);
  // Where a rider touches it, in the group's space (units).
  const points = m.points ? Object.fromEntries(Object.entries(m.points).map(([k, v]) => [k, v?.isVector3 ? v.clone().multiplyScalar(METRE) : Array.isArray(v) ? v.map((x) => x.clone().multiplyScalar(METRE)) : typeof v === 'number' ? v * METRE : v])) : null;
  return { group, inner, rotor, disc, points, size: m.size.clone().multiplyScalar(METRE), hubY: m.hub ? m.hub.y * METRE : 0, spec: CRAFT[kind] };
}

/** Spins a rotor at `rpm` (0 to 1 of full speed): the blades turn, and fade into the disc as they speed up. */
export function spinRotor(c, rpm, dt) {
  if (!c?.rotor) return;
  c.rotor.rotation.y += rpm * 32 * dt;
  c.disc.material.opacity = Math.max(0, rpm - 0.45) * 0.45;
  const blades = Math.max(0.15, 1 - Math.max(0, rpm - 0.5) * 1.6);
  c.rotor.traverse((o) => { if (o.isMesh) { o.material.transparent = blades < 1; o.material.opacity = blades; } });
}
