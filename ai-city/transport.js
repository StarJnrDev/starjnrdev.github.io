// Getting about beyond the streets (Q18, Sir: "create airport and helicopter and all sort of vehicles"): the water
// south of the city is a channel 75 m across, with boats on it; a light railway runs on a viaduct along the
// waterfront; Tidewater Road crosses a causeway to Starling Airfield on the far shore, where airliners take off and
// land; two helicopters fly between the airfield, a tour over the city and the Lumen Heliport at the foot of Lumen
// Gardens, a pad anyone can walk out onto (a helicopter waits overhead until it is clear). All at real sizes, in
// world units of 2.5 m. Everything here is the page's own: the city does not track it.
//
// Models: Kenney's Watercraft Kit and Train Kit (CC0, public/models/boats, public/models/trains) and the aircraft in
// public/models/craft (craft.js, credits in its LICENSE.txt); the airfield, the heliport, the viaduct and the
// causeway are built here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { METRE } from './layout.js';
import { loadCraft, makeCraft, spinRotor } from './craft.js';
import { AIRPORT_ROAD, SHORE_ROAD } from './life.js';
import { loadVehicles, makeModelVehicle } from './vehicles.js';

const M = METRE; // units per metre

/** Where everything is, from the city's layout: the shores, the roads beyond the board, the airfield's parts. */
export function transportLayout(L, heliport = { x: 47, y: 22 }) {
  const cx = (L.left + L.right) / 2;
  const shoreN = L.bottom + 25;          // the city's waterfront
  const shoreS = shoreN + 30;            // the far shore, 75 m across the water
  const roadX = L.x(51);                 // Tidewater Road, and the causeway
  const shoreRoadZ = L.z(SHORE_ROAD), airportRoadZ = L.z(AIRPORT_ROAD);
  const termZ0 = airportRoadZ + 2.6, termZ1 = termZ0 + 10;
  const apron = { x0: roadX - 82, x1: roadX + 52, z0: termZ1 + 0.5, z1: termZ1 + 17.5 };
  // The taxiway far enough out that a taxiing airliner's wingtip (18 m from its middle) clears the tails on the stands.
  const taxiZ = apron.z1 + 8.5, runZ = taxiZ + 18, runW = 18;
  const pad = L.x(heliport.x), padZ = L.z(heliport.y);
  return {
    cx, shoreN, shoreS, roadX, shoreRoadZ, airportRoadZ, viaductZ: shoreN - 6,
    terminal: { x: roadX, z0: termZ0, z1: termZ1, w: 48, h: 5.2 },
    tower: { x: roadX + 36, z: termZ0 + 4 },
    hangars: [roadX - 44, roadX - 64].map((x) => ({ x, z0: termZ0 + 1, z1: termZ1 })),
    apron, taxiZ, runZ, runW, runX0: cx - 320, runX1: cx + 320,
    stands: [roadX - 30, roadX - 8, roadX + 14].map((x) => ({ x, z: apron.z0 + 1.6 + 7.5 })),
    airPad: { x: roadX + 40, z: apron.z0 + 7 },
    cityPad: { x: pad, z: padZ, r: 2.4 },
  };
}

/**
 * @param {{ scene: THREE.Scene, animated: Function[], L: any, lit: any, map: any, calm: () => boolean,
 *   people: () => { x: number, z: number }[], label: (text: string, cls: string) => HTMLElement }} opts
 */
export function createTransport({ scene, animated, L, lit, map, calm = () => false, people = () => [], label }) {
  const T = transportLayout(L, map.heliport ?? undefined);
  const statics = new Map(); // material -> geometries, merged at the end
  const mat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  const MAT = {
    concrete: mat({ color: 0xbab6ad }), apron: mat({ color: 0xa9a7a1 }), asphalt: mat({ color: 0x2f3236, roughness: 0.95 }),
    grass: mat({ color: 0x5f7d4a, roughness: 1 }), paving: mat({ color: 0x9a948a, roughness: 0.95 }), white: mat({ color: 0xeeeeea, roughness: 0.6 }),
    yellow: mat({ color: 0xe8c53a, roughness: 0.6 }), glass: mat({ color: 0x1d3442, roughness: 0.1, metalness: 0.6 }), steel: mat({ color: 0x8c949b, roughness: 0.45, metalness: 0.5 }),
    roof: mat({ color: 0xd7d9dc, roughness: 0.6 }), dark: mat({ color: 0x24282c }), stone: mat({ color: 0x8b857a, roughness: 0.95 }),
    hangar: mat({ color: 0x7d8a93, roughness: 0.6, metalness: 0.3 }), orange: mat({ color: 0xff6a1a, roughness: 0.7 }),
  };
  const add = (m, g) => { if (!statics.has(m)) statics.set(m, []); statics.get(m).push(g.index ? g.toNonIndexed() : g); };
  const box = (m, w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); add(m, g); };
  const flat = (m, w, d, x, z, y = 0) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, y, z); add(m, g); };
  const cyl = (m, r0, r1, h, x, y, z, seg = 12) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); add(m, g); };

  // ---------------------------------------------------------------- the waterfront, the causeway, the far shore
  // (Layers far enough apart that they never flicker through each other at a distance: the dark ground lies at -0.06,
  // the paving and the grass at -0.03, the airfield's concrete and asphalt at 0, their markings just above.)
  // Paving along the city's waterfront, and a stone edge on both shores.
  flat(MAT.paving, 660, T.shoreN - L.bottom, T.cx, (L.bottom + T.shoreN) / 2, -0.03);
  box(MAT.stone, 660, 0.3, 0.5, T.cx, -0.1, T.shoreN - 0.1);
  box(MAT.stone, 660, 0.3, 0.5, T.cx, -0.1, T.shoreS + 0.1);
  // The causeway: Tidewater Road over the water on a stone bank, with a parapet each side.
  const RW = L.spanX ? L.spanX(51) : 2.8;
  box(MAT.stone, RW + 2.8, 0.4, T.shoreS - T.shoreN + 0.4, T.roadX, -0.19, (T.shoreN + T.shoreS) / 2);
  for (const s of [-1, 1]) box(MAT.stone, 0.25, 0.42, T.shoreS - T.shoreN, T.roadX + s * (RW / 2 + 1.25), 0.2, (T.shoreN + T.shoreS) / 2);
  // The far shore: the airfield's grass from the water's edge back past the runway.
  const fieldZ1 = T.runZ + 40;
  flat(MAT.grass, 680, fieldZ1 - T.shoreS, T.cx, (T.shoreS + fieldZ1) / 2, -0.03);

  // ---------------------------------------------------------------- Starling Airfield
  const A = T.apron, R = T.terminal;
  flat(MAT.apron, A.x1 - A.x0, A.z1 - A.z0, (A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2, 0);
  // The taxiway along the runway, its links from the apron and to the runway, and the runway itself.
  flat(MAT.asphalt, T.runX1 - T.runX0, 9.2, T.cx, T.taxiZ, 0);
  for (const x of [T.cx - 200, T.cx - 140, T.roadX + 10, T.runX1 - 30]) flat(MAT.asphalt, 9.2, T.runZ - T.runW / 2 - T.taxiZ - 4.6, x, (T.taxiZ + 4.6 + T.runZ - T.runW / 2) / 2, 0);
  flat(MAT.asphalt, T.runX1 - T.runX0 + 20, T.runW, T.cx, T.runZ, 0);
  // Runway markings: a dashed centre line, edge lines, and the threshold stripes at each end.
  for (let x = T.runX0 + 30; x < T.runX1 - 30; x += 20) flat(MAT.white, 12, 0.36, x, T.runZ, 0.02);
  for (const s of [-1, 1]) flat(MAT.white, T.runX1 - T.runX0, 0.36, T.cx, T.runZ + s * (T.runW / 2 - 0.6), 0.02);
  for (const end of [T.runX0 + 6, T.runX1 - 6]) for (let k = -3.5; k <= 3.5; k++) flat(MAT.white, 12, 0.7, end, T.runZ + k * 2, 0.02);
  // Taxiway centre line, and lines on the apron to each stand.
  flat(MAT.yellow, T.runX1 - T.runX0, 0.2, T.cx, T.taxiZ, 0.02);
  for (const st of T.stands) flat(MAT.yellow, 0.2, T.taxiZ - A.z0, st.x, (A.z0 + T.taxiZ) / 2, 0.02);
  // The apron runs on to the taxiway (the stands' lead-in lines cross it).
  flat(MAT.apron, A.x1 - A.x0, T.taxiZ - 4.6 - A.z1, (A.x0 + A.x1) / 2, (A.z1 + T.taxiZ - 4.6) / 2, 0);
  // The terminal: a long glass hall under a white roof that reaches out over the road, on a stone base.
  const tz = (R.z0 + R.z1) / 2;
  box(MAT.concrete, R.w, 0.4, R.z1 - R.z0, R.x, 0.2, tz);
  box(MAT.glass, R.w - 0.4, R.h - 0.6, R.z1 - R.z0 - 0.4, R.x, 0.4 + (R.h - 0.6) / 2, tz);
  for (let x = -R.w / 2 + 2; x < R.w / 2; x += 2.4) {
    box(MAT.white, 0.12, R.h - 0.6, 0.12, R.x + x, 0.4 + (R.h - 0.6) / 2, R.z0 + 0.15);
    box(MAT.white, 0.12, R.h - 0.6, 0.12, R.x + x, 0.4 + (R.h - 0.6) / 2, R.z1 - 0.15);
  }
  box(MAT.white, R.w - 0.4, 0.14, 0.14, R.x, 2.6, R.z0 + 0.15);
  box(MAT.roof, R.w + 3, 0.5, R.z1 - R.z0 + 4, R.x, R.h + 0.05, tz - 0.6);
  for (const x of [-R.w / 2 - 0.6, -R.w / 4, 0, R.w / 4, R.w / 2 + 0.6]) box(MAT.white, 0.3, R.h, 0.3, R.x + x, R.h / 2, R.z0 - 2.2);
  // Two airbridges from the terminal out to the inner stands.
  for (const st of T.stands.slice(1)) {
    box(MAT.steel, 1.2, 1.3, 5.2, st.x - 3.2, 2.0, R.z1 + 2.6);
    box(MAT.dark, 0.3, 1.9, 0.3, st.x - 3.2, 0.95, R.z1 + 4.6);
  }
  // The control tower: a slim shaft, a glass cab, a roof and a beacon.
  const TW = T.tower;
  cyl(MAT.concrete, 1.0, 1.3, 13, TW.x, 6.5, TW.z, 16);
  cyl(MAT.concrete, 2.0, 1.4, 0.8, TW.x, 13.2, TW.z, 8);
  cyl(MAT.glass, 2.2, 2.0, 1.7, TW.x, 14.45, TW.z, 8);
  cyl(MAT.dark, 2.5, 2.3, 0.35, TW.x, 15.45, TW.z, 8);
  cyl(MAT.steel, 0.06, 0.06, 1.4, TW.x, 16.3, TW.z, 6);
  // Hangars: arched roofs, their doors open to the apron.
  for (const h of T.hangars) {
    const d = h.z1 - h.z0;
    const arch = new THREE.CylinderGeometry(6, 6, d, 18, 1, false, -Math.PI / 2, Math.PI);
    arch.rotateX(Math.PI / 2); arch.rotateZ(Math.PI / 2); arch.scale(1.35, 1, 1);
    arch.translate(h.x, 0.3, (h.z0 + h.z1) / 2);
    add(MAT.hangar, arch);
    box(MAT.dark, 15, 5.4, 0.1, h.x, 2.8, h.z1 + 0.02);
  }
  // A windsock between the taxiway and the runway, and a little fleet on the apron.
  box(MAT.steel, 0.08, 2.6, 0.08, T.cx + 30, 1.3, T.taxiZ + 7);
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.12, 1.5, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xff6a1a, side: THREE.DoubleSide, roughness: 0.8 }));
  sock.geometry.rotateZ(Math.PI / 2); sock.geometry.translate(0.75, 0, 0);
  sock.position.set(T.cx + 30, 2.5, T.taxiZ + 7);
  scene.add(sock);
  // The airfield's own helicopter pad, on the apron's east end.
  padMarks(T.airPad.x, T.airPad.z, 0.02);

  // ---------------------------------------------------------------- the Lumen Heliport, in the city
  const P = T.cityPad;
  {
    const g = new THREE.CylinderGeometry(P.r, P.r, 0.06, 32);
    g.translate(P.x, 0.01, P.z);
    add(MAT.concrete, g);
    padMarks(P.x, P.z, 0.045);
    // A windsock at its edge, by the trees.
    box(MAT.steel, 0.05, 1.65, 0.05, P.x - P.r - 0.5, 0.82, P.z - 0.8);
  }
  // A smaller windsock for the city's pad (about 2 m long, on a 4 m pole).
  const citySock = sock.clone();
  citySock.scale.setScalar(0.55);
  citySock.position.set(P.x - P.r - 0.5, 1.62, P.z - 0.8);
  scene.add(citySock);
  /** A helicopter pad's markings: a yellow ring and a white H. */
  function padMarks(x, z, y) {
    const ring = new THREE.RingGeometry(1.85, 2.05, 40);
    ring.rotateX(-Math.PI / 2); ring.translate(x, y, z);
    add(MAT.yellow, ring);
    box(MAT.white, 0.28, 0.01, 1.6, x - 0.55, y, z);
    box(MAT.white, 0.28, 0.01, 1.6, x + 0.55, y, z);
    box(MAT.white, 1.1, 0.01, 0.28, x, y, z);
  }

  // ---------------------------------------------------------------- the light railway on its viaduct
  const VZ = T.viaductZ, DECK = 3.0;
  box(MAT.concrete, 660, 0.45, 3.4, T.cx, DECK - 0.22, VZ);
  for (const s of [-1, 1]) box(MAT.concrete, 660, 0.4, 0.15, T.cx, DECK + 0.2, VZ + s * 1.62);
  const roadXs = [L.x(13), L.x(26), L.x(51)];
  for (let x = T.cx - 328; x <= T.cx + 328; x += 16) {
    if (roadXs.some((rx) => Math.abs(rx - x) < 3)) continue; // the roads pass under
    box(MAT.concrete, 0.9, DECK - 0.45, 2.4, x, (DECK - 0.45) / 2, VZ);
    // A mast for the overhead wire.
    box(MAT.steel, 0.07, 2.1, 0.07, x, DECK + 1.05, VZ - 1.55);
    box(MAT.steel, 0.05, 0.05, 1.8, x, DECK + 2.05, VZ - 0.7);
  }
  for (const s of [-0.62, 0.62]) for (const r of [-0.29, 0.29]) box(MAT.steel, 660, 0.06, 0.06, T.cx, DECK + 0.03, VZ + s + r);
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([-0.62, 0.62].flatMap((s) => [new THREE.Vector3(T.cx - 330, DECK + 1.95, VZ + s), new THREE.Vector3(T.cx + 330, DECK + 1.95, VZ + s)])), new THREE.LineBasicMaterial({ color: 0x30343a }));
  scene.add(wires);

  // Drawn together: everything still, one mesh for each material.
  for (const [m, list] of statics) {
    const merged = mergeGeometries(list.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }));
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m);
    mesh.receiveShadow = true;
    mesh.castShadow = m !== MAT.grass && m !== MAT.paving && m !== MAT.asphalt && m !== MAT.apron && m !== MAT.white && m !== MAT.yellow;
    scene.add(mesh);
  }

  // Lights that come on after dark: runway edges (white), taxiway (blue), the pads (green), the tower's beacon (red).
  const lights = [];
  const lamp = (color, list, size = 0.18) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(size, size * 0.8, size), new THREE.MeshBasicMaterial({ color, toneMapped: false }), list.length);
    const mx = new THREE.Matrix4();
    list.forEach(([x, y, z], i) => m.setMatrixAt(i, mx.makeTranslation(x, y, z)));
    scene.add(m);
    lights.push({ m, color: new THREE.Color(color) });
    return m;
  };
  const edge = [];
  for (let x = T.runX0; x <= T.runX1; x += 24) for (const s of [-1, 1]) edge.push([x, 0.08, T.runZ + s * (T.runW / 2 + 0.4)]);
  lamp(0xfff4d6, edge);
  const taxi = [];
  for (let x = T.runX0; x <= T.runX1; x += 16) for (const s of [-1, 1]) taxi.push([x, 0.06, T.taxiZ + s * 4.9]);
  lamp(0x3a7bff, taxi, 0.14);
  const padLights = [];
  for (const p of [P, { ...T.airPad, r: 2.3 }]) for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; padLights.push([p.x + Math.cos(a) * (p.r + 0.08), 0.05, p.z + Math.sin(a) * (p.r + 0.08)]); }
  lamp(0x4dff88, padLights, 0.05); // (small flush lamps, about 12 cm)
  const beacon = lamp(0xff2020, [[TW.x, 17.05, TW.z]], 0.3);

  // Names over the airfield and the heliport.
  if (label) {
    const a = new CSS2DObject(label('✈ Starling Airfield', 'place-label open'));
    a.position.set(R.x, R.h + 2.2, tz);
    scene.add(a);
    const h = new CSS2DObject(label('🚁 Lumen Heliport', 'place-label open'));
    h.position.set(P.x, 1.4, P.z);
    scene.add(h);
  }

  // ---------------------------------------------------------------- moving things
  const loader = new GLTFLoader();
  const kenney = async (path, real) => {
    const loaded = (await loader.loadAsync(path)).scene;
    // One mesh for the whole model (they share Kenney's colour sheet): one draw instead of three to six (Q21).
    loaded.updateMatrixWorld(true);
    const parts = [];
    let material = null;
    loaded.traverse((o) => { if (o.isMesh) { material ??= o.material; const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); parts.push(g); } });
    material.side = THREE.FrontSide;
    const src = new THREE.Mesh(mergeGeometries(parts), material);
    src.castShadow = true; src.receiveShadow = true;
    const b = new THREE.Box3().setFromObject(src), size = b.getSize(new THREE.Vector3()), mid = b.getCenter(new THREE.Vector3());
    // Kenney's models are toys, short and tall: stretched to the real thing's length, beam and height.
    src.position.set(-mid.x, -b.min.y, -mid.z);
    const holder = new THREE.Group();
    holder.add(src);
    holder.scale.set((real.w / size.x) * M, (real.h / size.y) * M, (real.l / size.z) * M);
    const g = new THREE.Group();
    g.add(holder);
    return g;
  };

  // Boats: each goes round its own long loop in one half of the channel (the causeway divides it).
  const boats = [];
  const west = { x0: T.cx - 170, x1: T.roadX - 22 }, east = { x0: T.roadX + 22, x1: T.cx + 230 };
  const BOATS = [
    { file: 'ship-ocean-liner-small', real: { l: 34, w: 8.5, h: 11 }, side: west, z: [T.shoreN + 9, T.shoreN + 21], speed: 2.6, draft: 1.6 },
    { file: 'boat-tug-a', real: { l: 17, w: 6, h: 7 }, side: east, z: [T.shoreN + 7, T.shoreN + 15], speed: 1.8, draft: 1.2 },
    { file: 'boat-fishing-small', real: { l: 12, w: 4, h: 6 }, side: west, z: [T.shoreN + 22, T.shoreN + 27], speed: 1.4, draft: 0.8 },
    { file: 'boat-sail-a', real: { l: 9, w: 3, h: 11 }, side: east, z: [T.shoreN + 17, T.shoreN + 25], speed: 1.5, draft: 0.6 },
    { file: 'boat-sail-b', real: { l: 8, w: 2.8, h: 10 }, side: west, z: [T.shoreN + 4, T.shoreN + 8], speed: 1.3, draft: 0.6 },
    { file: 'boat-speed-a', real: { l: 7, w: 2.5, h: 2.2 }, side: east, z: [T.shoreN + 4, T.shoreN + 26], speed: 7, draft: 0.4 },
    { file: 'boat-speed-c', real: { l: 6.5, w: 2.4, h: 2 }, side: west, z: [T.shoreN + 12, T.shoreN + 24], speed: 6, draft: 0.4 },
  ];
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false });
  Promise.all(BOATS.map(async (b, i) => {
    const g = await kenney(`./models/boats/${b.file}.glb`, b.real);
    g.children[0].position.y = -b.draft * M;
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wakeMat);
    wake.rotation.x = -Math.PI / 2;
    g.add(wake);
    scene.add(g);
    // A stadium loop: out along one side, round, back along the other.
    const r = (b.z[1] - b.z[0]) / 2, len = b.side.x1 - b.side.x0 - 2 * r;
    boats.push({ ...b, g, wake, r, len, total: 2 * len + 2 * Math.PI * r, s: (i * 97) % 300, phase: i * 1.7 });
  })).catch(() => {});

  // The trains: four carriages each, one each way on the viaduct.
  const trains = [];
  const CAR = { l: 13, w: 2.65, h: 3.6 }, GAP = 0.35;
  Promise.all([0, 1].map(async (k) => {
    const cars = [];
    for (const f of ['a', 'b', 'b', 'c']) cars.push(await kenney(`./models/trains/train-electric-city-${f}.glb`, CAR));
    const g = new THREE.Group();
    cars.forEach((c, i) => { c.position.z = -i * (CAR.l * M + GAP); g.add(c); });
    scene.add(g);
    trains.push({ g, dir: k ? -1 : 1, z: VZ + (k ? 0.62 : -0.62), x: k ? T.cx + 340 : T.cx - 340 + 200, wait: 0, len: 4 * (CAR.l * M + GAP) });
  })).catch(() => {});

  // ---------------------------------------------------------------- aircraft
  const planes = [], helis = [];
  const LIVERIES = ['#d6453c', '#1aa39a', '#f2a33a', '#5b6bd6'];
  let airside = null; // one aircraft moving on the airfield at a time: no two ever meet on the taxiway or the runway
  const GLIDE = Math.tan((3 * Math.PI) / 180);
  loadCraft().then(() => {
    T.stands.forEach((st, i) => {
      const c = makeCraft('airliner', { paint: { F44336: LIVERIES[i] } });
      if (!c) return;
      navLights(c);
      scene.add(c.group);
      planes.push({ c, st, state: 'parked', t: 40 + i * 70, x: st.x, y: 0, z: st.z, yaw: Math.PI, pitch: 0, roll: 0, v: 0, path: null });
    });
    // One more, high over the city now and then, on its way somewhere else.
    const over = makeCraft('airliner', { paint: { F44336: LIVERIES[3] }, shadow: false });
    if (over) { navLights(over); scene.add(over.group); planes.push({ c: over, over: true, state: 'away', t: 30, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0 }); }
    // Helicopters: one lives at the airfield, one at the heliport; each flies a tour and visits the other's pad.
    for (const [kind, home, other, wait] of [['heli-blue', 'air', 'city', 20], ['heli-red', 'city', 'air', 75]]) {
      const c = makeCraft(kind);
      if (!c) continue;
      scene.add(c.group);
      const at = padAt(home);
      const h = { c, home, other, state: 'rest', t: wait, x: at.x, y: at.y, z: at.z, yaw: Math.PI, vx: 0, vz: 0, vy: 0, rpm: 0, legs: [], roll: 0, pitch: 0 };
      helis.push(h);
      if (home === 'city') cityPadBy = h;
    }
  }).catch(() => {});

  // The airfield's own vehicles, parked: a tractor and a flatbed at the hangars, a wheel loader and a site dumper in
  // the works yard at the apron's west end, a van by the tower (Kenney's Car Kit and the dumper, at real sizes).
  Promise.all([loadVehicles(), loadCraft()]).then(() => {
    const park = (made, x, z, yaw) => { if (!made) return; made.group.position.set(x, 0, z); made.group.rotation.y = yaw; made.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(made.group); };
    const H0 = T.hangars[1], H1 = T.hangars[0];
    park(makeModelVehicle('tractor', 2), H0.x - 3, A.z0 + 3, Math.PI / 2);
    park(makeModelVehicle('truck-flat', 5), H1.x + 3, A.z0 + 3.2, -Math.PI / 2);
    park(makeModelVehicle('tractor-shovel', 1), A.x0 + 6, A.z0 + 10, 0.4);
    const dumper = makeCraft('dumper');
    if (dumper) park({ group: dumper.group }, A.x0 + 11, A.z0 + 12.5, -0.3);
    park(makeModelVehicle('van', 3), TW.x + 5, TW.z + 2, Math.PI / 2);
  }).catch(() => {});

  /** Wingtip lights (red to the left, green to the right) and a white strobe: always on, as on a real aircraft. */
  function navLights(c) {
    const s = c.size;
    for (const [color, x] of [[0xff2a2a, s.x / 2 - 0.1], [0x2aff6a, -s.x / 2 + 0.1]]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      b.position.set(x, s.y * 0.35, -0.6);
      c.group.add(b);
    }
    c.strobe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    c.strobe.position.set(0, s.y * 0.98, -s.z / 2 + 0.3);
    c.group.add(c.strobe);
  }

  const padAt = (which) => (which === 'city' ? { x: P.x, z: P.z, y: 0.05 } : { x: T.airPad.x, z: T.airPad.z, y: 0 });
  /** Someone standing on the city's pad (a helicopter waits overhead until they are off). */
  const padBusy = () => people().some((p) => Math.hypot(p.x - P.x, p.z - P.z) < P.r + 0.4);
  let cityPadBy = null; // which helicopter has the city pad

  // ---------------------------------------------------------------- planes: a path at a time
  /** Moves along a list of points at a speed (turning to face the way it goes); true when it has arrived. */
  function follow(p, dt, speed, back = false) {
    const [tx, tz] = p.path[0];
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const step = speed * dt;
    if (d <= step) { p.x = tx; p.z = tz; p.path.shift(); return p.path.length === 0; }
    p.x += (dx / d) * step; p.z += (dz / d) * step;
    const want = Math.atan2(dx, dz) + (back ? Math.PI : 0);
    p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * Math.min(1, dt * 1.6);
    return false;
  }
  const depart = T.cx - 200, exitX = T.cx - 140, touchX = T.cx + 120;
  function stepPlane(p, dt) {
    p.t -= dt;
    if (p.over) {
      // High over the city (about 400 m), from one horizon to the other, now and then.
      if (p.state === 'away') { p.c.group.visible = false; if (p.t <= 0) { const a = Math.random() * Math.PI * 2; p.dx = Math.cos(a); p.dz = Math.sin(a); p.x = T.cx - p.dx * 520; p.z = -p.dz * 520; p.y = 150 + Math.random() * 40; p.state = 'fly'; p.c.group.visible = true; } return; }
      p.x += p.dx * 36 * dt; p.z += p.dz * 36 * dt; p.yaw = Math.atan2(p.dx, p.dz);
      if (Math.hypot(p.x - T.cx, p.z) > 540) { p.state = 'away'; p.t = 150 + Math.random() * 120; }
      return;
    }
    switch (p.state) {
      case 'parked':
        if (p.t <= 0 && !airside) { airside = p; p.state = 'pushback'; p.path = [[p.st.x, T.taxiZ]]; }
        break;
      case 'pushback':
        // Pushed back from the stand, tail first, onto the taxiway, then on west to the runway.
        if (follow(p, dt, 1.2, true)) { p.state = 'taxi'; p.path = [[depart, T.taxiZ], [depart, T.runZ]]; }
        break;
      case 'taxi':
        if (follow(p, dt, 4)) { p.state = 'lineup'; p.t = 4; }
        break;
      case 'lineup': {
        const want = Math.PI / 2; // facing east along the runway
        p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * Math.min(1, dt * 1.5);
        if (p.t <= 0) { p.state = 'roll'; p.v = 0; }
        break;
      }
      case 'roll':
        p.v = Math.min(34, p.v + 1.4 * dt);
        p.x += p.v * dt;
        if (p.v > 29) p.pitch = Math.min(0.16, p.pitch + dt * 0.06);
        if (p.pitch > 0.1) { p.y += p.v * Math.sin(p.pitch) * dt * 0.9; }
        if (p.x > T.cx + 560) { p.state = 'away'; p.t = 70 + Math.random() * 80; p.c.group.visible = false; airside = null; p.pitch = 0; }
        break;
      case 'away':
        if (p.t <= 0 && !airside) { airside = p; p.state = 'approach'; p.x = T.cx + 620; p.z = T.runZ; p.yaw = -Math.PI / 2; p.v = 28; p.c.group.visible = true; }
        break;
      case 'approach': {
        // Down the glide path from the east over the water: three degrees, flaring just before the wheels touch.
        p.x -= p.v * dt;
        const glide = (p.x - touchX) * GLIDE;
        p.y = Math.max(0, glide < 1.2 ? glide * 0.6 + 0.24 : glide);
        p.pitch = glide < 1.2 ? 0.08 : 0.04;
        if (p.x <= touchX) { p.state = 'rollout'; p.y = 0; }
        break;
      }
      case 'rollout':
        p.pitch = Math.max(0, p.pitch - dt * 0.05);
        p.v = Math.max(4, p.v - 1.5 * dt);
        p.x -= p.v * dt;
        if (p.x <= exitX + 4) { p.state = 'taxiin'; p.path = [[exitX, T.runZ], [exitX, T.taxiZ], [p.st.x, T.taxiZ], [p.st.x, p.st.z]]; }
        break;
      case 'taxiin':
        if (follow(p, dt, p.path.length === 1 ? 1.5 : 4)) { p.state = 'parked'; p.t = 90 + Math.random() * 120; airside = null; }
        break;
    }
  }

  // ---------------------------------------------------------------- helicopters
  /** The city's landmarks, for the tour (over Signal Plaza, the Arena, Lumen Bay, the canal, the waterfront). */
  const sights = [[20, 12], [33, 5], [45, 4], [57, 2], [56, 12], [45, 12], [39, 20], [25, 20], [8, 18], [6, 5]].map(([x, y]) => ({ x: L.x(x), z: L.z(y) }));
  function plan(h) {
    // A flight: up, a slow tour over the city (15 m/s, about 85 m up), then the other pad, then home.
    const tour = sights.map((s) => ({ ...s, alt: 34, speed: 6 }));
    h.legs = [...tour, { pad: h.other, alt: 28 }, { pad: h.home, alt: 26, after: true }];
  }
  function stepHeli(h, dt) {
    const c = h.c;
    h.t -= dt;
    // The rotor speeds up before lift-off and runs down a while after landing.
    const wantRpm = h.state === 'rest' ? (h.t > 20 ? 0 : h.t > 8 ? 0.25 : 1) : 1;
    h.rpm += (wantRpm - h.rpm) * Math.min(1, dt * (wantRpm > h.rpm ? 0.5 : 0.12));
    if (!calm()) spinRotor(c, h.rpm, dt);
    if (h.state === 'rest') {
      if (h.t <= 0 && h.rpm > 0.95) { if (!h.legs.length) plan(h); h.state = 'up'; if (cityPadBy === h) cityPadBy = null; }
      return;
    }
    const leg = h.legs[0];
    if (!leg) { h.state = 'rest'; h.t = 60; return; }
    let tx, tz, alt = leg.alt;
    if (leg.pad) {
      const at = padAt(leg.pad);
      tx = at.x; tz = at.z;
      if (leg.pad === 'city' && cityPadBy && cityPadBy !== h) { // the other one is on it: go home instead
        h.legs.shift(); return;
      }
    } else { tx = leg.x; tz = leg.z; }
    const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz);
    if (h.state === 'up') {
      h.vy = Math.min(2.4, h.vy + dt * 1.2);
      h.y += h.vy * dt;
      if (h.y > 6) h.state = 'fly';
    }
    if (h.state === 'fly') {
      // Fly to the point at its height, slowing to a hover over a pad.
      const cruise = leg.pad ? Math.min(14, Math.max(0.6, d * 0.35)) : leg.speed ?? 14;
      const ux = d > 1e-3 ? dx / d : 0, uz = d > 1e-3 ? dz / d : 0;
      h.vx += (ux * cruise - h.vx) * Math.min(1, dt * 0.8);
      h.vz += (uz * cruise - h.vz) * Math.min(1, dt * 0.8);
      h.vy = THREE.MathUtils.clamp((alt - h.y) * 0.6, -3, 3);
      if (!leg.pad && d < 6) h.legs.shift();
      if (leg.pad && d < 0.6 && Math.hypot(h.vx, h.vz) < 0.8) {
        if (leg.pad === 'city') {
          // Over the heliport: down only when nobody is on the pad and the other helicopter isn't there.
          if (padBusy() || (cityPadBy && cityPadBy !== h)) { h.vy = THREE.MathUtils.clamp((10 - h.y) * 0.6, -2, 2); h.wait = (h.wait ?? 0) + dt; if (h.wait > 45) { h.legs.shift(); h.wait = 0; } }
          else { cityPadBy = h; h.state = 'down'; h.wait = 0; }
        } else h.state = 'down';
      }
    }
    if (h.state === 'down') {
      const at = padAt(leg.pad);
      h.vx *= Math.max(0, 1 - dt * 2); h.vz *= Math.max(0, 1 - dt * 2);
      h.x += (at.x - h.x) * Math.min(1, dt); h.z += (at.z - h.z) * Math.min(1, dt);
      h.vy = -Math.min(2.2, Math.max(0.35, (h.y - at.y) * 0.5));
      if (leg.pad === 'city' && padBusy() && h.y > 2) { h.state = 'fly'; cityPadBy = null; } // someone walked on: back up
      if (h.y + h.vy * dt <= at.y) {
        h.y = at.y; h.vy = 0; h.vx = h.vz = 0;
        const done = h.legs.shift();
        h.state = 'rest';
        h.t = done?.after ? 90 + Math.random() * 60 : 40;
        return;
      }
    }
    h.x += h.vx * dt; h.z += h.vz * dt; h.y += h.vy * dt;
    // Nose into the way it flies; bank into turns; nose down as it speeds up.
    const sp = Math.hypot(h.vx, h.vz);
    if (sp > 0.8) {
      const want = Math.atan2(h.vx, h.vz);
      const turn = Math.atan2(Math.sin(want - h.yaw), Math.cos(want - h.yaw));
      h.yaw += turn * Math.min(1, dt * 1.2);
      h.roll += (THREE.MathUtils.clamp(-turn * 0.6, -0.4, 0.4) - h.roll) * Math.min(1, dt * 2);
    } else h.roll *= Math.max(0, 1 - dt * 2);
    h.pitch += (Math.min(0.22, sp * 0.014) - h.pitch) * Math.min(1, dt * 1.5);
  }

  // ---------------------------------------------------------------- every frame
  const strobeOn = (t, k) => Math.sin(t * 6 + k) > 0.92;
  animated.push((t, dt) => {
    dt = Math.min(dt, 0.1);
    const night = lit.lightsOn ?? 0;
    for (const l of lights) l.m.material.color.copy(l.color).multiplyScalar(0.12 + 0.88 * night);
    beacon.visible = Math.sin(t * 3) > 0;
    sock.rotation.y = 0.6 + Math.sin(t * 0.7) * 0.15;
    citySock.rotation.y = 0.6 + Math.sin(t * 0.8 + 1) * 0.15;
    for (const b of boats) {
      b.s = (b.s + b.speed * dt) % b.total;
      const { x0 } = b.side, { r, len } = b;
      const zc = (b.z[0] + b.z[1]) / 2;
      let x, z, yaw, s = b.s;
      if (s < len) { x = x0 + r + s; z = b.z[0]; yaw = Math.PI / 2; }
      else if ((s -= len) < Math.PI * r) { const a = s / r; x = x0 + r + len + Math.sin(a) * r; z = zc - Math.cos(a) * r; yaw = Math.PI / 2 - a; }
      else if ((s -= Math.PI * r) < len) { x = x0 + r + len - s; z = b.z[1]; yaw = -Math.PI / 2; }
      else { s -= len; const a = s / r; x = x0 + r - Math.sin(a) * r; z = zc + Math.cos(a) * r; yaw = -Math.PI / 2 - a; }
      b.g.position.set(x, Math.sin(t * 1.3 + b.phase) * 0.015, z);
      b.g.rotation.set(Math.sin(t * 0.9 + b.phase) * 0.02, yaw, Math.sin(t * 1.1 + b.phase) * 0.03);
      // A wake behind it, longer the faster it goes.
      const wl = 0.6 + b.speed * 1.6, bl = b.real.l * M;
      b.wake.scale.set(b.real.w * M * 1.1, wl, 1);
      b.wake.position.set(0, 0.02 - b.g.position.y, -bl / 2 - wl / 2 + 0.1);
    }
    for (const tr of trains) {
      if (tr.wait > 0) { tr.wait -= dt; tr.g.visible = false; continue; }
      tr.g.visible = true;
      tr.x += tr.dir * 8 * dt; // 20 m/s
      if (tr.dir > 0 ? tr.x > T.cx + 340 + tr.len : tr.x < T.cx - 340 - tr.len) { tr.x = tr.dir > 0 ? T.cx - 340 : T.cx + 340; tr.wait = 25 + Math.random() * 30; }
      tr.g.position.set(tr.x, DECK + 0.05, tr.z);
      tr.g.rotation.y = tr.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    planes.forEach((p, k) => {
      stepPlane(p, dt);
      p.c.group.position.set(p.x, p.y, p.z);
      p.c.group.rotation.set(0, p.yaw, 0);
      p.c.inner.rotation.x = -p.pitch;
      if (p.c.strobe) p.c.strobe.visible = strobeOn(t, k * 2);
    });
    for (const h of helis) {
      stepHeli(h, dt);
      h.c.group.position.set(h.x, h.y, h.z);
      h.c.group.rotation.set(0, h.yaw, 0);
      h.c.inner.rotation.set(h.pitch, 0, h.roll);
    }
  });

  return {
    layout: T,
    /** Whether a point is inside a helicopter standing on a pad (it is solid to walk into). */
    blocks(x, z, r = 0.12) {
      return helis.some((h) => h.y < 0.3 && Math.hypot(h.x - x, h.z - z) < 1.1 + r);
    },
    get helicopters() { return helis; },
    get planes() { return planes; },
    get boats() { return boats; },
    get trains() { return trains; },
  };
}
