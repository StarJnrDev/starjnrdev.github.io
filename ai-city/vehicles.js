// The city's vehicles (A17): real models from Kenney's Car Kit (CC0, public/models/vehicles, packed by
// scripts/vehicles/build_vehicles.py) at real sizes, and a city bus built here. Kenney's cars are toys, wide and
// tall for their length, so each body is stretched to a real car's length, width and height while its wheels
// stay round at a real wheel's size; the wheels turn as it drives. Private cars come in real-world paint: mostly
// white, silver and black, some blue and red; taxis, police cars, ambulances and bin lorries keep their liveries.
// Everything is built in metres and drawn at the city's scale (1 unit = 2.5 m). Vehicles face +z.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { contactShadow } from './shadow.js';
import { METRE } from './layout.js';

/**
 * Each model's real size in metres (length, width, height), its wheels' diameter, cruising speed (units a
 * second), and the colour swatch its paint uses on the kit's colour sheet ([column, row]), if it can be repainted.
 */
export const VEHICLE_TYPES = {
  sedan: { l: 4.7, w: 1.82, h: 1.45, wheel: 0.66, speed: 4.2, paint: [6, 1] },
  'sedan-sports': { l: 4.5, w: 1.85, h: 1.3, wheel: 0.66, speed: 4.5, paint: [6, 1] },
  'hatchback-sports': { l: 4.2, w: 1.8, h: 1.42, wheel: 0.64, speed: 4.4, paint: [3, 1] },
  suv: { l: 4.7, w: 1.9, h: 1.75, wheel: 0.76, speed: 4.1, paint: [3, 1] },
  'suv-luxury': { l: 5.0, w: 1.97, h: 1.82, wheel: 0.8, speed: 4.1, paint: [4, 1] },
  taxi: { l: 4.8, w: 1.82, h: 1.62, wheel: 0.66, speed: 4.2 },
  police: { l: 4.95, w: 1.9, h: 1.62, wheel: 0.68, speed: 4.4 },
  ambulance: { l: 6.2, w: 2.1, h: 2.75, wheel: 0.78, speed: 4.0 },
  van: { l: 5.1, w: 1.98, h: 2.0, wheel: 0.72, speed: 3.9, paint: [7, 1], fleet: true },
  delivery: { l: 7.0, w: 2.3, h: 3.0, wheel: 0.9, speed: 3.5, paint: [3, 1], fleet: true },
  truck: { l: 5.4, w: 2.0, h: 1.88, wheel: 0.8, speed: 3.9, paint: [3, 1] },
  'garbage-truck': { l: 8.4, w: 2.5, h: 3.3, wheel: 1.0, speed: 3.0 },
  // Q18: a fire engine, flatbeds, and the works vehicles (a tractor and a wheel loader: their back wheels are bigger).
  firetruck: { l: 8.6, w: 2.5, h: 3.3, wheel: 1.0, speed: 3.6 },
  'truck-flat': { l: 5.4, w: 2.0, h: 1.9, wheel: 0.8, speed: 3.9, paint: [3, 1], fleet: true },
  'delivery-flat': { l: 7.2, w: 2.3, h: 2.6, wheel: 0.9, speed: 3.5, paint: [3, 1], fleet: true },
  tractor: { l: 3.9, w: 2.0, h: 2.8, wheel: 0.9, speed: 2.0 },
  'tractor-shovel': { l: 6.2, w: 2.4, h: 3.1, wheel: 1.0, speed: 1.8 },
};

// Paint with a clear coat that catches the sky, and dark glass (Q18: "upgrade the car"); the city lends it a sky to
// reflect (setVehicleSky), as its own scene has none.
let skyMap = null;
let paintMat = null, wheelMat = null;
/** How much of that sky shows: all of it by day, a little by night (0 to 1). */
export function setVehicleDaylight(day) {
  if (paintMat) paintMat.envMapIntensity = 0.12 + 0.8 * day;
  if (wheelMat) wheelMat.envMapIntensity = 0.05 + 0.2 * day;
}
/** The sky the cars' paint and glass reflect: a small prefiltered environment from the page. */
export function setVehicleSky(texture) {
  skyMap = texture;
  for (const m of [paintMat, wheelMat]) if (m) { m.envMap = texture; m.needsUpdate = true; }
}

// Real-world car colours, by how often you see them: white, silver, black, grey, blue, red, then the odd one.
// Swatches on the kit's colour sheet (8 columns by 4 rows, each a flat and a shaded half).
const CAR_PAINT = [[6, 2], [6, 2], [6, 2], [5, 2], [5, 2], [5, 2], [1, 2], [1, 2], [1, 2], [4, 2], [4, 2], [7, 1], [3, 3], [6, 1], [6, 1], [3, 1], [0, 2], [2, 3]];
const FLEET_PAINT = [[6, 2], [6, 2], [6, 2], [5, 2], [7, 1], [6, 1], [3, 1]];

let loading = null; // the models on their way
let kit = null;     // the loaded models, by name
const painted = new Map(); // "model|col,row" -> body geometry with its paint moved to that swatch

/** Loads the models once; resolves with them (or rejects, and the city keeps its simple vehicles). */
export function loadVehicles() {
  loading ??= new GLTFLoader().loadAsync('./models/vehicles/vehicles.gltf').then((gltf) => {
    const byName = new Map();
    for (const root of gltf.scene.children) byName.set(root.name, root);
    // One glossy material for the bodies (clear-coated paint, glass, chrome all on the kit's colour sheet) and a
    // matte one for the tyres.
    let sheet = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !sheet) sheet = o.material; });
    paintMat = new THREE.MeshPhysicalMaterial({ map: sheet?.map ?? null, roughness: 0.38, metalness: 0.12, clearcoat: 0.8, clearcoatRoughness: 0.12, envMap: skyMap, envMapIntensity: 0.9 });
    wheelMat = new THREE.MeshStandardMaterial({ map: sheet?.map ?? null, roughness: 0.82, metalness: 0.05, envMap: skyMap, envMapIntensity: 0.25 });
    for (const root of gltf.scene.children) {
      root.traverse((o) => {
        if (!o.isMesh) return;
        let p = o;
        while (p && p !== root && !/^wheel/.test(p.name)) p = p.parent;
        o.material = /^wheel/.test(p?.name ?? '') || /^wheel/.test(root.name) ? wheelMat : paintMat;
      });
    }
    kit = byName;
    return byName;
  });
  return loading;
}

/** A body's paint moved to another swatch: only the parts painted in the model's own paint colour change. */
function repaint(name, mesh, from, to) {
  const key = `${name}|${to.join(',')}`;
  if (!painted.has(key)) {
    const geo = mesh.geometry.clone();
    const uv = geo.attributes.uv;
    const du = (to[0] - from[0]) / 8, dv = (to[1] - from[1]) / 4;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      if (Math.floor(u * 8) === from[0] && Math.floor(v * 4) === from[1]) uv.setXY(i, u + du, v + dv);
    }
    uv.needsUpdate = true;
    painted.set(key, geo);
  }
  return painted.get(key);
}

const lightGeo = new THREE.BoxGeometry(1, 1, 1);
/** Head and tail lights: small glowing patches the city brightens after dark (and the tail lights when braking). */
function addLights(g, { l, w, h }, low = 0.32) {
  const head = new THREE.MeshBasicMaterial({ color: 0x555555, toneMapped: false });
  const tail = new THREE.MeshBasicMaterial({ color: 0x3a1212, toneMapped: false });
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(lightGeo, head);
    a.scale.set(w * 0.16, h * 0.06, 0.03);
    a.position.set(s * w * 0.33, h * low, l / 2 + 0.02);
    const b = new THREE.Mesh(lightGeo, tail);
    b.scale.set(w * 0.13, h * 0.07, 0.03);
    b.position.set(s * w * 0.36, h * (low + 0.08), -l / 2 - 0.02);
    g.add(a, b);
  }
  return { head, tail };
}

/**
 * A car, van or lorry from the kit, in metres facing +z, its body stretched to real proportions. Returns
 * { group (world units), head, tail, wheels, wheelR (units), length (units), speed }.
 */
export function makeModelVehicle(name, seed = 0) {
  const spec = VEHICLE_TYPES[name];
  const src = kit?.get(name);
  if (!spec || !src) return null;
  const inner = new THREE.Group();
  const box = new THREE.Box3().setFromObject(src);
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const sx = spec.w / size.x, sy = spec.h / size.y, sz = spec.l / size.z;
  const wheels = [];
  // Wheels of different sizes (a tractor's big back wheels): each kept in proportion to the smallest, which is the real
  // size given; all stand on the ground.
  const wheelYs = src.children.filter((p) => /^wheel-(front|back)-(left|right)/.test(p.name)).map((p) => p.position.y);
  const smallest = wheelYs.length ? Math.min(...wheelYs) : 1;
  const choices = spec.fleet ? FLEET_PAINT : CAR_PAINT;
  const paint = spec.paint ? choices[(seed * 7 + 3) % choices.length] : null;
  for (const part of src.children) {
    const c = part.clone();
    // The road wheels (the loader numbers repeated names: wheel-front-left_3); a spare on the back stays put.
    const wheel = /^wheel-(front|back)-(left|right)/.test(c.name);
    c.position.set((part.position.x - mid.x) * sx, (part.position.y - box.min.y) * sy, (part.position.z - mid.z) * sz);
    if (wheel) {
      // Round wheels at a real size, standing on the ground.
      const d = spec.wheel * (smallest > 0 ? part.position.y / smallest : 1);
      c.scale.setScalar(d / 0.6);
      c.position.y = d / 2;
      wheels.push(c);
    } else {
      c.scale.set(sx, sy, sz);
      // Repaint every painted part (the body, a spoiler), each in as many pieces as it has.
      let k = 0;
      if (paint) c.traverse((o) => { if (o.isMesh) o.geometry = repaint(`${name}#${c.name.replace(/_\d+$/, '')}#${k++}`, o, spec.paint, paint); });
    }
    c.traverse((o) => { if (o.isMesh) { o.castShadow = !wheel; o.receiveShadow = true; } });
    inner.add(c);
  }
  const { head, tail } = addLights(inner, spec);
  const group = new THREE.Group();
  inner.scale.setScalar(METRE);
  group.add(inner, contactShadow((spec.w + 0.5) * METRE, (spec.l + 0.6) * METRE));
  return { group, head, tail, wheels, wheelR: (spec.wheel / 2) * METRE, length: spec.l * METRE, width: spec.w * METRE, speed: spec.speed, kind: name };
}

/**
 * A city bus, 10.5 m long, 2.55 m wide, 3.2 m high, in the kit's rounded style: a cream body in its route's
 * colour, a band of dark windows, a big windscreen, two doors on the kerb side, a lit destination sign,
 * mirrors, a cooling unit on the roof and (once the kit is in) its truck wheels.
 */
export function makeBus(livery) {
  const L = 10.5, W = 2.55, H = 3.2, base = 0.38;
  const paint = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.42, metalness: 0.15 });
  const band = new THREE.MeshStandardMaterial({ color: livery, roughness: 0.45, metalness: 0.15 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x18242d, roughness: 0.08, metalness: 0.5 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.7 });
  const sign = new THREE.MeshBasicMaterial({ color: 0xffb648, toneMapped: false });
  const byMat = new Map([[paint, []], [band, []], [glass, []], [trim, []], [sign, []]]);
  const rounded = (m, w, h, d, x, y, z, r = 0.12) => { const g = new RoundedBoxGeometry(w, h, d, 3, r); g.translate(x, y, z); byMat.get(m).push(g); };
  const flat = (m, w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); byMat.get(m).push(g); };
  const top = base + H - 0.1;
  rounded(paint, W, H - 0.1, L, 0, base + (H - 0.1) / 2, 0, 0.22);
  rounded(band, W + 0.02, 0.62, L - 0.2, 0, base + 0.34, 0, 0.1); // the skirt in the route's colour
  rounded(band, W + 0.02, 0.14, L - 0.3, 0, base + 1.08, 0, 0.05); // a stripe under the windows
  // Side windows (both sides), the windscreen, the back window.
  flat(glass, W + 0.03, 1.2, L - 1.9, 0, base + 1.82, -0.45);
  rounded(glass, W - 0.2, 1.7, 0.1, 0, base + 1.72, L / 2 - 0.01, 0.08);
  rounded(glass, W - 0.5, 0.9, 0.1, 0, base + 2.0, -L / 2 + 0.01, 0.06);
  // Doors on the kerb side (the right, -x, as it faces +z): the front one by the driver, one in the middle.
  for (const [z0, z1] of [[3.75, 4.85], [-0.35, 0.85]]) {
    flat(glass, 0.05, 2.25, z1 - z0 - 0.12, -W / 2 - 0.01, base + 0.05 + 1.12, (z0 + z1) / 2);
    flat(trim, 0.06, 2.35, 0.06, -W / 2 - 0.02, base + 1.2, (z0 + z1) / 2);
    for (const z of [z0, z1]) flat(trim, 0.06, 2.35, 0.08, -W / 2 - 0.02, base + 1.2, z);
  }
  // The destination sign over the windscreen, and a smaller one by the front door.
  flat(trim, W - 0.3, 0.42, 0.06, 0, top - 0.32, L / 2 + 0.03);
  flat(sign, W - 0.5, 0.26, 0.04, 0, top - 0.32, L / 2 + 0.07);
  flat(sign, 0.04, 0.22, 0.9, -W / 2 - 0.03, base + 2.2, 2.6);
  // Bumpers, the cooling unit on the roof, mirrors on stalks.
  rounded(trim, W - 0.05, 0.32, 0.22, 0, base + 0.12, L / 2 + 0.05, 0.08);
  rounded(trim, W - 0.05, 0.32, 0.22, 0, base + 0.12, -L / 2 - 0.05, 0.08);
  rounded(paint, 1.7, 0.32, 2.6, 0, top + 0.12, -1.6, 0.12);
  for (const s of [-1, 1]) {
    flat(trim, 0.05, 0.05, 0.45, s * (W / 2 + 0.12), top - 0.55, L / 2 - 0.15);
    rounded(trim, 0.08, 0.38, 0.22, s * (W / 2 + 0.32), top - 0.8, L / 2 - 0.35, 0.03);
  }
  // Dark arches over the wheels.
  for (const z of [3.2, -2.9]) for (const s of [-1, 1]) flat(trim, 0.04, 0.62, 1.25, s * (W / 2 + 0.005), base + 0.3, z);
  const inner = new THREE.Group();
  for (const [m, list] of byMat) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), m);
    mesh.castShadow = m !== sign;
    mesh.receiveShadow = true;
    inner.add(mesh);
  }
  const { head, tail } = addLights(inner, { l: L + 0.1, w: W, h: H }, 0.24);
  // Wheels: the kit's truck wheels once loaded, plain ones until then.
  const wheels = [];
  const truckWheel = kit?.get('wheel-truck');
  const D = 1.0;
  for (const z of [3.2, -2.9]) for (const s of [-1, 1]) {
    let w;
    if (truckWheel) {
      w = truckWheel.clone();
      w.scale.setScalar(D / 0.6);
      if (s < 0) w.rotation.y = Math.PI;
    } else {
      w = new THREE.Mesh(new THREE.CylinderGeometry(D / 2, D / 2, 0.32, 16), trim);
      w.geometry.rotateZ(Math.PI / 2);
    }
    w.position.set(s * (W / 2 - 0.12), D / 2, z);
    w.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
    wheels.push(w);
    inner.add(w);
  }
  inner.scale.setScalar(METRE);
  const group = new THREE.Group();
  group.add(inner, contactShadow((W + 0.6) * METRE, (L + 0.8) * METRE));
  return { group, head, tail, wheels, wheelR: (D / 2) * METRE, length: L * METRE, width: W * METRE, speed: 3.0, kind: 'bus' };
}

