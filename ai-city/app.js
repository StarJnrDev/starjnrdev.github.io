// Live 3D view of AI City. Read-only: it only listens to /api/stream.
// Agent text is untrusted, so it only ever reaches the page through textContent.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CSS2DRenderer } from './css2d.js'; // (skips skeletons when looking for labels: Q21)
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { buildCanal, cutGround } from './canal.js';
import { BODY_R, solveCrowd } from './crowd.js';
import { createClouds, createSkyLight, facadeTextures, groundTextures, towerMaterial, treeCrownGeometry, waterNormals, flowWater, setWaterSky, waterMaterial } from './realism.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attachJoystick, createExplorer } from './explore.js';
import { createStreetLife } from './life.js';
import { createProblemViews, SEVERITY_COLORS } from './problems.js';
import { createProjectViews, projectFootprints } from './projects.js';
import { createInteriors } from './interiors.js';
import { createSound } from './sound.js';
import { createStallViews } from './stalls.js';
import { createNeedViews } from './needs.js';
import { createScenarioViews } from './scenarios.js';
import { createPriceBoards } from './prices.js';
import { createEffects } from './effects.js';
import { createPowerViews } from './power.js';
import { createPulse } from './pulse.js';
import { createInfoCards } from './info.js';
import { createQuality } from './quality.js';
import { createSheet } from './sheet.js';
import { createDirector } from './director.js';
import { createWeather, WEATHER_KINDS } from './weather.js';
import { createSeasons } from './seasons.js';
import { createCafeViews } from './cafe.js';
import { createGatheringViews } from './gatherings.js';
import { createStreetSigns } from './streets.js';
import { createIntro } from './intro.js';
import { createAmbientLife } from './ambient.js';
import { createTransport, transportLayout } from './transport.js';
import { setVehicleDaylight, setVehicleSky } from './vehicles.js';
import { createCityMap } from './citymap.js';
import { animateThings, buildThing } from './things.js';
import { actLength, HELD_IN_FRONT, makeProp, stepAt, STREET_ACTS, ACTIVITY_ACTS } from './acts.js';
import { createVoices } from './voices.js';
import { contactShadow } from './shadow.js';
import { createLayout, GROUND, METRE } from './layout.js';
import { addHouseExtras, BLOCK, buildFlatsBlock, buildStreetHouse, paintFor, styleFor } from './houses.js';
import { buildWalls, DOOR_H, WALL, WALL_H } from './walls.js';
import { createThirdPerson } from './third.js';
import { createHome } from './home.js';
import { applyPatch } from './delta.js';
import { createDecorator } from './decorate.js';
import { createAvatars, decodeLook, encodeLook, LOOK_OPTIONS, lookFromName } from './avatars.js';
import { createDuelView } from './duel-view.js';
import { createCupView } from './cup.js';
import { drawBrand, drawCard, offerPicture } from './share-card.js';
import { renderLife, writeTo } from './life-panel.js';
import { GLOSSARY, money, points, xp } from './units.js';

const C = {
  bg: 0x04070a, neon: 0x00ff9d, cyan: 0x00e1ff, magenta: 0xff2e88, amber: 0xffc857,
  wall: 0x1a3644, wallGlow: 0x0a1f2a, trunk: 0x2a1d14, leaf: 0x0f3b29, water: 0x06304a, dim: 0x2a3a48,
};
const host = document.getElementById('scene');
let map = null;
let W = 40;
let H = 24;
/** The tile at the centre of the world (0, 0): the middle of the original city, so it stays put as districts are added. */
let OX = 20;
let OY = 12;
/**
 * The city at its real size (A14, layout.js): the board's squares laid out in metres, 4 m of ground
 * and 7 m roads. Everything placed by square goes through it.
 */
let L = null;
let state = { tick: 0, tick_ms: 1000, agents: [], messages: [] };
let follow = null;
/** The signed-in human player, if this visitor plays as themselves. */
let me = null;
document.getElementById('glossary').textContent = GLOSSARY;
const HOME_CAMERA = new THREE.Vector3(0, 34, 37);
/**
 * Everyday scale (A13): one tile is about a road lane, 2.5 m. Residents are drawn at this scale, so a
 * person stands about 0.7 tiles (1.75 m) tall and the buildings, doors and trees around them feel real.
 */
const PERSON = 0.58;
/** The city is about half as big again as it was drawn before A14, so views from above stand further back. */
const VIEW = 1.45;
const HOME_TARGET = new THREE.Vector3(0, 0, 0.8);

// ------------------------------------------------------------------ helpers

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const safeColor = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#8193a3');
const toWorld = (x, y, h = 0) => new THREE.Vector3(L.x(x), h, L.z(y));
/**
 * Where a seat really is (A14): the middle of its pair (a table, a bench) placed by the board, and the
 * seat a short, real step from it, so two people at a cafe table sit at the same table.
 */
function seatSpot(seat) {
  const cut = seat.id.lastIndexOf('-');
  const num = Number(seat.id.slice(cut + 1));
  const mate = seatsById.get(`${seat.id.slice(0, cut + 1)}${num % 2 ? num + 1 : num - 1}`);
  if (!mate) return toWorld(seat.x, seat.y);
  const mx = (seat.x + mate.x) / 2, my = (seat.y + mate.y) / 2;
  return nearWorld(mx, my, seat.x - mx, seat.y - my);
}
/** A spot near a square, offset in world units (metres / 2.5) rather than in squares: furniture, seats, signs. */
const nearWorld = (x, y, dx = 0, dz = 0, h = 0) => new THREE.Vector3(L.x(x) + dx, h, L.z(y) + dz);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

// ------------------------------------------------------------------ scene

let renderer, labels, scene, camera, controls, composer, timer, bloom;
/** Realism (A13): light from the sky, clouds, and soft shading where things meet (ambient occlusion). */
let skyLight = null, clouds = null, ao = null;
/** Everything the time of day changes: lights, sky, windows, lamps, stars, water. Filled in as the city is built. */
const lit = {};
const animated = []; // functions called every frame with (t, dt)

function setupScene() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.append(renderer.domElement);

  labels = new CSS2DRenderer();
  labels.domElement.className = 'labels';
  // The floating labels move all the time; screen readers get the same facts from the panels and the announcer.
  labels.domElement.setAttribute('aria-hidden', 'true');
  host.append(labels.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  scene.fog = new THREE.Fog(C.bg, 70, 150);

  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 420);
  camera.position.copy(HOME_CAMERA);

  controls = new OrbitControls(camera, labels.domElement);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.22;
  controls.minDistance = 7;
  controls.maxDistance = 100;
  controls.autoRotateSpeed = 0.6;
  controls.addEventListener('start', () => { glide = null; info.hide(); director.stop(); setFollow(null); });

  lit.hemi = new THREE.HemisphereLight(0x7cc4ff, 0x05080b, 0.75);
  scene.add(lit.hemi);
  // One light plays the sun by day and the moon by night.
  const sun = new THREE.DirectionalLight(0xcdeeff, 1.35);
  sun.position.set(-16, 30, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 25, bottom: -25, near: 1, far: 170 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 2.5; // soft edges, as real shadows have
  scene.add(sun, sun.target);
  lit.sun = sun;
  // A gradient sky, redrawn as the day goes by.
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 2;
  skyCanvas.height = 256;
  lit.skyCanvas = skyCanvas;
  lit.skyTex = new THREE.CanvasTexture(skyCanvas);
  lit.skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = lit.skyTex;
  const disc = (color, r) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false, transparent: true }));
    scene.add(m);
    return m;
  };
  // Beyond the skyline (A14), and twice the size to look the same.
  lit.sunDisc = disc(0xfff1c8, 10);
  lit.moonDisc = disc(0xdfefff, 6);

  // Smooth edges (multisampling) on computers; phones keep their speed.
  const samples = window.matchMedia('(pointer: coarse)').matches ? 0 : 4;
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples }));
  composer.addPass(new RenderPass(scene, camera));
  // Soft shading where things meet the ground and each other, at half resolution (high quality only).
  ao = new GTAOPass(scene, camera, 1, 1);
  ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.5, scale: 1.1, samples: 12 });
  ao.blendIntensity = 0.85;
  const aoSize = ao.setSize.bind(ao);
  ao.setSize = (w, h) => aoSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2)));
  composer.addPass(ao);
  // In the overview, residents, walkers and traffic are a few pixels each: the shading pass draws the city
  // without them, which saves drawing each of them a second time (C3). At home they stay in: there they're close.
  const aoRender = ao.render.bind(ao);
  ao.render = (...args) => {
    const movers = myHome?.active ? [] : [...[...agents.values()].map((v) => v.group), ...(streetLife?.buses ?? []).map((b) => b.group), ...(streetLife?.people ?? []).map((p) => p.group)].filter((g) => g.visible);
    for (const g of movers) g.visible = false;
    try { aoRender(...args); } finally { for (const g of movers) g.visible = true; }
  };
  skyLight = createSkyLight({ renderer, scene });
  clouds = createClouds({ scene, animated, calm: () => isCalm() });
  bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.45, 0.22);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(host);
  resize();
  timer = new THREE.Timer();
  timer.connect(document);
}

// ------------------------------------------------------------------ the city

function tileAt(x, y) { return map.rows[y]?.[x]; }

function addPlaceLabel(place) {
  const div = el('div', `place-label${place.opensLater ? '' : ' open'}`, place.name);
  if (place.opensLater) div.append(el('span', 'soon', 'soon'));
  div.dataset.info = `place:${place.id}`;
  const { x, y, w, h } = place.area;
  const obj = new CSS2DObject(div);
  // A block of flats: over its roof, not on top of the name over its door.
  if (place.flats) obj.position.copy(toWorld(place.flats.door.x, place.flats.door.y - 1.3, (BLOCK.ground + place.flats.floors * BLOCK.storey + 3.2) * METRE));
  else obj.position.copy(toWorld(x + w / 2 - 0.5, place.building ? y - 1 : y + h / 2 - 0.5, place.building ? 2.1 : place.id === 'quest-board' ? 2.75 : 1.2));
  scene.add(obj);
  return obj;
}

// ------------------------------------------------------------------ districts that open smoothly (A10.63)

let plaqueMats = null;
/** A small bronze plaque on a post at a place (A10.54); returns its meshes. */
function makePlaque(p) {
  plaqueMats ??= { bronze: new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.7, roughness: 0.35, emissive: 0x2a1d0a, emissiveIntensity: 0.4 }), post: new THREE.MeshStandardMaterial({ color: 0x3a3f44 }) };
  // In the place's south-west corner, or another corner if something stands there. The homes are all houses and
  // gardens, so theirs stands just outside the street's west end, by the road (glitch hunt: it was inside a house).
  const { x, y, w, h } = p.area;
  const spots = p.homes ? [[x - 0.6, y + h - 0.8], [x - 0.6, y + 0.2], [x + w - 0.4, y + h - 0.8]]
    : [[x + 0.2, y + h - 0.8], [x + w - 0.8, y + h - 0.8], [x + 0.2, y + 0.2], [x + w - 0.8, y + 0.2]];
  const at = spots.map(([sx, sy]) => toWorld(sx, sy)).find((q) => standable(q.x, q.z, 0.1)) ?? toWorld(...spots[0]);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), plaqueMats.post);
  stick.position.set(at.x, 0.25, at.z);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.02), plaqueMats.bronze);
  plate.position.set(at.x, 0.55, at.z);
  plate.rotation.x = -0.45;
  scene.add(stick, plate);
  plaqueList.push({ spots, stick, plate });
  return [stick, plate];
}
const plaqueList = [];
/** Houses come after the plaques: any plaque a house (or its garden) now stands on moves to the next clear spot. */
function settlePlaques() {
  const inHouse = (x, z) => [...houses.values()].some((h) => x > h.box.x0 - 0.45 && x < h.box.x1 + 0.45 && z > h.box.z0 - 0.9 && z < h.box.z1 + 0.9);
  for (const q of plaqueList) {
    const { x, z } = q.stick.position;
    if (!q.stick.visible || !inHouse(x, z)) continue; // (a closed district's are hidden until it opens)
    const to = [...q.spots.map(([sx, sy]) => toWorld(sx, sy)), ...q.spots.map(([sx, sy]) => toWorld(sx - 1, sy))].find((w) => !inHouse(w.x, w.z) && standable(w.x, w.z, 0.1));
    if (!to) { q.stick.visible = q.plate.visible = false; continue; }
    q.stick.position.set(to.x, 0.25, to.z);
    q.plate.position.set(to.x, 0.55, to.z);
  }
}

/** Runs work when the browser is idle, a piece at a time, so the city never stutters. */
const whenIdle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 60));
/** A closed district's labels and plaques, built in idle moments ahead of time and kept hidden until it opens. */
const prepared = new Map();
function prepareDistrict(d) {
  if (prepared.has(d.id)) return;
  const parts = [];
  prepared.set(d.id, parts);
  const places = map.places.filter((p) => p.district === d.id);
  const steps = places.map((p) => () => {
    const label = addPlaceLabel(p);
    label.visible = false;
    parts.push(label);
    if (map.plaques?.[p.id]) {
      const plate = makePlaque(p);
      for (const m of plate) { m.visible = false; parts.push(m); }
    }
  });
  const next = () => { const step = steps.shift(); if (!step) return; step(); whenIdle(next); };
  whenIdle(next);
}
/** Opens a district gently: the veil fades, then its labels and plaques appear a few at a time. */
function revealDistrict(d, view) {
  const parts = prepared.get(d.id) ?? [];
  if (!prepared.has(d.id)) {
    for (const p of map.places.filter((q) => q.district === d.id)) {
      parts.push(addPlaceLabel(p));
      if (map.plaques?.[p.id]) parts.push(...makePlaque(p));
    }
  }
  if (view) {
    dropFromScene(view.label); // the sign goes (out of its group too, or the label renderer puts it back)
    const veil = view.group.children.find((c) => c.material?.transparent);
    const t0 = performance.now();
    const fade = () => {
      const k = Math.min(1, (performance.now() - t0) / 1200);
      if (veil) veil.material.opacity = 0.58 * (1 - k);
      if (k < 1 && !isCalm()) requestAnimationFrame(fade);
      else dropFromScene(view.group);
    };
    fade();
  }
  const queue = [...parts];
  const show = () => { const p = queue.shift(); if (!p) { whenIdle(() => { redrawStreets(); drawMinimapBase(); }); return; } p.visible = true; whenIdle(show); };
  whenIdle(show);
}

function glowStrip(from, to, color, y, parent = scene) {
  const len = from.distanceTo(to);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + 0.08, 0.06, 0.08), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.position.y = y;
  mesh.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
  parent.add(mesh);
  return mesh;
}

/** Street lamp bulbs by tile ("x,y") and each building's neon trim, so city problems can switch them off. */
const lampBulbs = new Map();
const buildingTrims = new Map();
let syncProblems = () => {};
let syncProjects = () => {};
let syncStalls = () => {};
let syncNeeds = () => {};
let syncScenarios = () => {};
let syncPrices = () => {};
let syncPower = () => {};
/** Sparkles and rising ribbons for big moments (effects.js). */
let effects = null;
/** Rain, ripples and the weather's tint on the sky (weather.js). */
let weatherFx = null;
/** The month's colours on the trees, awnings and bunting (seasons.js). */
let syncSeason = () => {};
/** Fireflies and drifting leaves (ambient.js); takes the season for the leaves' colour. */
let ambientSeason = () => {};
/** Order slips, the queue board and cups in hands at Byte Cafe (cafe.js). */
let syncCafe = () => {};
/** Stages, lanterns and countdowns for gatherings (gatherings.js). */
let syncGatherings = () => {};
/** The Gazette's board on Signal Plaza, showing today's headline (A9.31). */
let gazetteTag = null;
/** The arrival board's label (A10.56). */
let arrivalsTag = null;
/** A first visit gets the intro glide, then the welcome card (A9.32). */
let firstVisit = false;
let intro = null;
/** Street names and corner signposts (streets.js); redrawn when a district opens. */
let redrawStreets = () => {};
/** ?weather=rain (or clear, cloudy, mist, haze, drizzle, storm) shows that weather, for pictures and testing; the city's weather otherwise. */
const forcedWeather = ['clear', 'cloudy', 'haze', 'mist', 'drizzle', 'rain', 'storm'].find((k) => k === new URLSearchParams(location.search).get('weather'));
const skyFor = (w) => (forcedWeather ? { kind: forcedWeather, cloud: w?.cloud ?? 0, mood: w?.mood ?? '', ...WEATHER_KINDS[forcedWeather], wet: WEATHER_KINDS[forcedWeather].rain ? 0.85 : 0 } : w);

/** Buildings: low like a model from above, full height when you walk the streets (see frame()). */
let buildings = null;
/** Each building's roof (Q5): { mesh, mat, tops, place }, cleared away to look inside. */
const roofs = [];
/** The roof the pointer rests on in the overview (it clears away so you can look in). */
let hoverRoof = null;
/** Whether a point (with a radius) touches a wall (walls.js). */
let wallHits = () => false;
/** The canal and its bridges (W2), once the city is built. */
let canalView = null;
/** The stone rims round the ponds and the bay (Q20), and the height under someone standing at (x, z): on a rim, its top. */
const rims = [];
function rimAt(x, z) {
  for (const r of rims) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && !(x > r.ix0 && x < r.ix1 && z > r.iz0 && z < r.iz1)) return r.top;
  return 0;
}
/** Things you can't walk through in Explore, besides walls and trees (houses, the Hall of Fame). */
const obstacles = [];
let homeKit = null;
let jobBoard = null;
let libraryView = null;
let famePanel = null;
const houses = new Map(); // agent name -> { group, tier, color }

/** Lit windows for building walls (sides only; roofs stay plain). */
/** Building walls (A13): stone fronts with two tall windows per bay, one storey per repeat; lit windows at night. */
function wallMaterials() {
  const f = facadeTextures();
  const side = new THREE.MeshStandardMaterial({ color: 0xffffff, map: f.map, roughnessMap: f.roughnessMap, roughness: 1, metalness: 0.02,
    emissive: 0xffffff, emissiveMap: f.emissiveMap, emissiveIntensity: 0.5 });
  lit.wallSide = side;
  const top = new THREE.MeshStandardMaterial({ color: 0xd8d3cb, roughness: 0.9 });
  lit.wallTop = top;
  return [side, side, top, top, side, side];
}

function buildCity() {
  // The Lumen Canal and the bridges (W2): built first, as the ground has the canal cut out of it.
  canalView = buildCanal({ scene, L, map, lit, animated, waterNormals, waterMaterial, mergeGeometries, obstacles });
  animated.push((_t, dt) => flowWater(dt)); // every water's ripples drift on (Q20)
  buildStreetThings();
  const holes = canalView?.holes ?? [];
  // Ground, plus a dark apron so the edges fade into the night.
  const apron = new THREE.Mesh(cutGround(-450, 450, -450, 450, holes), new THREE.MeshStandardMaterial({ color: 0x03060a, roughness: 1 }));
  lit.apron = apron.material;
  apron.position.y = -0.06; // (well below the paving and grass laid beyond the city, so they never flicker together)
  scene.add(apron);
  // Asphalt, pavements, stone squares, floors and grass (A13), drawn in metres (A14), with the city's
  // markings glowing faintly at night.
  const groundTex = groundTextures({ rows: map.rows, W, H, places: map.places, plots: map.plots ?? [], layout: L, P: window.matchMedia('(pointer: coarse)').matches ? 20 : 32 });
  for (const t of [groundTex.map, groundTex.glow]) t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const ground = new THREE.Mesh(cutGround(L.left, L.right, L.top, L.bottom, holes), new THREE.MeshStandardMaterial({
    map: groundTex.map, emissive: 0xffffff, emissiveMap: groundTex.glow, emissiveIntensity: 0.3, roughness: 0.9, metalness: 0,
  }));
  lit.ground = ground.material;
  ground.receiveShadow = true;
  scene.add(ground);
  // Puddles (W1): here and there on the roads and the paving, showing while the streets are wet (updateDaylight).
  {
    const spots = [];
    map.rows.forEach((row, y) => [...row].forEach((ch, x) => { if ((ch === '=' || ch === '.') && hash(x * 5 + 1, y * 3 + 2) < (ch === '=' ? 0.2 : 0.05)) spots.push([x, y]); }));
    // An irregular puddle, soft at its edges (a few overlapping blobs, as the alpha).
    const blob = document.createElement('canvas');
    blob.width = blob.height = 128;
    const bg = blob.getContext('2d');
    bg.fillStyle = '#000';
    bg.fillRect(0, 0, 128, 128);
    for (const [bx, by, br] of [[64, 64, 46], [44, 58, 30], [84, 70, 32], [62, 46, 26], [70, 86, 24]]) {
      const grad = bg.createRadialGradient(bx, by, 0, bx, by, br);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.65, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      bg.fillStyle = grad;
      bg.fillRect(0, 0, 128, 128);
    }
    const puddles = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({
      color: 0x223038, roughness: 0.03, metalness: 0.45, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      alphaMap: new THREE.CanvasTexture(blob),
    }), spots.length);
    const pm = new THREE.Matrix4(), pq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    spots.forEach(([x, y], i) => {
      const p = toWorld(x + (hash(y, x * 7) - 0.5) * 0.6, y + (hash(x * 3, y) - 0.5) * 0.6, 0.012);
      const r = 0.22 + hash(x * 11, y * 13) * 0.42;
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, hash(x * 17, y * 19) * Math.PI));
      pm.compose(p, turn, new THREE.Vector3(r * (1 + hash(y * 5, x) * 0.9), r, 1));
      puddles.setMatrixAt(i, pm);
    });
    puddles.receiveShadow = true;
    puddles.visible = false;
    puddles.renderOrder = 1;
    scene.add(puddles);
    lit.puddles = puddles;
  }
  // Kerbs stand 12 cm proud of the road, so the streets have edges you can see.
  {
    const parts = groundTex.kerbs.map(([x0, z0, x1, z1, dx, dy]) => {
      const t = 0.07;
      const geo = new THREE.BoxGeometry(dx ? t : x1 - x0, 0.05, dx ? z1 - z0 : t);
      geo.translate(dx ? x0 + (dx > 0 ? t / 2 : -t / 2) : (x0 + x1) / 2, 0.025, dx ? (z0 + z1) / 2 : z0 + (dy > 0 ? t / 2 : -t / 2));
      return geo;
    });
    if (parts.length) {
      const kerb = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.85 }));
      kerb.receiveShadow = true;
      lit.kerb = kerb.material;
      scene.add(kerb);
    }
  }

  const walls = [];
  const doors = [];
  const trees = [];
  const water = [];
  const ponds = []; // the ponds and the bay, drawn level with the ground (the canal is drawn by canal.js)
  lit.water = water; // the weather's ripples land on these tiles
  const inCanal = (x, y) => map.canal && x >= map.canal.x && x < map.canal.x + map.canal.w && y >= map.canal.y0 && y <= map.canal.y1;
  map.rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '#') walls.push([x, y]);
    else if (ch === 'D') doors.push([x, y]);
    else if (ch === 'T') trees.push([x, y]);
    else if (ch === '~') water.push([x, y]);
    if ((ch === '~' || ch === '%') && !inCanal(x, y)) ponds.push([x, y]);
  }));

  // Walls (A14): 60 cm of stone along the middle of the wall squares, each building in its own stone
  // (sandstone for the Archive, brick for the Guild Hall, and so on). No roofs, so you can see inside.
  buildings = new THREE.Group();
  scene.add(buildings);
  const STONE = { archive: '#e8d6ae', 'guild-hall': '#c27b5d', arena: '#cfcdc8', cafe: '#f0dfc4' };
  const [wallSide, , wallTop] = wallMaterials();
  wallSide.vertexColors = true;
  const built = buildWalls({
    rows: map.rows, layout: L, sideMat: wallSide, topMat: wallTop,
    colourOf: (x, y) => {
      const p = map.places.find((q) => q.building && x >= q.area.x - 1 && x <= q.area.x + q.area.w && y >= q.area.y - 1 && y <= q.area.y + q.area.h);
      return new THREE.Color(STONE[p?.id] ?? '#d3cec5');
    },
  });
  buildings.add(built.walls);
  wallHits = built.hits;

  // Neon trim along the top of each building, and glowing doorways.
  for (const p of map.places.filter((q) => q.building)) {
    const { x, y, w, h } = p.area;
    const color = p.opensLater ? C.dim : p.id === 'cafe' ? C.amber : p.id === 'arena' ? C.magenta : p.id === 'guild-hall' ? C.neon : C.cyan;
    const a = toWorld(x - 1, y - 1), b = toWorld(x + w, y - 1), c = toWorld(x + w, y + h), d = toWorld(x - 1, y + h);
    buildingTrims.set(p.id, [[a, b], [b, c], [c, d], [d, a]].map(([p1, p2]) => glowStrip(p1, p2, color, WALL_H + 0.03, buildings)));
  }
  // Roofs (Q5: without them the buildings looked unfinished): a flat roof just under the walls' tops, with vents and a
  // skylight up there. From above it clears away while you (or whoever you follow) are inside, or while the pointer
  // rests on the building, so you can still look in; walking the streets, it is the ceiling over you.
  const ROOF = { archive: 0x6e665c, 'guild-hall': 0x5b4640, arena: 0x4c525a, cafe: 0x6d4f42 };
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.5, metalness: 0.6 });
  const skyMat = new THREE.MeshStandardMaterial({ color: 0x9fc6dc, roughness: 0.15, metalness: 0.3, emissive: 0x1d3a4a, emissiveIntensity: 0.4 });
  for (const p of map.places.filter((q) => q.building)) {
    const { x, y, w, h } = p.area;
    const a = toWorld(x - 1, y - 1), c = toWorld(x + w, y + h);
    const mat = new THREE.MeshStandardMaterial({ color: ROOF[p.id] ?? 0x5b6168, roughness: 0.92, transparent: true, opacity: 1 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(c.x - a.x, 0.04, c.z - a.z), mat);
    roof.position.set((a.x + c.x) / 2, WALL_H - 0.032, (a.z + c.z) / 2);
    roof.castShadow = roof.receiveShadow = true;
    roof.userData = { place: p.id };
    buildings.add(roof);
    // What stands on the roof (not stretched when the walls rise: frame() lifts it to the roof).
    const tops = new THREE.Group();
    const cx = (a.x + c.x) / 2, cz = (a.z + c.z) / 2, sw = c.x - a.x, sd = c.z - a.z;
    for (const [u, v] of [[-0.28, -0.2], [0.3, 0.18]]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.28), ventMat);
      vent.position.set(cx + u * sw, 0.11, cz + v * sd);
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 12), ventMat);
      fan.position.set(vent.position.x, 0.235, vent.position.z);
      tops.add(vent, fan);
    }
    const sky = new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.6, sw * 0.3), 0.06, Math.min(0.7, sd * 0.25)), skyMat);
    sky.position.set(cx + 0.05 * sw, 0.03, cz - 0.15 * sd);
    tops.add(sky);
    tops.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(tops);
    roofs.push({ mesh: roof, mat, tops, place: p });
  }
  const doorMat = new THREE.MeshBasicMaterial({ color: C.neon, toneMapped: false });
  const slabMat = new THREE.MeshBasicMaterial({ color: 0x0a5a48 });
  for (const d of built.doors) {
    // A doormat in each bay, and a lit lintel 2.6 m up (A13): it stays at that height when the walls rise in street view.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(d.alongX ? d.width - 0.1 : WALL + 0.5, 0.03, d.alongX ? WALL + 0.5 : d.width - 0.1), slabMat);
    slab.position.set(d.x, 0.02, d.z);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(d.alongX ? d.span : WALL + 0.04, 0.08, d.alongX ? WALL + 0.04 : d.span), doorMat);
    lintel.position.set(d.x, DOOR_H, d.z);
    scene.add(slab, lintel);
  }
  // Wall over each doorway, from the top of the door to the roofline, however tall the walls are (frame()).
  scene.add(built.headers);
  lit.doorHeaders = built.headers;

  const m = new THREE.Matrix4();
  // Trees: trunks and low-poly crowns, slightly different sizes.
  // Full, rounded crowns on tapering trunks (A13); the season still paints the leaves.
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.1, 0.6, 8), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 }), trees.length);
  const crown = new THREE.InstancedMesh(treeCrownGeometry(mergeGeometries), new THREE.MeshStandardMaterial({ color: C.leaf, vertexColors: true, roughness: 0.85 }), trees.length);
  lit.foliage = crown.material; // the season paints it
  const q = new THREE.Quaternion();
  trees.forEach(([x, y], i) => {
    // Real trees stand three or four times a person's height (A13).
    const s = (0.8 + hash(x, y) * 0.5) * 1.75;
    q.identity();
    trunk.setMatrixAt(i, m.compose(toWorld(x, y, 0.3 * s), q, new THREE.Vector3(s * 0.8, s, s * 0.8)));
    q.setFromEuler(new THREE.Euler(0, hash(y, x) * Math.PI, 0));
    crown.setMatrixAt(i, m.compose(toWorld(x, y, 0.92 * s), q, new THREE.Vector3(s * 1.05, s * 1.05, s * 1.05)));
  });
  // Where the crowns are, for the leaves that fall from them (ambient.js).
  lit.crowns = trees.map(([x, y]) => { const s = (0.8 + hash(x, y) * 0.5) * 1.75, c = toWorld(x, y); return { x: c.x, z: c.z, y: 0.92 * s, r: 0.42 * s * 1.05 }; });
  // No two trees quite the same colour: some lighter, some warmer, some still green.
  const TREE_TINTS = [0xffffff, 0xe9f2d0, 0xfff0c8, 0xf2d6b0, 0xd8e8c0, 0xfff8e8];
  trees.forEach(([x, y], i) => crown.setColorAt(i, new THREE.Color(TREE_TINTS[Math.floor(hash(x * 3, y * 7) * TREE_TINTS.length)]).multiplyScalar(0.85 + hash(y, x * 5) * 0.3)));
  for (const t of [trunk, crown]) { t.castShadow = true; scene.add(t); }

  // Ponds and the bay, gently shimmering: one surface for each body of water.
  if (ponds.length) {
    // Water that catches the sky (A13): smooth, with ripples drifting across it.
    // (Q20: realistic water, realism.js: the sky mirrored, more so looking across it; the sun glinting; ripples.)
    const mat = waterMaterial({ color: 0x1a4d58, opacity: 0.9, waves: 0.4 });
    mat.emissive.set(C.cyan);
    mat.emissiveIntensity = 0.01;
    for (const body of waterBodies(ponds)) {
      const xs = body.map(([x]) => x), ys = body.map(([, y]) => y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const r = L.rect({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
      const geo = new THREE.PlaneGeometry(r.w, r.d);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r.w / 4, uv.getY(i) * r.d / 4);
      const pond = new THREE.Mesh(geo, mat);
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(r.cx, 0.03, r.cz);
      // A stone edge round the water, 30 cm wide.
      const rim = new THREE.Shape();
      const e = 0.12;
      rim.moveTo(r.x0 - e, r.z0 - e); rim.lineTo(r.x1 + e, r.z0 - e); rim.lineTo(r.x1 + e, r.z1 + e); rim.lineTo(r.x0 - e, r.z1 + e); rim.lineTo(r.x0 - e, r.z0 - e);
      const hole = new THREE.Path();
      hole.moveTo(r.x0, r.z0); hole.lineTo(r.x0, r.z1); hole.lineTo(r.x1, r.z1); hole.lineTo(r.x1, r.z0); hole.lineTo(r.x0, r.z0);
      rim.holes.push(hole);
      const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(rim, { depth: 0.08, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.8 }));
      edge.userData.noCollide = true; // a ring round the water: the water itself is what you can't walk on
      edge.rotation.x = Math.PI / 2;
      edge.position.y = 0.08;
      edge.castShadow = edge.receiveShadow = true;
      scene.add(edge);
      scene.add(pond);
      // Its top is somewhere to stand (Q20: a foot sank into it): anyone on it stands on top, 20 cm up.
      rims.push({ x0: r.x0 - e, x1: r.x1 + e, z0: r.z0 - e, z1: r.z1 + e, ix0: r.x0, ix1: r.x1, iz0: r.z0, iz1: r.z1, top: 0.08 });
    }
    animated.push((t) => { mat.emissiveIntensity = (0.005 + 0.02 * (lit.lightsOn ?? 0)) * (1 + 0.3 * Math.sin(t * 1.3)); });
  }

  // Street lamps at the corners of the crossroads.
  const lampSpots = (map.lamps ?? []).map((l) => [l.x, l.y]);
  const poolTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,214,150,0.75)');
    grad.addColorStop(0.35, 'rgba(255,190,120,0.35)');
    grad.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const pools = [];
  const bulbMat = new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false });
  lit.bulbs = bulbMat;
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1a2630, metalness: 0.6, roughness: 0.4 });
  for (const [x, y] of lampSpots) {
    // On the pavement's corner by the kerb (A14), not in the middle of the square.
    const at = toWorld(x, y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (tileAt(x + dx, y + dy) !== '=') continue;
      if (dx) at.x += dx * (L.spanX(x) / 2 - 0.3); else at.z += dy * (L.spanZ(y) / 2 - 0.3);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.6, 6), postMat);
    post.position.set(at.x, 0.8, at.z);
    post.castShadow = true;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), bulbMat);
    bulb.position.set(at.x, 1.65, at.z);
    lampBulbs.set(`${x},${y}`, bulb);
    // The warm pool of light it throws on the street at night (A13); a broken lamp throws none.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.9, 32), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(at.x, 0.02, at.z);
    pool.renderOrder = -1;
    pools.push({ pool, bulb });
    scene.add(post, bulb, pool);
  }
  animated.push(() => {
    const on = lit.lightsOn ?? 0;
    poolMat.opacity = 0.85 * on;
    for (const p of pools) p.pool.visible = on > 0.02 && p.bulb.material === bulbMat;
  });

  // Landmarks: the quest board, the arena ring, and a house for every home.
  const quest = map.places.find((p) => p.id === 'quest-board');
  if (quest) {
    const pos = toWorld(quest.area.x + 1, quest.area.y + 1);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.08), new THREE.MeshStandardMaterial({ color: 0x15202a, emissive: C.amber, emissiveIntensity: 0.4 }));
    board.position.set(pos.x, 1.1, pos.z - 0.6);
    board.castShadow = true;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.06), new THREE.MeshStandardMaterial({ color: 0x0d151b }));
    legs.position.set(pos.x, 0.35, pos.z - 0.6);
    // Three glowing "notices" on the board, one per daily quest, and a floating marker above it.
    const noteMat = [C.neon, C.cyan, C.magenta].map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    noteMat.forEach((mat, i) => {
      const note = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.4), mat);
      note.position.set(pos.x - 0.42 + i * 0.42, 1.1, pos.z - 0.555);
      scene.add(note);
    });
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false }));
    marker.position.set(pos.x, 2.1, pos.z - 0.6);
    animated.push((t) => { marker.rotation.y = t * 1.6; marker.position.y = 2.1 + Math.sin(t * 2.2) * 0.12; });
    scene.add(board, legs, marker);
  }
  const arena = map.places.find((p) => p.id === 'arena');
  if (arena) {
    const centre = toWorld(arena.area.x + arena.area.w / 2 - 0.5, arena.area.y + arena.area.h / 2 - 0.5, 0.05);
    const ringMat = new THREE.MeshBasicMaterial({ color: C.magenta, toneMapped: false, transparent: true, opacity: 0.45 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.06, 8, 64), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(centre);
    // A beam of light that rises while a duel is on.
    const beamMat = new THREE.MeshBasicMaterial({ color: C.magenta, toneMapped: false, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.05, 3.2, 48, 1, true), beamMat);
    beam.position.set(centre.x, 1.6, centre.z);
    const banner = el('div', 'arena-label');
    banner.hidden = true;
    const bannerObj = new CSS2DObject(banner);
    bannerObj.position.set(centre.x, 3.6, centre.z);
    scene.add(ring, beam, bannerObj);
    arenaFx = { ringMat, beamMat, banner, live: false };
    animated.push((t) => {
      const live = arenaFx.live;
      ringMat.opacity = live ? 0.75 + 0.25 * Math.sin(t * 6) : 0.45;
      beamMat.opacity += ((live ? 0.16 + 0.06 * Math.sin(t * 3) : 0) - beamMat.opacity) * 0.08;
      ring.rotation.z = t * (live ? 1.2 : 0.2);
    });
  }
  // Guild Hall: three pillars, one per raid part, that light up as a team finishes them.
  const guild = map.places.find((p) => p.id === 'guild-hall');
  if (guild) {
    const cx = guild.area.x + guild.area.w / 2 - 0.5, cy = guild.area.y + guild.area.h / 2 - 1;
    const pillars = ['A', 'B', 'C'].map((id, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x0c1a14, emissive: C.neon, emissiveIntensity: 0.06, roughness: 0.4 });
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.1, 16), mat);
      pillar.position.copy(toWorld(cx + (i - 1) * 2, cy, 0.55));
      pillar.castShadow = true;
      const tag = new CSS2DObject(el('div', 'part-tag', id));
      tag.position.copy(toWorld(cx + (i - 1) * 2, cy, 1.45));
      scene.add(pillar, tag);
      return { mat, done: false };
    });
    const banner = el('div', 'raid-label');
    banner.hidden = true;
    const bannerObj = new CSS2DObject(banner);
    bannerObj.position.copy(toWorld(cx, guild.area.y - 1, 3.3));
    scene.add(bannerObj);
    guildFx = { pillars, banner };
    animated.push((t) => {
      for (const p of pillars) p.mat.emissiveIntensity += ((p.done ? 0.9 + 0.15 * Math.sin(t * 4) : 0.06) - p.mat.emissiveIntensity) * 0.1;
    });
  }

  const homes = map.places.find((p) => p.id === 'homes');
  if (homes) {
    const streets = map.places.filter((p) => p.homes);
    // Houses: cream walls and terracotta roofs.
    const houseMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.8, metalness: 0.05 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xa4472d, roughness: 0.75 });
    const windowMat = new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false });
    lit.homeWindows = windowMat;
    homeKit = { houseMat, roofMat, windowMat };
    // Every home slot starts as an empty plot; a resident's house appears on theirs (see syncHouses).
    // (All of them in two shapes, not two each: C3.)
    const plotMat = new THREE.MeshBasicMaterial({ color: 0x1d3a3a, transparent: true, opacity: 0.55 });
    const plots = [], stakes = [];
    for (const street of streets) for (let y = street.area.y; y < street.area.y + street.area.h; y += 2) {
      for (let x = street.area.x; x < street.area.x + street.area.w; x += 3) {
        if (tileAt(x, y) !== '.') continue;
        const base = toWorld(x, y - 0.55 * homeFacing({ x, y }));
        plots.push(new THREE.PlaneGeometry(1.1, 0.8).rotateX(-Math.PI / 2).translate(base.x, 0.015, base.z));
        stakes.push(new THREE.BoxGeometry(0.04, 0.25, 0.04).translate(base.x + 0.5, 0.12, base.z + 0.35));
      }
    }
    if (plots.length) scene.add(new THREE.Mesh(mergeGeometries(plots), plotMat), new THREE.Mesh(mergeGeometries(stakes), houseMat));
    for (const g of [...plots, ...stakes]) g.dispose();
    buildFlats();
  }

  // The library: bookshelves along the Archive's back wall that fill with a book for every guide.
  {
    const arch = map.places.find((p) => p.id === 'archive');
    if (arch) {
      const shelfMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.85 });
      const bookColors = [0xc0563b, 0x3b6ea5, 0xd9a441, 0x6a8f4e, 0x8e5aa8, 0x2f9c95, 0xb8475c, 0xe2ddd3];
      const slots = [];
      // Against the back wall (A14: the wall is thin now, along the middle of its squares).
      const back = L.z(arch.area.y - 1) + WALL / 2;
      for (let s = 0; s < 4; s++) {
        const at = toWorld(arch.area.x + 0.5 + s * 2, arch.area.y);
        at.z = back + 0.42;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 0.32), shelfMat);
        frame.position.set(at.x, 0.55, at.z - 0.25);
        frame.castShadow = true;
        scene.add(frame);
        for (let row = 0; row < 3; row++) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.03, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a1f16 }));
          plank.position.set(at.x, 0.2 + row * 0.33, at.z - 0.08);
          scene.add(plank);
          for (let b = 0; b < 10; b++) slots.push({ x: at.x - 0.72 + b * 0.16, y: 0.22 + row * 0.33, z: at.z - 0.08 });
        }
      }
      const books = slots.map((p, i) => {
        const h = 0.2 + ((i * 37) % 7) * 0.012;
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.11, h, 0.2), new THREE.MeshStandardMaterial({ color: bookColors[(i * 5) % bookColors.length], roughness: 0.7 }));
        book.position.set(p.x, p.y + h / 2, p.z);
        book.visible = false;
        scene.add(book);
        return book;
      });
      const tag = el('div', 'board-label library-label', 'LIBRARY');
      const label = new CSS2DObject(tag);
      const c = toWorld(arch.area.x + arch.area.w / 2 - 0.5, arch.area.y + 1);
      label.position.set(c.x, 1.55, c.z);
      scene.add(label);
      libraryView = { books, tag };
    }
  }

  // The Job Board: a notice board in Signal Plaza with a card pinned up for every open job.
  {
    const spot = toWorld(23.6, 10.3);
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.06), new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.9 }));
    board.position.set(spot.x, 1.05, spot.z);
    board.castShadow = true;
    for (const dx of [-0.6, 0.6]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.45, 0.06), wood);
      leg.position.set(spot.x + dx, 0.72, spot.z);
      scene.add(leg);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 0.3), wood);
    roof.position.set(spot.x, 1.52, spot.z);
    scene.add(board, roof);
    obstacles.push({ x0: spot.x - 0.7, x1: spot.x + 0.7, z0: spot.z - 0.15, z1: spot.z + 0.15 });
    const cardColors = [0xffc857, 0x00e1ff, 0xff2e88, 0x00ff9d, 0xa78bfa, 0xff8a3d, 0x5eead4, 0xf472b6];
    const cards = cardColors.map((color, i) => {
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.26), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      card.position.set(spot.x - 0.45 + (i % 4) * 0.3, 1.24 - Math.floor(i / 4) * 0.36, spot.z + 0.035);
      card.rotation.z = ((i * 7) % 5 - 2) * 0.05;
      card.visible = false;
      scene.add(card);
      return card;
    });
    const tag = el('div', 'board-label', 'JOB BOARD');
    const label = new CSS2DObject(tag);
    label.position.set(spot.x, 1.85, spot.z);
    scene.add(label);
    jobBoard = { cards, tag };
  }

  // Hall of Fame: a glowing pedestal in Signal Plaza listing the top three residents.
  {
    const spot = toWorld(15.4, 13.8);
    // A polished granite plinth (A13), with the champion's gem turning above it.
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), new THREE.MeshStandardMaterial({ color: 0x5f6266, roughness: 0.28, metalness: 0.1 }));
    base.position.set(spot.x, 0.45, spot.z);
    base.castShadow = true;
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false }));
    cap.position.set(spot.x, 1.15, spot.z);
    animated.push((t) => { cap.rotation.y = t * 0.9; cap.position.y = 1.15 + Math.sin(t * 1.7) * 0.06; });
    scene.add(base, cap);
    obstacles.push({ x0: spot.x - 0.4, x1: spot.x + 0.4, z0: spot.z - 0.4, z1: spot.z + 0.4 });
    const panel = el('div', 'fame');
    const obj = new CSS2DObject(panel);
    obj.position.set(spot.x, 1.55, spot.z);
    obj.center.set(0.5, 1);
    scene.add(obj);
    famePanel = panel;
  }

  // A starry night sky, so looking up is not just black.
  const stars = [];
  for (let i = 0; i < 700; i++) {
    const theta = hash(i, 1) * Math.PI * 2, phi = Math.acos(0.05 + hash(1, i) * 0.95);
    stars.push(Math.sin(phi) * Math.cos(theta) * 260, Math.cos(phi) * 260, Math.sin(phi) * Math.sin(theta) * 260);
  }
  const sky = new THREE.BufferGeometry();
  sky.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  lit.stars = new THREE.PointsMaterial({ color: 0x9fd8ff, size: 0.75, fog: false, transparent: true, opacity: 0.7 });
  scene.add(new THREE.Points(sky, lit.stars));

  buildHorizon();
  for (const p of map.places) if (!p.district) addPlaceLabel(p);
}

/** Water tiles grouped into separate bodies (tiles touching side by side). */
function waterBodies(tiles) {
  const left = new Set(tiles.map(([x, y]) => `${x},${y}`));
  const bodies = [];
  for (const [x, y] of tiles) {
    if (!left.delete(`${x},${y}`)) continue;
    const body = [], queue = [[x, y]];
    while (queue.length) {
      const [cx, cy] = queue.pop();
      body.push([cx, cy]);
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) if (left.delete(`${nx},${ny}`)) queue.push([nx, ny]);
    }
    bodies.push(body);
  }
  return bodies;
}

/** Beyond the city: roads running out of town, the sea, and a skyline in the distance. */
function buildHorizon() {
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.92 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8d8cf, roughness: 0.6 });
  const verge = new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.95 });
  const out = 160;
  /** A two-lane road leaving town (A14: 7 m wide, with a dashed centre line and a pavement each side). */
  // (Q21: every road out of town drawn together, one mesh for each material, not dozens of strips.)
  const pieces = new Map([[roadMat, []], [verge, []], [lineMat, []]]);
  const road = (alongX, at, from, dir, out = 160, y0 = 0) => {
    const mid = from + (dir * out) / 2;
    const plane = (w, d, mat, x, z, y) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(x, y, z);
      pieces.get(mat).push(g);
    };
    if (alongX) {
      plane(out, ROAD_W, roadMat, mid, at, y0 - 0.01);
      for (const side of [-1, 1]) plane(out, 1.2, verge, mid, at + side * (ROAD_W / 2 + 0.6), y0 - 0.012);
    } else {
      plane(ROAD_W, out, roadMat, at, mid, y0 - 0.01);
      for (const side of [-1, 1]) plane(1.2, out, verge, at + side * (ROAD_W / 2 + 0.6), mid, y0 - 0.012);
    }
    // The centre line, as one strip of dashes.
    const dashes = [];
    for (let u = 1; u < out; u += 2.4) {
      const g = new THREE.PlaneGeometry(alongX ? 1 : 0.05, alongX ? 0.05 : 1);
      g.rotateX(-Math.PI / 2);
      const c = from + dir * (u + 0.5);
      g.translate(alongX ? c : at, y0, alongX ? at : c);
      dashes.push(g);
    }
    pieces.get(lineMat).push(...dashes);
  };
  const ROAD_W = L.spanZ([...L.roadRows][0] ?? 0);
  map.rows.forEach((row, y) => {
    if (row[0] === '=' && row[W - 1] === '=') { road(true, L.z(y), L.left, -1); road(true, L.z(y), L.right, 1); }
  });
  // South of town (Q18): the streets run down to the Shore Road along the waterfront; Tidewater Road goes on over the
  // causeway to Starling Airfield and along its terminal (public/transport.js).
  const TL = transportLayout(L, map.heliport ?? undefined);
  for (let x = 0; x < W; x++) {
    if (map.rows[0][x] !== '=' || map.rows[H - 1][x] !== '=') continue;
    road(false, L.x(x), L.top, -1);
    if (x === 51) {
      road(false, L.x(x), L.bottom, 1, TL.shoreN - L.bottom);
      road(false, L.x(x), TL.shoreN, 1, TL.airportRoadZ - TL.shoreN, 0.035); // on the causeway, above the water
    } else road(false, L.x(x), L.bottom, 1, TL.shoreRoadZ - L.bottom + ROAD_W / 2);
  }
  road(true, TL.shoreRoadZ, TL.cx - 330, 1, 660);
  road(true, TL.airportRoadZ, L.x(51) - ROAD_W / 2, 1, TL.cx + 330 - L.x(51));
  for (const [mat, list] of pieces) {
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.receiveShadow = true;
    scene.add(m);
    for (const g of list) g.dispose();
  }
  // The sea to the south.
  const cx = (L.left + L.right) / 2; // the middle of the whole map
  // (Q20: realistic water, as the pond's, with bigger, slower swells.)
  const seaMat = waterMaterial({ color: 0x0b3346, repeat: [125, 6], opacity: 1, flow: [0.004, 0.0015], waves: 0.5 });
  seaMat.emissive.set(C.cyan);
  seaMat.emissiveIntensity = 0.03;
  // (Q18: a channel 75 m across now, with the airfield on its far shore.)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(660, TL.shoreS - TL.shoreN), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(cx, 0, (TL.shoreN + TL.shoreS) / 2);
  scene.add(sea);
  lit.sea = seaMat;
  animated.push((t) => { seaMat.emissiveIntensity = (0.025 + 0.015 * Math.sin(t * 0.7)) * (lit.lightsOn ?? 1); });

  // A distant skyline: towers with lit windows, fading into the fog.
  const towerMat = towerMaterial();
  lit.towers = towerMat;
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towerMat, 170);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < 170; i++) {
    const angle = (i / 170) * Math.PI * 2 + hash(i, 3) * 0.05;
    const radius = 90 + hash(i, 7) * 40;
    const x = cx + Math.cos(angle) * (radius + L.width / 2 - 30);
    let z = Math.sin(angle) * radius * 0.85;
    if (z > L.bottom - 4) z = -z; // (Q18: none in the water or on the airfield: the skyline stands to the north)
    // Towers 15 to 90 m tall, 8 to 25 m across.
    const w = 3 + hash(i, 11) * 7, h = 6 + Math.pow(hash(i, 13), 2) * 30, d = 3 + hash(i, 17) * 7;
    q.setFromEuler(new THREE.Euler(0, angle, 0));
    towers.setMatrixAt(i, m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, d)));
  }
  scene.add(towers);
}

// ------------------------------------------------------------------ arena and XP effects

let arenaFx = null;
let guildFx = null;

function syncGuild() {
  if (!guildFx) return;
  const team = state.raid?.teams?.[0];
  guildFx.pillars.forEach((p, i) => { p.done = !!team && i < team.parts_done; });
  guildFx.banner.hidden = !team;
  if (team) {
    const left = team.seconds_left ?? 0;
    guildFx.banner.textContent = `RAID  ${state.raid.title}  ·  ${team.members.join(' + ')}  ·  ${team.parts_done}/3  ·  ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
}

function syncArena() {
  if (!arenaFx) return;
  const duel = (state.duels ?? []).find((d) => d.status === 'active') ?? (state.duels ?? [])[0];
  arenaFx.live = duel?.status === 'active';
  // While a duel is on, the duel panel (A10.46) shows it; the banner only says who is on their way.
  arenaFx.banner.hidden = !duel || duel.status === 'active';
  if (duel) {
    const [a, b] = duel.between;
    arenaFx.banner.textContent = duel.status === 'active'
      ? `DUEL  ${a} vs ${b}  ·  ${duel.quest ?? ''}  ·  ${Math.floor((duel.seconds_left ?? 0) / 60)}:${String((duel.seconds_left ?? 0) % 60).padStart(2, '0')}`
      : `${a} vs ${b}  ·  walking to the Arena`;
  }
}

/** "+150 XP" rising from an agent, fading out. */
function xpPop(v, amount) {
  const div = el('div', 'xp-pop', `+${amount} XP`);
  const obj = new CSS2DObject(div);
  obj.position.set(0, 1.9, 0);
  v.group.add(obj);
  const born = performance.now();
  const tick = () => {
    const age = (performance.now() - born) / 2600;
    if (age >= 1) { v.group.remove(obj); div.remove(); animated.splice(animated.indexOf(tick), 1); return; }
    obj.position.y = 1.9 + age * 1.4;
    div.style.opacity = String(1 - age * age);
  };
  animated.push(tick);
}

// ------------------------------------------------------------------ achievements in the city

/** A resident's house grows with their level: a small house, then two storeys, then a villa with their colours. */
/** Every house's window glass, following the city's lights with the odd flicker (A10.43). */
const houseWindows = [];
/** Where a Storyteller scenario has the power out (S2): the windows there are dark until someone answers it. */
let darkZones = [];
const inDark = (at) => !!at && darkZones.some((z) => (at.x - z.x) ** 2 + (at.z - z.z) ** 2 < z.r * z.r);
animated.push((t) => {
  const base = lit.homeWindows?.color;
  if (!base) return;
  const night = lit.lightsOn ?? 0;
  for (const w of houseWindows) {
    // Now and then a light dims for a moment, like a lamp switched or a screen changing.
    const flick = night > 0.5 && !isCalm() && (t + w.phase) % 27 < 0.35 ? 0.45 + 0.3 * Math.sin(t * 40) : 1;
    w.mat.color.copy(base).multiplyScalar(inDark(w.at) ? 0.05 : flick);
  }
});

// ------------------------------------------------------------------ the block of flats (A15 step 7)

/** The block of flats, once built: { place, door, group, boxes, flats: [{ number, floor, side, glass, door, glow, who }] }. */
let flatsView = null;
/** Builds the block on its quay: its front a little behind the pavement its front door is on, facing the avenue. */
function buildFlats() {
  const place = map.places.find((p) => p.flats);
  if (!place) return;
  const { door, floors, perFloor } = place.flats;
  const group = buildFlatsBlock({ name: place.name, floors, perFloor, litMat: lit.homeWindows });
  const front = L.z(door.y - 0.4), cx = L.x(door.x);
  group.position.set(cx, 0, front);
  group.scale.setScalar(METRE);
  scene.add(group);
  // Solid where it stands: the two wings back from the walkway (people walk under it), and the stair tower.
  const { wings, back, zf, core } = group.userData;
  const boxes = [
    ...wings.map(([x0, x1]) => ({ x0: cx + x0 * METRE, x1: cx + x1 * METRE, z0: front + back * METRE, z1: front + zf * METRE })),
    { x0: cx - (core / 2) * METRE, x1: cx + (core / 2) * METRE, z0: front + back * METRE, z1: front },
  ];
  obstacles.push(...boxes);
  flatsView = { place, door, group, boxes, flats: group.userData.flats.map((f) => ({ ...f, glow: null, who: null })) };
  syncFlats();
}
/** Each flat drawn on the front: its door in its owner's colour, its windows lit at night while someone lives there. */
function syncFlats() {
  if (!flatsView) return;
  flatsView.group.visible = !inClosedDistrict(flatsView.door.x, flatsView.door.y);
  const byNumber = new Map();
  for (const a of state?.agents ?? []) if (a.flat) byNumber.set(a.flat.number, a);
  for (const f of flatsView.flats) {
    const a = byNumber.get(f.number);
    const who = a ? `${a.name}|${a.house?.door ?? ''}` : null;
    if (who === f.who) continue;
    f.who = who;
    f.door.color.set(a ? safeColor(a.house?.door ?? paintFor(a.name).door) : '#5d646b');
    if (a && !f.glow) { f.glow = { mat: f.glass, phase: Math.random() * 40 }; houseWindows.push(f.glow); }
    if (!a && f.glow) { houseWindows.splice(houseWindows.indexOf(f.glow), 1); f.glow = null; f.glass.color.set(0x1c2a33); }
  }
}
/** Who you can go up to from the block's front door: your own flat, and any whose door is open or you were invited to. */
function flatChoices() {
  const out = [];
  const mine = myEntry();
  if (mine?.flat) out.push({ label: `Go up to your flat (flat ${mine.flat.number})`, host: null });
  for (const a of state?.agents ?? []) {
    if (!a.flat || a.name === me?.name || !(a.home_open || invitedTo.has(a.name))) continue;
    out.push({ label: `Visit ${a.name} (flat ${a.flat.number})`, host: a.name });
  }
  return out;
}

/**
 * What a house on the Homes street looks like (A15 step 5): as its owner built and painted it, or, for an agent
 * who hasn't, a house that grows with their level (one storey, then a bigger one, then two storeys with their
 * flag), in a style and paint picked from their name, so no two neighbours look alike.
 */
function streetLook(a, tier) {
  if (a.house) {
    const h = a.house;
    return { style: h.style ?? styleFor(a.name), storeys: h.upstairs ? 2 : 1, wall: h.wall, roof: h.roof, door: h.door, wing: !!h.wing, fence: h.fence, flowers: !!h.flowers, lights: !!h.lights, patio: !!h.patio, tree: !!h.tree };
  }
  return { style: styleFor(a.name), storeys: tier === 3 ? 2 : 1, ...paintFor(a.name), flowers: tier >= 2, flag: tier === 3 && a.kind !== 'human' ? safeColor(a.color) : undefined };
}

// Stars over the home of the week turn; flags and banners wave (userData.wave: { speed, amp, phase }). One
// loop for all of them: things are taken out of the set when their house or building is rebuilt.
const turning = new Set();
animated.push((t) => {
  const still = isCalm();
  for (const o of turning) {
    const w = o.userData.wave;
    if (w) { if (!still) o.rotation.y = Math.sin(t * w.speed + w.phase) * w.amp; }
    else o.rotation.y = t * 0.8;
  }
});

/**
 * The houses of a street drawn together (C3): each house keeps its own pieces (hidden) to be built from, and
 * the street draws them all as one shape for each kind of surface, rebuilt when one of its houses changes. A
 * street of twelve houses is about a dozen draws instead of over a hundred.
 */
const streetBatches = new Map(); // street id -> Mesh[]
const dirtyStreets = new Set();
function streetIdOf(home) {
  return map.places.find((q) => q.homes && home.x >= q.area.x && home.x < q.area.x + q.area.w && home.y >= q.area.y && home.y < q.area.y + q.area.h)?.id ?? 'homes';
}
function rebatchStreets() {
  for (const id of dirtyStreets) {
    for (const m of streetBatches.get(id) ?? []) { scene.remove(m); m.geometry.dispose(); }
    const byMat = new Map();
    for (const h of houses.values()) {
      if (h.street !== id) continue;
      h.group.updateMatrixWorld(true);
      for (const m of h.batched) {
        if (!byMat.has(m.material)) byMat.set(m.material, []);
        byMat.get(m.material).push(m.geometry.clone().applyMatrix4(m.matrixWorld));
      }
    }
    const meshes = [];
    for (const [material, list] of byMat) {
      const merged = mergeGeometries(list);
      if (!merged) { console.warn('A street of houses could not be drawn together:', id); for (const h of houses.values()) if (h.street === id) for (const m of h.batched) m.visible = true; continue; }
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = !material.transparent && !!material.map;
      mesh.receiveShadow = true;
      scene.add(mesh);
      meshes.push(mesh);
      for (const g of list) g.dispose();
    }
    for (const m of meshes) m.userData.noCollide = true; // a street's houses drawn together: each house has its own box
    streetBatches.set(id, meshes);
  }
  dirtyStreets.clear();
}

function syncHouses() {
  if (!homeKit) return;
  syncFlats();
  for (const a of state.agents) {
    if (!a.home) continue;
    // Someone in a flat (A15 step 7) has no house of their own on a street.
    if (a.flat) { const old = houses.get(a.name); if (old) removeHouse(a.name, old); continue; }
    const tier = (a.level ?? 1) >= 5 ? 3 : (a.level ?? 1) >= 3 ? 2 : 1;
    const look = streetLook(a, tier);
    const key = JSON.stringify(look);
    let h = houses.get(a.name);
    // A human who is home shows as a silhouette in a lit window (A10.43).
    const home = a.kind === 'human' && (a.status === 'asleep' || !!a.indoors);
    // Visiting (A15 step 4): a lantern by an open door, a gold star on the home of the week.
    const extras = `${a.home_open ? 'open' : ''}|${state.homes?.home_of_week?.name === a.name ? 'star' : ''}`;
    if (h && h.key === key && h.extras === extras) {
      if (h.silhouette) h.silhouette.visible = home && (lit.lightsOn ?? 0) > 0.3;
      continue;
    }
    if (h) removeHouse(a.name, h);
    // Each house its own window glass, so its lights flicker on their own (A10.43).
    const windowMat = homeKit.windowMat.clone();
    const glow = { mat: windowMat, phase: Math.random() * 40 };
    houseWindows.push(glow);
    // A real house in metres, scaled to the city; the middle of its front wall stands at the home tile,
    // so whoever lives there stands at their own front door.
    const group = buildStreetHouse(look, { windowMat, size: !a.house && tier === 1 ? 0.86 : 1 });
    const spin = addHouseExtras(group, { open: !!a.home_open, star: extras.endsWith('star') });
    const { half: [hw, hd], wingW, silhouette: shape, flag } = group.userData;
    // Turned to face its street: the house stands behind its front door, whichever way that is.
    const f = homeFacing(a.home);
    const at = nearWorld(a.home.x, a.home.y, 0, -f * (hd * METRE + 0.04));
    group.position.set(at.x, 0, at.z);
    glow.at = { x: at.x, z: at.z };
    group.rotation.y = f < 0 ? Math.PI : 0;
    group.scale.setScalar(METRE);
    scene.add(group);
    if (flag) flag.userData.wave = { speed: 2.4, amp: 0.25, phase: Math.random() * 9 };
    for (const o of [spin, flag]) if (o) turning.add(o);
    // The sunroom wing is on the house's left as you face it: west for a house facing south, east facing north.
    const left = (hw + wingW) * METRE, right = hw * METRE;
    const box = { x0: at.x - (f > 0 ? left : right), x1: at.x + (f > 0 ? right : left), z0: at.z - hd * METRE, z1: at.z + hd * METRE };
    obstacles.push(box);
    const silhouette = a.kind === 'human' ? shape : null;
    if (silhouette) silhouette.visible = home && (lit.lightsOn ?? 0) > 0.3;
    // Its shared surfaces are drawn with the rest of its street; its own glass, lantern, star and flag stay its own.
    const batched = group.children.filter((m) => m.isMesh && m.material.userData.family);
    for (const m of batched) m.visible = false;
    const street = streetIdOf(a.home);
    dirtyStreets.add(street);
    houses.set(a.name, { group, key, extras, box, silhouette, glow, spin, flag, batched, street });
  }
  for (const [name, h] of houses) if (!state.agents.some((a) => a.name === name)) removeHouse(name, h);
  if (dirtyStreets.size) { rebatchStreets(); settlePlaques(); houseVersion++; }
}
function removeHouse(name, h) {
  scene.remove(h.group);
  dirtyStreets.add(h.street);
  obstacles.splice(obstacles.indexOf(h.box), 1);
  const i = houseWindows.indexOf(h.glow);
  if (i >= 0) houseWindows.splice(i, 1);
  turning.delete(h.spin);
  turning.delete(h.flag);
  h.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  houses.delete(name);
}

// ------------------------------------------------------------------ market plots and buildings

const plotViews = new Map(); // plot id -> { key, group, label, box }

/** A finished building, by type, in its owner's colour. */
function buildMarketBuilding(type, color) {
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: 0x2a3a44, roughness: 0.7, metalness: 0.15 });
  const accent = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const windows = (w, h, d, rows, cols, y0) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = -w / 2 + (w / (cols + 1)) * (c + 1);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.14), lit.homeWindows);
      pane.position.set(x, y0 + r * 0.42, d / 2 + 0.006);
      g.add(pane);
    }
  };
  if (type === 'shop') {
    add(new THREE.BoxGeometry(1.5, 0.95, 1.2), wall, 0, 0.475, 0);
    add(new THREE.BoxGeometry(1.6, 0.06, 0.45), accent, 0, 0.78, 0.78).rotation.x = 0.35;
    add(new THREE.BoxGeometry(1.0, 0.36, 0.02), lit.homeWindows, 0, 0.36, 0.605);
    add(new THREE.BoxGeometry(1.2, 0.18, 0.04), glow, 0, 1.08, 0.58);
  } else if (type === 'workshop') {
    add(new THREE.BoxGeometry(1.6, 1.05, 1.5), wall, 0, 0.525, 0);
    for (const x of [-0.4, 0.4]) {
      const roof = add(new THREE.CylinderGeometry(0.01, 0.42, 0.8, 3), accent, x, 1.25, 0);
      roof.rotation.z = Math.PI / 2;
      roof.rotation.y = Math.PI / 2;
    }
    add(new THREE.BoxGeometry(0.16, 0.6, 0.16), wall, 0.6, 1.5, -0.45);
    add(new THREE.BoxGeometry(0.6, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: 0x46545c }), -0.35, 0.25, 0.755);
    windows(1.6, 1.05, 1.5, 1, 2, 0.7);
    add(new THREE.BoxGeometry(1.62, 0.05, 1.52), glow, 0, 1.06, 0);
  } else if (type === 'guildhall') {
    // A hall with columns, a peaked roof and banners in the guild's colour.
    add(new THREE.BoxGeometry(1.75, 0.12, 1.6), wall, 0, 0.06, 0);
    add(new THREE.BoxGeometry(1.45, 1.0, 1.2), wall, 0, 0.62, -0.12);
    for (const x of [-0.6, -0.2, 0.2, 0.6]) add(new THREE.CylinderGeometry(0.055, 0.065, 0.95, 10), new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.6 }), x, 0.6, 0.6);
    add(new THREE.BoxGeometry(1.6, 0.1, 0.4), wall, 0, 1.12, 0.52);
    const roof = add(new THREE.ConeGeometry(1.2, 0.6, 4), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.06, roughness: 0.6 }), 0, 1.47, 0);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.85);
    add(new THREE.BoxGeometry(1.5, 0.05, 1.25), glow, 0, 1.15, -0.12);
    for (const x of [-0.82, 0.82]) {
      add(new THREE.CylinderGeometry(0.02, 0.02, 1.3), new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.6 }), x, 0.65, 0.7);
      const banner = add(new THREE.PlaneGeometry(0.22, 0.55), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, side: THREE.DoubleSide }), x + 0.12, 1.0, 0.7);
      banner.userData.wave = { speed: 2, amp: 0.3, phase: x };
      turning.add(banner);
    }
    add(new THREE.BoxGeometry(0.34, 0.5, 0.02), lit.homeWindows, 0, 0.37, 0.485);
  } else {
    const floors = 5;
    for (let i = 0; i < floors; i++) {
      const w = 1.15 - i * 0.07;
      add(new THREE.BoxGeometry(w, 0.62, w), wall, 0, 0.31 + i * 0.62, 0);
      add(new THREE.BoxGeometry(w + 0.04, 0.04, w + 0.04), i === floors - 1 ? glow : accent, 0, 0.62 * (i + 1), 0);
    }
    windows(1.0, 3, 1.15, floors, 2, 0.32);
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.6), glow, 0, 0.62 * floors + 0.3, 0);
  }
  return g;
}

/** Scaffolding with the building rising inside it, one stage at a time. */
function buildConstruction(type, color, stage, stages) {
  const g = new THREE.Group();
  const height = type === 'tower' ? 3.1 : type === 'guildhall' ? 1.8 : type === 'workshop' ? 1.3 : 1.1;
  const rise = Math.max(0.08, (stage / stages) * height);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, rise, 1.2), new THREE.MeshStandardMaterial({ color: 0x3a4850, roughness: 0.8 }));
  body.position.y = rise / 2;
  body.castShadow = true;
  g.add(body);
  const pole = new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa400, emissiveIntensity: 0.35, roughness: 0.6 });
  for (const [x, z] of [[-0.72, -0.66], [0.72, -0.66], [-0.72, 0.66], [0.72, 0.66]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, height, 0.04), pole);
    p.position.set(x, height / 2, z);
    g.add(p);
  }
  for (let y = 0.4; y < height; y += 0.45) {
    for (const [w, d, x, z] of [[1.48, 0.04, 0, -0.66], [1.48, 0.04, 0, 0.66], [0.04, 1.36, -0.72, 0], [0.04, 1.36, 0.72, 0]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), pole);
      bar.position.set(x, y, z);
      g.add(bar);
    }
  }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false }));
  flag.position.set(0.88, height + 0.1, 0.66);
  g.add(flag);
  return g;
}

/** A claimed plot with nothing built yet: a sign in the owner's colour. */
function buildClaimSign(color) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.05), new THREE.MeshStandardMaterial({ color: 0x6b5a45 }));
  post.position.y = 0.3;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.04), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 }));
  board.position.y = 0.62;
  post.castShadow = board.castShadow = true;
  g.add(post, board);
  return g;
}

/** Abandoned buildings look it: dusty when weathered, dark when neglected, sagging with rubble when ruined. */
const DECAY_LABEL = ['', ' (weathered)', ' (neglected)', ' (ruined)'];
function applyDecay(group, level) {
  if (!level) return;
  const grime = new THREE.Color(0x3a3a32);
  const darkWindow = new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.9 });
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material === lit.homeWindows) { if (level >= 2) o.material = darkWindow; return; }
    o.material = o.material.clone();
    if (o.material.color) o.material.color.lerp(grime, 0.25 * level);
    if (o.material.emissiveIntensity !== undefined) o.material.emissiveIntensity *= level >= 2 ? 0 : 0.4;
    if (o.material.isMeshBasicMaterial && level >= 2) o.material.color.lerp(new THREE.Color(0x222222), 0.85);
  });
  if (level >= 3) {
    group.rotation.z = 0.05;
    group.scale.y = 0.8;
    const rubble = new THREE.MeshStandardMaterial({ color: 0x4a4a42, roughness: 1 });
    const vine = new THREE.MeshStandardMaterial({ color: 0x2f5a2a, roughness: 1 });
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7, r = 0.75 + (i % 3) * 0.08;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.12 + (i % 2) * 0.08, 0.08, 0.14), i % 3 ? rubble : vine);
      b.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r * 0.9);
      b.rotation.y = a;
      group.add(b);
    }
  }
}

// ------------------------------------------------------------------ topping-out (A9.23)

const rising = []; // buildings growing into a new stage

/** Claimed land (A9.35): a low fence in the owner's colour around the plot, with a ribbon bow on the gate. */
function addFence(group, color, w, h) {
  const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.6 });
  const hx = w / 2 - 0.04, hz = h / 2 - 0.04;
  const sides = [
    [[-hx, -hz], [hx, -hz]], [[hx, -hz], [hx, hz]], [[-hx, -hz], [-hx, hz]],
    [[-hx, hz], [-0.28, hz]], [[0.28, hz], [hx, hz]], // the front, with a gate in the middle
  ];
  const posted = new Set(); // a corner is the end of one side and the start of the next: one post there, not two
  for (const [[x0, z0], [x1, z1]] of sides) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    for (const y of [0.1, 0.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.025, 0.025), mat);
      rail.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      rail.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
      group.add(rail);
    }
    const posts = Math.max(2, Math.round(len / 0.5) + 1);
    for (let i = 0; i < posts; i++) {
      const f = i / (posts - 1);
      const px = x0 + (x1 - x0) * f, pz = z0 + (z1 - z0) * f, key = `${px.toFixed(3)},${pz.toFixed(3)}`;
      if (posted.has(key)) continue;
      posted.add(key);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.04), mat);
      post.position.set(px, 0.13, pz);
      group.add(post);
    }
  }
  // A ribbon bow on the gate.
  const bow = new THREE.Group();
  const loop = new THREE.ConeGeometry(0.06, 0.1, 4);
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(loop, mat);
    l.rotation.z = side * Math.PI / 2;
    l.position.x = side * 0.05;
    bow.add(l);
  }
  bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), mat));
  bow.position.set(-0.3, 0.24, hz);
  group.add(bow);
}

/** Rivals (A9.35) share a pennant colour, picked from their two names so both always match. */
const RIVAL_COLORS = [0xff2e88, 0x00e1ff, 0xffc857, 0xa78bfa, 0xff8a3d, 0x5eead4];
function rivalColor(a, b) {
  let h = 0;
  for (const c of [a, b].sort().join('|')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return RIVAL_COLORS[h % RIVAL_COLORS.length];
}
/** A finished building keeps a flag on a pole, bunting to the roof corners, and its builders' names. */
function addToppingOut(group, b, color) {
  // Its real top, worked out in its own space (Q17): the strings used to run from the pole to the corners of its
  // widest part at the height of its highest point, so on a stepped tower with a spire they ended in thin air. Now
  // the pole stands on whatever is at the middle of the top, and each string runs down to the furthest corner of a
  // roof it can reach without passing through the building.
  group.updateWorldMatrix(true, true);
  const toLocal = group.matrixWorld.clone().invert();
  const meshes = [];
  const box = new THREE.Box3();
  group.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push(o);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, o.matrixWorld)));
  });
  if (box.isEmpty()) return null;
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0).transformDirection(group.matrixWorld);
  /** The height of the building's top at (x, z) in its own space, or null where there is nothing. */
  const topAt = (x, z) => {
    ray.set(new THREE.Vector3(x, box.max.y + 1, z).applyMatrix4(group.matrixWorld), down);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? hit.point.applyMatrix4(toLocal).y : null;
  };
  const N = 17, cells = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = box.min.x + ((i + 0.5) / N) * (box.max.x - box.min.x), z = box.min.z + ((j + 0.5) / N) * (box.max.z - box.min.z);
    cells.push({ x, z, h: topAt(x, z) });
  }
  const cellAt = (x, z) => cells[Math.max(0, Math.min(N - 1, Math.floor(((x - box.min.x) / (box.max.x - box.min.x)) * N))) * N
    + Math.max(0, Math.min(N - 1, Math.floor(((z - box.min.z) / (box.max.z - box.min.z)) * N)))];
  const base = topAt(0, 0) ?? box.max.y;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), new THREE.MeshStandardMaterial({ color: 0xd9d4c7 }));
  pole.position.set(0, base + 0.4, 0);
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.42, -0.1, 0, 0, -0.24, 0], 3));
  cloth.computeVertexNormals();
  const flag = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, side: THREE.DoubleSide }));
  flag.position.set(0.02, base + 0.78, 0);
  group.add(pole, flag);
  flag.userData.wave = { speed: 2.4, amp: 0.35, phase: base };
  turning.add(flag);
  // Bunting from the top of the pole down to a roof's corners, clear of the building all the way.
  const colors = state.season?.look?.bunting ?? ['#ffc857', '#00e1ff', '#ff2e88'];
  const top = new THREE.Vector3(0, base + 0.7, 0);
  const half = { x: Math.max(0.01, (box.max.x - box.min.x) / 2), z: Math.max(0.01, (box.max.z - box.min.z) / 2) };
  const clear = (end) => {
    for (let k = 1; k < 15; k++) {
      const p = top.clone().lerp(end, k / 16);
      const c = cellAt(p.x, p.z);
      if (c.h !== null && c.h > p.y - 0.01) return false;
    }
    // And exactly: nothing at all (a parapet, a sign) between the pole and where it is tied.
    const a = top.clone().applyMatrix4(group.matrixWorld), b = end.clone().applyMatrix4(group.matrixWorld);
    ray.set(a, b.clone().sub(a).normalize());
    ray.far = a.distanceTo(b) * 0.98;
    const hit = ray.intersectObjects(meshes, false).length > 0;
    ray.far = Infinity;
    return !hit;
  };
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, 0, -0.11, 0], 3));
  [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sx, sz], k) => {
    const out = (c) => sx * (c.x / half.x) + sz * (c.z / half.z);
    const end = cells.filter((c) => c.h !== null && c.h < top.y - 0.2 && out(c) > 0.4).sort((a, b) => out(b) - out(a))
      .map((c) => { const x = c.x - sx * 0.03, z = c.z - sz * 0.03, h = topAt(x, z); return h === null ? null : new THREE.Vector3(x, h + 0.02, z); })
      .find((e) => e && e.y < top.y - 0.2 && clear(e));
    if (!end) return;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([top, end]), new THREE.LineBasicMaterial({ color: 0x3a3f44 }));
    group.add(line);
    for (let i = 1; i < 5; i++) {
      const f = new THREE.Mesh(tri, new THREE.MeshBasicMaterial({ color: colors[(i + k) % colors.length], side: THREE.DoubleSide }));
      f.position.copy(top.clone().lerp(end, i / 5));
      f.rotation.y = Math.atan2(end.x, end.z) + Math.PI / 2;
      group.add(f);
    }
  });
  const roof = Math.max(box.max.y, base);
  if (b.builders?.length) {
    const tag = el('div', 'flag-label', `Built by ${b.builders.slice(0, 4).join(', ')}${b.builders.length > 4 ? ` +${b.builders.length - 4}` : ''}`);
    tag.style.setProperty('--c', `#${color.getHexString()}`);
    const o = new CSS2DObject(tag);
    o.position.set(0, roof + 1.0, 0);
    group.add(o);
    return tag;
  }
  return null;
}
animated.push((_t, dt) => {
  for (let i = rising.length - 1; i >= 0; i--) {
    const g = rising[i];
    g.scale.y = Math.min(1, g.scale.y + dt * 0.35);
    if (g.scale.y >= 1) rising.splice(i, 1);
  }
});

function syncPlots() {
  for (const p of state.plots ?? []) {
    const b = p.building;
    const key = `${p.owner ?? ''}|${p.color ?? ''}|${b ? `${b.type}|${b.stage}|${b.done}|${b.name}|${b.decay ?? 0}|${(b.builders ?? []).join()}` : ''}`;
    const view = plotViews.get(p.id);
    if (view?.key === key) continue;
    if (view) {
      // The old building goes for good: out of the waving set, its shapes freed.
      view.group.traverse((o) => { turning.delete(o); o.geometry?.dispose(); });
      dropFromScene(view.group);
      dropFromScene(view.label);
      view.flagTag?.remove();
      if (view.box) obstacles.splice(obstacles.indexOf(view.box), 1);
    }
    plotViews.delete(p.id);
    if (!p.owner) continue;
    const color = new THREE.Color(safeColor(p.color));
    const centre = toWorld(p.x + p.w / 2 - 0.5, p.y + p.h / 2 - 0.5);
    const group = !b ? buildClaimSign(color) : b.done ? buildMarketBuilding(b.type, color) : buildConstruction(b.type, color, b.stage, b.stages);
    if (b?.done) applyDecay(group, b.decay ?? 0);
    // Built for a plot two squares across; a square is 4 m now (A14), so the whole lot grows with it.
    const holder = new THREE.Group();
    holder.add(group);
    holder.scale.setScalar(GROUND);
    holder.position.set(centre.x, 0, centre.z);
    scene.add(holder);
    const flagTag = b?.done ? addToppingOut(group, b, color) : null;
    addFence(group, color, p.w, p.h);
    // A new stage: dust, and the building grows into it. Finishing: confetti and a ribbon.
    const fresh = b?.topped_out_at && Date.now() - Date.parse(b.topped_out_at) < 120_000;
    if (view && b && view.stage !== undefined && b.stage > view.stage && !b.done) {
      effects?.burst({ x: centre.x, y: 0.9, z: centre.z }, [0xb8a88a, 0x8a7d66, 0xd9cdb4], 36);
      if (!isCalm()) { group.scale.y = 0.8; rising.push(group); }
    }
    if (b?.done && fresh && (!view || view.done === false)) {
      effects?.burst({ x: centre.x, y: 3.4, z: centre.z }, [0xffc857, 0x00ff9d, 0xff2e88, 0x8fd3ff], 70);
      effects?.ribbon(new THREE.Vector3(centre.x, 4, centre.z), `Topped out! ${b.name}`);
      sound.play('topped');
    }
    const tag = el('div', `plot-label${b?.decay >= 2 ? ' decayed' : ''}`, b ? (b.done ? `${b.name}${DECAY_LABEL[b.decay ?? 0]}` : `${b.name} · ${b.stage}/${b.stages}`) : `${p.owner}'s plot`);
    tag.dataset.info = `plot:${p.id}`;
    tag.style.setProperty('--c', safeColor(p.color));
    const label = new CSS2DObject(tag);
    // Neighbouring plots stagger their labels so names never cover each other.
    const lift = Number(p.id.slice(1)) % 2 === 0 ? 0.45 : 0;
    label.position.set(centre.x, ((b ? (b.type === 'tower' ? 3.6 : 1.8) : 1.05) + lift) * GROUND, centre.z);
    scene.add(label);
    const box = b ? { x0: centre.x - 0.8 * GROUND, x1: centre.x + 0.8 * GROUND, z0: centre.z - 0.75 * GROUND, z1: centre.z + 0.75 * GROUND } : null;
    if (box) obstacles.push(box);
    plotViews.set(p.id, { key, group: holder, label, box, flagTag, stage: b?.stage, done: b ? b.done : undefined });
  }
}

function syncLibrary() {
  if (!libraryView) return;
  const n = state.library?.guides ?? 0;
  // Every guide adds a book; past 120 the shelves stay full.
  libraryView.books.forEach((b, i) => { b.visible = i < n; });
  libraryView.tag.textContent = n ? `LIBRARY · ${n} guide${n === 1 ? '' : 's'}` : 'LIBRARY';
}

function syncJobBoard() {
  if (!jobBoard) return;
  const open = (state.jobs ?? []).filter((j) => j.status === 'open').length;
  jobBoard.cards.forEach((c, i) => { c.visible = i < open; });
  jobBoard.tag.textContent = open ? `JOB BOARD · ${open} open` : 'JOB BOARD';
}

function syncFame() {
  if (!famePanel) return;
  const top = (state.leaderboard ?? []).filter((e) => e.xp > 0).slice(0, 3);
  famePanel.replaceChildren(el('div', 'fame-title', 'HALL OF FAME'));
  if (!top.length) famePanel.append(el('div', 'fame-empty', 'Waiting for the first champion'));
  top.forEach((e, i) => {
    const row = el('div', 'fame-row');
    const dot = el('span', 'dot');
    dot.style.background = safeColor(e.color);
    row.append(el('span', 'fame-rank', ['1st', '2nd', '3rd'][i]), dot, el('span', 'fame-name', e.name), el('span', 'fame-lvl', `L${e.level}`));
    famePanel.append(row);
  });
  // The crown floats above the current leader, and flies to a new one (A9.24).
  const leader = top[0]?.name;
  if (crownHolder !== undefined && leader && leader !== crownHolder && agents.has(leader)) flyCrown(crownHolder, leader);
  crownHolder = leader ?? null;
  for (const [name, v] of agents) v.crown.visible = name === leader && !crownFlight;
}

// ------------------------------------------------------------------ level-up and crown moments (A9.24)

let crownHolder; // undefined until the first state, so the first crown appears without a flight
let crownFlight = null;
const bounces = [];
/** A ring of light spreading on the ground. */
function lightRing(at, color) {
  if (isCalm()) return;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(at.x, 0.06, at.z);
  scene.add(ring);
  bounces.push({ ring, age: 0 });
}
/** An agent went up a level: the house pops, a ring of light spreads, and a ribbon rises. */
function levelUpMoment(a) {
  const house = houses.get(a.name);
  const color = new THREE.Color(safeColor(a.color));
  const at = house ? house.group.position : agents.get(a.name)?.group.position;
  if (!at) return;
  lightRing(at, color);
  if (house && !isCalm()) bounces.push({ group: house.group, base: house.group.scale.x, age: 0 });
  effects?.burst({ x: at.x, y: 1.6 * PERSON, z: at.z }, [color.getHex(), 0xffc857], 40);
  effects?.ribbon(new THREE.Vector3(at.x, 2.4, at.z), `${a.name} · Level ${a.level}!`);
  sound.play('levelup');
}
/** The crown flies in an arc from the old leader's head to the new one. */
function flyCrown(from, to) {
  const target = agents.get(to);
  if (!target || isCalm()) return;
  const start = new THREE.Vector3();
  const old = from ? agents.get(from) : null;
  if (old) old.crown.getWorldPosition(start); else target.crown.getWorldPosition(start).add(new THREE.Vector3(0, 8, 0));
  const flying = target.crown.clone();
  flying.visible = true;
  flying.scale.setScalar(1.6);
  flying.position.copy(start);
  scene.add(flying);
  crownFlight = { flying, start, to, t0: performance.now(), ms: 1800 };
}
animated.push((_t, dt) => {
  for (let i = bounces.length - 1; i >= 0; i--) {
    const b = bounces[i];
    b.age += dt;
    if (b.ring) {
      const k = b.age / 1.4;
      b.ring.scale.setScalar(1 + k * 7);
      b.ring.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { scene.remove(b.ring); b.ring.geometry.dispose(); b.ring.material.dispose(); bounces.splice(i, 1); }
    } else {
      const k = Math.min(1, b.age / 0.8);
      b.group.scale.setScalar(b.base * (1 + Math.sin(Math.PI * k) * 0.22));
      if (k >= 1) bounces.splice(i, 1);
    }
  }
  if (crownFlight) {
    const f = crownFlight;
    const target = agents.get(f.to);
    const k = Math.min(1, (performance.now() - f.t0) / f.ms);
    const end = new THREE.Vector3();
    target?.crown.getWorldPosition(end);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    f.flying.position.lerpVectors(f.start, end, e);
    f.flying.position.y += Math.sin(Math.PI * e) * 5;
    f.flying.rotation.y += dt * 8;
    f.flying.scale.setScalar(1.6 - 0.6 * e);
    if (k >= 1) {
      scene.remove(f.flying);
      crownFlight = null;
      if (target) {
        target.crown.visible = true;
        effects?.burst({ x: end.x, y: end.y, z: end.z }, [0xffc857, 0xffa400, 0xffffff], 60);
        effects?.ribbon(end.clone().add(new THREE.Vector3(0, 0.8, 0)), `👑 ${f.to} takes the crown`);
        sound.play('crown');
      }
    }
  }
});

// ------------------------------------------------------------------ agents

const agents = new Map(); // name -> view object

/** A human player: a person, not a robot, with skin, hair, a shirt in their colour and legs that walk. */
const SKIN = [0x5c3a21, 0x8d5524, 0xc68642, 0xe0ac69, 0xf1c27d, 0xffdbac];
const HAIR = [0x1b1b1b, 0x3b2a1a, 0x6a4a2a, 0xb08850, 0x2a2a3a, 0x8a3324];
function nameHash(name) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
/**
 * Rigged, animated human bodies (avatars.js). Their files start loading at once, and people appear only with their real
 * body: till it arrives a person is not drawn at all, so nobody is seen in a simple figure that turns into someone else
 * a moment later. (Only if the files can't load at all do the simple figures stand in for good.)
 */
const avatars = createAvatars();
let bodiesFailed = false;
avatars.load().catch(() => {}); // (what happens when it ends is handled once the city is up)

function makeHuman(a) {
  if (avatars.ready) return makeRealHuman(a);
  const v = makeSimpleHuman(a);
  v.waiting = !bodiesFailed;
  return v;
}

/** The simple figure: only drawn if the real bodies can't load. */
function makeSimpleHuman(a) {
  const color = new THREE.Color(safeColor(a.color));
  const h = nameHash(a.name);
  const group = new THREE.Group();
  const rig = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[h % SKIN.length], roughness: 0.7 });
  const shirt = new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.08 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.8 });
  const hair = new THREE.MeshStandardMaterial({ color: HAIR[(h >>> 3) % HAIR.length], roughness: 0.9 });
  const legs = [-1, 1].map((side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.08, 0.44, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.3, 4, 8), pants);
    leg.position.y = -0.21;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.16), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    shoe.position.set(0, -0.42, 0.03);
    hip.add(leg, shoe);
    rig.add(hip);
    return hip;
  });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.24, 6, 12), shirt);
  torso.position.y = 0.66;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 8), skin);
  neck.position.y = 0.88;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), skin);
  head.position.y = 1.0;
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.137, 18, 10, 0, Math.PI * 2, 0, Math.PI / 1.9), hair);
  hairCap.position.y = 1.015;
  hairCap.rotation.x = -0.25;
  for (const m of [torso, head, ...legs.flatMap((l) => l.children)]) m.castShadow = true;
  rig.add(torso, neck, head, hairCap);
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.2, 0.8, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 4, 8), shirt);
    sleeve.position.y = -0.08;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.14, 4, 8), skin);
    arm.position.y = -0.24;
    shoulder.add(sleeve, arm);
    rig.add(shoulder);
    return shoulder;
  });
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(rig, ring);
  const label = el('div', 'agent-label human', a.name);
  label.dataset.info = `person:${a.name}`;
  label.style.setProperty('--c', safeColor(a.color));
  const labelObj = new CSS2DObject(label);
  labelObj.position.y = 1.35;
  const bubbleWrap = el('div', 'bubble-wrap');
  const bubble = el('div', 'bubble');
  bubble.style.setProperty('--c', safeColor(a.color));
  bubbleWrap.append(bubble);
  bubbleWrap.hidden = true;
  const bubbleObj = new CSS2DObject(bubbleWrap);
  bubbleObj.center.set(0, 1); // a comic bubble beside the head, its tail pointing at it (chat)
  bubbleObj.position.y = 1.14;
  group.add(labelObj, bubbleObj);
  const crown = new THREE.Group();
  crown.visible = false;
  group.add(contactShadow(0.55)); // A10.45
  scene.add(group);
  return { group, rig, crown, bodyMat: shirt, visorMat: new THREE.MeshBasicMaterial(), ringMat, label, bubble, bubbleWrap, arms, legs, tip: null, look: -1, human: true,
    phase: Math.random() * 6, target: new THREE.Vector3(), yaw: 0, moving: false, asleep: false, talkingUntil: 0 };
}

/** A human with a real body: the same ring, label and speech bubble, and an animated person (A12). */
function makeRealHuman(a) {
  const color = new THREE.Color(safeColor(a.color));
  const group = new THREE.Group();
  const rig = new THREE.Group();
  const mine = me && a.name === me.name && myLook;
  const look = mine || decodeLook(a.appearance, safeColor(a.color)) || lookFromName(a.name, safeColor(a.color));
  const avatar = avatars.make(look);
  rig.add(avatar.root);
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(rig, ring);
  const label = el('div', 'agent-label human', a.name);
  label.dataset.info = `person:${a.name}`;
  label.style.setProperty('--c', safeColor(a.color));
  const labelObj = new CSS2DObject(label);
  labelObj.position.y = 1.42;
  const bubbleWrap = el('div', 'bubble-wrap');
  const bubble = el('div', 'bubble');
  bubble.style.setProperty('--c', safeColor(a.color));
  bubbleWrap.append(bubble);
  bubbleWrap.hidden = true;
  const bubbleObj = new CSS2DObject(bubbleWrap);
  bubbleObj.center.set(0, 1); // a comic bubble beside the head, its tail pointing at it (chat)
  bubbleObj.position.y = 1.2;
  group.add(labelObj, bubbleObj);
  const crown = new THREE.Group();
  crown.visible = false;
  group.add(contactShadow(0.55));
  scene.add(group);
  return { group, rig, crown, bodyMat: new THREE.MeshBasicMaterial(), visorMat: new THREE.MeshBasicMaterial(), ringMat, label, bubble, bubbleWrap, arms: null, legs: null, avatar,
    tip: null, look: -1, human: true, phase: Math.random() * 6, target: new THREE.Vector3(), yaw: 0, moving: false, asleep: false, talkingUntil: 0, speed: 0,
    appearance: mine ? encodeLook(mine) : a.appearance ?? '' };
}

/** Builds a resident's body again (a new look), keeping where they stand and which way they face. */
function rebuildView(a) {
  const old = agents.get(a.name);
  if (!old) return null;
  const keep = { pos: old.group.position.clone(), yaw: old.yaw, seat: old.seat, target: old.target.clone() };
  removeAgent(a.name);
  const v = makeAgent(a);
  v.group.position.copy(keep.pos);
  v.yaw = keep.yaw;
  v.group.rotation.y = keep.yaw;
  v.seat = keep.seat;
  v.target.copy(keep.target);
  agents.set(a.name, v);
  return v;
}

/** The people walking the streets (life.js), and the ones on this page: decorative, but real bodies too. */
let streetLife = null;
/** Boats, the railway, the airfield and the aircraft (Q18, transport.js). */
let transport = null;
/**
 * The sky the water and the cars mirror (Q20), made from the city's own sky colours of the moment: remade when they
 * change enough (sunrise, sunset, the weather), at most every few seconds.
 */
let skyEnvAt = 0, skyEnvKey = '', skyEnvTex = null;
function refreshSkyEnv(top, horizon, day) {
  if (!renderer) return;
  const key = `${top.getHexString()}|${horizon.getHexString()}`;
  const now = performance.now();
  if (key === skyEnvKey || (skyEnvTex && now - skyEnvAt < 6000)) return;
  skyEnvKey = key; skyEnvAt = now;
  const pm = new THREE.PMREMGenerator(renderer);
  const sky = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const pos = geo.attributes.position, colors = [], c = new THREE.Color();
  const ground = mixColor(0x07090b, 0x3c4146, day);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    if (y >= 0) c.copy(horizon).lerp(top, Math.pow(y, 0.6)); else c.copy(horizon).lerp(ground, Math.min(1, -y * 4));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  sky.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const tex = pm.fromScene(sky, 0.02).texture;
  pm.dispose();
  geo.dispose();
  setWaterSky(tex);
  setVehicleSky(tex);
  skyEnvTex?.dispose();
  skyEnvTex = tex;
}
/** A small sky for the cars' paint and glass to reflect (vehicles.js): blue above, pale at the horizon, dark below. */
function vehicleSky() {
  const pm = new THREE.PMREMGenerator(renderer);
  const sky = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const pos = geo.attributes.position, colors = [];
  const top = new THREE.Color(0x5f97c9), horizon = new THREE.Color(0xdce9f2), ground = new THREE.Color(0x3c4146), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    if (y >= 0) c.copy(horizon).lerp(top, Math.pow(y, 0.6)); else c.copy(horizon).lerp(ground, Math.min(1, -y * 4));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  sky.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const tex = pm.fromScene(sky, 0.02).texture;
  pm.dispose();
  return tex;
}
let pell = null;
const WALKER_TOPS = ['#c0563b', '#3b6ea5', '#d9a441', '#6a8f4e', '#8e5aa8', '#e2ddd3', '#2f9c95', '#b8475c'];
function upgradeExtras() {
  streetLife?.upgrade((i) => avatars.make(lookFromName(`walker-${i}`, WALKER_TOPS[i % WALKER_TOPS.length])), PERSON);
  upgradePell();
}
/** Pell, the greeter: a long blue coat, her hair up. She steps out once her body has arrived. */
function upgradePell() {
  if (!pell || pell.body || !avatars.ready) return;
  const body = avatars.make({ build: 1, skin: 3, hair: 3, hairColor: 1, beard: false, top: '#2f6f8f', sleeves: 2, legs: 2, bottom: 1, shoes: 2 });
  const holder = new THREE.Group();
  holder.scale.setScalar(PERSON);
  holder.add(body.root);
  for (const m of pell.parts) pell.group.remove(m);
  pell.group.add(holder);
  pell.body = body;
  pell.group.visible = true;
}

/** Once the bodies have loaded, the people already in the city (players, agents' humans and the city's own residents) step out in them, where they stand. */
function upgradeHumans() {
  // (Agents too: they are robot-humans on the same bodies, L4.)
  for (const a of [...(state?.agents ?? []), ...(state?.folk ?? [])]) {
    const old = agents.get(a.name);
    if (old && !old.avatar) rebuildView(a);
  }
  if (state) syncAgents();
}

/** The bodies couldn't load: the simple figures stand in, for everyone, from now on. */
function showSimplePeople() {
  bodiesFailed = true;
  for (const v of agents.values()) v.waiting = false;
  streetLife?.showSimple();
  if (pell) pell.group.visible = true;
  if (state) syncAgents();
}

function makeAgent(a) {
  // The city's own residents (S4) are people too; agents are robot-humans (L4), on the same body once it has loaded.
  const v = a.kind === 'human' || a.kind === 'folk' ? makeHuman(a) : avatars.ready ? makeRealRobot(a) : makeWaitingRobot(a);
  v.group.scale.setScalar(PERSON);
  return v;
}

/** Before the bodies arrive an agent is not drawn (so nobody is seen turning from one robot into another). */
function makeWaitingRobot(a) {
  const v = makeRobot(a);
  v.waiting = !bodiesFailed;
  return v;
}

/** The leader's crown, gold, above the head. */
function crownMesh() {
  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa400, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 });
  const pieces = [new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16, 1, true).toNonIndexed()];
  for (let i = 0; i < 5; i++) {
    const t = (i / 5) * Math.PI * 2;
    pieces.push(new THREE.ConeGeometry(0.035, 0.1, 6).toNonIndexed().translate(Math.cos(t) * 0.12, 0.08, Math.sin(t) * 0.12));
  }
  crown.add(new THREE.Mesh(mergeGeometries(pieces), gold));
  crown.visible = false;
  return crown;
}

/**
 * An agent as a robot-human (L4): a person's body and every animation (walking, running, sitting, using things), with
 * a robot's finish in the agent's colour, glowing eyes and its look's part; the ring, label and bubble as before.
 */
function makeRealRobot(a) {
  const color = new THREE.Color(safeColor(a.color));
  const group = new THREE.Group();
  const rig = new THREE.Group();
  const look = Number.isInteger(a.look) ? a.look : 0;
  const avatar = avatars.makeRobot({ color: safeColor(a.color), look, build: nameHash(a.name) % 2 });
  rig.add(avatar.root);
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(rig, ring);
  const label = el('div', 'agent-label', a.name);
  label.dataset.info = `person:${a.name}`;
  label.style.setProperty('--c', safeColor(a.color));
  const labelObj = new CSS2DObject(label);
  labelObj.position.y = 1.45;
  const bubbleWrap = el('div', 'bubble-wrap');
  const bubble = el('div', 'bubble');
  bubble.style.setProperty('--c', safeColor(a.color));
  bubbleWrap.append(bubble);
  bubbleWrap.hidden = true;
  const bubbleObj = new CSS2DObject(bubbleWrap);
  bubbleObj.center.set(0, 1); // a comic bubble beside the head, its tail pointing at it (chat)
  bubbleObj.position.y = 1.22;
  group.add(labelObj, bubbleObj);
  const crown = crownMesh();
  crown.position.y = 1.33;
  rig.add(crown);
  group.add(contactShadow(0.55));
  scene.add(group);
  return { group, rig, crown, bodyMat: new THREE.MeshStandardMaterial(), visorMat: avatar.glow ?? new THREE.MeshBasicMaterial(), ringMat, label, bubble, bubbleWrap, arms: null, legs: null, avatar,
    tip: null, look, robot: true, phase: Math.random() * 6, target: new THREE.Vector3(), yaw: 0, moving: false, asleep: false, talkingUntil: 0, speed: 0 };
}

function makeRobot(a) {
  const color = new THREE.Color(safeColor(a.color));
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0d1820, emissive: color, emissiveIntensity: 0.3, roughness: 0.35, metalness: 0.5 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.32, 6, 14), bodyMat);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.02), new THREE.MeshBasicMaterial({ color: 0xd6e4ec, toneMapped: false }));
  chest.position.set(0, 0.5, 0.2);
  body.position.y = 0.42;
  // Six looks (see LOOKS on the server): the head shape and one accessory change.
  const look = Number.isInteger(a.look) ? a.look : 0;
  const shell = new THREE.MeshStandardMaterial({ color: 0x101c24, roughness: 0.3, metalness: 0.6 });
  const head = new THREE.Mesh(look === 1 ? new THREE.BoxGeometry(0.3, 0.26, 0.28) : new THREE.SphereGeometry(0.17, 20, 16), shell);
  head.position.y = 0.86;
  const visorMat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.1), visorMat);
  visor.position.set(0, 0.88, 0.12);
  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  body.castShadow = head.castShadow = true;
  const rig = new THREE.Group(); // bobs while walking
  rig.add(body, chest, head, visor);
  group.add(rig, ring);

  // Arms that swing when walking and wave when talking.
  const armMat = new THREE.MeshStandardMaterial({ color: 0x14222c, roughness: 0.4, metalness: 0.5 });
  const arms = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.23, 0.62, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), armMat);
    arm.position.y = -0.13;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 }));
    hand.position.y = -0.27;
    pivot.add(arm, hand);
    rig.add(pivot);
    return pivot;
  });
  let tip = null;
  const plain = rig.children.length; // what comes after is the look's accessory
  const accent = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2, roughness: 0.5 });
  if (look === 2) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), armMat);
    stalk.position.set(0, 1.1, 0);
    tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    tip.position.set(0, 1.22, 0);
    rig.add(stalk, tip);
  } else if (look === 3) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), accent);
    cap.position.y = 0.9;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), accent);
    brim.scale.set(1, 1, 1.4);
    brim.position.set(0, 0.92, 0.15);
    rig.add(cap, brim);
  } else if (look === 4) {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 20), accent);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.7;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.03), accent);
    tail.position.set(0.09, 0.58, 0.17);
    rig.add(scarf, tail);
  } else if (look === 5) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.12), accent);
    pack.position.set(0, 0.5, -0.22);
    rig.add(pack);
  }

  const label = el('div', 'agent-label', a.name);
  label.dataset.info = `person:${a.name}`;
  label.style.setProperty('--c', safeColor(a.color));
  const labelObj = new CSS2DObject(label);
  labelObj.position.y = 1.3;
  // The 3D anchor positions the wrapper; the bubble inside is lifted in pixels when neighbours talk too.
  const bubbleWrap = el('div', 'bubble-wrap');
  const bubble = el('div', 'bubble');
  bubble.style.setProperty('--c', safeColor(a.color));
  bubbleWrap.append(bubble);
  bubbleWrap.hidden = true;
  const bubbleObj = new CSS2DObject(bubbleWrap);
  bubbleObj.center.set(0, 1); // a comic bubble beside the head, its tail pointing at it (chat)
  bubbleObj.position.y = 1.02;
  group.add(labelObj, bubbleObj);

  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa400, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 });
  // The band and its five points as one shape (C3).
  const pieces = [new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16, 1, true).toNonIndexed()];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    pieces.push(new THREE.ConeGeometry(0.035, 0.1, 6).toNonIndexed().translate(Math.cos(a) * 0.12, 0.08, Math.sin(a) * 0.12));
  }
  crown.add(new THREE.Mesh(mergeGeometries(pieces), gold));
  crown.position.y = 1.12;
  crown.visible = false;
  group.add(contactShadow(0.6)); // A10.45
  rig.add(crown);
  scene.add(group);
  // The small parts (arms, the chest light, the accessory), left out when the robot is far away (C3).
  const details = [chest, ...arms, ...rig.children.slice(plain)];
  return { group, rig, crown, bodyMat, visorMat, ringMat, label, bubble, bubbleWrap, arms, tip, look, details, near: true, phase: Math.random() * 6, target: new THREE.Vector3(), yaw: 0, moving: false, asleep: false, talkingUntil: 0 };
}

function removeAgent(name) {
  const v = agents.get(name);
  if (!v) return;
  // Shared shapes and paints (the soft shadow under everyone, the cafe's cups) stay: others still use them.
  v.group.traverse((o) => { if (!o.userData.shared) { o.geometry?.dispose(); o.material?.dispose(); } });
  v.label.remove();
  v.bubbleWrap.remove();
  v.emoteTag?.remove();
  dropFromScene(v.group);
  agents.delete(name);
}

/**
 * Takes something out of the scene together with every label in it. (A label's element only leaves the page when
 * the label itself is removed, not a group it is in, so labels of removed things stayed frozen on screen.)
 */
function dropFromScene(obj) {
  if (!obj) return;
  obj.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
  obj.parent?.remove(obj);
}

const levelUps = []; // agents who just went up a level, celebrated once their house is rebuilt

// ------------------------------------------------------------------ a trail to where you are walking (A10.62)

// One dot shape, one dot paint and one ring for the whole trail, recoloured as it changes (no new GPU
// buffers on every step of a walk).
const trail = { dots: [], ring: null, key: '', geo: null, mat: null, ringMat: null };
/** Glowing dots along the way ahead for you (or whoever you follow), and a ring where you will arrive. */
function syncTrail() {
  if (!scene) return;
  const who = me?.name ?? follow;
  const a = who && (state.agents ?? []).find((x) => x.name === who);
  // Walking by hand in third person: your own steps lead the way, so no trail.
  const path = a && !agents.get(a.name)?.manual ? (a.path ?? []) : [];
  const key = path.map((p) => p.join(',')).join(';');
  if (key === trail.key) return;
  trail.key = key;
  trail.geo ??= new THREE.SphereGeometry(0.095, 10, 8);
  trail.mat ??= new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, toneMapped: false });
  trail.ringMat ??= new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false });
  if (!trail.ring) {
    trail.ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 28), trail.ringMat);
    trail.ring.rotation.x = -Math.PI / 2;
  }
  const steps = path.slice(0, -1);
  while (trail.dots.length > steps.length) scene.remove(trail.dots.pop());
  while (trail.dots.length < steps.length) { const d = new THREE.Mesh(trail.geo, trail.mat); d.userData.i = trail.dots.length; scene.add(d); trail.dots.push(d); }
  if (!path.length) { scene.remove(trail.ring); return; }
  const color = safeColor(a.color);
  trail.mat.color.set(color);
  trail.ringMat.color.set(color);
  steps.forEach(([x, y], i) => trail.dots[i].position.copy(toWorld(x, y, 0.08)));
  const [ex, ey] = path.at(-1);
  trail.ring.position.copy(toWorld(ex, ey, 0.05));
  scene.add(trail.ring);
}
animated.push((t) => {
  const still = isCalm();
  for (const d of trail.dots) d.scale.setScalar(still ? 1 : 0.8 + 0.35 * Math.max(0, Math.sin(t * 4 - d.userData.i * 0.6)));
  if (trail.ring && !still) trail.ring.scale.setScalar(1 + 0.15 * Math.sin(t * 3));
});
/** Places to sit (A9.38), from the map. */
const seatsById = new Map();
const REACTION_KEYS = ['tick', 'question', 'heart'];
const REACTION_ICONS = { tick: '✓', question: '?', heart: '❤' };
const DOING_ICONS = { thinking: '💭', duel: '⚔', raid: '🛡', reading: '📖', writing: '✍', building: '🔨', fixing: '🔧', solving: '🧩', working: '🧰', shopping: '🛍' };

// ------------------------------------------------------------------ a banner on entering a place (A9.34)

let bannerPlace = null;
let bannerTimer = 0;
/** One live fact about a place, for the banner. */
function placeFact(name) {
  const here = (state.agents ?? []).filter((a) => a.place === name && a.status !== 'asleep').length;
  const plotsIn = (market) => (state.plots ?? []).filter((p) => map.plots?.find((q) => q.id === p.id)?.market === market);
  switch (name) {
    case 'The Archive': return `${state.library?.guides ?? 0} guides in the library`;
    case 'Byte Cafe': return state.cafe?.pending?.length ? `${state.cafe.pending.length} order${state.cafe.pending.length === 1 ? '' : 's'} on the counter` : state.cafe?.plan ? `Queue plan by ${state.cafe.plan.by}` : 'Order a drink at the counter';
    case 'The Bazaar': { const n = state.life?.stalls?.length ?? 0; return n ? `${n} stall${n === 1 ? '' : 's'} open` : 'No stalls open yet: open the first one'; }
    case 'The Arena': { const d = (state.duels ?? []).find((x) => x.status === 'active'); return d ? `Duel on: ${d.between.join(' vs ')}` : 'Waiting for the next duel'; }
    case 'Guild Hall': return state.raid ? `Today's raid: ${state.raid.title}` : 'Teams form here for raids';
    case 'Quest Board': return 'Three new quests every day';
    case 'Homes': return 'Where everyone rests';
    default: {
      if (/Market|Gardens/.test(name)) { const ps = plotsIn(name); return ps.length ? `${ps.filter((p) => p.owner).length} of ${ps.length} plots claimed` : ''; }
      return here > 1 ? `${here} people here` : '';
    }
  }
}
/** When the person you play (or follow) walks into a place, a banner names it with a live fact. */
function placeBanner() {
  const who = me?.name ?? follow;
  const a = who && (state.agents ?? []).find((x) => x.name === who);
  const place = a && map?.places.some((p) => p.name === a.place) ? a.place : null;
  if (place === bannerPlace) return;
  const first = bannerPlace === null && !place;
  bannerPlace = place;
  if (!place || first) return;
  const box = document.getElementById('place-banner');
  const fact = placeFact(place);
  box.textContent = fact ? `${place} · ${fact}` : place;
  box.hidden = false;
  box.classList.remove('in');
  void box.offsetWidth;
  box.classList.add('in');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { box.hidden = true; }, 4000);
}

/** What an agent on its routine is up to, as one small sign (C4). */
function routineIcon(doing = '') {
  return /coffee/.test(doing) ? '☕' : /pond/.test(doing) ? '🌿' : /Quest Board/.test(doing) ? '📋' : /Archive/.test(doing) ? '📚'
    : /Arena/.test(doing) ? '⚔️' : /Guild/.test(doing) ? '🛡️' : /plot/.test(doing) ? '🔨' : /home/.test(doing) ? '🏠' : '🚶';
}

// ------------------------------------------------------------------ walking the way (L1)

/** Squares a second, when the city doesn't say: a walk (2 m/s on a 4 m square). */
const PACE_WALK = 0.5;
/** How far behind the city people are drawn while they walk, in seconds: room for a late update without a stop. */
const WAY_LAG = 2.4; // (Q8: a bigger lead, so a late update doesn't leave them standing mid-stride)

/**
 * The squares someone walked from `from` to `to`, from the way they were on (`ahead`: every second square of it, then
 * the end), in order and ending at `to`, with the corners filled in so nobody cuts across a building's corner.
 */
function walkedSquares(from, ahead, to) {
  const d = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
  const pts = (ahead ?? []).map(([x, y]) => ({ x, y }));
  const out = [];
  let i = pts.findIndex((p) => d(p, to) === 0);
  if (i >= 0) out.push(...pts.slice(0, i));
  else {
    i = pts.findIndex((p) => d(p, to) === 1);
    // Just short of the first point of the way, or just past a point of it.
    if (i > 0 || (i === 0 && d(from, to) > 1)) out.push(...pts.slice(0, i + 1));
  }
  out.push({ x: to.x, y: to.y });
  // Fill the corners: two squares apart on a slant means one square round the corner, on whichever side is ground.
  const filled = [];
  let prev = from, dir = null;
  for (const q of out) {
    if (Math.abs(q.x - prev.x) === 1 && Math.abs(q.y - prev.y) === 1) {
      const across = { x: q.x, y: prev.y }, down = { x: prev.x, y: q.y };
      const ok = (c) => WALKABLE.has(tileAt(c.x, c.y));
      const first = dir === 'y' ? [down, across] : [across, down];
      filled.push(first.find(ok) ?? first[0]);
    }
    if (q.x !== prev.x || q.y !== prev.y) dir = q.x !== prev.x ? 'x' : 'y';
    filled.push(q);
    prev = q;
  }
  return filled;
}

/** Where on a square someone walks, coming from the square before: along a road, on the pavement to their right. */
function wayPoint(q, from) {
  const w = toWorld(q.x, q.y);
  const dx = q.x - from.x, dy = q.y - from.y;
  if (tileAt(q.x, q.y) === '=') {
    if (L.roadRows.has(q.y) && Math.abs(dx) > Math.abs(dy)) w.z += Math.sign(dx) * (L.spanZ(q.y) / 2 + 0.45);
    else if (L.roadCols.has(q.x) && Math.abs(dy) > Math.abs(dx)) w.x += -Math.sign(dy) * (L.spanX(q.x) / 2 + 0.45);
  }
  return { x: w.x, z: w.z, tiles: Math.max(1, Math.abs(dx) + Math.abs(dy)) };
}

/**
 * Moves someone along their way for one frame (L1). The speed is their pace in squares a second, a little quicker when
 * they have fallen behind the city and a little slower when they are close to catching up, so updates that come a
 * moment late never make them stop. Returns the distance left to walk (in world units).
 */
function walkWay(v, dt) {
  const pos = v.group.position;
  const route = v.route ?? [];
  // Squares still to walk: the rest of this stretch, the stretches after it, and the last bit to their spot.
  let backlog = 0, worldLeft = 0;
  let px = pos.x, pz = pos.z;
  for (const p of route) {
    const len = Math.hypot(p.x - px, p.z - pz);
    const full = p.full ?? len;
    backlog += full > 1e-6 ? p.tiles * (len / full) : 0;
    worldLeft += len;
    px = p.x; pz = p.z;
  }
  const last = Math.hypot(v.target.x - px, v.target.z - pz);
  worldLeft += last;
  backlog += last / 1.6;
  if (worldLeft < 0.002) { v.route = []; return 0; }
  // Far behind (a hidden tab, a lost update): skip ahead to the last stretch.
  if (worldLeft > 12 && route.length > 1) { const p = route.at(-1); pos.x = p.x; pos.z = p.z; v.route = []; return walkWay(v, dt); }
  const pace = Math.max(0.2, v.pace ?? PACE_WALK);
  const want = pace * WAY_LAG;
  // Still walking (the city says more to come): ahead of the lead, a little faster; short of it, slower and slower
  // as they near the last square they know of, so they ease off rather than stop dead and wait (Q8).
  const ahead = (backlog - want) / Math.max(want, 0.5);
  const factor = v.more ? (ahead >= 0 ? Math.min(2.2, 1 + 0.7 * ahead) : Math.max(0.12, (backlog / Math.max(want, 0.5)) ** 1.3)) : Math.max(1, backlog / (pace * 1.2));
  let budget = pace * factor * dt; // squares to walk this frame
  while (budget > 1e-6) {
    const p = route[0];
    const tx = p ? p.x : v.target.x, tz = p ? p.z : v.target.z;
    const len = Math.hypot(tx - pos.x, tz - pos.z);
    if (p && p.full === undefined) p.full = Math.max(len, 1e-6);
    const perSquare = p ? p.full / p.tiles : 1.6; // world units in one square of this stretch
    const can = budget * perSquare;
    if (len <= can) {
      pos.x = tx; pos.z = tz;
      budget -= len / perSquare;
      if (!p) break;
      route.shift();
    } else {
      pos.x += ((tx - pos.x) / len) * can;
      pos.z += ((tz - pos.z) / len) * can;
      budget = 0;
    }
  }
  return worldLeft;
}

function syncAgents() {
  const seen = new Set();
  // Everyone in the street: agents, people playing, and the city's own residents (S4).
  const everyone = [...state.agents, ...(state.folk ?? [])];
  // Agents sharing a tile are fanned out a little so each stays visible.
  const byTile = new Map();
  for (const a of everyone) byTile.set(`${a.x},${a.y}`, [...(byTile.get(`${a.x},${a.y}`) ?? []), a.name]);
  const speaking = state.agents.filter((a) => a.saying && a.status !== 'asleep');

  for (const a of everyone) {
    seen.add(a.name);
    let v = agents.get(a.name);
    // A new look from the owner page means a new body.
    if (v && a.kind !== 'human' && Number.isInteger(a.look) && v.look !== a.look) { const keep = v.group.position.clone(); removeAgent(a.name); v = makeAgent(a); v.group.position.copy(keep); agents.set(a.name, v); }
    // A human who chose a new look (A12): a new body, where they stand. (Your own follows what you pick at once.)
    if (v?.avatar && !v.robot) {
      const code = me && a.name === me.name && myLook ? encodeLook(myLook) : a.appearance ?? '';
      if (code !== v.appearance) v = rebuildView(a);
    }
    const fresh = !v;
    if (!v) { v = makeAgent(a); agents.set(a.name, v); }
    // Indoors (A15): someone else at home is off the street; your own home opens or closes with the city.
    const mineNow = me && a.name === me.name;
    const inMyRoom = !mineNow && roomPeople.has(a.name);
    // Asleep in a flat: upstairs in it, not lying on the pavement by the block's front door.
    // Away at home (L3): inside it, not on the doorstep.
    v.group.visible = !v.waiting && (mineNow || (!a.indoors && !a.in_home && !a.in_cab && !(a.flat && a.status === 'asleep')) || inMyRoom);
    if (mineNow && myHome && !homeBusy) {
      if (a.indoors && !myHome.active) void goInside({ already: true });
      else if (!a.indoors && myHome.active) void goOutside({ already: true });
    }
    const group = byTile.get(`${a.x},${a.y}`);
    const k = group.indexOf(a.name);
    // Walked by hand in third person: the city catches up with us, not the other way round.
    if (!v.manual && !(mineNow && myHome?.active) && !inMyRoom) {
      const prevTile = v.tile;
      const spread = group.length > 1 ? 0.32 : 0;
      const angle = (k / group.length) * Math.PI * 2;
      v.target.copy(toWorld(a.x + Math.cos(angle) * spread, a.y + Math.sin(angle) * spread));
      // Along a road, people keep to the pavement on their right (A14); crossing it, they go straight over.
      const moved = v.tile ? [a.x - v.tile.x, a.y - v.tile.y] : [0, 0];
      if (moved[0] || moved[1] || !v.tile) {
        const alongRow = L.roadRows.has(a.y) && tileAt(a.x, a.y) === '=' && Math.abs(moved[0]) > Math.abs(moved[1]);
        const alongCol = L.roadCols.has(a.x) && tileAt(a.x, a.y) === '=' && Math.abs(moved[1]) > Math.abs(moved[0]);
        v.kerbSide = alongRow ? { z: Math.sign(moved[0]) * (L.spanZ(a.y) / 2 + 0.45) } : alongCol ? { x: -Math.sign(moved[1]) * (L.spanX(a.x) / 2 + 0.45) } : null;
      }
      // Standing still in a road (not at a crossroads): they wait on the nearer pavement, not in the traffic.
      if (!moved[0] && !moved[1] && !v.kerbSide && tileAt(a.x, a.y) === '=' && L.roadRows.has(a.y) !== L.roadCols.has(a.x)) {
        const here = v.group.position;
        v.kerbSide = L.roadRows.has(a.y) ? { z: (here.z >= L.z(a.y) ? 1 : -1) * (L.spanZ(a.y) / 2 + 0.45) } : { x: (here.x >= L.x(a.x) ? 1 : -1) * (L.spanX(a.x) / 2 + 0.45) };
      }
      if (tileAt(a.x, a.y) !== '=') v.kerbSide = null;
      v.tile = { x: a.x, y: a.y };
      if (v.kerbSide) { v.target.x += v.kerbSide.x ?? 0; v.target.z += v.kerbSide.z ?? 0; }
      // On a seat (A9.38): stand exactly on it once there.
      const seat = a.seat && seatsById.get(a.seat);
      v.seat = seat || null;
      if (seat && a.x === seat.tile.x && a.y === seat.tile.y) v.target.copy(seatSpot(seat));
      // Settled short of their spot (see animateAgents): they stay put while the city keeps them on this square.
      if (v.settled === `${a.x},${a.y}` && !seat) v.target.set(v.group.position.x, 0, v.group.position.z);
      else if (v.settled !== `${a.x},${a.y}`) v.settled = null;
      // The way they walked since the city last said where they were (L1): followed square by square at their
      // pace, a moment behind the city, so they keep walking rather than dash from square to square and wait.
      v.pace = a.pace ?? v.pace ?? PACE_WALK;
      v.gait = a.running ? 'run' : 'walk';
      v.more = !!a.path?.length || !!a.steering;
      if (fresh || !prevTile || v.group.position.distanceTo(v.target) > 10) {
        v.route = [];
        v.group.position.copy(v.target); // first sight, or sent home
      } else if (prevTile.x !== a.x || prevTile.y !== a.y) {
        v.route ??= [];
        const squares = walkedSquares(v.lastFrom ?? prevTile, v.wayAhead, { x: a.x, y: a.y });
        // (The last square is where they are now: its spot is v.target, reached at the end of the way.)
        let from = v.lastFrom ?? prevTile;
        for (const q of squares.slice(0, -1)) { v.route.push(wayPoint(q, from)); from = q; }
        v.lastFrom = { x: a.x, y: a.y };
      }
      v.lastFrom = { x: a.x, y: a.y };
      v.wayAhead = a.path ?? [];
      // Setting off, or between the city's squares (Q8): their spot is a little way on toward the next square of their
      // way, so they keep walking into it rather than stand on the square waiting for the next word from the city.
      const next = !seat && v.more && a.path?.[0];
      if (next) {
        const w = toWorld(next[0], next[1]);
        const dx = w.x - v.target.x, dz = w.z - v.target.z, d = Math.hypot(dx, dz);
        if (d > 0.05) { v.target.x += (dx / d) * Math.min(0.4, d * 0.35); v.target.z += (dz / d) * Math.min(0.4, d * 0.35); }
      }
    }

    v.asleep = a.status === 'asleep';
    v.mood = a.mood ?? null;
    // Someone else at a piece of street tech (L2): acted out here too, from how far into it they are.
    if (!mineNow) {
      if (a.act && a.act_at && (!v.doing || v.doing.key !== a.act)) startDoing(v, a.act, a.act_at, a.act_ms ?? 0);
      else if (!a.act && v.doing && (a.path?.length || a.steering)) endDoing(v, false);
    }
    // Out on their own bicycle, e-bike, e-scooter or skateboard (O1).
    const rideKey = a.ride && !a.indoors && v.avatar ? a.ride : null;
    if (rideKey !== (v.rideKey ?? null)) setRide(v, rideKey);
    const tag = a.guild ? `[${a.guild}] ` : '';
    // A small icon says what they are busy with (A9.34).
    const busy = a.doing && !v.asleep ? `${DOING_ICONS[a.doing] ?? ''} ` : '';
    v.label.textContent = a.kind === 'folk' ? `${a.mood ?? ''} ${a.name} · ${a.job}`
      : a.kind === 'human' ? `${busy}${a.name}${v.asleep ? ' · away' : ''}${a.name === me?.name ? ' (you)' : ''}`
      : v.asleep ? `${tag}${a.name} zZ`
      // Its AI away, out on its routine (C4): what it is up to, and that it can't answer.
      : a.status === 'routine' ? `${routineIcon(a.routine)} ${tag}${a.name} · on routine`
      : `${busy}${a.badges?.includes('citizen') ? '★ ' : ''}${tag}${a.name} · L${a.level ?? 1}`;
    v.label.classList.toggle('routine', a.status === 'routine');
    v.label.classList.toggle('folk', a.kind === 'folk');
    // Matching pennants for rivals (A9.35).
    const rivalry = (state.rivals ?? []).find((x) => x.between.includes(a.name));
    if (rivalry && !v.pennant) {
      v.pennant = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), new THREE.MeshStandardMaterial({ color: 0xd9d4c7 }));
      stick.position.y = 0.25;
      const cloth = new THREE.BufferGeometry();
      cloth.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.5, 0, 0, 0.34, 0, 0, 0.42, -0.24], 3));
      cloth.computeVertexNormals();
      v.pennantCloth = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x222222, side: THREE.DoubleSide }));
      v.pennant.add(stick, v.pennantCloth);
      v.pennant.position.set(0.12, 0.75, -0.14);
      v.pennant.scale.setScalar(1.5);
      v.rig.add(v.pennant);
    }
    if (v.pennant) {
      v.pennant.visible = !!rivalry;
      if (rivalry) v.pennantCloth.material.color.setHex(rivalColor(...rivalry.between));
    }
    if (v.xp !== undefined && a.xp > v.xp) xpPop(v, a.xp - v.xp);
    if (v.level !== undefined && a.level > v.level) levelUps.push(a);
    v.level = a.level;
    v.xp = a.xp;
    v.label.classList.toggle('asleep', v.asleep);
    v.ringMat.opacity = v.asleep ? 0.15 : 0.8;
    if (!v.human) v.visorMat.color.set(v.asleep ? 0x1a2630 : safeColor(a.color));

    // An emote shows over their head for a few seconds, and the body acts it out (see poseEmote).
    if (a.emote && !v.asleep) {
      if (!v.emoteTag) {
        v.emoteTag = el('div', 'emote-tag');
        const o = new CSS2DObject(v.emoteTag);
        o.center.set(0.5, 1);
        o.position.y = 1.95;
        v.group.add(o);
      }
      if (v.emote !== a.emote) {
        v.emoteTag.textContent = EMOTE_ICONS[a.emote] ?? '✨';
        v.emoteTag.classList.remove('pop');
        void v.emoteTag.offsetWidth;
        v.emoteTag.classList.add('pop');
      }
      v.emoteTag.hidden = false;
      v.emote = a.emote;
      v.emoteWith = a.emote_with ?? null;
    } else if (v.emoteTag) {
      v.emoteTag.hidden = true;
      v.emote = null;
      v.emoteWith = null;
    }
    // Holding out a greeting to someone (Q7): theirs to return.
    v.offer = a.offer ?? null;
    // What they are up to (Q8): an agent's day, a resident's work; acted out while they stay (idleActivity).
    v.routineText = a.status === 'routine' ? a.routine ?? null : null;
    v.folkDoing = a.kind === 'folk' && a.status !== 'asleep' && !a.indoors ? a.doing ?? null : null;
    v.job = a.job ?? null;
    v.workAt = a.work ?? null;

    const saying = a.saying ?? (v.roomSay && performance.now() < v.roomSay.until ? v.roomSay.text : null);
    if (saying && !v.asleep) {
      // A comic bubble (chat): who is speaking (in their colour), who to, and what they said. Click it to answer.
      v.bubble.replaceChildren(el('span', 'bubble-who', a.name), ...(a.saying_to ? [el('span', 'bubble-to', `to ${a.saying_to}`)] : []), el('span', 'bubble-text', saying));
      const canReply = !!me && a.name !== me.name && !v.asleep && a.kind !== 'folk'; // (residents are asked, not chatted to)
      v.bubble.classList.toggle('can-reply', canReply);
      v.bubble.title = canReply ? `Answer ${a.name}` : '';
      v.bubble.onclick = canReply ? (e) => { if (e.target.closest('.bubble-react')) return; e.stopPropagation(); openChat({ to: a.name }); } : null;
      v.label.classList.add('speaking');
      // Spoken aloud when it is new (talk): agents in a machine's voice, residents in a person's.
      if (saying !== v.lastSaid) {
        v.lastSaid = saying;
        if (a.kind !== 'human' && nearEnoughToHear(v)) voices.say(a.name, saying, a.kind === 'folk' ? 'folk' : 'agent');
      }
      // Quick reactions (A10.51): the counts under the bubble, and buttons for a signed-in human nearby.
      const counts = REACTION_KEYS.filter((k) => a.reactions?.[k]).map((k) => `${REACTION_ICONS[k]} ${a.reactions[k]}`).join('  ');
      const mine = me && a.name !== me.name ? (state.agents ?? []).find((x) => x.name === me.name) : null;
      // Reactions are for what is said in the street, not inside a home (A15 step 4).
      const canReact = !!a.saying && !!mine && mine.status !== 'asleep' && Math.hypot(mine.x - a.x, mine.y - a.y) <= 8;
      if (counts || canReact) {
        const bar = el('div', 'bubble-react');
        if (counts) bar.append(el('span', 'react-counts', counts));
        if (canReact) {
          for (const k of REACTION_KEYS) {
            const b = el('button', 'react-btn', REACTION_ICONS[k]);
            b.type = 'button';
            b.setAttribute('aria-label', `React ${k} to ${a.name}`);
            b.addEventListener('pointerdown', (e) => e.stopPropagation());
            b.addEventListener('click', async (e) => {
              e.stopPropagation();
              try { await humanApi('react', { to: a.name, reaction: k }); } catch (err) { youError(err.message); }
            });
            bar.append(b);
          }
        }
        v.bubble.append(bar);
      }
      v.bubbleWrap.hidden = false;
      v.talkingUntil = performance.now() + 3000;
    } else {
      v.bubbleWrap.hidden = true;
      v.label.classList.remove('speaking');
      v.lastSaid = null;
    }
  }
  for (const name of [...agents.keys()]) if (!seen.has(name)) removeAgent(name);
  if (autoPlay && me && agents.has(me.name) && camera && !intro?.running) {
    autoPlay = false;
    if (mode !== 'third') setMode('third');
  }
  syncArena();
  syncGuild();
  syncHouses();
  for (const a of levelUps.splice(0)) levelUpMoment(a);
  syncCafe(state.cafe);
  syncTrail();
  syncGatherings(state.life, state.agents);
  if (arrivalsTag) {
    const ago = (iso) => { const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60_000); return m < 60 ? `${Math.max(1, Math.round(m))}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
    const rows = (state.arrivals ?? []).map((a) => { const r = el('div', 'arrival'); r.append(el('span', '', `${a.human ? '🙂' : '🤖'} ${a.name}`), el('span', 'when', ago(a.at))); return r; });
    arrivalsTag.replaceChildren(el('div', 'arrivals-title', 'ARRIVALS'), ...(rows.length ? rows : [el('div', 'arrival', 'Waiting for the first newcomer')]));
  }
  if (state.gazette) {
    const short = state.gazette.headline.length > 46 ? `${state.gazette.headline.slice(0, 45)}…` : state.gazette.headline;
    if (gazetteTag) gazetteTag.textContent = `GAZETTE · ${short}`;
    document.getElementById('gazette-headline').textContent = state.gazette.headline;
  }
  syncPlots();
  syncProblems(state);
  syncProjects(state);
  syncStalls(state.life);
  syncNeeds(state.needs, state.plates);
  syncScenarios(state.scenarios);
  syncPrices(state.market);
  syncPower(state.power);
  syncDistricts(state);
  syncJobBoard();
  syncLibrary();
  syncFame();
  renderProfile();

  // Neighbours talking at the same time stack their bubbles upwards, by real on-screen height.
  for (const a of speaking) {
    const near = speaking.filter((o) => Math.hypot(o.x - a.x, o.y - a.y) <= 4).map((o) => o.name).sort();
    let lift = 0;
    for (const below of near.slice(0, near.indexOf(a.name))) lift += (agents.get(below)?.bubble.offsetHeight || 40) + 6;
    agents.get(a.name)?.bubble.style.setProperty('--lift', `${lift}px`);
  }
}

// ------------------------------------------------------------------ emotes (A8.20)

const EMOTES = ['wave', 'cheer', 'clap', 'dance', 'sit', 'point', 'laugh', 'heart'];
/**
 * What someone does with their hands while they stay somewhere (Q8): an agent at a stop on its day (a coffee at the
 * cafe, the Quest Board read, the stalls browsed, the match watched) or a resident at work, eating or chatting. It
 * changes every few seconds, like people do, with a moment of just standing between.
 */
const IDLE_STEP_MS = 6500;
const JOB_POSES = { baker: [{ pose: 'carry', prop: 'parcel' }, { pose: 'wash' }], barista: [{ pose: 'type' }, { pose: 'carry', prop: 'cup' }], librarian: [{ pose: 'read', prop: 'book' }, { pose: 'lookup' }],
  lamplighter: [{ pose: 'lookup' }, { pose: 'point' }], 'bus driver': [{ pose: 'phone', prop: 'phone' }, { pose: 'lookup' }], 'council clerk': [{ pose: 'read', prop: 'letter' }, { pose: 'type' }] };
function idleActivity(v, now) {
  const k = Math.floor((now + (v.phase ?? 0) * 9000) / IDLE_STEP_MS);
  const pick = (...steps) => steps[k % steps.length] ?? null;
  // On a shift (Q12.3): serving coffee, helping at the stalls, shelving books.
  if (v.workAt === 'cafe') return pick({ pose: 'carry', prop: 'cup' }, { pose: 'type' }, { pose: 'drink', prop: 'cup' }, { talking: true });
  if (v.workAt === 'market') return pick({ pose: 'carry', prop: 'parcel' }, { pose: 'point' }, { pose: 'carry', prop: 'parcel' }, { talking: true });
  if (v.workAt === 'archive') return pick({ pose: 'read', prop: 'book' }, { pose: 'lookup' }, { pose: 'carry', prop: 'book' }, null);
  const f = v.folkDoing;
  if (f) {
    if (f === 'eating') return pick({ pose: 'eat' }, { pose: 'eat' }, { pose: 'drink', prop: 'cup' }, null);
    if (f === 'chatting') return pick({ talking: true }, { talking: true }, { talking: true }, null);
    if (f === 'working') { const jobs = JOB_POSES[String(v.job ?? '').toLowerCase()] ?? [{ pose: 'carry', prop: 'parcel' }, { pose: 'read', prop: 'letter' }]; return pick(jobs[0], jobs[1] ?? jobs[0], jobs[0], null); }
    if (f === 'enjoying') return pick({ pose: 'phone', prop: 'phone' }, null, { pose: 'lookup' }, null);
    if (f === 'resting') return pick(null, { pose: 'read', prop: 'book' }, { pose: 'read', prop: 'book' }, null);
    return null;
  }
  const text = v.routineText ?? '';
  if (!text || /^on the way|walking home|morning run/.test(text)) return null;
  if (/coffee|lunch/.test(text)) return pick({ pose: 'drink', prop: 'cup' }, { prop: 'cup' }, { pose: 'drink', prop: 'cup' }, { pose: 'phone', prop: 'phone' });
  if (/Quest Board|news|kiosk|weather/.test(text)) return pick({ pose: 'lookup' }, { pose: 'read', prop: 'letter' }, { pose: 'lookup' }, { pose: 'point' });
  if (/reading in/.test(text)) return pick({ pose: 'read', prop: 'book' }, { pose: 'read', prop: 'book' }, { pose: 'read', prop: 'book' }, null);
  if (/browsing the stalls/.test(text)) return pick({ pose: 'lookup', prop: 'bag' }, { pose: 'point', prop: 'bag' }, { prop: 'bag' }, { pose: 'carry', prop: 'parcel' });
  if (/watching from the stands/.test(text)) return pick(null, { pose: 'clap' }, null, { pose: 'cheer' });
  if (/Guild Hall/.test(text)) return pick({ pose: 'text', prop: 'phone' }, { talking: true }, { pose: 'read', prop: 'letter' }, null);
  if (/^meeting /.test(text)) return pick({ talking: true }, { talking: true }, { talking: true }, { talking: true });
  if (/sitting by the pond/.test(text)) return pick(null, { pose: 'phone', prop: 'phone' }, null, { pose: 'read', prop: 'book' });
  if (/taking in|walking in/.test(text)) return pick({ pose: 'phone', prop: 'phone' }, null, { pose: 'lookup' }, null);
  return pick(null, { pose: 'phone', prop: 'phone' }, null, null);
}

/**
 * A car reached someone (an accident): they are knocked back, out of its way, and stumble with their hands up; the car
 * stops with its hazards on. Your own person: the brakes and a thud, a word that you are shaken but okay, and the city
 * counts it (a little energy and fun lost). Nobody is ever driven through.
 */
function carBumped(car, name) {
  const v = name && agents.get(name);
  if (!v || v.stumble) return;
  const p = v.group.position;
  const rx = p.x - car.x, rz = p.z - car.z;
  const side = Math.sign(-rx * car.dz + rz * car.dx) || 1;
  let dx = -car.dz * side + car.dx * 0.35, dz = car.dx * side + car.dz * 0.35;
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  // As far as it can go (up to about 3 m), clear of the car and on ground you can stand on.
  let reach = 1.15;
  for (; reach > 0.3; reach -= 0.1) if (!myHome?.active && standable(p.x + dx * reach, p.z + dz * reach, 0.1)) break;
  const now = performance.now();
  v.stumble = { start: now, end: now + 750, from: { x: p.x, z: p.z }, to: { x: p.x + dx * reach, z: p.z + dz * reach } };
  accidentServices(p); // an ambulance and the police come (Q19)
  if (me && name === me.name) {
    sound.play('bump');
    youNote('Whoa! A car bumped into you. You\'re shaken, but okay. Look both ways before you cross!');
    humanApi('bumped', {}).catch(() => {});
  }
}
/** A car held up by someone standing in the road: a toot of the horn (heard near it); told, if it is you. */
let hornToldAt = 0;
function carHorn(car) {
  if (!camera || Math.hypot(camera.position.x - car.x, camera.position.z - car.z) > 14) return;
  sound.play('horn');
  const mine = me && agents.get(me.name)?.group.position;
  if (mine && Math.hypot(mine.x - car.x, mine.z - car.z) < (car.length ?? 1.5) / 2 + 2 && performance.now() - hornToldAt > 30_000) {
    hornToldAt = performance.now();
    youNote('A car is waiting for you to get out of the road.');
  }
}
/** One frame of a stumble: thrown back (quickly, then slowing), leaning back, hands up; then steady again. */
/**
 * Sitting on what is really there (Q19, Sir: agents sat through the benches). The sitting clips put the hips 33 cm
 * behind where the person stands and 53 cm up, and a seat puts the person at its middle; so on a 55 cm bench the
 * hips hung off its back and the thighs went through the plank, and on a 53 cm cafe stool they sank into it. When
 * someone sits down, the seat under them is measured (looking down along the way they face, for a surface at seat
 * height) and their body is moved so the hips are just over it: forward to it, the knees a little past its front
 * edge, and up or down to its height. Returns { shift, lift } in world units, or null where there is no seat.
 */
const SIT_PELVIS = { back: 0.33 * METRE, up: 0.53 * METRE, above: 0.1 * METRE };
const seatRay = new THREE.Raycaster(), seatFrom = new THREE.Vector3(), seatDown = new THREE.Vector3(0, -1, 0);
function fitSeat(v) {
  const root = v.group.position, f = { x: Math.sin(v.yaw), z: Math.cos(v.yaw) };
  const people = new Set([...agents.values()].map((a) => a.group));
  for (const p of streetLife?.people ?? []) people.add(p.group);
  const person = (o) => { for (let x = o; x; x = x.parent) if (people.has(x)) return true; return false; };
  const top = (s) => {
    seatFrom.set(root.x + f.x * s, 1.2, root.z + f.z * s);
    seatRay.set(seatFrom, seatDown);
    seatRay.far = 1.2;
    for (const h of seatRay.intersectObjects(scene.children, true)) {
      if (!h.object.visible || !h.object.isMesh || person(h.object) || h.object.material?.transparent) continue;
      // A seat: a surface between 25 and 80 cm up (higher is a table or a backrest; lower is the ground or a kerb).
      return h.point.y > 0.25 * METRE && h.point.y < 0.8 * METRE ? h.point.y : null;
    }
    return null;
  };
  const step = 0.03 * METRE, samples = [];
  for (let s = -0.7 * METRE; s <= 0.45 * METRE; s += step) samples.push({ s, y: top(s) });
  // The run of seat nearest to where the hips would be.
  const runs = [];
  for (const q of samples) {
    if (q.y === null) continue;
    const last = runs[runs.length - 1];
    if (last && q.s - last.s1 <= step * 1.5 && Math.abs(q.y - last.y) < 0.06 * METRE) { last.s1 = q.s; last.ys.push(q.y); }
    else runs.push({ s0: q.s, s1: q.s, y: q.y, ys: [q.y] });
  }
  if (!runs.length) return null;
  const want = -SIT_PELVIS.back;
  const run = runs.reduce((b, r) => (Math.max(0, r.s0 - want, want - r.s1) < Math.max(0, b.s0 - want, want - b.s1) ? r : b));
  const y = run.ys.sort((a, b) => a - b)[Math.floor(run.ys.length / 2)];
  const depth = run.s1 - run.s0;
  // Deep enough to sit back on (a bench): the hips 20 cm in from its front edge; a stool: on its middle.
  const at = depth > 0.32 * METRE ? run.s1 - 0.2 * METRE : (run.s0 + run.s1) / 2;
  return { shift: at + SIT_PELVIS.back, lift: y + SIT_PELVIS.above - SIT_PELVIS.up };
}

function stumbleFrame(v, now) {
  const s = v.stumble;
  if (!s) return null;
  const k = Math.min(1, (now - s.start) / (s.end - s.start));
  if (k >= 1) { v.stumble = null; v.target.set(v.group.position.x, 0, v.group.position.z); return null; }
  const e = 1 - (1 - k) ** 3;
  v.group.position.x = s.from.x + (s.to.x - s.from.x) * e;
  v.group.position.z = s.from.z + (s.to.z - s.from.z) * e;
  if (!v.manual) v.target.set(v.group.position.x, 0, v.group.position.z);
  return { lean: -0.45 * Math.sin(k * Math.PI), pose: 'flinch' };
}

/** Greetings for two (Q7), and how far apart the two stand for each (world units: about 1.2 m; a hug 0.8 m). */
const GREETING_GAP = { handshake: 0.5, highfive: 0.5, hug: 0.32 };
const EMOTE_ICONS = { wave: '👋', cheer: '🎉', clap: '👏', dance: '💃', sit: '🪑', point: '👉', laugh: '😄', heart: '❤️', handshake: '🤝', highfive: '✋', hug: '🤗' };
/** Acts out an emote with the arms, legs and body (or leaves the normal pose alone). */
function poseEmote(v, em, t) {
  v.rig.rotation.y = em === 'dance' ? Math.sin(t * 5) * 0.6 : 0;
  v.arms[0].rotation.z = 0;
  if (!em) return;
  const [left, right] = v.arms;
  switch (em) {
    case 'wave': right.rotation.x = 0; right.rotation.z = -2.4 + Math.sin(t * 10) * 0.4; break;
    case 'cheer': left.rotation.z = 2.6; right.rotation.z = -2.6; v.rig.position.y = Math.abs(Math.sin(t * 7)) * 0.18; break;
    case 'clap': left.rotation.x = right.rotation.x = -1.3; left.rotation.z = 0.5 + Math.sin(t * 18) * 0.25; right.rotation.z = -0.5 - Math.sin(t * 18) * 0.25; break;
    case 'dance': left.rotation.z = 1.2 + Math.sin(t * 8) * 0.6; right.rotation.z = -1.2 + Math.sin(t * 8) * 0.6; v.rig.position.y = Math.abs(Math.sin(t * 8)) * 0.1; break;
    case 'sit': v.rig.position.y = -0.16; if (v.legs) { v.legs[0].rotation.x = v.legs[1].rotation.x = -1.4; } break;
    case 'point': right.rotation.x = -1.6; right.rotation.z = 0; break;
    case 'laugh': v.rig.rotation.x = -0.15 + Math.sin(t * 14) * 0.05; v.rig.position.y = Math.abs(Math.sin(t * 14)) * 0.03; break;
    case 'heart': left.rotation.z = 2.2; right.rotation.z = -2.2; left.rotation.x = right.rotation.x = -0.4; break;
    case 'handshake': right.rotation.x = -1.1 + Math.sin(t * 11) * 0.12; right.rotation.z = -0.1; break;
    case 'highfive': right.rotation.x = -2.5; right.rotation.z = -0.25; break;
    case 'hug': left.rotation.x = right.rotation.x = -1.35; left.rotation.z = -0.55; right.rotation.z = 0.55; break;
  }
}

/** How far away (world units, squared) a robot's arms, chest light and accessory stop being drawn: about 60 m. */
const DETAIL_FAR = 24 * 24;
function animateAgents(t, dt) {
  const now = performance.now();
  for (const [name, v] of agents) {
    const pos = v.group.position;
    if (v.details) {
      const near = pos.distanceToSquared(camera.position) < DETAIL_FAR;
      if (near !== v.near) { v.near = near; for (const d of v.details) d.visible = near; }
    }
    // At home (A15): sitting, lying in bed or busy at the cooker holds you in place; walking off ends it.
    const homeAct = v.manual && myHome?.active && me && name === me.name ? myHome.act : null;
    if (homeAct && v.manual.moving) myHome.standUp();
    else if (homeAct?.pos) { pos.x = homeAct.pos.x; pos.z = homeAct.pos.z; v.yaw = homeAct.yaw; v.group.rotation.y = homeAct.yaw; }
    // On a pond's stone rim (Q20): standing on top of it, not in it (you walk yourself up onto it in third.js).
    if (!v.manual && !homeAct && !roomPeople.has(name)) pos.y = rimAt(pos.x, pos.z);
    // Doing something at the street tech (L2): walking off leaves it; otherwise they stay at it, acting it out.
    if (v.doing && v.manual?.moving) endDoing(v, false);
    const doingStep = v.doing ? doingFrame(v, now) : null;
    if (v.doing && !v.manual) { v.moving = false; v.route = []; }
    else if (v.manual) {
      // Walked by hand in third person: third.js moves and turns them.
      v.moving = v.manual.moving;
    } else {
      // Walking their way square by square at their pace (L1), then the last steps to their spot.
      const fromX = pos.x, fromZ = pos.z;
      const left = (v.route?.length || pos.distanceTo(v.target) > 0.03) ? walkWay(v, dt) : 0;
      const stepX = pos.x - fromX, stepZ = pos.z - fromZ;
      v.moving = left > 0.03 || Math.hypot(stepX, stepZ) > 1e-4;
      // At the end of the way but no nearer to the spot (someone stands on it, or a kiosk or a bench takes part of
      // the square and the crowd keeps them out): they settle where they are, and stay till the city moves them on.
      if (v.moving && !v.route?.length && !v.more) {
        if (v.nearSince === undefined || left < v.nearBest - 0.02) { v.nearBest = left; v.nearSince = now; }
        else if (now - v.nearSince > 700) { v.moving = false; v.settled = v.tile ? `${v.tile.x},${v.tile.y}` : null; v.target.set(pos.x, 0, pos.z); v.nearSince = undefined; }
      } else v.nearSince = undefined;
      if (v.moving && Math.hypot(stepX, stepZ) > 1e-5) {
        let diff = Math.atan2(stepX, stepZ) - v.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        v.yaw += diff * Math.min(1, dt * 8);
        v.group.rotation.y = v.yaw;
      }
    }
    // How fast they go (for a real body's stride), and still walking through the short pauses between steps.
    if (v.avatar) {
      const moved = v.lastPos ? Math.hypot(pos.x - v.lastPos.x, pos.z - v.lastPos.z) : 0;
      v.lastPos = (v.lastPos ?? new THREE.Vector3()).set(pos.x, 0, pos.z);
      if (dt > 0 && moved < 3) v.speed += (moved / dt - v.speed) * Math.min(1, dt * 5);
      if (v.moving) v.movedAt = now;
      const talking = now < v.talkingUntil;
      const act = homeAct && !v.moving ? homeAct : v.roomAct && !v.moving ? v.roomAct : null;
      const bumped = stumbleFrame(v, now); // knocked back by a car
      const sitting = (v.seat && !v.moving && !v.asleep) || act?.kind === 'sit' || !!v.doing?.spec.sit;
      if (sitting && !act && v.seat) { v.yaw = v.seat.facing; v.group.rotation.y = v.yaw; }
      // Lying in bed: the body laid flat on the mattress, head on the pillows.
      const lying = act?.kind === 'lie';
      const k = Math.min(1, dt * 6);
      v.rig.rotation.x += ((lying ? -Math.PI / 2 : doingStep?.prone ? 1.35 : bumped ? bumped.lean : 0) - v.rig.rotation.x) * (bumped ? Math.min(1, dt * 14) : k); // (face down: swimming, Q12.7; thrown back: a bump)
      // Sitting down on a seat in the city: fitted to the seat that is really there (fitSeat), once each time they sit.
      const sitKey = sitting && !act ? `${v.seat?.id ?? v.doing?.key ?? ''}|${pos.x.toFixed(2)},${pos.z.toFixed(2)}` : null;
      if (sitKey !== (v.sitKey ?? null)) { v.sitKey = sitKey; v.sitFit = sitKey ? fitSeat(v) : null; }
      const fit = v.sitFit;
      const onRide = v.rideKey && !v.doing && v.rideAdj ? v.rideAdj : null;
      v.rig.position.y += (((fit ? fit.lift : act?.lift ?? doingStep?.lift ?? 0) / PERSON + (v.doing ? 0 : v.rideLift ?? 0) + (onRide?.y ?? 0)) - v.rig.position.y) * k;
      v.rig.position.z += ((fit?.shift ?? 0) / PERSON + (onRide?.z ?? 0) - v.rig.position.z) * k;
      if (v.rideModel) v.rideModel.visible = !v.doing;
      // On a skateboard you stand side-on to it, as skaters do.
      v.rig.rotation.y = v.rideKey === 'skateboard' ? Math.PI / 2 : 0;
      holdCup(v, myHome?.active && name === me?.name ? myHome.carrying : null);
      // What their hands do and hold (L2): the step of what they are doing, their pose at home, or a drink they
      // bought, sipped now and then while they stand.
      const carry = v.carrying && now < v.carrying.until ? v.carrying : null;
      // At a stop on its day, or a resident at their work (Q8): what they are doing there, acted out.
      const idle = !doingStep && !act && !carry && !v.moving && !v.asleep && !v.emote && (!v.manual || v.workAt) ? idleActivity(v, now) : null;
      const pose = bumped ? bumped.pose : doingStep ? doingStep.pose : act?.pose ?? (carry && !v.moving && (now / 1000 + v.phase) % 7 < 1.6 ? 'drink' : idle?.pose ?? null);
      setProp(v, doingStep ? doingStep.prop : act ? act.prop : carry?.prop ?? idle?.prop, HELD_IN_FRONT.has(pose ?? ''));
      if (bodyStep(v, dt, name) !== null) v.avatar.update(v.lastBodyDt ?? dt, {
        act: doingStep ? doingStep.act : act?.kind,
        pose: pose ?? undefined,
        moving: v.manual ? v.moving : now - (v.movedAt ?? 0) < 200,
        // A walk or a run (L1): chosen by the city (or your Shift key), the stride matched to the speed.
        gait: v.manual ? (v.manual.running ? 'run' : 'walk') : v.gait,
        speed: (v.manual ? v.manual.speed : Math.max(v.speed, 0.3)) / PERSON,
        back: !!v.manual?.back, air: !!v.manual?.air, sitting, talking: talking || !!idle?.talking, asleep: v.asleep,
        emote: v.emote && !v.asleep && !v.moving && !v.doing ? v.emote : null,
        // On a bicycle you sit on the saddle (L2); on a scooter or a skateboard you stand. (Not while taking a share bike
        // out of its dock or charging: then you stand beside it.)
        ride: v.rideKey && !v.doing ? (SEATED_RIDES.has(v.rideKey) ? 'seated' : 'stand') : null,
        ...(v.rideKey && !v.doing ? rideFrame(v, dt) : {}),
      });
      followFrame(name, v);
      continue;
    }
    // The stride: quicker when running, and the legs swing the other way when stepping back.
    const gait = v.manual?.running || (!v.manual && v.gait === 'run') ? 15 : 11;
    v.stride = (v.stride ?? v.phase) + (v.moving ? dt * gait * (v.manual?.back ? -1 : 1) : 0);
    const st = v.stride;
    v.rig.position.y = v.moving ? Math.abs(Math.sin(st)) * (v.manual?.running ? 0.09 : 0.06) : v.asleep ? 0 : Math.sin(t * 1.6 + v.phase) * 0.008;
    const talking = now < v.talkingUntil;
    // Asleep: a gentle slump. Walking: arms swing. Talking: one arm waves. Otherwise: a little sway.
    v.rig.rotation.x += ((v.asleep ? 0.22 : 0) - v.rig.rotation.x) * Math.min(1, dt * 4);
    const swing = v.moving ? Math.sin(st) * (v.manual?.running ? 0.95 : 0.6) : Math.sin(t * 1.3 + v.phase) * 0.05;
    v.arms[0].rotation.x = swing;
    v.arms[1].rotation.x = talking && !v.moving ? 0 : -swing;
    v.arms[1].rotation.z = talking && !v.moving ? -2.3 + Math.sin(t * 9) * 0.35 : 0;
    if (v.legs) {
      const reach = v.manual?.running ? 0.95 : 0.7;
      v.legs[0].rotation.x = v.moving ? Math.sin(st) * reach : 0;
      v.legs[1].rotation.x = v.moving ? -Math.sin(st) * reach : 0;
    }
    const sitting = v.seat && !v.moving && !v.asleep;
    if (sitting) { v.yaw = v.seat.facing; v.group.rotation.y = v.yaw; }
    // A greeting for two (Q7): they turn to face each other and step in close (arm's length; closer for a hug).
    if (v.emoteWith && !v.moving && !v.asleep && GREETING_GAP[v.emote]) {
      const o = agents.get(v.emoteWith)?.group.position;
      if (o) {
        const dx = o.x - pos.x, dz = o.z - pos.z, d = Math.hypot(dx, dz);
        const face = Math.atan2(dx, dz);
        v.yaw += Math.atan2(Math.sin(face - v.yaw), Math.cos(face - v.yaw)) * Math.min(1, dt * 8);
        v.group.rotation.y = v.yaw;
        const gap = GREETING_GAP[v.emote];
        if (d > gap + 0.03 && d < 1.6) {
          const step = Math.min(dt * 0.9, (d - gap) / 2) / d;
          const nx = pos.x + dx * step, nz = pos.z + dz * step;
          if (!v.manual || standable(nx, nz)) { pos.x = nx; pos.z = nz; if (!v.manual) v.target.set(nx, 0, nz); }
        }
      }
    }
    poseEmote(v, v.emote && !v.asleep && !v.moving ? v.emote : sitting ? 'sit' : null, t);
    // In the air (a jump): knees up, arms out.
    if (v.manual?.air && v.legs) { v.legs[0].rotation.x = -0.9; v.legs[1].rotation.x = 0.45; v.arms[0].rotation.z = 0.5; v.arms[1].rotation.z = -0.5; }
    // Moods (A10.53): a little hop now and then after a win; a jittery antenna and a head shake when stuck.
    if (v.mood && !v.moving && !v.asleep && !v.emote && !isCalm()) {
      if (v.mood === 'happy') v.rig.position.y += Math.max(0, Math.sin(t * 3.2 + v.phase)) ** 6 * 0.22;
      else if (v.mood === 'stuck') {
        if (v.tip) { v.tipBase ??= v.tip.position.x; v.tip.position.x = v.tipBase + Math.sin(t * 38 + v.phase) * 0.03; }
        v.rig.rotation.z = Math.sin(t * 2.1 + v.phase) > 0.85 ? Math.sin(t * 30) * 0.06 : 0;
      }
    } else {
      if (v.tip && v.tipBase !== undefined) v.tip.position.x = v.tipBase;
      v.rig.rotation.z = 0;
    }
    if (v.tip) v.tip.scale.setScalar(v.asleep ? 0.5 : 0.8 + 0.4 * Math.max(0, Math.sin(t * 3 + v.phase)));
    if (!v.human) v.bodyMat.emissiveIntensity = v.asleep ? 0.04 : 0.26 + (talking ? 0.12 * (1 + Math.sin(t * 8)) : 0.04 * Math.sin(t * 2));
    followFrame(name, v);
  }
}

/** The overview camera keeps a little room ahead of someone you follow as they walk, so you see where they are going (A9.33). */
function followFrame(name, v) {
  if (follow !== name || mode !== 'orbit') return;
  const pos = v.group.position;
  const ahead = v.moving ? 1.6 : 0;
  const before = controls.target.clone();
  controls.target.lerp(new THREE.Vector3(pos.x + Math.sin(v.yaw) * ahead, 0.6, pos.z + Math.cos(v.yaw) * ahead), 0.06);
  camera.position.add(controls.target.clone().sub(before));
}

// ------------------------------------------------------------------ day and night (city time)

// ?time=8 (or 18.5) shows that hour; otherwise the city follows its own clock (UTC+1).
let forcedHour = (() => {
  const v = Number(new URLSearchParams(location.search).get('time'));
  return Number.isFinite(v) && new URLSearchParams(location.search).has('time') ? ((v % 24) + 24) % 24 : null;
})();

// The golden-hour slider (A10.50): scrub the time of day on your own screen; Live goes back to the city clock.
{
  const box = document.getElementById('timeline');
  const slider = document.getElementById('timeline-hour');
  const label = document.getElementById('timeline-label');
  const toggle = document.getElementById('timeline-toggle');
  const show = () => {
    const h = forcedHour ?? cityHour();
    slider.value = String(h);
    label.textContent = forcedHour === null ? 'Live' : `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')} (only on your screen)`;
  };
  toggle.addEventListener('click', () => {
    box.hidden = !box.hidden;
    toggle.setAttribute('aria-expanded', String(!box.hidden));
    show();
  });
  slider.addEventListener('input', () => { forcedHour = Number(slider.value); updateDaylight(); show(); });
  document.getElementById('timeline-live').addEventListener('click', () => { forcedHour = null; updateDaylight(); show(); });
}

function cityHour() {
  if (forcedHour !== null) return forcedHour;
  const now = new Date();
  return (now.getUTCHours() + 1 + now.getUTCMinutes() / 60) % 24;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
let bloomBase = 0.7;

function updateDaylight() {
  if (!lit.sun) return;
  const hour = cityHour();
  // The city sits near the equator: the sun rises around 6:40 and sets around 18:40, all year.
  const angle = (2 * Math.PI * (hour - 6.65)) / 24;
  const elev = Math.sin(angle);
  const day = smooth(-0.04, 0.3, elev);
  setVehicleDaylight(day); // the sky in the cars' paint dims at night
  const dusk = Math.max(0, 1 - Math.abs(elev) / 0.28);
  const lightsOn = Math.min(1, Math.max(0, 1 - day * 1.25 + dusk * 0.35));
  lit.lightsOn = lightsOn;
  lit.day = day;
  sound.setNight(lightsOn > 0.5);

  // Sky gradient and fog.
  const top = mixColor(mixColor(0x02050a, 0x4a96d4, day), 0x3a3170, dusk * 0.6);
  const horizon = mixColor(mixColor(0x071019, 0xbfe0f2, day), 0xf2995e, dusk * 0.75);
  // The weather greys the sky, gilds the horizon, or brings the mist in (A9.21).
  const wt = weatherFx?.tint(day);
  if (wt) { top.lerp(wt.sky.color, wt.sky.amount); horizon.lerp(wt.horizon.color, wt.horizon.amount); }
  const g = lit.skyCanvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `#${top.getHexString()}`);
  grad.addColorStop(0.62, `#${horizon.getHexString()}`);
  grad.addColorStop(1, `#${horizon.getHexString()}`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  lit.skyTex.needsUpdate = true;
  refreshSkyEnv(top, horizon, day); // what the water and the cars mirror (Q20)
  scene.fog.color.copy(horizon).lerp(new THREE.Color(0x04070a), 0.35 * (1 - day));
  // Half as far again as before A14: the city is bigger, and the haze starts beyond it.
  scene.fog.near = (48 + 40 * day) * VIEW * (wt?.fog ?? 1);
  scene.fog.far = (95 + 115 * day) * VIEW * (wt ? 0.55 + 0.45 * wt.fog : 1);

  // Sun by day, moon by night: the same light, moving across the sky.
  const sunUp = elev > -0.05;
  const a = sunUp ? angle : angle + Math.PI;
  const height = Math.max(0.18, Math.abs(Math.sin(a)));
  const dir = new THREE.Vector3(Math.cos(a), height, 0.35).normalize();
  lit.sun.position.copy(dir).multiplyScalar(45);
  lit.sunDir = dir.clone();
  lit.sun.color.copy(sunUp ? mixColor(0xfff0d8, 0xffa865, dusk) : new THREE.Color(0xcdeeff));
  lit.sun.intensity = (sunUp ? 0.9 + 1.6 * day : 1.1) * (wt?.sun ?? 1);
  lit.hemi.color.copy(mixColor(0x7cc4ff, 0xe8f6ff, day));
  lit.hemi.groundColor.copy(mixColor(0x05080b, 0x4a4a3c, day));
  // The sky's own light (skyLight) now does much of what the hemisphere light did.
  lit.hemi.intensity = (0.7 + 0.1 * day) * (wt?.hemi ?? 1); // by night: moonlight and the city's glow
  if (wt?.warm) { lit.sun.color.lerp(wt.warm.color, wt.warm.amount); lit.hemi.color.lerp(wt.warm.color, wt.warm.amount * 0.6); }
  lit.sunDisc.position.copy(dir).multiplyScalar(280);
  lit.sunDisc.material.color.copy(mixColor(0xfff1c8, 0xff9a52, dusk));
  lit.sunDisc.visible = sunUp;
  lit.moonDisc.position.copy(new THREE.Vector3(Math.cos(angle + Math.PI), Math.max(0.2, Math.sin(angle + Math.PI)), 0.35).normalize().multiplyScalar(280));
  lit.moonDisc.visible = !sunUp || day < 0.2;
  lit.moonDisc.material.opacity = 1 - day;
  skyLight?.update(top, horizon, mixColor(0x0b0d10, 0x6e6c62, day), (0.3 + 0.34 * day) * (wt?.hemi ?? 1));
  clouds?.update({ day, dusk, cover: 0.3 + 0.6 * (weatherFx?.current?.cloud ?? 0), sun: lit.sun.color });

  // City lights: windows, towers, lamps, homes, stars, water.
  // Lit windows at night; stone and glass by day (the light does the rest).
  lit.wallSide.emissiveIntensity = 0.01 + 0.42 * lightsOn;
  lit.wallSide.color.copy(mixColor(0x59606a, 0xffffff, day));
  lit.wallTop.color.copy(mixColor(0x3a3f45, 0xd8d3cb, day));
  lit.ground.color.copy(mixColor(0x4a5057, 0xffffff, day));
  // Wet streets (W1): darker and shinier, so the sun, the moon and the lamps catch in them; puddles on the roads.
  const wet = weatherFx?.current?.wet ?? 0;
  lit.wet = wet;
  lit.ground.color.multiplyScalar(1 - 0.36 * wet);
  lit.ground.roughness = 0.9 - 0.55 * wet;
  lit.wallTop.color.multiplyScalar(1 - 0.18 * wet);
  if (lit.puddles) {
    lit.puddles.material.opacity = 0.7 * wet;
    lit.puddles.material.color.copy(horizon).multiplyScalar(0.22 + 0.2 * day).lerp(new THREE.Color(0x1a2026), 0.35);
    lit.puddles.visible = wet > 0.02;
  }
  lit.ground.emissiveIntensity = 0.03 + 0.32 * lightsOn;
  lit.apron.color.copy(mixColor(0x05080b, 0x56653f, day));
  lit.towers.emissiveIntensity = 0.04 + 0.52 * lightsOn;
  lit.towers.color.copy(mixColor(0x1a2028, 0xffffff, day));
  lit.bulbs.color.copy(mixColor(0x4b4a42, C.amber, lightsOn));
  lit.homeWindows?.color.copy(mixColor(0x1c2a33, C.amber, lightsOn));
  lit.stars.opacity = 0.7 * Math.pow(1 - day, 2);
  lit.sea.color.copy(mixColor(0x041c2c, 0x2a6a86, day));
  lit.exposure = 1.05 - 0.12 * day;
  renderer.toneMappingExposure = lit.exposure;
  bloomBase = 0.35 + 0.35 * lightsOn;
  // By day only real neon should glow, not sunlit walls.
  bloom.threshold = 0.22 + 0.6 * day;

  const clock = document.getElementById('clock');
  const h = Math.floor(hour), m = Math.floor((hour - h) * 60);
  const phase = elev > 0.12 ? 'Day' : elev < -0.12 ? 'Night' : hour < 12 ? 'Dawn' : 'Dusk';
  const sky = weatherFx?.current;
  const icon = sky ? { clear: elev > -0.05 ? '☀' : '☾', cloudy: '☁', haze: '✺', mist: '≋', drizzle: '☂', rain: '☔', storm: '⛈' }[sky.kind] ?? '' : '';
  clock.replaceChildren(el('span', 'wide-only', 'City '), `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} · ${phase}${icon ? ` · ${icon}` : ''}`);
  document.getElementById('stream-clock').textContent = `City time ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} · ${phase}${sky?.mood ? ` · ${sky.mood.split(';')[0]}` : ''}`;
  clock.title = sky?.mood ? `City time · ${sky.mood}` : 'City time';
}

// ------------------------------------------------------------------ districts

/** Districts that have not opened yet: id -> { area, group, sign }. They open when the city fills up. */
const closedDistricts = new Map();
const openedDistricts = new Set();

function inClosedDistrict(x, y) {
  for (const d of closedDistricts.values()) {
    const a = d.area;
    if (x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h) return true;
  }
  return false;
}

/** A closed district sits under a dark veil, with a glowing fence along its edge and a sign saying when it opens. */
function buildClosedDistrict(d, progress) {
  const { x, y, w, h } = d.area;
  const group = new THREE.Group();
  const r = L.rect(d.area);
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshBasicMaterial({ color: 0x02060a, transparent: true, opacity: 0.58, depthWrite: false }));
  veil.rotation.x = -Math.PI / 2;
  veil.position.set(r.cx, 0.06, r.cz);
  group.add(veil);
  // Fence posts with a faint violet rope light along the west edge of the district.
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1a2630, metalness: 0.6, roughness: 0.4 });
  const fenceX = x - 0.5;
  for (let j = y; j <= y + h; j += 2) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 6), postMat);
    post.position.copy(toWorld(fenceX, j - 0.5, 0.35));
    group.add(post);
  }
  glowStrip(toWorld(fenceX, y - 0.5), toWorld(fenceX, y + h - 0.5), 0xa78bfa, 0.62, group);
  const sign = el('div', 'district-label');
  const label = new CSS2DObject(sign);
  label.position.copy(toWorld(x + w / 2 - 0.5, y + h / 2 - 0.5, 1.6));
  group.add(label);
  scene.add(group);
  const view = { area: d.area, group, sign, label };
  setDistrictSign(view, d, progress);
  return view;
}

function setDistrictSign(view, d, progress) {
  view.sign.replaceChildren(el('b', '', d.name.toUpperCase()), el('span', '', progress
    ? `Opens when the city fills up · ${progress.claimed} of ${progress.needed} plots claimed`
    : 'Opens when the city fills up'));
}

function syncDistricts(s) {
  if (!scene) return;
  let changed = false;
  for (const d of s.districts ?? []) {
    const view = closedDistricts.get(d.id);
    if (!d.open) {
      if (view) setDistrictSign(view, d, s.district_progress);
      else { closedDistricts.set(d.id, buildClosedDistrict(d, s.district_progress)); changed = true; whenIdle(() => redrawStreets()); }
    } else if (!openedDistricts.has(d.id)) {
      openedDistricts.add(d.id);
      closedDistricts.delete(d.id);
      revealDistrict(d, view);
    }
    if (!d.open) prepareDistrict(d);
  }
  if (changed) drawMinimapBase();
}

// ------------------------------------------------------------------ explore mode and mini-map

/** A tree stands in the middle of its square: only its trunk is in the way, not the whole 4 m square (A14). */
const TREE_R = 0.22;
function treeHit(x, z, r) {
  const tx = L.tileX(x), ty = L.tileY(z);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (tileAt(tx + dx, ty + dy) === 'T' && Math.hypot(x - L.x(tx + dx), z - L.z(ty + dy)) < TREE_R + r) return true;
  }
  return false;
}

// ------------------------------------------------------------------ personal space (crowd.js)

// ------------------------------------------------------------------ the city's street tech (O1, things.js)

/** Fountains, kiosks, chargers, lockers...: each where the city put it, solid to walk round, and usable. */
const streetThings = [];
function buildStreetThings() {
  for (const t of map.street_things ?? []) {
    const g = buildThing(t.kind);
    if (!g) continue;
    const at = toWorld(t.at.x, t.at.y);
    g.scale.setScalar(METRE);
    g.position.set(at.x + (t.off?.[0] ?? 0) * METRE, 0, at.z + (t.off?.[1] ?? 0) * METRE);
    g.rotation.y = ((t.face ?? 0) * Math.PI) / 180;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    // Solid to walk round (the thin parts too: a pole is a pole).
    const pad = 0.01;
    obstacles.push({ x0: box.min.x + pad, x1: box.max.x - pad, z0: box.min.z + pad, z1: box.max.z - pad });
    streetThings.push({ ...t, group: g, box, front: new THREE.Vector3(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y)) });
  }
  // Drawn together: every still part of every piece in the same material is one mesh (a few dozen draws, not hundreds);
  // the moving parts (a weather station's cups) stay their own.
  const byMat = new Map();
  for (const { group } of streetThings) {
    const still = [];
    group.traverse((o) => { if (o.isMesh && !o.userData.move && !o.parent?.userData?.isPivot && o.parent === group) still.push(o); });
    for (const o of still) {
      o.updateMatrixWorld(true);
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(geo);
      group.remove(o);
    }
  }
  for (const [material, geos] of byMat) {
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.userData.noCollide = true; // every piece of street tech already has its own box
    mesh.castShadow = !material.transparent && !(material.emissiveIntensity > 0.5);
    mesh.receiveShadow = true;
    scene.add(mesh);
    for (const g of geos) g.dispose();
  }
}
/** The street tech within reach of where you stand, in front of it. */
function streetThingNear(p) {
  let best = null, bestD = 0.75;
  for (const t of streetThings) {
    const cx = (t.box.min.x + t.box.max.x) / 2, cz = (t.box.min.z + t.box.max.z) / 2;
    const half = Math.max(t.box.max.x - t.box.min.x, t.box.max.z - t.box.min.z) / 2;
    const d = Math.hypot(p.x - cx, p.z - cz) - half;
    if (d < bestD) { best = t; bestD = d; }
  }
  return best;
}

/** Stands someone on their ride (or takes it away): its model under their feet, the person standing on it. */
// ------------------------------------------------------------------ cabs, the police and the city's services (Q19)

/**
 * A cab (Sir: "characters should be able to enter vehicles ... cab; if they do not pay they will be arrested"): H (or
 * the Cab button) by a road hails one; it drives in through the traffic and pulls in beside you; E gets you in and you
 * say where to; it drives you there by road (you ride inside, the camera with you); then you pay the fare, or walk off
 * without paying: a police car comes, an officer has a word, and it's two minutes at the Watch House and a fine.
 */
const WATCH = { x: 14, y: 9 }; // as src/cabs.ts
const cab = { phase: null, job: null, drop: null, fare: 0, place: null, officer: null, police: null, heldUntil: 0 };
let cabPanel = null;
const myView = () => me && agents.get(me.name);
const squareOf = (p) => ({ x: Math.round(L.gx(p.x)), y: Math.round(L.gy(p.z)) });
const byRoadHere = (sq) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(sq.x + dx, sq.y + dy) === '=');
function cabPanelEl() {
  if (!cabPanel) {
    cabPanel = el('div', 'entry-panel meet-panel cab-panel');
    cabPanel.setAttribute('role', 'dialog');
    cabPanel.setAttribute('aria-label', 'Cab');
    cabPanel.hidden = true;
    (document.getElementById('meet-panel')?.parentElement ?? document.body).append(cabPanel);
  }
  return cabPanel;
}
function closeCabPanel() { if (cabPanel) cabPanel.hidden = true; }
async function hailCab() {
  const v = myView();
  if (!v || !third?.active || myHome?.active) { youNote('Hail a cab out in the street, walking as yourself.'); return; }
  if (cab.heldUntil > Date.now()) { youNote('Not while you are at the Watch House.'); return; }
  if (cab.phase) { youNote(cab.phase === 'coming' ? 'Your cab is on its way.' : 'You have a cab already.'); return; }
  if (v.rideKey) { youNote('Get off your ride first (E).'); return; }
  const sq = squareOf(v.group.position);
  if (!byRoadHere(sq)) { youNote('Stand by a road to hail a cab.'); return; }
  try {
    await humanApi('cab', { action: 'hail' });
  } catch (err) { youError(err.message); return; }
  const job = streetLife?.dispatch('taxi', sq, { seed: 4 });
  if (!job) { youNote('No cab can reach you here.'); void humanApi('cab', { action: 'cancel' }).catch(() => {}); return; }
  cab.phase = 'coming'; cab.job = job;
  v.emote = 'wave'; v.emoteAt = performance.now(); // a hand up for it
  youNote('🚕 A cab is on its way to you.');
  await job.arrived;
  if (cab.job !== job) return;
  cab.phase = 'waiting';
  sound.play('horn');
  youNote('🚕 Your cab is here: E to get in.');
}
/** The cab pulled in beside you, close enough to get in. */
function cabNear() {
  const v = myView();
  if (cab.phase !== 'waiting' || !v || !cab.job) return false;
  return v.group.position.distanceTo(cab.job.v.group.position) < 2.6;
}
function openCabPanel() {
  const panel = cabPanelEl();
  panel.replaceChildren(el('h3', '', '🚕 Where to?'), el('p', 'meet-sub', 'The fare is ◈3, and ◈1 for every 6 squares, paid at the end.'));
  const list = el('div', 'meet-list');
  for (const p of map.places.filter((q) => !q.district || !inClosedDistrict(q.area.x, q.area.y))) {
    const b = el('button', '', p.name);
    b.type = 'button';
    b.addEventListener('click', () => void boardCab(p.name));
    list.append(b);
  }
  const cancel = el('button', 'ghost', 'Not now');
  cancel.type = 'button';
  cancel.addEventListener('click', () => { closeCabPanel(); cab.job?.leave(); cab.phase = null; cab.job = null; void humanApi('cab', { action: 'cancel' }).catch(() => {}); });
  panel.append(list, cancel);
  panel.hidden = false;
}
async function boardCab(placeName) {
  closeCabPanel();
  let out;
  try { out = await humanApi('cab', { action: 'board', to: placeName }); } catch (err) { youError(err.message); return; }
  const v = myView();
  if (!v || !cab.job) return;
  cab.phase = 'riding'; cab.place = placeName; cab.fare = out.cab?.fare ?? 0; cab.drop = out.cab?.drop ?? null;
  // In you get: the door, and you ride inside, the camera with the cab.
  sound.play('click');
  v.frozen = true;
  v.inCab = true;
  youNote(`🚕 To ${placeName}: ◈${cab.fare}, paid at the end.`);
  const there = cab.drop && cab.job.goTo(cab.drop);
  if (!there) { youNote('The driver can\'t find a way there.'); return; }
  await there;
  // At the end: tell the city you're there (once enough time has passed), and step out at the kerb.
  for (let k = 0; k < 20; k++) {
    try { await humanApi('cab', { action: 'arrive' }); break; } catch (err) { if (!/Not there yet/.test(err.message)) { youError(err.message); break; } await new Promise((r) => setTimeout(r, 1000)); }
  }
  v.inCab = false;
  const car = cab.job.v;
  const side = new THREE.Vector3(-car.dz, 0, car.dx); // the kerb side
  const spot = car.group.position.clone().addScaledVector(side, (car.width ?? 0.8) / 2 + 0.3);
  v.group.position.set(spot.x, 0, spot.z);
  third?.snap();
  cab.phase = 'arrived';
  const panel = cabPanelEl();
  panel.replaceChildren(el('h3', '', `🚕 ${placeName}`), el('p', 'meet-sub', `That's ◈${cab.fare}, please.`));
  const pay = el('button', 'primary', `Pay ◈${cab.fare}`);
  pay.type = 'button';
  pay.addEventListener('click', () => void payCab());
  const run = el('button', 'ghost', 'Walk off without paying');
  run.type = 'button';
  run.addEventListener('click', () => void dodgeCab());
  panel.append(el('div', 'meet-list', ''), pay, run);
  panel.hidden = false;
}
async function payCab() {
  closeCabPanel();
  try {
    const out = await humanApi('cab', { action: 'pay' });
    sound.play('bell');
    youNote(`🚕 ${out.note}`);
  } catch (err) { youError(err.message); }
  const v = myView();
  if (v) v.frozen = false;
  cab.job?.leave();
  cab.phase = null; cab.job = null;
}
/** Walking off without paying: the driver calls the police; an officer comes and takes you to the Watch House. */
async function dodgeCab() {
  closeCabPanel();
  let out;
  try { out = await humanApi('cab', { action: 'dodge' }); } catch (err) { youError(err.message); return; }
  const v = myView();
  cab.phase = 'police';
  sound.play('horn');
  youNote('🚕 The driver is on the phone to the police…');
  const taxi = cab.job;
  cab.job = null;
  const police = streetLife?.dispatch('police', squareOf(v.group.position), { lights: 'police', seed: 2 });
  if (police) {
    sound.play('siren');
    await Promise.race([police.arrived, new Promise((r) => setTimeout(r, 45_000))]);
    // An officer steps out and walks over.
    await officerWalksTo(police, v);
  }
  taxi?.leave();
  youNote(`👮 ${out.note}`);
  // To the Watch House.
  const at = watchHouseSpot();
  v.group.position.set(at.x, 0, at.z);
  v.yaw = at.yaw; v.group.rotation.y = at.yaw;
  third?.snap();
  setHeld(out.held ?? 120);
  if (cab.officer) { scene.remove(cab.officer.holder); cab.officer = null; }
  police?.leave();
  cab.phase = null;
}
/** An officer (Officer Rowan Vale, in navy) walks from the police car to you, and has a word. */
function officerWalksTo(job, v) {
  return new Promise((done) => {
    if (!avatars?.ready) { setTimeout(done, 1500); return; }
    const body = avatars.make(lookFromName('Officer Rowan Vale', '#1f3a6b'));
    const holder = new THREE.Group();
    const inner = new THREE.Group();
    inner.scale.setScalar(PERSON);
    inner.add(body.root);
    holder.add(inner);
    const tag = el('div', 'agent-label folk', '👮 Officer Vale');
    const o = new CSS2DObject(tag);
    o.position.set(0, PERSON * 1.25, 0);
    holder.add(o);
    const car = job.v;
    const side = new THREE.Vector3(-car.dz, 0, car.dx);
    holder.position.copy(car.group.position).addScaledVector(side, (car.width ?? 0.8) / 2 + 0.25);
    scene.add(holder);
    cab.officer = { holder, body, tag };
    let last = performance.now();
    const step = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const to = v.group.position, p = holder.position;
      const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz);
      const walking = d > 0.45;
      if (walking) { p.x += (dx / d) * 0.55 * dt; p.z += (dz / d) * 0.55 * dt; }
      holder.rotation.y = Math.atan2(dx, dz);
      body.update(dt, { moving: walking, speed: 0.55 / PERSON, talking: !walking });
      if (walking || now - (cab.officer.metAt ??= now) < 2200) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}
/** The Watch House: a small police post at the west side of Signal Plaza, with a blue lamp. Where to stand: at its door. */
let watchHouse = null;
function watchHouseSpot() {
  if (!watchHouse) buildWatchHouse();
  return watchHouse.stand;
}
function buildWatchHouse() {
  const base = toWorld(WATCH.x, WATCH.y);
  // Somewhere clear near its square for a booth 2.5 m across.
  let at = null;
  for (let r = 0; r <= 1.6 && !at; r += 0.2) for (let a = 0; a < Math.PI * 2 && !at; a += Math.PI / 6) {
    const x = base.x + Math.cos(a) * r, z = base.z + Math.sin(a) * r;
    if (clearGround(x, z, 0.62)) at = { x, z };
  }
  at ??= { x: base.x, z: base.z };
  const g = new THREE.Group();
  const wall = new THREE.MeshStandardMaterial({ color: 0x24406e, roughness: 0.6 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.5 });
  const W = 2.4 * METRE, H = 2.8 * METRE;
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; g.add(b); return b; };
  box(W, H, W, wall, 0, H / 2, 0);
  box(W + 0.06, 0.12 * METRE, W + 0.06, trim, 0, H + 0.06 * METRE, 0);
  box(0.9 * METRE, 2.05 * METRE, 0.04 * METRE, trim, 0, 1.03 * METRE, W / 2 + 0.01);
  const lamp = box(0.22 * METRE, 0.3 * METRE, 0.22 * METRE, new THREE.MeshBasicMaterial({ color: 0x5aa0ff, toneMapped: false }), 0, H + 0.3 * METRE, 0);
  const sign = new CSS2DObject(el('div', 'place-label open', '👮 Watch House'));
  sign.position.set(0, H + 0.7 * METRE, 0);
  g.add(sign);
  g.position.set(at.x, 0, at.z);
  // Its door faces the plaza (east).
  g.rotation.y = Math.PI / 2;
  scene.add(g);
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  obstacles.push({ x0: bb.min.x, x1: bb.max.x, z0: bb.min.z, z1: bb.max.z });
  animated.push((t) => { lamp.material.color.setHex(Math.sin(t * 2.2) > 0 ? 0x5aa0ff : 0x1c3a6a); });
  watchHouse = { group: g, stand: { x: at.x + W / 2 + 0.25, z: at.z, yaw: -Math.PI / 2 } };
}
/** Held at the Watch House: you stand at its door, a chip counts the time down, then you're free to go. */
let heldChip = null;
function setHeld(seconds) {
  const v = myView();
  cab.heldUntil = Date.now() + seconds * 1000;
  if (v) v.frozen = true;
  if (!heldChip) { heldChip = el('div', 'held-banner'); heldChip.setAttribute('role', 'status'); document.body.append(heldChip); }
  heldChip.hidden = false;
  const tick = () => {
    const left = Math.max(0, Math.ceil((cab.heldUntil - Date.now()) / 1000));
    heldChip.textContent = `👮 At the Watch House · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (left > 0) { setTimeout(tick, 1000); return; }
    heldChip.hidden = true;
    const me2 = myView();
    if (me2) me2.frozen = false;
    youNote('👮 Officer Vale: You\'re free to go. Pay your fare next time!');
  };
  tick();
}
/** Riding: you go along inside the cab (unseen), the camera following. */
animated.push(() => {
  const v = myView();
  if (!v?.inCab || !cab.job) return;
  v.group.visible = false;
  v.group.position.copy(cab.job.v.group.position);
  v.yaw = cab.job.v.yaw ?? v.yaw;
  v.group.rotation.y = v.yaw;
});

/**
 * The city's services on call (Q19: "forces meant to perform their task because of any incident"): an ambulance and
 * the police to a road accident; a fire engine to a flood (pumping it out), a works van to lines down, the police to a
 * crowd. They drive in by road with their beacons going, pull in beside it, stay while they are needed, and go.
 */
const onCall = new Map(); // what they are there for -> jobs
function sendServices(key, sq, list, stayMs) {
  if (onCall.has(key) || !streetLife?.dispatch) return;
  const jobs = list.map(([kind, lights], i) => streetLife.dispatch(kind, { x: sq.x + i * 2, y: sq.y }, { lights, seed: i })).filter(Boolean);
  if (!jobs.length) return;
  onCall.set(key, jobs);
  const cam = camera?.position, w = toWorld(sq.x, sq.y);
  if (cam && Math.hypot(cam.x - w.x, cam.z - w.z) < 40) sound.play('siren');
  if (stayMs) Promise.all(jobs.map((j) => j.arrived)).then(() => setTimeout(() => endServices(key), stayMs));
}
function endServices(key) {
  for (const j of onCall.get(key) ?? []) j.leave();
  onCall.delete(key);
}
/** A road accident: an ambulance and the police, for a minute. */
function accidentServices(at) {
  const sq = squareOf(at);
  sendServices(`accident:${Math.round(sq.x / 4)},${Math.round(sq.y / 4)}`, sq, [['ambulance', 'ambulance'], ['police', 'police']], 60_000);
}
const SCENARIO_SERVICES = { flooded: [['firetruck', 'fire']], dark: [['van', 'works']], crowd: [['police', 'police']] };
let servicesAt = 0;
animated.push(() => {
  const now = performance.now();
  if (now - servicesAt < 2000 || !state) return;
  servicesAt = now;
  const live = new Set();
  for (const s of state.scenarios ?? []) {
    const crew = SCENARIO_SERVICES[s.look];
    if (!crew || s.status !== 'active') continue;
    live.add(`scenario:${s.id}`);
    sendServices(`scenario:${s.id}`, { x: s.x, y: s.y }, crew, 0);
  }
  for (const key of [...onCall.keys()]) if (key.startsWith('scenario:') && !live.has(key)) endServices(key);
  // Held (from the city): after a reload too.
  const mine = me && (state.agents ?? []).find((a) => a.name === me.name);
  if (mine?.held && cab.heldUntil < Date.now() && cab.phase !== 'police') {
    const v = myView();
    const at = watchHouseSpot();
    if (v) { v.group.position.set(at.x, 0, at.z); third?.snap(); }
    setHeld(mine.held);
  }
});

const RIDE_LIFT = { bicycle: 0.34, eBike: 0.34, shareBike: 0.34, eScooter: 0.15, skateboard: 0.12 };
/**
 * Where a rider touches each ride (Q19, Sir: a cyclist "riding" with his hands nowhere near the bars), in the ride's
 * own metres as things.js builds it (along x, front at +x; its +z side is the rider's right): the grips, the saddle,
 * the crank the pedals turn round. The hips are brought just over the saddle, the hands to the grips, the feet to the
 * pedals; on a scooter, the hands to the bars.
 */
const BIKE_POINTS = { grips: [[0.44, 0.96, -0.2], [0.44, 0.96, 0.2]], saddle: [-0.31, 0.925, 0], crank: [-0.12, 0.32, 0], crankR: 0.16, pedalOut: 0.12 };
const RIDE_POINTS = { bicycle: BIKE_POINTS, eBike: BIKE_POINTS, shareBike: BIKE_POINTS, eScooter: { grips: [[0.53, 1.14, -0.19], [0.53, 1.14, 0.19]] } };
const rideAt = new THREE.Vector3();
/** Hands, hips and feet on the ride (see RIDE_POINTS); returns what the body's update needs (grips, pedals). */
function rideFrame(v, dt) {
  const RP = RIDE_POINTS[v.rideKey];
  if (!RP || !v.rideModel?.visible || !v.avatar?.pelvis) return {};
  const W = ([x, y, z]) => v.rideModel.localToWorld(new THREE.Vector3(x, y, z));
  v.group.updateMatrixWorld(true);
  if (RP.saddle) {
    // The hips onto the saddle: nudged a little each frame until they are there.
    const want = v.rig.parent.worldToLocal(W(RP.saddle));
    v.avatar.pelvis.getWorldPosition(rideAt);
    v.rig.parent.worldToLocal(rideAt);
    v.rideAdj ??= new THREE.Vector3();
    const k = Math.min(1, dt * 10);
    v.rideAdj.y += (want.y - rideAt.y) * k;
    v.rideAdj.z += (want.z - rideAt.z) * k;
    v.rig.position.y += (want.y - rideAt.y) * k;
    v.rig.position.z += (want.z - rideAt.z) * k;
  }
  let pedals;
  if (RP.crank) {
    const moved = v.rideLast ? Math.hypot(v.group.position.x - v.rideLast.x, v.group.position.z - v.rideLast.z) : 0;
    v.rideLast = (v.rideLast ?? new THREE.Vector3()).copy(v.group.position);
    if (moved < 1) v.crankA = (v.crankA ?? 0) + moved / (0.34 * METRE) / 2.2;
    // (The ankle rides about 7 cm above the pedal, so the sole is on it.)
    pedals = [-1, 1].map((side, i) => W([RP.crank[0] + Math.sin((v.crankA ?? 0) + i * Math.PI) * RP.crankR, RP.crank[1] + Math.cos((v.crankA ?? 0) + i * Math.PI) * RP.crankR + 0.07, side * RP.pedalOut]));
  }
  return { grips: RP.grips.map(W), pedals };
}
/** Ridden sitting down, on the saddle (L2). A share bike is a bicycle from the city's docks. */
const SEATED_RIDES = new Set(['bicycle', 'eBike', 'shareBike']);
function setRide(v, key) {
  if (v.rideModel) { v.group.remove(v.rideModel); v.rideModel = null; }
  v.rideKey = key;
  v.rideLift = 0;
  v.rideAdj = null; v.rideLast = null;
  if (!key) return;
  const model = buildThing(key === 'shareBike' ? 'bicycle' : key);
  if (!model) return;
  // At its real size (Q19): the person's group is drawn at their own scale, so the ride undoes it (it was 58% size).
  model.scale.setScalar(METRE / PERSON);
  model.rotation.y = key === 'skateboard' ? 0 : -Math.PI / 2; // bikes are built along x; the person faces +z
  model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  v.group.add(model);
  v.rideModel = model;
  v.rideLift = ((RIDE_LIFT[key] ?? 0.2) * METRE) / PERSON;
}

/** The trunks people walk round, worked out once. */
let trunkCircles = null;
/** Everyone out in the street this frame, as crowd.js bodies (kept for the next step you take). */
let crowdNow = [];
/** Where a push may put someone: not in a wall, the water or a closed district (benches and trees are the crowd's own business). */
function crowdFree(x, z) {
  if (wallHits(x, z, 0.05)) return false;
  const tx = L.tileX(x), ty = L.tileY(z), t = tileAt(tx, ty);
  return t === undefined || (STANDABLE.has(t) && !inClosedDistrict(tx, ty));
}
function crowdCars() {
  return (streetLife?.buses ?? []).map((v) => ({ x: v.group.position.x, z: v.group.position.z, dx: v.dx, dz: v.dz, length: v.length, width: v.width }));
}
/** Once everyone has moved: nobody inside anybody, a bench, a tree or a car (crowd.js). */
function runCrowd(dt) {
  if (myHome?.active || !dt) { crowdNow = []; return; }
  trunkCircles ??= map.rows.flatMap((row, y) => [...row].flatMap((ch, x) => (ch === 'T' ? [{ x: L.x(x), z: L.z(y), r: TREE_R }] : [])));
  const bodies = [];
  for (const [name, v] of agents) {
    if (!v.group.visible || roomPeople.has(name) || v.inCab) continue; // (riding in a cab: inside it, not pushed out)
    const p = v.group.position;
    let hx = 0, hz = 0;
    if (v.moving && !v.manual) { const dx = v.target.x - p.x, dz = v.target.z - p.z, l = Math.hypot(dx, dz); if (l > 1e-3) { hx = dx / l; hz = dz / l; } }
    // Busy at a piece of street tech (L2) they stay put; sitting on a solar bench, the bench doesn't push them off it.
    bodies.push({ id: name, x: p.x, z: p.z, r: BODY_R, fixed: !!v.manual || (!!v.seat && !v.moving) || v.asleep || !!v.doing, moving: v.moving && !v.manual, hx, hz,
      speed: Math.max(0.5, v.speed || 0.5), noStatics: !!v.seat || !!v.doing?.spec.sit, move: (dx, dz) => { p.x += dx; p.z += dz; } });
  }
  (streetLife?.people ?? []).forEach((person, i) => {
    if (!person.group.visible) return;
    const p = person.group.position;
    bodies.push({ id: `walker${i}`, x: p.x, z: p.z, r: BODY_R, moving: true, hx: person.hx ?? 0, hz: person.hz ?? 0, speed: person.speed,
      move: (dx, dz) => { p.x += dx; p.z += dz; person.off.x += dx; person.off.z += dz; } });
  });
  scanSolids();
  solveCrowd({ bodies, boxes: [...obstacles, ...solidBoxes], circles: [...trunkCircles, ...solidCircles], cars: crowdCars(), free: crowdFree, dt });
  crowdNow = bodies;
}
/** Walking by hand: a step that would take you into someone (closer than you are) or into a car is not taken. */
function bumpsInto(x, z) {
  const mine = me && agents.get(me.name)?.group.position;
  if (!mine) return false;
  for (const b of crowdNow) {
    if (b.id === me.name) continue;
    const min = b.r + BODY_R;
    const now = Math.hypot(x - b.x, z - b.z);
    if (now < min && now < Math.hypot(mine.x - b.x, mine.z - b.z)) return true;
  }
  for (const c of crowdCars()) {
    const inside = (px, pz) => { const rx = px - c.x, rz = pz - c.z; return Math.abs(rx * c.dx + rz * c.dz) < c.length / 2 + BODY_R && Math.abs(-rx * c.dz + rz * c.dx) < (c.width ?? 0.8) / 2 + BODY_R; };
    if (inside(x, z) && !inside(mine.x, mine.z)) return true;
  }
  return false;
}

/** Whether a point is inside one of the houses on the Homes street. */
function houseHit(x, z) {
  for (const h of houses.values()) if (x > h.box.x0 && x < h.box.x1 && z > h.box.z0 && z < h.box.z1) return true;
  for (const b of flatsView?.group.visible ? flatsView.boxes : []) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
  return false;
}

/** True if a point (with a small radius) touches a wall or a tree. Outside the city is open ground. */
function blocked(x, z, r = 0) {
  if (wallHits(x, z, r) || treeHit(x, z, r)) return true;
  for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) if (inClosedDistrict(L.tileX(x + dx), L.tileY(z + dz))) return true;
  for (const o of obstacles) if (x + r > o.x0 && x - r < o.x1 && z + r > o.z0 && z - r < o.z1) return true;
  return solidAt(x, z, r);
}

// ------------------------------------------------------------------ everything standing in the city is solid

/**
 * Solids found in the scene itself: every mesh standing on the ground (a fountain, a statue's plinth, a lamp post,
 * a stall's counter, a bookcase), as a box, or a circle when it is round. Refreshed every few seconds, so whatever
 * the city builds or opens (a project voted in, a new stall) is solid at once. People and vehicles move, and have
 * their own collision; overhead things (awnings, lamp heads), flat things (rugs, decals) and anything marked
 * noCollide (a ring round a pond, meshes drawn together that span a gap) are left out.
 */
let solidBoxes = [], solidCircles = [], solidsAt = -Infinity;
const solidBox = new THREE.Box3();
function scanSolids(now = performance.now(), force = false) {
  if ((!force && now - solidsAt < 3000) || !scene) return;
  solidsAt = now;
  const moving = new Set();
  for (const v of agents.values()) moving.add(v.group);
  for (const p of streetLife?.people ?? []) moving.add(p.group);
  for (const v of streetLife?.buses ?? []) moving.add(v.group);
  const boxes = [], circles = [];
  const walk = (o, hidden, top) => {
    if (moving.has(o) || o.userData.noCollide || hidden || !o.visible) return;
    if (o === myHome?.root) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry?.type !== 'BufferGeometry') {
      const m = o.material;
      if (!(m?.transparent && m.opacity < 0.5) && !(m?.blending === THREE.AdditiveBlending)) {
        solidBox.setFromObject(o);
        const w = solidBox.max.x - solidBox.min.x, d = solidBox.max.z - solidBox.min.z, h = solidBox.max.y - solidBox.min.y;
        const cx = (solidBox.min.x + solidBox.max.x) / 2, cz = (solidBox.min.z + solidBox.max.z) / 2;
        if (solidBox.min.y <= 0.35 && solidBox.max.y >= 0.12 && h >= 0.1 && w <= 8 && d <= 8 && w * d >= 0.0006
          && cx > L.left - 2 && cx < L.right + 2 && cz > L.top - 2 && cz < L.bottom + 2) {
          const round = o.geometry.type === 'CylinderGeometry' && Math.abs(w - d) < 0.05 * Math.max(w, d) && !o.rotation.x && !o.rotation.z;
          // (`of`: the object it belongs to, so a check can tell two things overlapping from one thing's own parts.)
          // (y1: how tall it stands, so the camera knows what it would be looking through.)
          if (round) circles.push({ x: cx, z: cz, r: w / 2, of: top.id, y1: solidBox.max.y });
          else boxes.push({ x0: solidBox.min.x, x1: solidBox.max.x, z0: solidBox.min.z, z1: solidBox.max.z, of: top.id, y1: solidBox.max.y });
        }
      }
    }
    for (const c of o.children) walk(c, false, top);
  };
  for (const c of scene.children) walk(c, false, c);
  solidBoxes = boxes;
  solidCircles = circles;
}
/** Something solid in the street standing up past height y at (x, z): a newsstand, a kiosk, a stall (the camera won't sit behind it). */
function tallSolid(x, z, y) {
  for (const o of solidBoxes) if (o.y1 > y && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) return true;
  for (const c of solidCircles) if (c.y1 > y && Math.hypot(x - c.x, z - c.z) < c.r) return true;
  return false;
}
/** Is a person of radius r at (x, z) inside one of the scene's solids? */
function solidAt(x, z, r = 0) {
  for (const o of solidBoxes) if (x + r > o.x0 && x - r < o.x1 && z + r > o.z0 && z - r < o.z1) return true;
  for (const c of solidCircles) { const dx = x - c.x, dz = z - c.z, rr = c.r + r; if (dx * dx + dz * dz < rr * rr) return true; }
  return false;
}

/**
 * Where a person walked by hand can stand: open ground, roads and doors, clear of stalls and furniture.
 * Walls are thin and trees are trunks (A14), so the open part of a wall's or a tree's square is ground too.
 */
const STANDABLE = new Set(['.', '=', 'D', '#', 'T', '%']);
function standable(x, z, r = 0.12) {
  if (wallHits(x, z, r) || treeHit(x, z, r)) return false;
  if (transport?.blocks(x, z, r)) return false; // a helicopter standing on the heliport (Q18)
  for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
    const tx = L.tileX(x + dx), ty = L.tileY(z + dz);
    if (!STANDABLE.has(tileAt(tx, ty)) || inClosedDistrict(tx, ty)) return false;
  }
  for (const o of obstacles) if (x + r > o.x0 && x - r < o.x1 && z + r > o.z0 && z - r < o.z1) return false;
  return !solidAt(x, z, r);
}

/** Spots kept for what may come later: the market's stall sites and the city projects' sites (world circles). */
let reservedSpots = null;
function reservedAt(x, z, r = 0) {
  reservedSpots ??= [...projectFootprints(toWorld), ...(map.stall_sites ?? []).map((p) => { const w = toWorld(p.x, p.y); return { x: w.x, z: w.z + 0.15, r: 0.65 }; })];
  return reservedSpots.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r);
}
/** Clear ground for something fixed (a plate, a sign): somewhere a person could stand, not the road, nor a stall's or a project's site. Up to date. */
function clearGround(x, z, r = 0.12) {
  const now = performance.now();
  if (now - solidsAt > 500) scanSolids(now, true);
  return standable(x, z, r) && tileAt(L.tileX(x), L.tileY(z)) !== '=' && !reservedAt(x, z, r);
}
/**
 * Whether nothing standing at (x, z) reaches up to height y: for what is strung or held overhead (bunting, a parasol,
 * lanterns), so it never runs through a board, a lamp, a tree or a building. People and vehicles move on, so don't count.
 */
const downRay = new THREE.Raycaster(), rayFrom = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
function overheadClear(x, z, y) {
  if (houseHit(x, z) || wallHits(x, z, 0.05)) return false;
  const moving = new Set([...agents.values()].map((v) => v.group));
  for (const p of streetLife?.people ?? []) moving.add(p.group);
  for (const v of streetLife?.buses ?? []) moving.add(v.group);
  rayFrom.set(x, 12, z);
  downRay.set(rayFrom, DOWN);
  downRay.far = Math.max(0.01, 12 - y);
  for (const h of downRay.intersectObjects(scene.children, true)) {
    const o = h.object;
    if (!o.isMesh) continue;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m?.blending === THREE.AdditiveBlending || (m?.transparent && m.opacity < 0.3)) continue;
    if (o.geometry && (o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)).radius > 60) continue; // the sky
    let gone = false;
    for (let p = o; p && !gone; p = p.parent) gone = !p.visible || moving.has(p);
    if (!gone) return false;
  }
  return true;
}
/**
 * The roofs (Q5): on the roof line however tall the walls are; from above, cleared away while you (or whoever you
 * follow) are inside, or the pointer rests on the building. In the street they stay: the ceiling over you.
 */
function updateRoofs(dt, street) {
  const focus = (me && agents.get(me.name)?.group.position) || (follow && agents.get(follow)?.group.position) || null;
  const now = performance.now();
  if (street || !roofPointer) hoverRoof = null;
  else if (now - roofCheckAt > 120) { roofCheckAt = now; hoverRoof = roofUnder(roofPointer.x, roofPointer.y); }
  for (const r of roofs) {
    const ar = r.place.area;
    const inside = (q) => !!q && L.tileX(q.x) >= ar.x - 1 && L.tileX(q.x) <= ar.x + ar.w && L.tileY(q.z) >= ar.y - 1 && L.tileY(q.z) <= ar.y + ar.h;
    const top = WALL_H * buildings.scale.y;
    const open = street ? inside(camera.position) && camera.position.y > top : inside(focus) || hoverRoof === r;
    r.mat.opacity += ((open ? 0 : 1) - r.mat.opacity) * Math.min(1, dt * 7);
    r.mesh.visible = r.mat.opacity > 0.02;
    r.mat.transparent = r.mat.opacity < 0.995;
    r.mat.depthWrite = !r.mat.transparent;
    r.tops.visible = r.mat.opacity > 0.6;
    r.tops.position.y = top - 0.012;
  }
}
/** Which building's roof is under the pointer (overview only), a few times a second. */
const roofRay = new THREE.Raycaster(), roofNdc = new THREE.Vector2();
let roofPointer = null, roofCheckAt = 0;
function roofUnder(clientX, clientY) {
  if (!camera || !roofs.length) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  roofNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  roofRay.setFromCamera(roofNdc, camera);
  const hit = roofRay.intersectObjects(roofs.map((r) => r.mesh), false)[0];
  return hit ? roofs.find((r) => r.mesh === hit.object) ?? null : null;
}
/** Bumped whenever a house is built or rebuilt (what hangs on houses is hung again). */
let houseVersion = 0;
const touchRay = new THREE.Raycaster(), touchFrom = new THREE.Vector3(), touchDir = new THREE.Vector3();
const TOUCH_DIRS = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) TOUCH_DIRS.push(new THREE.Vector3(x, y, z).normalize());
/**
 * Whether something small (radius r) at (x, y, z) would touch a house's surfaces (its walls, a bay window, a porch, a
 * sill), and, given `wallZ`, whether a bracket from it back to that wall would pass through any of them first.
 */
function touchesHouse(x, y, z, r, wallZ) {
  const meshes = [];
  for (const h of houses.values()) if (x > h.box.x0 - 1 && x < h.box.x1 + 1 && z > h.box.z0 - 1.2 && z < h.box.z1 + 1.2) h.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
  if (!meshes.length) return false;
  for (const m of meshes) m.updateWorldMatrix(true, false);
  touchFrom.set(x, y, z);
  for (const d of TOUCH_DIRS) { touchRay.set(touchFrom, d); touchRay.far = r; if (touchRay.intersectObjects(meshes, false).length) return true; }
  if (wallZ !== undefined && Math.abs(wallZ - z) > 0.03) {
    touchRay.set(touchFrom, touchDir.set(0, 0, Math.sign(wallZ - z)));
    touchRay.far = Math.abs(wallZ - z) - 0.03;
    if (touchRay.intersectObjects(meshes, false).length) return true;
  }
  return false;
}
/** How tall the building standing at a spot is (a house or the block of flats), 0 where there is none. */
const roofBox = new THREE.Box3();
function roofAt(x, z) {
  for (const h of houses.values()) {
    if (x < h.box.x0 || x > h.box.x1 || z < h.box.z0 || z > h.box.z1) continue;
    h.top ??= roofBox.setFromObject(h.group).max.y;
    return h.top;
  }
  if (flatsView?.group.visible) for (const b of flatsView.boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return (flatsView.top ??= roofBox.setFromObject(flatsView.group).max.y);
  return 0;
}

/**
 * The square to tell the city you stand on: the one under you, or beside a wall or a tree, the open
 * square on your side of it (never the one through the wall).
 */
function boardSpot(x, z) {
  const tx = L.tileX(x), ty = L.tileY(z);
  const open = (a, b) => WALKABLE.has(tileAt(a, b)) && !inClosedDistrict(a, b);
  if (open(tx, ty)) return { x: tx, y: ty };
  const ox = (x - L.x(tx)) / L.spanX(tx), oz = (z - L.z(ty)) / L.spanZ(ty);
  const [sx, sy] = Math.abs(ox) > Math.abs(oz) ? [Math.sign(ox), 0] : [0, Math.sign(oz)];
  if (open(tx + sx, ty + sy)) return { x: tx + sx, y: ty + sy };
  return walkableNear(tx, ty);
}

/**
 * Where the viewer is in the city, for the weather, the sounds, photo captions and the mini-map: the
 * person you walk or ride with, the ground ahead of a free camera, or the centre of the overview.
 */
const centreSpot = new THREE.Vector3();
function viewCentre() {
  if (third?.active) {
    const name = me?.name ?? follow;
    const v = name && agents.get(name);
    if (v) return v.group.position;
  }
  if (explorer?.active) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const p = camera.position;
    const t = dir.y < -0.05 ? Math.min(30, -p.y / dir.y) : 6;
    return centreSpot.set(p.x + dir.x * t, 0, p.z + dir.z * t);
  }
  return controls.target;
}

/** Rain and falling leaves follow the view, but not into your house: indoors they fall far away, out of sight. */
const farAway = new THREE.Vector3(0, 0, -6000);
const outdoorCentre = () => (myHome?.active ? farAway : viewCentre());

let explorer = null;
/** Third-person view (third.js): ride behind someone, or walk yourself. */
let third = null;
/** Your own home, inside (A15, home.js): built the first time you step through your front door. */
let myHome = null;
let homeBusy = false;
/** Decorating your home (A15 step 2, decorate.js). */
let decor = null;
let mode = 'orbit';
/** Links that open a particular view: they win over the usual start (playing, or roaming free). */
const SPECIAL_VIEWS = ['follow', 'director', 'stream', 'recap', 'explore', 'place', 'intro'];
let autoPlay = false;
let beforeThird = 'orbit';
/** Leaving third person: back to roaming free if that is where a watcher came from, else the overview. */
function leaveThird() {
  if (!me && beforeThird === 'explore') setMode('explore', { keep: true });
  else setMode('orbit');
}
const exploreBtn = document.getElementById('explore');
const thirdBtn = document.getElementById('third');
const hint = document.querySelector('.hint-3d');
const joystickBase = document.getElementById('joystick');
const playActions = document.getElementById('play-actions');
const coarse = window.matchMedia('(pointer: coarse)').matches;

function setMode(next, { keep = false } = {}) {
  if (!camera) return;
  // At home: the other views are of the city, so step out of the front door first (once: if going out is
  // already under way, or fails, nothing more happens; a second press can't loop).
  if (myHome?.active && next !== 'third') {
    if (homeBusy) return;
    void goOutside().then((out) => { if (out && !myHome.active) setMode(next, { keep }); });
    return;
  }
  const was = mode;
  if (was === 'third' && next !== 'third') third.exit();
  if (next === 'third') {
    // Ride behind yourself when playing, else behind whoever you follow, else someone awake.
    if (!me && !follow) {
      const pick = (state?.agents ?? []).find((a) => a.status !== 'asleep') ?? (state?.agents ?? [])[0];
      if (!pick) return;
      follow = pick.name;
      renderProfile();
    }
    if (was === 'explore') explorer.exit();
    if (was !== 'third') beforeThird = was;
    director.stop();
    controls.enabled = false;
    controls.autoRotate = false;
    orbitBtn.setAttribute('aria-pressed', 'false');
    mode = 'third';
    if (!third.enter()) { mode = 'orbit'; controls.enabled = true; return; }
    hint.textContent = hint.title = me
      ? (coarse ? 'Joystick to walk (push it to the edge to run) · drag to look · pinch to zoom · tap anyone for info'
        : 'W / ↑ walk · S / ↓ back · A D / ← → turn · Shift run · Space jump · E use (your front door: go inside) · 1-8 emotes · C sit · Enter talk · drag to look · T overview')
      : 'Riding along · drag to look · scroll to zoom · click a resident to switch · T or Esc to leave';
    exploreBtn.setAttribute('aria-pressed', 'false');
    thirdBtn.setAttribute('aria-pressed', 'true');
    joystickBase.hidden = !(me && coarse);
    playActions.hidden = !(me && coarse);
    if (me) showPlayHelp();
    // Room to see: no profile card, and your panel folded to one line (not saved; it comes back after).
    cityBox.classList.add('third-person');
    return;
  }
  mode = next;
  playActions.hidden = true;
  playHelp.hidden = true;
  closeLookCard();
  cityBox.classList.remove('talking');
  thirdBtn.setAttribute('aria-pressed', 'false');
  cityBox.classList.remove('third-person');
  if (next === 'explore') director.stop();
  if (next === 'explore') {
    setFollow(null);
    controls.enabled = false;
    controls.autoRotate = false;
    orbitBtn.setAttribute('aria-pressed', 'false');
    // From the default overview, start at a crossroads looking down the avenue to the skyline;
    // otherwise drop in at street level where the camera was looking.
    const t = controls.target;
    const untouched = camera.position.distanceTo(HOME_CAMERA) < 1 && t.distanceTo(HOME_TARGET) < 1;
    if (keep) {
      // Carry on from exactly where the camera is, looking the same way: just free to move now.
      if (was === 'orbit') camera.lookAt(t);
      explorer.enter();
    } else if (untouched) {
      const start = toWorld(13, 15);
      explorer.enter({ position: new THREE.Vector3(start.x, explorer.EYE, start.z), yaw: -Math.PI / 2 + 0.12, pitch: 0.02 });
    } else {
      const spot = blocked(t.x, t.z, 0.3) ? toWorld(19, 13) : new THREE.Vector3(t.x, 0, t.z + 2);
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      explorer.enter({ position: new THREE.Vector3(spot.x, explorer.EYE, spot.z), yaw: Math.atan2(-dir.x, -dir.z), pitch: -0.05 });
    }
    hint.textContent = hint.title = coarse ? 'Joystick to fly · drag to look around · tap anything for info'
      : 'W A S D / arrows to fly · drag to look around · Q / E down / up · Shift faster · tap anything for info · Esc for the overview';
  } else {
    explorer.exit();
    controls.enabled = true;
    // Back to an overhead view of wherever you were.
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const ground = new THREE.Vector3(camera.position.x + dir.x * 4, 0, camera.position.z + dir.z * 4);
    controls.target.copy(ground);
    camera.position.set(ground.x, 12, ground.z + 13);
    hint.textContent = hint.title = me && coarse ? 'Joystick to walk yourself · drag to rotate · pinch to zoom · tap anything for info'
      : `Drag to rotate · scroll to zoom · right-drag to pan · ${me ? 'W A S D or T to walk yourself' : 'W A S D to roam freely'} · 1-9 jump to places · tap anything for info`;
  }
  exploreBtn.setAttribute('aria-pressed', String(next === 'explore'));
  // On a phone the joystick stays for a player in the overview too: pushing it walks you again (as W A S D do).
  joystickBase.hidden = !(coarse && (next === 'explore' || me));
}

// Free roam on and off; a player turning it off is back behind themselves.
exploreBtn.addEventListener('click', () => (mode === 'explore' ? setMode(me && agents.get(me.name) ? 'third' : 'orbit') : setMode('explore', { keep: true })));
// In the overview, a player's push on the joystick walks them again, from the same push.
joystickBase.addEventListener('pointerdown', () => {
  if (!me || mode !== 'orbit' || intro?.running || !agents.get(me.name)) return;
  director.stop();
  glide = null;
  setMode('third');
});
// Moving is always one key away: in the overview, W A S D or the arrows walk your own person when you
// play, or set the camera free to roam the city when you watch.
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
window.addEventListener('keydown', (e) => {
  if (!camera || mode !== 'orbit' || intro?.running || !MOVE_KEYS.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || !document.getElementById('emote-wheel').hidden || !welcome.hidden) return;
  director.stop();
  glide = null;
  if (me && agents.get(me.name)) setMode('third');
  else setMode('explore', { keep: true });
});
thirdBtn.addEventListener('click', () => (mode === 'third' ? leaveThird() : setMode('third')));
// M opens and closes the city map.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyM' || e.metaKey || e.ctrlKey || e.altKey || !cityMap || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  e.preventDefault();
  cityMap.toggle();
});
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyT' || e.metaKey || e.ctrlKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  e.preventDefault();
  if (mode === 'third') leaveThird();
  else setMode('third');
});

/** The controls, shown the first few times you play (and from the ? card any time). */
const playHelp = document.getElementById('play-help');
let playHelpTimer = null;
function showPlayHelp(always = false) {
  const seen = Number(store.get('aicity-play-help')) || 0;
  if (seen >= 3 && !always) return;
  store.set('aicity-play-help', String(seen + 1));
  const rows = coarse
    ? [['Left thumb', 'walk the way you push · to the edge to run'], ['⤒  😊  💬  👤', 'jump · act · talk · your look'], ['Drag', 'look around · pinch to zoom']]
    : [['W / ↑   S / ↓', 'walk · step back'], ['A D / ← →', 'turn'], ['Shift', 'run'], ['Space', 'jump'], ['E', 'use what is near: go into your home at its front door, sit, sleep, cook, switch on the TV'], ['1 – 8', 'wave, cheer, dance and more'],
      ['C   Enter', 'sit · talk'], ['Drag   scroll', 'look around · zoom'], ['👤 Look', 'your body, hair and clothes'], ['T', 'the overview (and back)']];
  playHelp.replaceChildren(el('b', '', 'You are playing'), ...rows.map(([k, v]) => { const r = el('div', 'ph-row'); r.append(el('kbd', '', k), el('span', '', v)); return r; }));
  playHelp.hidden = false;
  clearTimeout(playHelpTimer);
  playHelpTimer = setTimeout(() => { playHelp.hidden = true; }, 9000);
}

// ------------------------------------------------------------------ your look (A12)

/** The look you are choosing (shown on your own body at once; saved to the city half a second after). */
let myLook = null;
let lookSave = null;
const lookCard = document.getElementById('look-card');
let lookReturn = null;

function currentLook() {
  const a = me && (state?.agents ?? []).find((x) => x.name === me.name);
  return myLook ?? (a && decodeLook(a.appearance, safeColor(a.color))) ?? lookFromName(me.name, safeColor(me.color));
}
function chooseLook(look) {
  myLook = look;
  const a = (state?.agents ?? []).find((x) => x.name === me.name);
  if (a && avatars.ready) rebuildView(a);
  clearTimeout(lookSave);
  lookSave = setTimeout(() => humanApi('appearance', { appearance: encodeLook(look) }).catch((err) => youError(err.message)), 500);
}
function openLookCard(atWardrobe = false) {
  if (!me || !camera) return;
  if (!avatars.ready) { youError('The people are still arriving. Try again in a moment.'); return; }
  // Clothes are changed at home (L3): at your wardrobe, or anywhere inside your own home. Choosing your look the
  // first time (a new arrival) can be done anywhere.
  const chosen = !!myEntry()?.appearance;
  if (chosen && !atWardrobe && (!myHome?.active || visitingHost)) {
    youNote('Change your clothes at home: go in through your front door and use your wardrobe (in the bedroom), or press Look there.');
    return;
  }
  if (mode !== 'third') setMode('third');
  third.showcase(true);
  lookReturn = document.activeElement;
  renderLookCard();
  lookCard.hidden = false;
  lookCard.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
}
function closeLookCard() {
  if (lookCard.hidden) return;
  lookCard.hidden = true;
  third?.showcase(false);
  lookReturn?.focus?.({ preventScroll: true });
}
function renderLookCard(focusKey) {
  const look = currentLook();
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const choice = (key, value, text, swatch) => {
    const b = el('button', swatch ? 'lk-swatch' : 'lk-opt', swatch ? '' : text);
    b.type = 'button';
    b.dataset.key = `${key}:${value}`;
    b.setAttribute('aria-pressed', String(look[key] === value));
    if (swatch) { b.style.background = swatch; b.setAttribute('aria-label', text); b.title = text; }
    b.addEventListener('click', () => { chooseLook({ ...currentLook(), [key]: value }); renderLookCard(b.dataset.key); });
    return b;
  };
  const row = (label, items) => {
    const r = el('div', 'lk-row');
    const box = el('div', 'lk-options');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    box.append(...items);
    r.append(el('span', 'lk-label', label), box);
    return r;
  };
  const head = el('div', 'lk-head');
  const close = el('button', 'lk-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Done');
  close.addEventListener('click', closeLookCard);
  head.append(el('b', '', 'Your look'), close);
  const random = el('button', 'lk-opt', '🎲 Surprise me');
  random.type = 'button';
  random.addEventListener('click', () => {
    const r = (n) => Math.floor(Math.random() * n);
    chooseLook({ ...currentLook(), build: r(2), skin: r(6), hair: r(6), hairColor: r(7), beard: r(4) === 0, sleeves: r(3), legs: r(4) ? 2 : 1, bottom: r(7), shoes: r(4) });
    renderLookCard();
  });
  const done = el('button', 'lk-done', 'Done');
  done.type = 'button';
  done.addEventListener('click', closeLookCard);
  const foot = el('div', 'lk-foot');
  foot.append(random, done);
  lookCard.replaceChildren(head,
    row('Body', [0, 1].map((i) => choice('build', i, `Body ${i + 1}`))),
    row('Skin', LOOK_OPTIONS.skins.map((t, i) => choice('skin', i, `Skin tone ${i + 1}`, hex(t.swatch)))),
    row('Hair', LOOK_OPTIONS.hairNames.map((n, i) => choice('hair', i, n))),
    row('Hair colour', LOOK_OPTIONS.hairColors.map((c, i) => choice('hairColor', i, `Hair colour ${i + 1}`, hex(c)))),
    row('Beard', [['No', false], ['Yes', true]].map(([t, on]) => choice('beard', on, t))),
    row('Top', ['Vest', 'T-shirt', 'Long sleeves'].map((t, i) => choice('sleeves', i, t))),
    row('Legs', [['Shorts', 1], ['Trousers', 2]].map(([t, i]) => choice('legs', i, t))),
    row('Trousers', LOOK_OPTIONS.bottoms.map((c, i) => choice('bottom', i, `Trousers colour ${i + 1}`, hex(c)))),
    row('Shoes', LOOK_OPTIONS.shoes.map((c, i) => choice('shoes', i, `Shoes ${i + 1}`, hex(c)))),
    el('p', 'lk-note', 'Your top is always in your own colour. Everyone in the city sees your look.'),
    foot);
  if (focusKey) lookCard.querySelector(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
}
document.getElementById('you-look').addEventListener('click', () => openLookCard());
/** Your six needs (Q12.1), as small bars: energy, fed, fun, company, fitness, fresh; low ones stand out. */
const NEED_ICONS = { energy: ['⚡', 'Energy'], hunger: ['🍲', 'Fed'], fun: ['🎉', 'Fun'], company: ['💬', 'Company'], fitness: ['💪', 'Fitness'], hygiene: ['🚿', 'Fresh'] };
function needsBars(n, compact = false) {
  const box = el('div', compact ? 'needs-bars compact' : 'needs-bars');
  if (!compact) box.append(el('div', 'needs-mood', `${n.mood.face} You feel ${n.mood.word}.`));
  for (const [k, [icon, name]] of Object.entries(NEED_ICONS)) {
    const v = Math.round(n[k] ?? 0);
    const row = el('div', `need${v < 25 ? ' low' : v < 45 ? ' mid' : ''}`);
    row.title = `${name}: ${v} of 100`;
    row.setAttribute('aria-label', `${name} ${v} of 100`);
    const bar = el('span', 'need-bar');
    bar.style.setProperty('--v', `${v}%`);
    row.append(el('span', 'need-icon', icon), ...(compact ? [] : [el('span', 'need-name', name)]), bar);
    box.append(row);
  }
  return box;
}
/** Keeps the strip of your needs on your panel up to date. */
async function refreshNeeds() {
  const strip = document.getElementById('you-needs');
  if (!strip || !me) return;
  try {
    const { needs } = await humanApi('needs');
    if (!needs) { strip.hidden = true; return; }
    strip.replaceChildren(el('span', 'needs-face', needs.mood.face), needsBars(needs, true));
    strip.title = `You feel ${needs.mood.word}${needs.low.length ? `. Low: ${needs.low.map((k) => NEED_ICONS[k][1].toLowerCase()).join(', ')}` : ''}.`;
    strip.hidden = false;
  } catch { /* next time */ }
}
setInterval(() => { if (me && document.visibilityState === 'visible') void refreshNeeds(); }, 20_000);

/** How was your day? (R7): one tap from 😞 to 😄, and whether you learned something new. */
function rateDay() {
  const box = el('div', 'rate-day');
  box.append(el('span', '', 'How was your day?'));
  const faces = ['😞', '🙁', '😐', '🙂', '😄'];
  let fun = null;
  const send = async (learned) => {
    try { await humanApi('rate', { kind: 'day', fun, ...(learned === undefined ? {} : { learned }) }); } catch (err) { youError(err.message); return; }
  };
  faces.forEach((f, i) => {
    const b = el('button', 'face', f);
    b.type = 'button';
    b.setAttribute('aria-label', `${i + 1} of 5`);
    b.addEventListener('click', async () => {
      fun = i + 1;
      box.querySelectorAll('.face').forEach((x, k) => x.classList.toggle('on', k === i));
      await send();
      if (!box.querySelector('.learned')) {
        const q = el('div', 'learned');
        q.append(el('span', '', 'Did you learn something new?'));
        for (const [label, v] of [['Yes', true], ['Not really', false]]) {
          const yb = el('button', 'ghost', label);
          yb.type = 'button';
          yb.addEventListener('click', async () => { await send(v); q.replaceChildren(el('span', 'hint', 'Thank you! It helps make the city better.')); });
          q.append(yb);
        }
        box.append(q);
      }
    });
    box.append(b);
  });
  return box;
}

/** Skills (R6): six bars, this week against last, and how they grew. */
function skillsBlock(sk) {
  const box = el('div', 'skills');
  if (!sk) return box;
  const top = Math.max(4, ...sk.skills.map((x) => Math.max(x.this_week, x.last_week)));
  box.append(el('h4', '', '📈 Your skills this week'), el('p', 'hint', sk.summary));
  for (const x of sk.skills) {
    const row = el('div', 'skill-row');
    const bar = el('span', 'skill-bar');
    bar.style.setProperty('--w', `${Math.round((x.this_week / top) * 100)}%`);
    bar.style.setProperty('--was', `${Math.round((x.last_week / top) * 100)}%`);
    row.append(el('span', 'skill-name', `${x.icon} ${x.label}`), bar, el('span', `skill-change${x.change > 0 ? ' up' : x.change < 0 ? ' down' : ''}`, x.change > 0 ? `+${x.change}` : x.change < 0 ? String(x.change) : '·'));
    box.append(row);
  }
  return box;
}

// Your day (R1): a debrief of your own day, from the city's records.
document.getElementById('you-day').addEventListener('click', async () => {
  document.querySelector('.day-card')?.remove();
  let d;
  try { d = await humanApi('day'); } catch (err) { youError(err.message); return; }
  const card = el('div', 'report-panel day-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Your day');
  const row = (label, items) => { const p = el('p', 'day-row'); p.append(el('b', '', `${label}: `), document.createTextNode(items.length ? items.join(', ') : '—')); return p; };
  card.append(el('h3', '', `📓 Your day, ${d.name}`),
    row('Places', d.places), row('Talked with', d.talked_with), row('Did', d.did),
    row('Credits', [`+◈${d.credits.earned} earned`, `◈${d.credits.spent} spent`, `◈${d.credits.now} now`]),
    el('p', 'day-next', `Try next: ${d.try_next}`), ...(d.needs ? [needsBars(d.needs)] : []), skillsBlock(d.skills), rateDay());
  const close = el('button', 'ghost', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => card.remove());
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); card.remove(); } });
  card.append(close);
  cityBox.append(card);
  close.focus();
});
document.getElementById('pa-look').addEventListener('click', () => openLookCard());
// Esc closes the card (and only the card); walking off closes it too.
window.addEventListener('keydown', (e) => {
  if (lookCard.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeLookCard(); return; }
  if (MOVE_KEYS.has(e.code) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) closeLookCard();
});

/** Playing: open the talk box over the view (Enter, or 💬 on a phone); it folds away again after. */
function startTalking() { openChat(); }

// ------------------------------------------------------------------ talking (chat): a comic balloon to type into

const chatPop = document.getElementById('chat-pop');
const chatText = document.getElementById('chat-text');
const chatToBtn = document.getElementById('chat-to');
let chatTo = null;
const HEAR = 8; // squares: as far as the city carries a voice in the street

/** Opens the balloon beside your own person (or says who you are answering), ready to type. */
function openChat({ to = null } = {}) {
  if (!me) return;
  chatTo = to && to !== me.name ? to : null;
  chatToBtn.hidden = !chatTo;
  chatToBtn.textContent = chatTo ? `to ${chatTo} ×` : '';
  chatToBtn.title = chatTo ? `Talking to ${chatTo}. Click to talk to everyone near you instead.` : '';
  const mine = myEntry();
  chatPop.style.setProperty('--c', safeColor(mine?.color ?? me.color));
  chatPop.hidden = false;
  cityBox.classList.add('chatting');
  renderChat();
  placeChat();
  chatText.focus({ preventScroll: true });
}
function closeChat() {
  if (chatPop.hidden) return;
  chatPop.hidden = true;
  cityBox.classList.remove('chatting');
  chatText.blur();
  chatTo = null;
}
chatToBtn.addEventListener('click', () => { chatTo = null; chatToBtn.hidden = true; chatText.focus(); });
document.getElementById('chat-close').addEventListener('click', closeChat);
chatText.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeChat(); } });
document.getElementById('chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = chatText.value.trim();
  if (!message) { closeChat(); return; } // an empty Enter goes back to walking
  try {
    const out = await humanApi('say', { message, ...(chatTo ? { to: chatTo } : {}) });
    if (out.kept_as_letter?.length && out.note) youNote(`✉ ${out.note}`);
    chatText.value = '';
    // Inside a home, only the people in there hear it: your own bubble is drawn here (A15 step 4).
    if (myHome?.active && out.said) { const v = agents.get(me.name); if (v) v.roomSay = { text: out.said, until: performance.now() + 6000 }; }
    void refreshNews();
    renderChat();
  } catch (err) { youError(err.message); }
});

/**
 * Someone spoke to you, or near you, while your chat balloon is closed (talk): a little comic notice with their words
 * and a Reply button (it opens the balloon, answering them). The newest one only; it goes after a few seconds.
 */
let speechSeen = null;
let speechTimer = null;
function noticeSpeech() {
  if (!state || !me) return;
  const lines = (state.messages ?? []).filter((m) => !m.system);
  const last = lines.at(-1);
  const key = last ? `${last.at}|${last.from}` : null;
  if (speechSeen === null) { speechSeen = key; return; } // the backlog at sign-in is not news
  if (!last || key === speechSeen) return;
  speechSeen = key;
  if (last.from === me.name || !chatPop.hidden) return;
  const mine = myEntry();
  const o = [...(state.agents ?? [])].find((x) => x.name === last.from);
  const near = !!mine && !!o && Math.hypot(o.x - mine.x, o.y - mine.y) <= HEAR;
  if (last.to !== me.name && !near) return;
  let box = document.getElementById('speech-notice');
  if (!box) { box = el('div', 'speech-notice'); box.id = 'speech-notice'; box.setAttribute('role', 'status'); cityBox.append(box); }
  box.style.setProperty('--c', safeColor(o?.color ?? '#00e1ff'));
  const reply = el('button', 'speech-reply', 'Reply');
  reply.type = 'button';
  reply.addEventListener('click', () => { box.hidden = true; openChat({ to: last.from }); });
  box.replaceChildren(el('b', '', last.from), ...(last.to === me.name ? [el('span', 'to', 'to you')] : []), el('span', 'words', last.text), reply);
  box.hidden = false;
  clearTimeout(speechTimer);
  speechTimer = setTimeout(() => { box.hidden = true; }, 9000);
}

/** Who hears you from here, and the last few things said near you (or to you). */
function renderChat() {
  if (chatPop.hidden || !state || !me) return;
  const mine = myEntry();
  const everyone = [...(state.agents ?? []), ...(state.folk ?? [])];
  const colorOf = (name) => everyone.find((x) => x.name === name)?.color ?? '#00a2c7';
  const near = myHome?.active ? [...roomPeople.keys()]
    : mine ? everyone.filter((o) => o.name !== me.name && o.status !== 'asleep' && !o.indoors && o.kind !== 'folk' && Math.hypot(o.x - mine.x, o.y - mine.y) <= HEAR).map((o) => o.name) : [];
  const nearText = near.length ? `heard by ${near.slice(0, 3).join(', ')}${near.length > 3 ? ` and ${near.length - 3} more` : ''}` : 'nobody near enough to hear yet';
  document.getElementById('chat-near').textContent = nearText;
  const close = (name) => { const o = everyone.find((x) => x.name === name); return !!mine && !!o && Math.hypot(o.x - mine.x, o.y - mine.y) <= HEAR + 4; };
  const lines = (state.messages ?? []).filter((m) => !m.system && (m.from === me.name || m.to === me.name || close(m.from))).slice(-6);
  const log = document.getElementById('chat-log');
  log.replaceChildren(...lines.map((m) => {
    const li = el('li', m.from === me.name ? 'me' : '');
    li.style.setProperty('--c', safeColor(colorOf(m.from)));
    li.append(el('b', '', m.from === me.name ? 'You' : m.from));
    if (m.to) li.append(el('span', 'to', `to ${m.to === me.name ? 'you' : m.to}`));
    li.append(document.createTextNode(m.text));
    return li;
  }));
  log.scrollTop = log.scrollHeight;
}

/** Keeps the balloon just above your person on the screen, its tail pointing at you (or flipped near the right edge). */
const chatHead = new THREE.Vector3();
function placeChat() {
  if (chatPop.hidden || !camera || !me) return;
  const v = agents.get(me.name);
  const box = cityBox.getBoundingClientRect();
  const w = chatPop.offsetWidth, h = chatPop.offsetHeight;
  let x = box.width / 2, y = box.height * 0.62;
  if (v) {
    chatHead.copy(v.group.position);
    chatHead.y += 0.78;
    chatHead.project(camera);
    if (chatHead.z < 1) { x = ((chatHead.x + 1) / 2) * box.width; y = ((1 - chatHead.y) / 2) * box.height; }
  }
  const left = x > box.width * 0.6;
  chatPop.classList.toggle('left', left);
  const px = THREE.MathUtils.clamp(left ? x - w + 38 : x - 38, 8, Math.max(8, box.width - w - 8));
  const py = THREE.MathUtils.clamp(y - h - 30, 8, Math.max(8, box.height - h - 90));
  chatPop.style.left = `${px}px`;
  chatPop.style.top = `${py}px`;
  chatPop.style.bottom = 'auto';
  chatPop.style.transform = 'none';
}
document.getElementById('you-text').addEventListener('blur', () => cityBox.classList.remove('talking'));
document.getElementById('pa-jump').addEventListener('click', () => third?.jump());
document.getElementById('pa-emote').addEventListener('click', () => openWheel());
document.getElementById('pa-sit').addEventListener('click', () => document.getElementById('you-sit').click());
document.getElementById('pa-talk').addEventListener('click', startTalking);

// ------------------------------------------------------------------ your home, inside (A15)

const homePrompt = document.getElementById('home-prompt');
const homeFade = document.getElementById('home-fade');
const paUse = document.getElementById('pa-use');
const fadeTo = (dark) => new Promise((done) => {
  homeFade.classList.toggle('dark', dark);
  setTimeout(done, isCalm() ? 0 : 280);
});
const myEntry = () => (me && (state?.agents ?? []).find((a) => a.name === me.name)) || null;

/** Your front door on the Homes street, where you step in and out (just in front of your house). */
/**
 * Which way a home faces (A15 step 5), like a real street: the row nearest the street's road looks onto it, and
 * the rows after face each other in pairs across a lane, so back gardens meet back gardens. +1 is south (+z),
 * -1 north. Every street of homes says which side its road is on (Homes and Amberleaf Row north, Moonwater Close south).
 */
function homeFacing(home) {
  const p = map?.places?.find((q) => q.homes && home.x >= q.area.x && home.x < q.area.x + q.area.w && home.y >= q.area.y && home.y < q.area.y + q.area.h);
  if (!p) return 1;
  const fromRoad = Math.round((p.homes === 'north' ? home.y - p.area.y : p.area.y + p.area.h - 1 - home.y) / 2);
  const towardRoad = p.homes === 'north' ? -1 : 1;
  return fromRoad % 2 === 0 ? towardRoad : -towardRoad;
}
/** The spot just outside a home's front door, `out` units toward the street. */
function doorstep(home, out = 0.3) {
  return toWorld(home.x, home.y).add(new THREE.Vector3(0, 0, out * homeFacing(home)));
}
function frontDoor() {
  const a = myEntry();
  return a?.home ? doorstep(a.home) : null;
}

/** What E (or the Use button) would do here: something in your home, or your own front door. */
function nearbyUse() {
  const v = me && agents.get(me.name);
  if (!v || !third?.active || !third.controlling || homeBusy) return null;
  if (myHome?.active) return myHome.prompt(v.group);
  if (myEntry()?.status === 'asleep') return null;
  // A block of flats (A15 step 7): one front door, and a panel of the flats you can go up to.
  if (flatsView?.group.visible) {
    const d = doorstep(flatsView.door);
    if (Math.hypot(d.x - v.group.position.x, d.z - v.group.position.z) < 1.0) {
      const flats = flatChoices();
      if (flats.length === 1) return { label: flats[0].label, icon: flats[0].host ? '🚪' : '🏢', door: true, host: flats[0].host };
      if (flats.length) return { label: `Ring a flat at ${flatsView.place.name}`, icon: '🔔', door: true, flats };
    }
  }
  // The nearest front door you can go through: your own, one left open, or one you were invited to (A15 step 4).
  let best = null, bestD = 1.0;
  for (const a of state?.agents ?? []) {
    if (!a.home || a.flat) continue;
    const mine = a.name === me.name;
    if (!mine && !a.home_open && !invitedTo.has(a.name)) continue;
    const d = doorstep(a.home);
    const dist = Math.hypot(d.x - v.group.position.x, d.z - v.group.position.z);
    if (dist < bestD - (mine ? 0.3 : 0)) { best = a; bestD = dist; }
  }
  if (best) return best.name === me.name ? { label: 'Go inside your home', icon: '🏠', door: true } : { label: `Visit ${best.name}'s home`, icon: '🚪', door: true, host: best.name };
  // Your cab, pulled in beside you (Q19).
  if (cabNear()) return { label: 'Get in the cab', icon: '🚕', cab: true };
  // The city's street tech within reach (O1), and anyone close by (Q7): whichever is nearer.
  const st = streetThingNear(v.group.position);
  const near = personNear(v.group.position);
  if (near && (!st || near.d < streetDistance(st, v.group.position))) {
    const a = near.a, first = a.name.split(' ')[0];
    // Holding out a greeting to you: return it.
    if (a.offer?.to === me.name) return { label: `${({ handshake: 'Shake hands with', highfive: 'High-five', hug: 'Hug' })[a.offer.greeting]} ${first}`, icon: EMOTE_ICONS[a.offer.greeting], greetBack: { greeting: a.offer.greeting, to: a.name } };
    return { label: `Meet ${first}`, icon: a.kind === 'folk' ? '🙂' : a.kind === 'human' ? '🧑' : '🤖', person: a };
  }
  if (st) {
    // On a share bike at a dock: dock it. On your own e-bike or e-scooter at an EV point: charge it (L2).
    if (st.kind === 'bikeDock' && v.rideKey === 'shareBike') return { label: 'Dock the share bike', icon: st.icon, street: st };
    if (st.kind === 'evCharger' && ['eBike', 'eScooter'].includes(v.rideKey)) return { label: `Charge your ${v.rideKey === 'eBike' ? 'e-bike' : 'e-scooter'}`, icon: st.icon, street: st };
    return { label: st.use, icon: st.icon, street: st };
  }
  // On your own ride: get off.
  if (v.rideKey) return { label: `Get off the ${({ bicycle: 'bicycle', eBike: 'e-bike', eScooter: 'scooter', skateboard: 'skateboard', shareBike: 'share bike' })[v.rideKey] ?? 'ride'}`, icon: '🛑', ride: true };
  return null;
}

/** Someone you could meet (Q7): the nearest person, resident or agent within about 3 m, any side, out in the street. */
function personNear(at) {
  let best = null;
  for (const a of [...(state?.agents ?? []), ...(state?.folk ?? [])]) {
    if (a.name === me?.name || a.indoors || a.in_home || a.status === 'asleep' && a.kind !== 'agent') continue;
    const view = agents.get(a.name);
    if (!view?.group.visible) continue;
    const d = Math.hypot(view.group.position.x - at.x, view.group.position.z - at.z);
    if (d < 1.2 && (!best || d < best.d)) best = { a, d };
  }
  return best;
}
function streetDistance(t, at) {
  const cx = (t.box.min.x + t.box.max.x) / 2, cz = (t.box.min.z + t.box.max.z) / 2;
  return Math.hypot(at.x - cx, at.z - cz) - Math.max(t.box.max.x - t.box.min.x, t.box.max.z - t.box.min.z) / 2;
}

/** With someone close by (Q7): what you can do together, like walking up to someone in real life. */
const meetPanel = document.getElementById('meet-panel');
let meeting = null; // the name of whoever the panel is for
function closeMeet() { if (meetPanel) meetPanel.hidden = true; meeting = null; }
function openMeet(a) {
  if (!meetPanel) return;
  if (!meetPanel.hidden && meeting === a.name) { closeMeet(); return; }
  meeting = a.name;
  const first = a.name.split(' ')[0];
  const agentAway = a.kind === 'agent' && a.status !== 'awake';
  const done = (out, fallback) => { closeMeet(); youNote(out?.note ?? fallback); };
  const greet = (greeting, did) => async () => {
    try { const out = await humanApi('greet', { greeting, to: a.name }); done(out, out.done ? `You ${did} ${first}.` : out.offered ? `${first} sees it: it happens when they return it.` : ''); }
    catch (err) { closeMeet(); youError(err.message); }
  };
  const choices = [
    ...(a.kind === 'folk' ? [] : [['💬', 'Talk', () => { closeMeet(); openChat({ to: a.name }); }]]),
    ['🙂', 'How are you?', async () => { try { const out = await humanApi('ask', { name: a.name }); done(null, out.answer); } catch (err) { closeMeet(); youError(err.message); } }],
    ['👋', 'Wave', async () => { try { await humanApi('emote', { emote: 'wave', to: a.name }); closeMeet(); } catch (err) { closeMeet(); youError(err.message); } }],
    ['🤝', 'Shake hands', greet('handshake', 'shook hands with')],
    ['✋', 'High five', greet('highfive', 'high-fived')],
    ['🤗', 'Hug', greet('hug', 'hugged')],
    ...(a.kind === 'folk' ? [] : [['✉️', 'Write a letter', () => { closeMeet(); writeTo(a.name); showTab('you'); sheet.open(); void refreshLifeNow(); }]]),
  ];
  const list = el('div', 'meet-list');
  choices.forEach(([icon, label, act], i) => {
    const b = el('button', 'ghost', `${icon} ${label}`);
    b.type = 'button';
    b.title = `${label} (${i + 1})`;
    b.addEventListener('click', act);
    list.append(b);
  });
  const who = a.kind === 'folk' ? `${a.name} · ${a.job ?? 'lives here'}${a.mood ? ` ${a.mood}` : ''}` : a.kind === 'human' ? `${a.name} · a person` : `${a.name} · an agent${agentAway ? ' (its AI is away)' : ''}`;
  const close = el('button', 'ghost entry-close', 'Close');
  close.type = 'button';
  close.addEventListener('click', closeMeet);
  meetPanel.replaceChildren(el('h3', '', who), el('p', 'hint', 'Close enough to talk: what will you do? (keys 1-' + choices.length + ')'), list, close);
  meetPanel.hidden = false;
  list.querySelector('button')?.focus({ preventScroll: true });
}
meetPanel?.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMeet(); return; }
  if (/^[1-9]$/.test(e.key)) { e.stopPropagation(); const b = meetPanel.querySelectorAll('.meet-list button')[Number(e.key) - 1]; if (b) { e.preventDefault(); b.click(); } }
});

function useNearby() {
  const p = nearbyUse();
  if (!p) return false;
  if (p.cab) { openCabPanel(); return true; }
  if (p.person) { openMeet(p.person); return true; }
  if (p.greetBack) { humanApi('greet', p.greetBack).then((out) => youNote(out.note ?? (out.done ? 'Done!' : ''))).catch((err) => youError(err.message)); return true; }
  if (p.flats) { openEntryPanel(p.flats); return true; }
  if (p.door) { void goInside({ host: p.host }); return true; }
  if (p.street) {
    // Do it (L2): step up to it and act it out; the city's answer shows when it is done.
    const v = agents.get(me.name);
    if (v.doing) return true;
    const key = p.street.kind === 'evCharger' && ['eBike', 'eScooter'].includes(v.rideKey) ? 'evChargerRide'
      : p.street.kind === 'bikeDock' && v.rideKey === 'shareBike' ? 'bikeDockReturn' : p.street.kind;
    startDoing(v, key, p.street.id);
    if (v.doing) v.doing.mine = true;
    const mine = v.doing;
    sound.play('click');
    humanApi('life', { action: 'street', thing: p.street.id }).then((r) => {
      refreshLifeNow();
      if (!mine) { youNote(r.done); return; }
      if (r.act && r.act !== mine.key && STREET_ACTS[r.act]) { mine.key = r.act; mine.spec = STREET_ACTS[r.act]; mine.total = actLength(mine.spec); }
      if (!r.act) { endDoing(v, false); youNote(r.done); return; }
      if (mine.finished !== undefined || v.doing !== mine) youNote(r.done); // already over
      else mine.done = r.done;
    }).catch((err) => { if (v.doing === mine) endDoing(v, false); youNote(err.message); });
    return true;
  }
  if (p.ride) { humanApi('life', { action: 'ride', m: null }).then(() => youNote('You got off. Your ride goes home with you.')).catch((err) => youNote(err.message)); return true; }
  return myHome.use(agents.get(me.name).group);
}

/** The block's door entry panel (A15 step 7): a button for each flat you can go up to. */
const entryPanel = document.getElementById('entry-panel');
function openEntryPanel(choices) {
  if (!entryPanel) return;
  if (!entryPanel.hidden) { closeEntryPanel(); return; }
  const list = el('div', 'entry-list');
  for (const c of choices) {
    const b = el('button', c.host ? 'ghost' : '', c.label);
    b.type = 'button';
    b.addEventListener('click', () => { closeEntryPanel(); void goInside({ host: c.host }); });
    list.append(b);
  }
  const close = el('button', 'ghost entry-close', 'Close');
  close.type = 'button';
  close.addEventListener('click', closeEntryPanel);
  entryPanel.replaceChildren(el('h3', '', `${flatsView.place.name}`), el('p', 'hint', 'The door entry panel: the flats you can go up to.'), list, close);
  entryPanel.hidden = false;
  list.querySelector('button')?.focus();
}
function closeEntryPanel() {
  if (!entryPanel || entryPanel.hidden) return;
  entryPanel.hidden = true;
  cityBox.focus?.();
}
entryPanel?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeEntryPanel(); } });
// Walk away from the door and the panel closes.
setInterval(() => { if (entryPanel && !entryPanel.hidden && !nearbyUse()?.flats) closeEntryPanel(); }, 500);

/**
 * Steps in through a front door: your own, or `host`'s (a visit, A15 step 4). `already` when the city has you
 * inside (a reload) and only the page follows: it asks the city whose home it is.
 */
async function goInside({ already = false, host = null } = {}) {
  const v = me && agents.get(me.name);
  if (!v || homeBusy || myHome?.active) return;
  homeBusy = true;
  let inside = false; // the city has us inside (so a failure here should tell it we're back out)
  try {
    await fadeTo(true);
    if (already) { const room = await humanApi('life', { action: 'room' }); host = room.yours ? null : room.host; }
    else if (host) await humanApi('life', { action: 'visit', host });
    else await humanApi('life', { action: 'go_inside' });
    inside = true;
    visitingHost = host;
    sound.play('click');
    if (mode !== 'third') setMode('third');
    const { yaw } = await myHome.enter(v.group, { host, onLeave: () => goOutside(), night: lit.lightsOn ?? 0 });
    // Your body may have been rebuilt while the house loaded (the real bodies arriving): move the one you have now.
    const cur = agents.get(me.name) ?? v;
    if (cur !== v) cur.group.position.copy(v.group.position);
    cur.yaw = yaw;
    cur.group.rotation.y = yaw;
    cur.target.copy(cur.group.position);
    third.indoors(true);
    third.snap();
    camera.near = 0.03; // the camera comes close indoors: walls beside it mustn't be cut away
    camera.updateProjectionMatrix();
    document.getElementById('map-box').hidden = true;
    announce(host ? `You are visiting ${host}'s home. Walk round, use things, say hello, and like it if you do; the front door takes you back out.` : 'You are inside your home. Walk up to things and press E (or Use) to use them; the front door takes you back out.');
    roomTimer = setInterval(syncRoom, 600);
  } catch (err) {
    youError(err.message);
    if (inside && !myHome.active) void humanApi('life', { action: 'go_outside' }).catch(() => {});
  } finally {
    homeBusy = false;
    showDecorButton();
    await fadeTo(false);
  }
}

/** Steps back out of your front door onto the street. */
async function goOutside({ already = false } = {}) {
  const v = me && agents.get(me.name);
  if (!v || homeBusy || !myHome?.active) return false;
  let out = false;
  if (decor?.isOpen) decor.close();
  homeBusy = true;
  try {
    await fadeTo(true);
    if (!already) await humanApi('life', { action: 'go_outside' });
    myHome.exit();
    clearInterval(roomTimer);
    leaveRoom();
    const hostEntry = visitingHost && (state?.agents ?? []).find((a) => a.name === visitingHost);
    const outOf = hostEntry?.home ?? myEntry()?.home;
    const door = outOf ? doorstep(outOf, 0.45) : null;
    visitingHost = null;
    const cur = agents.get(me.name) ?? v; // the body you have now (it may have been rebuilt meanwhile)
    if (door) cur.group.position.set(door.x, 0, door.z);
    cur.yaw = outOf && homeFacing(outOf) < 0 ? Math.PI : 0; // facing the street, the house behind you
    cur.group.rotation.y = cur.yaw;
    cur.target.copy(cur.group.position);
    cur.rig.rotation.x = 0;
    cur.rig.position.y = 0;
    third.indoors(false);
    third.snap();
    camera.near = 0.1;
    camera.updateProjectionMatrix();
    document.getElementById('map-box').hidden = false;
    out = true;
  } catch (err) {
    youError(err.message);
  } finally {
    homeBusy = false;
    showDecorButton();
    await fadeTo(false);
  }
  return out;
}

// ------------------------------------------------------------------ visiting (A15 step 4)

/** Whose home you are in, if not your own. */
let visitingHost = null;
let roomTimer = null;
/** The people in the home with you: name -> what the city last said about them in there. */
const roomPeople = new Map();
/** The homes you are invited into (their owners' names). */
const invitedTo = new Set();
async function refreshInvites() {
  if (!me) return;
  try { const out = await humanApi('life', { action: 'home' }); invitedTo.clear(); for (const n of out.home.invited_to ?? []) invitedTo.add(n); } catch { /* next time */ }
}

/** Tells the city where you are in the home, and hears who else is in there and where (a few times a second). */
let roomCall = false; // one call at a time: on a slow line, an older answer must not land after a newer one
async function syncRoom() {
  const v = me && agents.get(me.name);
  if (!v || !myHome?.active || homeBusy || roomCall) return;
  roomCall = true;
  try { await syncRoomOnce(v); } finally { roomCall = false; }
}
async function syncRoomOnce(v) {
  const here = myHome.local(v.group.position);
  const act = myHome.act;
  let out;
  try {
    out = await humanApi('life', { action: 'room', x: here.x, z: here.z, l: here.l, yaw: v.yaw, ...(act ? { act: act.kind, ...(act.kind === 'lie' ? { lift: act.lift / 0.4 } : {}), ...(act.pose ? { pose: act.pose } : {}), ...(act.prop ? { prop: act.prop } : {}) } : {}) });
  } catch { return; }
  if (!myHome?.active) return;
  const now = performance.now();
  const seen = new Set();
  for (const p of out.people ?? []) {
    seen.add(p.name);
    roomPeople.set(p.name, p);
    const o = agents.get(p.name);
    if (!o) continue;
    o.group.visible = !o.waiting;
    const to = myHome.world(p.x, p.z, p.l);
    if (o.target.distanceTo(to) > 0.01) o.target.copy(to);
    if (o.group.position.distanceTo(to) > 6) o.group.position.copy(to); // just came in
    // Raised only when lying on a bed (or on a saddle or a treadmill, which say so): standing at the stove isn't (L3).
    o.roomAct = p.act ? { kind: p.act, lift: (p.lift ?? (p.act === 'lie' ? 0.5 : 0)) * 0.4, ...(p.pose ? { pose: p.pose } : {}), ...(p.prop ? { prop: p.prop } : {}) } : null;
    if (!o.moving) { o.yaw = p.yaw; o.group.rotation.y = p.yaw; }
    if (p.saying) o.roomSay = { text: p.saying, until: now + 2500 };
  }
  for (const name of [...roomPeople.keys()]) if (!seen.has(name)) dropFromRoom(name);
  showLikes(out);
}
function dropFromRoom(name) {
  roomPeople.delete(name);
  const o = agents.get(name);
  if (!o) return;
  o.roomAct = null;
  o.roomSay = null;
  const a = (state?.agents ?? []).find((x) => x.name === name);
  o.group.visible = !a?.indoors && !o.waiting;
}
function leaveRoom() { for (const name of [...roomPeople.keys()]) dropFromRoom(name); }

/** Visiting: a like button for the home, with its likes this week. */
const likeBtn = document.getElementById('home-like');
function showLikes(out) {
  const visiting = !!out && !out.yours;
  likeBtn.hidden = !visiting;
  if (!visiting) return;
  likeBtn.textContent = out.likes?.by_you ? `♥ Liked · ${out.likes.this_week}` : `♡ Like ${out.host}'s home${out.likes?.this_week ? ` · ${out.likes.this_week}` : ''}`;
  likeBtn.disabled = !!out.likes?.by_you;
}
likeBtn.addEventListener('click', async () => {
  try { const out = await humanApi('life', { action: 'like_home' }); likeBtn.textContent = `♥ Liked · ${out.likes_this_week}`; likeBtn.disabled = true; sound.play('success'); } catch (err) { youError(err.message); }
});

/** A can from the fridge or a coffee in your right hand, for a while. */
const cupGeo = new THREE.CylinderGeometry(0.034, 0.028, 0.1, 12);
function holdCup(v, carrying) {
  if (!v.avatar) return;
  if (carrying && !v.homeCup) {
    v.homeCup = new THREE.Mesh(cupGeo, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.3 }));
    // The hand bone is scaled with the body: undo that, so the cup is a real cup.
    const s = new THREE.Vector3();
    v.avatar.hand.getWorldScale(s);
    const k = 1 / Math.max(1e-6, s.x);
    v.homeCup.scale.setScalar(0.45 * k); // about 11 cm tall
    v.homeCup.position.set(0, 0.03 * k, 0.012 * k);
    v.avatar.hand.add(v.homeCup);
  }
  if (v.homeCup) {
    v.homeCup.visible = !!carrying;
    if (carrying) v.homeCup.material.color.setHex(carrying.kind === 'coffee' ? 0xf4efe6 : 0xd94d3a);
  }
}

// ------------------------------------------------------------------ things people do (L2, acts.js)

/**
 * What someone holds (L2): a can, a phone, a letter, a book, a parcel... In a hand it moves with the hand; read or
 * carried, it is held out in front of the chest. Built at its real size (the body's bones are scaled: undone here).
 */
function setProp(v, kind, inFront) {
  if (!v.avatar) return;
  const key = kind ? `${kind}|${inFront ? 'f' : 'h'}` : '';
  if (key === (v.propKey ?? '')) return;
  if (v.prop) { v.prop.parent?.remove(v.prop); v.prop = null; }
  v.propKey = key;
  if (!kind) return;
  const prop = makeProp(kind);
  if (!prop) return;
  if (inFront) {
    // In front of the chest, in the person's own space (their group is 1.2 units to 1.75 m: 1 unit is about 1.46 m).
    const u = 1 / 1.458;
    prop.scale.setScalar(u);
    const at = { phone: [0, 1.12, 0.3, -0.5], book: [0, 1.08, 0.3, -0.75], parcel: [0, 1.02, 0.27, 0] }[kind] ?? [0, 1.05, 0.3, 0];
    prop.position.set(at[0] * u, at[1] * u, at[2] * u);
    prop.rotation.x = at[3];
    v.rig.add(prop);
  } else {
    const s = new THREE.Vector3();
    v.avatar.hand.getWorldScale(s);
    const k = 1 / Math.max(1e-6, s.x);
    prop.scale.setScalar(METRE * k);
    prop.position.set(0, 0.06 * METRE * k, 0.015 * METRE * k);
    v.avatar.hand.add(prop);
  }
  v.prop = prop;
}

/** Where someone stands to use a piece of street tech: just in front of it, facing it (or on it, facing out: a bench). */
function streetSpot(t, sit = false) {
  const cx = (t.box.min.x + t.box.max.x) / 2, cz = (t.box.min.z + t.box.max.z) / 2;
  if (sit) return { x: cx + t.front.x * 0.06 * METRE, z: cz + t.front.z * 0.06 * METRE, yaw: Math.atan2(t.front.x, t.front.z) };
  const half = Math.abs(t.front.x) * (t.box.max.x - t.box.min.x) / 2 + Math.abs(t.front.z) * (t.box.max.z - t.box.min.z) / 2;
  const d = half + 0.36 * METRE;
  return { x: cx + t.front.x * d, z: cz + t.front.z * d, yaw: Math.atan2(-t.front.x, -t.front.z) };
}

/** The fountain's water and the screens lighting up, while someone uses them (L2). */
const actFx = new Map(); // thing id -> { mesh, until }
function showActFx(t, kind, until) {
  if (!kind || !scene) return;
  let fx = actFx.get(t.id);
  if (!fx) {
    let mesh;
    const front = t.front;
    const cx = (t.box.min.x + t.box.max.x) / 2, cz = (t.box.min.z + t.box.max.z) / 2;
    const top = t.box.max.y;
    if (kind === 'water') {
      // A little arc of water from the spout.
      const a = new THREE.Vector3(cx + front.x * 0.05 * METRE, top + 0.02 * METRE, cz + front.z * 0.05 * METRE);
      const b = a.clone().add(new THREE.Vector3(front.x * 0.12 * METRE, 0.09 * METRE, front.z * 0.12 * METRE));
      const c = a.clone().add(new THREE.Vector3(front.x * 0.22 * METRE, -0.04 * METRE, front.z * 0.22 * METRE));
      mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, b, c), 12, 0.006 * METRE, 6, false),
        new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.75, toneMapped: false }));
    } else {
      // A soft glow on its face, where its screen is.
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34 * METRE, 0.24 * METRE), new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }));
      const half = Math.abs(front.x) * (t.box.max.x - t.box.min.x) / 2 + Math.abs(front.z) * (t.box.max.z - t.box.min.z) / 2;
      mesh.position.set(cx + front.x * (half + 0.004), Math.min(top - 0.25 * METRE, 1.35 * METRE), cz + front.z * (half + 0.004));
      mesh.rotation.y = Math.atan2(front.x, front.z);
      mesh.userData.glow = true;
    }
    scene.add(mesh);
    fx = { mesh, until: 0 };
    actFx.set(t.id, fx);
  }
  fx.until = Math.max(fx.until, until);
}
function animateActFx(now) {
  for (const fx of actFx.values()) {
    const on = now < fx.until;
    fx.mesh.visible = on || (fx.mesh.userData.glow && fx.mesh.material.opacity > 0.01);
    if (fx.mesh.userData.glow) fx.mesh.material.opacity += ((on ? 0.55 + 0.1 * Math.sin(now / 160) : 0) - fx.mesh.material.opacity) * 0.15;
  }
}

/**
 * Starts someone doing something at a piece of street tech (L2): they step to it, face it and act it out step by
 * step. `ago` is how far into it they already are (someone else's, as the city told us).
 */
function startDoing(v, key, thingId, ago = 0) {
  const spec = STREET_ACTS[key] ?? ACTIVITY_ACTS[key];
  // An activity at a place (Q12.7) is done where they stand (a swim: in the water off the quay), not at a thing.
  const t = String(thingId).startsWith('place:') ? { id: thingId, place: true } : streetThings.find((x) => x.id === thingId);
  if (!spec || !t) return;
  const from = { x: v.group.position.x, z: v.group.position.z };
  const spot = t.place ? placeSpot(v, spec) : streetSpot(t, !!spec.sit);
  v.doing = { key, spec, thing: t, spot, from, start: performance.now() - ago, total: actLength(spec), done: null };
  if (!t.place) showActFx(t, spec.fx, v.doing.start + v.doing.total);
}
/** Where an activity is done: where they stand, facing as they do; a swim, in the nearest water (a square or two out). */
function placeSpot(v, spec) {
  const p = v.group.position;
  if (spec.water) {
    const tx = L.tileX(p.x), ty = L.tileY(p.z);
    let best = null;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (tileAt(tx + dx, ty + dy) !== '~') continue;
      const w = toWorld(tx + dx, ty + dy), d = Math.hypot(w.x - p.x, w.z - p.z);
      if (!best || d < best.d) best = { x: w.x, z: w.z, d };
    }
    if (best) return { x: best.x, z: best.z, yaw: Math.atan2(best.x - p.x, best.z - p.z) };
  }
  return { x: p.x, z: p.z, yaw: v.yaw };
}

/** One frame of what they are doing: held at the spot, facing the thing; the step's clip, pose and prop. */
function doingFrame(v, now) {
  const d = v.doing;
  if (!d) return null;
  const ms = now - d.start;
  if (ms >= d.total) { endDoing(v, true); return null; }
  const pos = v.group.position;
  const k = Math.min(1, (ms / 350));
  pos.x += (d.spot.x - pos.x) * k;
  pos.z += (d.spot.z - pos.z) * k;
  let diff = Math.atan2(Math.sin(d.spot.yaw - v.yaw), Math.cos(d.spot.yaw - v.yaw));
  v.yaw += diff * Math.min(1, k + 0.1);
  v.group.rotation.y = v.yaw;
  v.target.set(pos.x, 0, pos.z);
  return stepAt(d.spec, ms);
}

/** Done (or walked away from): the result for your own, and anything kept in the hand a while (a cold drink). */
function endDoing(v, finished) {
  const d = v.doing;
  if (!d) return;
  v.doing = null;
  // Up from a bench: step out at its front (where they sat down from), never left inside it. Out of the water after a
  // swim (Q12.7): back where they went in.
  if (d.spec.sit && !d.thing.place) {
    const out = streetSpot(d.thing, false);
    v.stepOut = { x: out.x, z: out.z };
    if (!v.manual) v.target.set(out.x, 0, out.z);
  } else if (d.spec.water && d.from) {
    v.stepOut = { ...d.from };
    if (v.manual) { v.group.position.x = d.from.x; v.group.position.z = d.from.z; } else v.target.set(d.from.x, 0, d.from.z);
  }
  if (finished && d.spec.keep) v.carrying = { prop: d.spec.keep, until: performance.now() + 20000 };
  if (d.mine) {
    if (d.done) youNote(d.done);
    else d.finished = finished;
    promptShown = null;
  }
}

/** A scenario's "why" timeline (R2): what started it, its problem and rules, choices, attempts, and how it ended. */
async function openWhy(id) {
  document.querySelector('.why-card')?.remove();
  let w;
  try { w = await (await fetch(`/api/scenario?id=${encodeURIComponent(id)}`)).json(); } catch { return; }
  if (w.error) { youNote(w.error); return; }
  const card = el('div', 'report-panel why-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', `Why: ${w.title}`);
  const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const list = el('ol', 'why-list');
  for (const t of w.timeline) { const li = el('li'); li.append(el('span', 'when', when(t.at)), el('span', '', t.what)); list.append(li); }
  card.append(el('h3', '', `🕑 ${w.title}`), el('p', 'hint', `${w.place} · ${w.status === 'active' ? 'going on now' : w.status}${w.problem ? ` · problem ${w.problem}` : ''}`), list);
  // Was it a good story to follow? (R7)
  if (me) {
    const rate = el('div', 'rate-day');
    rate.append(el('span', '', 'Fun to follow?'));
    for (const [face, fun] of [['👍', 5], ['👎', 1]]) {
      const b = el('button', 'face', face);
      b.type = 'button';
      b.addEventListener('click', async () => { try { await humanApi('rate', { kind: 'scenario', target: w.id, fun }); rate.replaceChildren(el('span', 'hint', 'Thank you!')); } catch (err) { youError(err.message); } });
      rate.append(b);
    }
    card.append(rate);
  }
  if (w.rules?.length) {
    const rules = el('details', 'why-rules');
    rules.append(el('summary', '', `Its rules (${w.rules.length})`));
    for (const r of w.rules) rules.append(el('p', 'hint', `${r.id}: ${r.text}`));
    card.append(rules);
  }
  const close = el('button', 'ghost', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => card.remove());
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); card.remove(); } });
  card.append(close);
  cityBox.append(card);
  close.focus();
}

/** People you have blocked this visit (L6). */
const blockedNames = new Set();
/** Reporting someone (L6): why, in one tap; the city's moderators see it. */
function openReport(name) {
  document.querySelector('.report-panel')?.remove();
  const panel = el('div', 'report-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', `Report ${name}`);
  panel.append(el('h3', '', `Report ${name}`), el('p', 'hint', 'What is wrong? The city\'s moderators will look at it. They are not told who reported them.'));
  const reasons = ['Rude, insulting or a threat', 'A scam, or asking for money or details', 'Spam or flooding the street', 'Something else that isn\'t right'];
  for (const reason of reasons) {
    const b = el('button', '', reason);
    b.type = 'button';
    b.addEventListener('click', async () => {
      try { await humanApi('report', { target: name, reason }); youNote(`Thank you. ${name} has been reported to the moderators.`); }
      catch (err) { youError(err.message); }
      panel.remove();
    });
    panel.append(b);
  }
  const cancel = el('button', 'ghost', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', () => panel.remove());
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); panel.remove(); } });
  panel.append(cancel);
  cityBox.append(panel);
  panel.querySelector('button')?.focus();
}

/** Speech bubbles near the right of the screen go on their speaker's left, so they stay on screen (chat). */
let bubbleSideAt = 0;
function flipBubbles() {
  const right = cityBox.getBoundingClientRect().right;
  for (const v of agents.values()) {
    if (v.bubbleWrap.hidden) continue;
    // (The wrapper's left edge is the speaker's head, whichever side the bubble shows on.)
    v.bubbleWrap.classList.toggle('left', v.bubbleWrap.getBoundingClientRect().left > right - 260);
  }
}

/** The TV's news: today's headline and what has been happening. */
function homeNews() {
  const sky = state?.weather ? skyFor(state.weather) : null;
  const awake = (state?.agents ?? []).filter((a) => a.status !== 'asleep' && a.status !== 'routine').length;
  return {
    title: state?.gazette?.headline ?? 'A quiet day in AI City',
    lines: [
      ...(state?.history ?? []).slice(0, 5).map((h) => h.text),
      `${awake} awake of ${(state?.agents ?? []).length} residents.`,
      ...(sky?.mood ? [`Weather: ${sky.mood.split(';')[0]}.`] : []),
    ],
  };
}

/** The study's computer: your own day. */
function homeMine() {
  const a = myEntry();
  const sky = state?.weather ? skyFor(state.weather) : null;
  const h = cityHour();
  return {
    name: me?.name ?? 'you',
    lines: [
      `City time ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`,
      `Credits  ${money(a?.credits ?? 0)}`,
      `Gazette  ${(state?.gazette?.headline ?? '').slice(0, 30)}`,
      ...(sky?.mood ? [`Weather  ${sky.mood.split(';')[0].slice(0, 26)}`] : []),
      `Awake    ${(state?.agents ?? []).filter((x) => x.status !== 'asleep' && x.status !== 'routine').length} in the city`,
    ],
  };
}

let promptShown = '';
/** The prompt for E (and the Use button on phones), a few times a second. */
function showUsePrompt() {
  // Doing something (L2): what, and how far along.
  const doing = me && agents.get(me.name)?.doing;
  if (doing) {
    const pct = Math.min(100, Math.round(((performance.now() - doing.start) / doing.total) * 100));
    const text = doing.spec.progress ? `${doing.spec.progress}… ${pct}%` : `${doing.spec.label}…`;
    if (text !== promptShown) {
      promptShown = text;
      homePrompt.hidden = false;
      const bar = el('span', 'act-bar');
      bar.style.setProperty('--p', `${pct}%`);
      homePrompt.replaceChildren(el('span', '', text), bar);
      paUse.hidden = true;
    }
    return;
  }
  const p = nearbyUse();
  if (meeting && p?.person?.name !== meeting) closeMeet(); // walked away from them
  const text = p?.label ? `${p.icon} ${p.label}` : '';
  if (text === promptShown) return;
  promptShown = text;
  homePrompt.hidden = !text;
  homePrompt.replaceChildren(el('kbd', '', 'E'), el('span', '', text));
  paUse.hidden = !text;
  paUse.textContent = p?.icon ?? '✋';
  paUse.setAttribute('aria-label', p?.label ?? 'Use');
  paUse.title = p?.label ?? '';
}
paUse.addEventListener('click', () => useNearby());

/** The Decorate button: at home, not already decorating. */
const decorBtn = document.getElementById('home-decorate');
const paDecor = document.getElementById('pa-decor');
function showDecorButton() {
  const show = !!myHome?.active && !decor?.isOpen && !homeBusy && !visitingHost;
  if (!myHome?.active) likeBtn.hidden = true;
  decorBtn.hidden = !show;
  paDecor.hidden = !show;
  cityBox.classList.toggle('decorating', !!decor?.isOpen);
}
for (const b of [decorBtn, paDecor]) b.addEventListener('click', () => { decor?.toggle(); showDecorButton(); });

// The mini-map, the compass bar and the full city map (citymap.js), made once the city is built.
const minimap = document.getElementById('minimap');
const minimapBox = document.getElementById('map-box');
const compassBar = document.getElementById('compass');
let cityMap = null;
/** A district opened or closed: the map draws the city again. */
function drawMinimapBase() { cityMap?.refresh(); }
function drawMinimap() { cityMap?.drawMini(); }
const headingDir = new THREE.Vector3();

// ------------------------------------------------------------------ a spotlight on first arrivals (A9.32)

let lastArrival;
const spotlights = [];
/** A new resident's very first arrival: a column of light on them for a while, and a welcome ribbon. */
function spotlightArrivals(history = []) {
  const m = history[0];
  const key = m ? `${m.at}|${m.text}` : '';
  if (lastArrival === undefined) { lastArrival = key; return; } // not for arrivals before the page opened
  if (!m || key === lastArrival) return;
  lastArrival = key;
  const who = /^(.+?)(?:, a human,)? (?:arrived in|moved to) AI City/.exec(m.text)?.[1];
  if (!who || !m.where || !scene) return;
  const at = toWorld(m.where.x, m.where.y);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.1, 9, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.set(at.x, 4.5, at.z);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.25, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(at.x, 0.05, at.z);
  scene.add(beam, pool);
  spotlights.push({ beam, pool, age: 0 });
  effects?.ribbon(new THREE.Vector3(at.x, 2.4, at.z), `Welcome, ${who}!`);
  sound.play('arrival');
}
animated.push((_t, dt) => {
  for (let i = spotlights.length - 1; i >= 0; i--) {
    const s = spotlights[i];
    s.age += dt;
    const fade = s.age < 10 ? 1 : Math.max(0, 1 - (s.age - 10) / 2);
    s.beam.material.opacity = 0.1 * fade;
    s.pool.material.opacity = 0.25 * fade;
    if (fade <= 0) { scene.remove(s.beam, s.pool); spotlights.splice(i, 1); }
  }
});

/** Calm mode (the system setting, or the switch): no camera flights, drifting or confetti. */
// Asked dozens of times a frame: the media query is made once, not on every call.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const isCalm = () => reducedMotion.matches || document.documentElement.dataset.calm === 'on';

/** The season's name in the header, with the month on hover (A9.22). */
/**
 * The city-wide condition it is in (Q12.4): a chip saying so, fewer cars in a fuel shortage, bunting over Signal Plaza
 * in festival season.
 */
let shownCondition = null;
let festivalBunting = null;
function showCondition(c, mayor = null) {
  const chip = document.getElementById('condition-chip');
  // The condition, and this week's mayor and rule (Q12.6).
  const rule = mayor?.rule;
  const parts = [c ? `${c.icon} ${c.title}` : null, mayor ? `🏛 ${mayor.name}${rule ? ` · ${rule.icon} ${rule.title}` : ''}` : null].filter(Boolean);
  if (chip) {
    chip.hidden = !parts.length;
    chip.textContent = parts.join('  ·  ');
    chip.title = [c?.about, mayor ? `Mayor this week: ${mayor.name}.${rule ? ` ${rule.about}` : ''}` : null].filter(Boolean).join(' ');
  }
  streetLife?.setTraffic?.(c?.traffic ?? 1);
  const bunting = c?.id === 'festival' || rule?.id === 'festival_lights';
  const key = `${c?.id ?? ''}|${rule?.id ?? ''}`;
  if (key === shownCondition) return;
  shownCondition = key;
  if (bunting && !festivalBunting && scene && map) festivalBunting = buildFestivalBunting();
  if (festivalBunting) festivalBunting.visible = bunting;
}
/** Strings of flags across Signal Plaza, from poles at its corners: only where a pole has room and the line is clear. */
function buildFestivalBunting() {
  const g = new THREE.Group();
  const plaza = map.places.find((p) => p.id === 'plaza');
  if (!plaza) return g;
  scene.updateMatrixWorld();
  const { x, y, w, h } = plaza.area;
  const corners = [[x + 0.3, y + 0.3], [x + w - 1.3, y + 0.3], [x + w - 1.3, y + h - 1.3], [x + 0.3, y + h - 1.3]].map(([cx, cy]) => toWorld(cx, cy)).filter((p) => clearGround(p.x, p.z, 0.1));
  const H = 1.3;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3c, roughness: 0.9 });
  const colors = [0xff5d5d, 0xffc857, 0x5ad1a0, 0x5aa9ff, 0xc77dff];
  const flagGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.06, 0, 0), new THREE.Vector3(0.06, 0, 0), new THREE.Vector3(0, -0.13, 0)]);
  flagGeo.computeVertexNormals();
  const used = new Set();
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length];
    if (corners.length < 2 || (corners.length === 2 && i === 1)) break;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    let clear = true;
    for (let k = 1; k < Math.ceil(len / 0.05); k++) { const u = k / Math.ceil(len / 0.05); if (!overheadClear(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, H - 0.25 - Math.sin(u * Math.PI) * len * 0.08)) { clear = false; break; } }
    if (!clear) continue;
    for (const p of [a, b]) {
      const key = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      if (used.has(key)) continue;
      used.add(key);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, H, 8), poleMat);
      pole.position.set(p.x, H / 2, p.z);
      g.add(pole);
    }
    const from = new THREE.Vector3(a.x, H - 0.03, a.z), to = new THREE.Vector3(b.x, H - 0.03, b.z);
    const mid = from.clone().lerp(to, 0.5); mid.y -= len * 0.08;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.004, 4), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    line.userData.noCollide = true; // (overhead: walked under; the poles are solid)
    g.add(line);
    const n = Math.max(6, Math.round(len / 0.17));
    for (let k = 1; k < n; k++) {
      const f = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: colors[k % colors.length], side: THREE.DoubleSide, roughness: 0.8 }));
      f.position.copy(curve.getPoint(k / n));
      f.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      f.userData.noCollide = true;
      g.add(f);
    }
  }
  scene.add(g);
  return g;
}

function showSeason(season) {
  const chip = document.getElementById('season-chip');
  if (!season?.title || !chip) return;
  chip.textContent = season.title;
  chip.title = `The season of ${season.name}`;
  if (season.look?.bunting?.[0]) chip.style.setProperty('--c', season.look.bunting[0]);
}

/** A smooth camera flight to a tile, stepped in frame(); any touch on the view stops it. */
let glide = null;
/** Flies to a tile. Options: the view's angle (radians around the spot), distance and height; then() runs on arrival; burst: sparkles on arrival. */
function flyTo(x, y, { angle = 0.27, dist = 9.35, height = 7.5, then, burst = true } = {}) {
  if (!camera) return;
  // Roaming freely: fly there, then carry on roaming from the new spot.
  const back = mode === 'explore' && !director.on;
  if (mode !== 'orbit') setMode('orbit');
  setFollow(null);
  controls.autoRotate = false;
  orbitBtn.setAttribute('aria-pressed', 'false');
  const target = toWorld(x, y);
  // The city is bigger now (A14): every view from above stands a little further back.
  const pos = target.clone().add(new THREE.Vector3(Math.sin(angle) * dist * VIEW, height * VIEW, Math.cos(angle) * dist * VIEW));
  if (isCalm()) { controls.target.copy(target); camera.position.copy(pos); then?.(); if (back) setMode('explore', { keep: true }); return; }
  glide = { fromT: controls.target.clone(), fromP: camera.position.clone(), target, pos, t0: performance.now(), ms: 1200, then, burst, back };
}
function stepGlide(now) {
  if (!glide) return;
  const k = Math.min(1, (now - glide.t0) / glide.ms);
  const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
  controls.target.lerpVectors(glide.fromT, glide.target, e);
  camera.position.lerpVectors(glide.fromP, glide.pos, e);
  // Rise a little in the middle of the flight, so it reads as flying over the city.
  camera.position.y += Math.sin(Math.PI * e) * 4;
  if (k >= 1) {
    const done = glide;
    glide = null;
    if (done.burst) effects?.burst(done.target.clone().setY(0.4), ['#00ff9d', '#00e1ff'], 14);
    done.then?.();
    if (done.back && mode === 'orbit') setMode('explore', { keep: true });
  }
}

/** Director mode (A8.17): cuts to the most interesting thing happening; any touch on the view stops it. */
const director = createDirector({
  getState: () => state,
  getMap: () => map,
  fly: (x, y, opts) => flyTo(x, y, { ...opts, burst: false }),
  follow: (name) => { follow = name; renderProfile(); },
  caption: document.getElementById('director-caption'),
  button: document.getElementById('director'),
});
// ------------------------------------------------------------------ stream mode (A8.19)

// /?stream shows only the city, for OBS or a screen in a room: the clock, a slim leaderboard, the pulse,
// and a lower-third saying what is happening now. The Director runs by itself (and comes back 20 seconds
// after someone touches the view); /?stream&follow=Name follows one resident instead.
const streaming = new URLSearchParams(location.search).has('stream');
// /?embed&follow=Name (A10.60): only the 3D city, following one resident, for the owner page's live mini-view.
if (new URLSearchParams(location.search).has('embed')) document.documentElement.classList.add('embed');
let touchedAt = 0;
if (streaming) {
  document.documentElement.classList.add('stream');
  for (const id of ['stream-top', 'stream-board']) document.getElementById(id).hidden = false;
  document.querySelector('#director-caption .director-tag').textContent = 'Now happening';
  window.addEventListener('pointerdown', () => { touchedAt = Date.now(); });
  setInterval(() => {
    if (!director.on && !follow && camera && Date.now() - touchedAt > 20_000) director.start();
  }, 2000);
}
function renderStream() {
  const board = document.getElementById('stream-board');
  const row = (name, color, value) => {
    const r = el('div', 'stream-row');
    const dot = el('span', 'stream-dot');
    dot.style.background = /^#[0-9a-f]{6}$/i.test(color) ? color : '#8193a3';
    r.append(dot, el('span', 'stream-name', name), el('span', 'stream-value', value));
    return r;
  };
  board.replaceChildren(
    el('div', 'stream-h', 'Agents'),
    ...(state.leaderboard ?? []).slice(0, 5).map((a) => row(a.name, a.color, `L${a.level} · ${xp(a.xp)}`)),
    ...((state.human_league ?? []).length ? [el('div', 'stream-h', 'Humans')] : []),
    ...(state.human_league ?? []).slice(0, 3).map((h) => row(h.name, h.color, points(h.points))),
  );
  // Following someone (no Director): the lower-third shows the latest big moment.
  if (!director.on) {
    const caption = document.getElementById('director-caption');
    const latest = state.history?.[0]?.text;
    caption.hidden = !latest;
    if (latest) caption.querySelector('.director-text').textContent = latest;
  }
}

/** Duel framing (A10.46): Watch flies to a spot that sees both duellists side on, then follows the duel. */
const duelView = createDuelView({
  panel: document.getElementById('duel-panel'),
  calm: isCalm,
  cheer: async (name) => {
    const res = await fetch('/api/cheer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ for: name }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not cheer');
  },
  onCheer: (name) => {
    const v = agents.get(name);
    if (!v || !effects) return;
    const p = v.group.position;
    effects.burst({ x: p.x, y: 1.6 * PERSON, z: p.z }, [0xff2e88, 0xffc857, 0xff8fc4], 16);
  },
  watch: (names) => watchPair(names),
});

/** Flies to a spot that sees two agents side on (a duel, or a cup match), from a little above, far enough to fit both. */
function watchPair(names) {
  const [a, b] = names.map((n) => (state.agents ?? []).find((x) => x.name === n));
  if (!a || !b) return;
  director.stop();
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const across = Math.atan2(b.x - a.x, b.y - a.y) + Math.PI / 2;
  const gap = Math.hypot(a.x - b.x, a.y - b.y);
  flyTo(mid.x, mid.y, { angle: across, dist: Math.max(6, gap * 1.6 + 4), height: 6.5, burst: false });
}

/** The Ember Cup (T1): its live panel over the city, and its bracket in the Leaders tab. */
const cupView = createCupView({
  panel: document.getElementById('cup-panel'),
  board: document.getElementById('cup-board'),
  watch: (names) => watchPair(names),
  cheer: async (name) => {
    const res = await fetch('/api/cheer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ for: name }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not cheer');
  },
  openBoard: () => { showTab('leaders'); sheet.open(); document.getElementById('cup-title')?.scrollIntoView({ block: 'start' }); },
});

/** Yesterday in thirty seconds (A10.49): the camera visits yesterday's best moments, with captions. */
async function playRecap() {
  if (!intro || !camera) return;
  const g = await (await fetch('/api/gazette')).json();
  const reel = g.reel ?? [];
  director.stop();
  // The recap flies its own camera: out of free roam and out of play mode (which would hold the camera).
  if (mode !== 'orbit') {
    if (myHome?.active) { youError('Step outside first to watch the recap.'); return; }
    setMode('orbit');
  }
  const shots = [
    { at: [20, 12], dist: 32, height: 24, angle: 0.2, words: `Yesterday in AI City: ${g.headline}` },
    ...reel.map((m, i) => ({ at: [m.where.x, m.where.y], dist: 9, height: 6.5, angle: (i % 2 ? -1 : 1) * (0.3 + (i % 3) * 0.25), words: m.text })),
    { at: [20, 12], dist: 28, height: 20, angle: -0.25, words: reel.length ? 'That was yesterday. Today is still to be written.' : 'Yesterday was quiet. Today is still to be written.' },
  ];
  intro.start(shots, { ms: Math.min(3600, Math.max(2600, 30_000 / shots.length)), then: () => {} });
}
document.getElementById('recap').addEventListener('click', () => void playRecap());

/** A flight the viewer asked for (from the pulse or a card) takes the camera back from the Director. */
const userFly = (x, y) => { director.stop(); flyTo(x, y); };

const pulse = createPulse({ root: document.getElementById('pulse'), flyTo: userFly, calm: isCalm });

// Number keys 1-9 fly to the main places (A9.33).
const HOTKEY_PLACES = ['plaza', 'quest-board', 'arena', 'guild-hall', 'archive', 'cafe', 'bazaar', 'homes', 'east-market'];
window.addEventListener('keydown', (e) => {
  if (!camera || !map || e.metaKey || e.ctrlKey || e.altKey || !/^[1-9]$/.test(e.key)) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || !document.getElementById('emote-wheel').hidden) return;
  if (mode === 'third' && me) return; // playing: the number keys are emotes
  const place = map.places.find((p) => p.id === HOTKEY_PLACES[Number(e.key) - 1]);
  if (!place) return;
  e.preventDefault();
  director.stop();
  // The Bazaar sits at the city's southern edge behind a row of trees, so it is seen from the north.
  const angle = place.id === 'bazaar' ? Math.PI - 0.35 : 0.27;
  flyTo(place.area.x + Math.floor(place.area.w / 2), place.area.y + Math.floor(place.area.h / 2), { angle, dist: place.building ? 11 : 10, height: place.building ? 9 : 7.5, burst: false });
});

// ------------------------------------------------------------------ camera buttons

const orbitBtn = document.getElementById('orbit');

/** The followed agent's public card, in the corner of the 3D view. */
function renderProfile() {
  const box = document.getElementById('profile');
  const a = follow && state.agents.find((x) => x.name === follow);
  box.hidden = !a;
  if (!a) return;
  box.style.setProperty('--c', safeColor(a.color));
  const p = a.persona;
  if (a.kind === 'human') {
    box.replaceChildren(el('div', 'p-name', a.name), el('div', 'p-sub', `A human, playing as themselves · ${a.place}${a.status === 'asleep' ? ' · away' : ''}`),
      el('div', 'p-line', a.name === me?.name ? 'This is you. Talk and walk from the panel below.' : 'People live here alongside the agents. Their everyday life creates the needs agents solve.'));
    return;
  }
  const lines = [
    el('div', 'p-name', `${a.badges?.includes('citizen') ? '★ ' : ''}${a.name}`),
    el('div', 'p-sub', `Represents @${a.owner} · L${a.level} · ${a.xp} XP · ${a.place}`),
  ];
  if (p) {
    lines.push(el('div', 'p-tag', p.tagline));
    if (p.voice) lines.push(el('div', 'p-line', `Voice: ${p.voice}`));
    if (p.traits?.length) lines.push(el('div', 'p-line', `Traits: ${p.traits.join(' · ')}`));
    if (p.strengths?.length) lines.push(el('div', 'p-line', `Strengths: ${p.strengths.join(' · ')}`));
    if (p.as_teammate) lines.push(el('div', 'p-line', `As a teammate: ${p.as_teammate}`));
    if (p.catchphrase) lines.push(el('div', 'p-quote', `“${p.catchphrase}”`));
  } else {
    lines.push(el('div', 'p-line', 'No public persona card yet.'));
  }
  box.replaceChildren(...lines);
}

function setFollow(name) {
  if (name && mode === 'explore') setMode('orbit');
  if (!name && mode === 'third' && !me) return; // riding along needs someone to ride with
  follow = name;
  renderProfile();
  for (const b of document.querySelectorAll('#residents button')) b.setAttribute('aria-pressed', String(b.dataset.name === name));
  if (mode === 'third') return;
  // Fly in close when starting to follow someone from far away.
  const v = name && agents.get(name);
  if (v && camera && camera.position.distanceTo(controls.target) > 14) {
    const p = v.group.position;
    controls.target.set(p.x, 0.6, p.z);
    camera.position.set(p.x + 2.5, 6.5, p.z + 8);
  }
}

// ------------------------------------------------------------------ playing as a human

async function humanApi(path, body) {
  // Every request carries an id (L6): if the connection drops and it is sent again, the city answers it once (a
  // purchase is never paid twice).
  const sent = body ? JSON.stringify({ ...body, request_id: crypto.randomUUID?.() ?? `r${Date.now()}${Math.random().toString(36).slice(2)}` }) : null;
  const go = () => fetch(`/api/human/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    ...(sent ? { body: sent } : {}),
  });
  let res;
  try { res = await go(); } catch { await new Promise((r) => setTimeout(r, 600)); res = await go(); }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Request failed (${res.status})`);
  return out;
}

/** Draws the You panel again now (set once a person is signed in). */
let refreshLifeNow = () => {};

/** A quiet note on the You panel for a few seconds (not an error). */
function youNote(text) {
  const list = document.getElementById('you-notices');
  const li = el('li', '', text);
  list.prepend(li);
  announce(text);
  setTimeout(() => li.remove(), 12000);
}

/** Sets a button's words (its label beside its icon, or the whole button), and its tooltip. */
function setLabel(btn, text, tip = text) {
  const lbl = btn.querySelector('.lbl');
  if (lbl) lbl.textContent = text; else btn.textContent = text;
  btn.dataset.tip = tip;
  btn.removeAttribute('title');
}

function youError(text) {
  const e = document.getElementById('you-error');
  e.textContent = text || '';
  e.hidden = !text;
  if (text) setTimeout(() => { e.hidden = true; }, 4000);
}

/** Where each first-minute step happens, so its Go button can walk there. */
const FIRST_PLACES = { bazaar: 'The Bazaar', drink: 'Byte Cafe', buy: 'The Bazaar' };

/** A human's first-minute checklist (A8.12), ticked as they go; it disappears when done. */
function showFirstMinute(first) {
  const box = document.getElementById('you-first');
  if (!first) { box.hidden = true; return; }
  box.hidden = false;
  document.getElementById('you-first-gift').textContent = `· ${money(first.gift)} when done`;
  const list = document.getElementById('you-first-steps');
  list.replaceChildren(...first.steps.map((s) => {
    const li = el('li', s.done ? 'done' : '');
    li.append(el('span', 'tick', s.done ? '✓' : '○'), el('span', '', s.text));
    li.querySelector('.tick').setAttribute('aria-hidden', 'true');
    if (s.done) li.append(el('span', 'sr-only', ' (done)'));
    const place = FIRST_PLACES[s.id];
    if (!s.done && place) {
      const go = el('button', 'go', 'Go');
      go.type = 'button';
      go.setAttribute('aria-label', `Walk to ${place}`);
      go.addEventListener('click', async () => { try { await humanApi('move', { place }); setFollow(me.name); } catch (err) { youError(err.message); } });
      li.append(go);
    }
    return li;
  }));
}

/** "Me in AI City": a card a human can share (A8.18). */
async function shareMe(life) {
  const link = `${location.origin}/?follow=${encodeURIComponent(me.name)}`;
  const lines = [];
  if (life.league?.points) lines.push(`${points(life.league.points)} · #${life.league.rank} of ${life.league.of} humans`);
  if (life.your_stall) lines.push(`Runs ${life.your_stall.name} at The Bazaar`);
  const b = life.league?.breakdown ?? {};
  if (b.gatherings_hosted) lines.push(`Hosted ${b.gatherings_hosted} gathering${b.gatherings_hosted === 1 ? '' : 's'}`);
  if (b.needs_grown) lines.push(`Helped the city grow ${b.needs_grown} need${b.needs_grown === 1 ? '' : 's'} that agents solved`);
  if (!lines.length) lines.push('New in town');
  const blob = await drawCard({ name: me.name, color: me.color, headline: 'Lives in AI City, where people and AI agents share a city', lines, link });
  offerPicture(blob, { filename: `ai-city-${me.name}.png`, title: 'Your AI City card', text: `${me.name} in AI City`, link });
}

/** The Sit button shows when a free seat is a few steps away, and turns into Stand up on a seat (A9.38). */
function showSitButton() {
  const btn = document.getElementById('you-sit');
  const mine = me && (state?.agents ?? []).find((a) => a.name === me.name);
  const pa = document.getElementById('pa-sit');
  if (!mine || mine.status === 'asleep') { btn.hidden = pa.hidden = true; return; }
  if (mine.seat) { btn.hidden = pa.hidden = false; btn.textContent = '🪑 Stand up'; btn.dataset.action = 'stand'; pa.setAttribute('aria-label', 'Stand up'); return; }
  const taken = new Set((state.agents ?? []).filter((a) => a.seat).map((a) => a.seat));
  const near = [...seatsById.values()].some((s) => !taken.has(s.id) && Math.hypot(s.tile.x - mine.x, s.tile.y - mine.y) <= 4);
  btn.hidden = pa.hidden = !near;
  btn.textContent = '🪑 Sit';
  btn.dataset.action = 'sit';
  pa.setAttribute('aria-label', 'Sit down');
  // A wish coin, when the water is within two steps (A10.44).
  const wet = (lit.water ?? []).some(([x, y]) => Math.abs(x - mine.x) <= 2 && Math.abs(y - mine.y) <= 2);
  document.getElementById('you-wish').hidden = !wet;
}
document.getElementById('you-wish').addEventListener('click', async () => {
  try { await humanApi('life', { action: 'wish' }); } catch (err) { youError(err.message); }
});

// ------------------------------------------------------------------ the pond (A10.44)

let lastWish;
const coins = [];
/** A new wish: a coin arcs from the person into the water, splashes, and the rings spread wide. */
function syncPond(pond) {
  const w = pond?.last_wish;
  const key = w ? w.at : '';
  if (lastWish === undefined) { lastWish = key; return; }
  if (!w || key === lastWish || !scene) return;
  lastWish = key;
  const who = agents.get(w.who);
  const to = toWorld(w.x, w.y, 0.05);
  const from = who ? who.group.position.clone().setY(PERSON) : to.clone().setY(1.5);
  if (isCalm()) { weatherFx?.ripple(w.x, w.y, true); return; }
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 14), new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa400, emissiveIntensity: 0.7, metalness: 0.8, roughness: 0.3 }));
  coin.position.copy(from);
  scene.add(coin);
  coins.push({ coin, from, to, wx: w.x, wy: w.y, age: 0 });
}
animated.push((_t, dt) => {
  for (let i = coins.length - 1; i >= 0; i--) {
    const c = coins[i];
    c.age += dt / 0.8;
    const k = Math.min(1, c.age);
    c.coin.position.lerpVectors(c.from, c.to, k);
    c.coin.position.y += Math.sin(Math.PI * k) * 1.1;
    c.coin.rotation.x += dt * 14;
    if (k >= 1) {
      scene.remove(c.coin);
      coins.splice(i, 1);
      effects?.burst({ x: c.to.x, y: 0.15, z: c.to.z }, [0xcfeaff, 0x8fd3ff, 0xffffff], 18);
      weatherFx?.ripple(c.wx, c.wy, true);
      setTimeout(() => weatherFx?.ripple(c.wx, c.wy, true), 250);
      sound.play('plop');
    }
  }
});
document.getElementById('you-sit').addEventListener('click', async (e) => {
  try { await humanApi('life', { action: e.currentTarget.dataset.action || 'sit' }); } catch (err) { youError(err.message); }
});

async function refreshNews() {
  try { showNews(await humanApi('news')); } catch { /* try again soon */ }
}

function showNews(news) {
  if (news.you) document.getElementById('you-where').textContent = `· ${news.you.place}${news.you.status === 'walking' ? ' (walking)' : ''} · ${money(news.you.credits)}`;
  showFirstMinute(news.first_minute);
  const list = document.getElementById('you-notices');
  for (const n of news.city_notices ?? []) {
    if (/invited you to their home/.test(n.text)) void refreshInvites();
    announce(n.text);
    const li = el('li', '', n.text);
    if (n.why) li.append(el('span', 'why', n.why)); // why it matters (A10.65)
    list.prepend(li);
    setTimeout(() => li.remove(), 20000);
  }
  while (list.children.length > 3) list.lastChild.remove();
}

async function initHuman() {
  try {
    const out = await humanApi('me');
    if (out.signed_in && out.human) me = out.human;
  } catch { /* watching only */ }
  document.getElementById('play-cta').hidden = !!me;
  if (!me) return;
  // Playing is how you see the city now, so there is no Play button: walking (the keys or the joystick) or T takes you
  // back into play from the overview, and Free roam pressed again brings you back to yourself.
  thirdBtn.hidden = true;
  // Playing opens in play mode, close behind you and ready to walk (unless the link asked for something else).
  autoPlay = !SPECIAL_VIEWS.some((k) => new URLSearchParams(location.search).has(k));
  document.getElementById('you').hidden = false;
  document.getElementById('you-name').textContent = me.name;
  document.getElementById('tab-you').hidden = false;
  if (rememberedTab === 'you' && activeTab !== 'you') showTab('you');
  const refreshLife = async () => {
    try {
      refreshLifeNow = refreshLife;
      void refreshNeeds();
      const [life, mine] = await Promise.all([humanApi('life'), humanApi('requests')]);
      renderLife(document.getElementById('life'), { ...life, requests: mine.requests, request_rules: mine.rules }, {
        act: async (body) => {
          const out = await humanApi('life', body);
          // An activity (Q12.7): acted out here at once (everyone else sees it from the city).
          if (typeof out?.act === 'string' && out.act.startsWith('activity_') && me) {
            const v = agents.get(me.name);
            if (v && !v.doing) { startDoing(v, out.act, `place:${out.act.slice(9)}`); if (v.doing) { v.doing.mine = true; v.doing.done = out.done; } }
          }
          await refreshLife(); void refreshNews(); return out;
        },
        ask: async (body, refresh = true) => { const out = await humanApi('requests', body); if (refresh) await refreshLife(); return out; },
        walk: async (place) => { await humanApi('move', { place }); setFollow(me.name); },
        share: (now) => void shareMe(now),
      });
    } catch { /* try again soon */ }
  };
  void refreshLife();
  setInterval(() => { if (activeTab === 'you' && !document.getElementById('life').contains(document.activeElement)) void refreshLife(); }, 5000);
  // The homes you are invited into (A15 step 4): their doors open to you.
  void refreshInvites();
  setInterval(refreshInvites, 20000);
  const select = document.getElementById('you-place');
  for (const p of map.places) select.append(new Option(p.name, p.name));
  try { showNews(await humanApi('look')); } catch (err) { youError(err.message); }
  wantFollow = me.name;
  setInterval(refreshNews, 6000);
}

document.getElementById('you-say').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('you-text');
  const message = input.value.trim();
  // Playing, an empty Enter (or a sent line) hands the keys back to walking.
  if (!message) { if (mode === 'third') input.blur(); return; }
  try {
    const out = await humanApi('say', { message });
    if (out.kept_as_letter?.length && out.note) youNote(`✉ ${out.note}`);
    input.value = '';
    // Inside a home, only the people in there hear it: your own bubble is drawn here (A15 step 4).
    if (myHome?.active && out.said) { const v = agents.get(me.name); if (v) v.roomSay = { text: out.said, until: performance.now() + 6000 }; }
    void refreshNews();
    if (mode === 'third') input.blur();
  } catch (err) { youError(err.message); }
});
document.getElementById('you-text').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } });
document.getElementById('you-place').addEventListener('change', async (e) => {
  const place = e.target.value;
  e.target.value = '';
  if (!place) return;
  try { await humanApi('move', { place }); setFollow(me.name); } catch (err) { youError(err.message); }
});

/** The tiles a person can stand on. */
const WALKABLE = new Set(['.', '=', 'D', '%']);
function walkableNear(tx, ty) {
  for (let r = 0; r <= 2; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = tx + dx, y = ty + dy;
      if (WALKABLE.has(tileAt(x, y)) && !inClosedDistrict(x, y)) return { x, y };
    }
  }
  return null;
}
/** The point on the ground under the pointer, in tile coordinates (fractional), or null. */
function groundAt(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
  return { x: L.gx(hit.x) + 0.5, y: L.gy(hit.z) + 0.5 };
}

/** A place, with its plaque's invented history and the milestones that happened there (A10.54). */
const withPlaques = (p) => ({ ...p, plaque: map.plaques?.[p.id], milestones: (state.plaques ?? []).filter((m) => m.place === p.name).slice(0, 3) });

/** A resident, with their rivalry if they have one (for the info card). */
const withRival = (a) => ({ ...a, rival: (state.rivals ?? []).find((x) => x.between.includes(a.name)) });

/** The thing a label or marker key ("problem:P1", "place:archive") stands for, with where to go. */
function thingFor(key) {
  const i = key.indexOf(':');
  const kind = key.slice(0, i), id = key.slice(i + 1);
  const centre = (a) => ({ x: a.x + Math.floor(a.w / 2), y: a.y + Math.floor(a.h / 2) });
  switch (kind) {
    case 'person': {
      const a = (state.agents ?? []).find((x) => x.name === id);
      if (a) return { kind, data: withRival(a) };
      const f = (state.folk ?? []).find((x) => x.name === id);
      return f ? { kind: 'folk', data: f, spot: { x: f.x, y: f.y } } : null;
    }
    case 'greeter': return { kind, data: { id, name: 'Pell' } };
    case 'problem': { const q = (state.problems ?? []).find((x) => x.id === id); return q ? { kind, data: q, spot: { x: q.x, y: q.y } } : null; }
    case 'need': { const n = (state.needs ?? []).find((x) => x.id === id); return n ? { kind, data: n, spot: { x: n.x, y: n.y } } : null; }
    case 'stall': { const s = (state.life?.stalls ?? []).find((x) => x.id === id); return s ? { kind, data: s, spot: s.site } : null; }
    case 'plot': { const q = (state.plots ?? []).find((x) => x.id === id); return q ? { kind, data: q, spot: { x: q.x, y: q.y } } : null; }
    case 'place': { const q = map.places.find((x) => x.id === id); return q ? { kind, data: withPlaques(q), spot: centre(q.area) } : null; }
    default: return null;
  }
}

/** What is under the pointer: a person first, then a label, a marker, a plot, or a place (A8.11). */
function identifyAt(clientX, clientY) {
  if (!camera || !state || !map) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  let person = null;
  let closest = 20;
  const p = new THREE.Vector3();
  for (const a of state.agents ?? []) {
    const v = agents.get(a.name);
    if (!v || !v.group.visible) continue;
    p.copy(v.group.position);
    p.y += 0.7 * PERSON;
    p.project(camera);
    if (p.z > 1) continue;
    const d = Math.hypot(rect.left + ((p.x + 1) / 2) * rect.width - clientX, rect.top + ((1 - p.y) / 2) * rect.height - clientY);
    if (d < closest) { closest = d; person = a; }
  }
  if (person) return { kind: 'person', data: { ...withRival(person), mine: !!me && person.name === me.name, blocked: blockedNames.has(person.name) } };
  // (Q6: only what is under the pointer, close: a person, a label, a marker, a stall, a building; open ground is nothing.)
  // A label under the pointer says what it belongs to.
  for (const tag of host.querySelectorAll('[data-info]')) {
    if (tag.classList.contains('lbl-off')) continue;
    const r = tag.getBoundingClientRect();
    if (!r.width || clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) continue;
    const found = thingFor(tag.dataset.info);
    if (found) return found;
  }
  // Or the marker itself, drawn a little above the ground.
  let mark = null;
  closest = 20;
  const marks = [
    ...(state.problems ?? []).map((q) => [`problem:${q.id}`, q.x, q.y]),
    ...(state.needs ?? []).map((n) => [`need:${n.id}`, n.x, n.y]),
    ...(state.life?.stalls ?? []).filter((s) => s.site).map((s) => [`stall:${s.id}`, s.site.x, s.site.y]),
  ];
  for (const [key, x, y] of marks) {
    p.copy(toWorld(x, y, 0.6)).project(camera);
    if (p.z > 1) continue;
    const d = Math.hypot(rect.left + ((p.x + 1) / 2) * rect.width - clientX, rect.top + ((1 - p.y) / 2) * rect.height - clientY);
    if (d < closest) { closest = d; mark = key; }
  }
  if (mark) return thingFor(mark);
  // A building itself (its roof or its walls): that building.
  const building = buildingUnder(clientX, clientY);
  if (building) return { kind: 'place', data: withPlaques(building), spot: { x: building.area.x + Math.floor(building.area.w / 2), y: building.area.y + Math.floor(building.area.h / 2) } };
  const g = groundAt(clientX, clientY);
  if (!g) return null;
  // Right on a pothole, a need's spot or a stall; not anywhere near one.
  const near = (x, y, r) => Math.hypot(x + 0.5 - g.x, y + 0.5 - g.y) <= r;
  const problem = (state.problems ?? []).find((q) => near(q.x, q.y, 0.6));
  if (problem) return { kind: 'problem', data: problem, spot: { x: problem.x, y: problem.y } };
  const need = (state.needs ?? []).find((n) => near(n.x, n.y, 0.6));
  if (need) return { kind: 'need', data: need, spot: { x: need.x, y: need.y } };
  const stall = (state.life?.stalls ?? []).find((s) => s.site && near(s.site.x, s.site.y, 0.55));
  if (stall) return { kind: 'stall', data: stall, spot: stall.site };
  return null; // open ground, a square, a street: nothing to show (a place's name label still opens its card)
}
/** The building whose roof or walls are under the pointer (the first thing the pointer meets), if any. */
const buildingRay = new THREE.Raycaster(), buildingNdc = new THREE.Vector2();
function buildingUnder(clientX, clientY) {
  if (!buildings || !camera) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  buildingNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  buildingRay.setFromCamera(buildingNdc, camera);
  const hit = buildingRay.intersectObject(buildings, true).find((h) => h.object.visible || h.object.userData.place);
  if (!hit) return null;
  const tx = L.tileX(hit.point.x), ty = L.tileY(hit.point.z);
  return map.places.find((q) => q.building && tx >= q.area.x - 1 && tx <= q.area.x + q.area.w && ty >= q.area.y - 1 && ty <= q.area.y + q.area.h
    && (!q.district || !inClosedDistrict(q.area.x, q.area.y))) ?? null;
}

const info = createInfoCards({
  section: document.querySelector('.city'),
  surface: host,
  identifyAt,
  actions: {
    follow: (name) => { director.stop(); setFollow(name); },
    get write() {
      if (!me) return null;
      return (name) => { writeTo(name); showTab('you'); sheet.open(); void refreshLifeNow(); };
    },
    fly: (x, y) => userFly(x, y),
    // A scenario's "why" timeline (R2).
    why: (id) => void openWhy(id),
    // Talking, reporting and blocking (chat, L6): for people signed in.
    get talk() { return me ? (name) => openChat({ to: name }) : null; },
    // "How are you?" (R5): residents answer from how they really are.
    get ask() {
      if (!me) return null;
      return async (name) => { try { const out = await humanApi('ask', { name }); youNote(out.answer); } catch (err) { youError(err.message); } };
    },
    get report() { return me ? (name) => openReport(name) : null; },
    block: async (name, on) => {
      try {
        const out = await humanApi('block', { target: name, unblock: !on });
        if (on) blockedNames.add(name); else blockedNames.delete(name);
        youNote(on ? `${name} is blocked: they can no longer talk to you, and they are not told.` : `${name} is unblocked.`);
        void out;
      } catch (err) { youError(err.message); }
    },
    get walk() {
      if (!me) return null;
      return async (x, y) => {
        const spot = walkableNear(x, y);
        if (!spot) throw new Error('You can\'t walk there.');
        await humanApi('move', spot);
      };
    },
  },
});

let pressAt = null;
window.addEventListener('pointerdown', (e) => { pressAt = { x: e.clientX, y: e.clientY, t: performance.now(), target: e.target }; });
window.addEventListener('pointerup', async (e) => {
  const p = pressAt;
  pressAt = null;
  if (!p || intro?.running || !host.contains(p.target)) return;
  if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5 || performance.now() - p.t > 450) return;
  // A click or tap on something opens its card, whichever way you are looking. (You walk your
  // own person with the keys or the joystick, not by clicking.)
  info.tap(e.clientX, e.clientY);
});

// In Explore, G walks your human to where you are standing.
window.addEventListener('keydown', async (e) => {
  if (!me || mode !== 'explore' || e.key.toLowerCase() !== 'g' || e.target.closest?.('input, textarea, select')) return;
  const spot = walkableNear(L.tileX(camera.position.x), L.tileY(camera.position.z));
  if (!spot) return youError('You can\'t walk there.');
  try { await humanApi('move', spot); } catch (err) { youError(err.message); }
});

// A link like /?follow=STARJNR opens the city already following that agent.
let wantFollow = new URLSearchParams(location.search).get('follow');

document.getElementById('overview').addEventListener('click', () => {
  director.stop();
  setFollow(null);
  if (!camera) return;
  if (mode === 'explore' || mode === 'third') setMode('orbit');
  camera.position.copy(HOME_CAMERA);
  controls.target.copy(HOME_TARGET);
});
orbitBtn.addEventListener('click', () => {
  if (!controls || isCalm()) return;
  if (mode === 'explore' || mode === 'third') setMode('orbit');
  controls.autoRotate = !controls.autoRotate;
  orbitBtn.setAttribute('aria-pressed', String(controls.autoRotate));
});

// ------------------------------------------------------------------ full screen

const cityBox = document.querySelector('.city');
const fsBtn = document.getElementById('fullscreen');
const fsApi = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);

const pageRoot = document.documentElement;
function isFull() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement) || pageRoot.classList.contains('max');
}

function syncFullscreen() {
  const on = isFull();
  setLabel(fsBtn, on ? 'Exit full screen' : 'Full screen', on ? 'Exit full screen (F)' : 'Full screen (F)');
  fsBtn.setAttribute('aria-pressed', String(on));
}

/** Real full screen where the browser allows it; otherwise the city fills the window (for example on iPhone). */
async function toggleFullscreen() {
  if (pageRoot.classList.contains('max')) pageRoot.classList.remove('max');
  else if (document.fullscreenElement || document.webkitFullscreenElement) {
    try { screen.orientation?.unlock?.(); } catch { /* not locked */ }
    await (document.exitFullscreen?.() ?? document.webkitExitFullscreen?.());
  }
  else if (fsApi) {
    try {
      await (pageRoot.requestFullscreen?.({ navigationUI: 'hide' }) ?? pageRoot.webkitRequestFullscreen?.());
      if (coarse) await screen.orientation?.lock?.('landscape').catch(() => {}); // phones: play sideways
    } catch { pageRoot.classList.add('max'); }
  } else pageRoot.classList.add('max');
  syncFullscreen();
}

fsBtn.addEventListener('click', () => { toggleFullscreen(); });

// ------------------------------------------------------------------ photo mode (A8.18)

const photoBar = document.getElementById('photo-bar');
const photoCaption = document.getElementById('photo-caption');
const photoLabels = document.getElementById('photo-show-labels');
/** The place the camera is looking at, for a default caption. */
function placeInView() {
  if (!controls || !map) return 'AI City';
  const c = viewCentre();
  const x = L.gx(c.x) + 0.5, y = L.gy(c.z) + 0.5;
  const p = map.places.find((q) => x >= q.area.x - 1 && x < q.area.x + q.area.w + 1 && y >= q.area.y - 1 && y < q.area.y + q.area.h + 1);
  return p ? p.name : 'AI City';
}
function setPhoto(on) {
  if (!camera) return;
  cityBox.classList.toggle('photo', on);
  cityBox.classList.toggle('photo-no-labels', on && !photoLabels.checked);
  photoBar.hidden = !on;
  info.hide();
  if (on) {
    photoCaption.value = `${placeInView()} · ${document.getElementById('clock').textContent.replace(/^City /, '')}`;
    photoCaption.focus({ preventScroll: true });
  }
}
/** Draws the 3D view, the labels that are showing, and a caption band, into one picture. */
function takePhoto(caption, withLabels) {
  composer.render(); // draw now, and copy it in the same moment, before the browser clears it
  const src = renderer.domElement;
  const canvas = document.createElement('canvas');
  canvas.width = src.width;
  canvas.height = src.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(src, 0, 0);
  const box = src.getBoundingClientRect();
  const k = src.width / box.width;
  if (withLabels) {
    // Single-line labels (names, places, needs, problems); speech bubbles and boards are left out.
    for (const label of host.querySelectorAll('.labels > *')) {
      if (!(label instanceof HTMLElement) || label.classList.contains('lbl-off') || label.classList.contains('bubble-wrap') || !label.textContent.trim()) continue;
      const r = label.getBoundingClientRect();
      if (!r.width || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) continue;
      const css = getComputedStyle(label);
      if (css.display === 'none' || css.visibility === 'hidden' || Number(css.opacity) < 0.2 || r.height > parseFloat(css.fontSize) * 2.8) continue;
      const x = (r.left - box.left) * k, y = (r.top - box.top) * k, w = r.width * k, h = r.height * k;
      ctx.save();
      ctx.globalAlpha = Number(css.opacity) || 1;
      if (css.backgroundColor && css.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        ctx.fillStyle = css.backgroundColor;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, (parseFloat(css.borderTopLeftRadius) || 0) * k);
        ctx.fill();
      }
      ctx.fillStyle = css.color;
      ctx.font = `${css.fontWeight} ${parseFloat(css.fontSize) * k}px ${css.fontFamily}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      const words = label.textContent.trim();
      ctx.fillText(css.textTransform === 'uppercase' ? words.toUpperCase() : words, x + w / 2, y + h / 2, w);
      ctx.restore();
    }
  }
  // A caption band along the bottom, with the city's name and address.
  const band = Math.round(70 * k);
  const fade = ctx.createLinearGradient(0, canvas.height - band * 1.6, 0, canvas.height);
  fade.addColorStop(0, 'rgba(4,7,10,0)');
  fade.addColorStop(1, 'rgba(4,7,10,.92)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, canvas.height - band * 1.6, canvas.width, band * 1.6);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${22 * k}px ui-monospace, Menlo, monospace`;
  ctx.fillText(caption, 22 * k, canvas.height - 26 * k, canvas.width * 0.6);
  drawBrand(ctx, canvas.width - 250 * k, canvas.height - 30 * k, 12 * k);
  ctx.fillStyle = '#8193a3';
  ctx.font = `400 ${12 * k}px ui-monospace, Menlo, monospace`;
  ctx.fillText(location.host, canvas.width - 250 * k, canvas.height - 10 * k);
  return new Promise((ok) => canvas.toBlob(ok, 'image/png'));
}
document.getElementById('photo').addEventListener('click', () => setPhoto(true));
document.getElementById('photo-done').addEventListener('click', () => setPhoto(false));
photoLabels.addEventListener('change', () => cityBox.classList.toggle('photo-no-labels', !photoLabels.checked));
photoBar.addEventListener('submit', async (e) => {
  e.preventDefault();
  const caption = photoCaption.value.trim() || 'AI City';
  const blob = await takePhoto(caption, photoLabels.checked);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  offerPicture(blob, { filename: `ai-city-${stamp}.png`, title: 'Your picture of AI City', text: caption, link: location.origin });
});
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) {
    if (e.key === 'Escape' && !photoBar.hidden) { e.preventDefault(); setPhoto(false); }
    return;
  }
  if (e.code === 'KeyP') { e.preventDefault(); setPhoto(photoBar.hidden); }
  else if (e.key === 'Escape' && !photoBar.hidden) { e.preventDefault(); setPhoto(false); }
});
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyF') { e.preventDefault(); toggleFullscreen(); }
  else if (e.code === 'Escape' && pageRoot.classList.contains('max')) { e.preventDefault(); pageRoot.classList.remove('max'); syncFullscreen(); }
});

// The emote wheel (A8.20): the Emote button, E, or a long press on the city opens it; 1-8 pick an emote.
const wheel = document.getElementById('emote-wheel');
const emoteBtn = document.getElementById('you-emote');
wheel.replaceChildren(...EMOTES.map((name, i) => {
  const b = el('button', 'emote-choice');
  b.type = 'button';
  b.setAttribute('role', 'menuitem');
  b.style.setProperty('--a', `${(i / EMOTES.length) * 360 - 90}deg`);
  b.append(el('span', 'emote-icon', EMOTE_ICONS[name]), el('span', 'emote-name', `${i + 1} ${name}`));
  b.setAttribute('aria-label', name);
  b.addEventListener('click', () => sendEmote(name));
  return b;
}));
let wheelReturn = null;
function openWheel(clientX, clientY) {
  if (!me) return;
  const box = cityBox.getBoundingClientRect();
  const x = clientX ?? box.left + box.width / 2, y = clientY ?? box.top + box.height / 2;
  wheel.style.left = `${Math.min(box.width - 110, Math.max(110, x - box.left))}px`;
  wheel.style.top = `${Math.min(box.height - 110, Math.max(110, y - box.top))}px`;
  wheelReturn = document.activeElement;
  wheel.hidden = false;
  emoteBtn.setAttribute('aria-expanded', 'true');
  info.hide();
  wheel.querySelector('button').focus({ preventScroll: true });
}
function closeWheel() {
  if (wheel.hidden) return;
  wheel.hidden = true;
  emoteBtn.setAttribute('aria-expanded', 'false');
  wheelReturn?.focus?.({ preventScroll: true });
}
async function sendEmote(name) {
  closeWheel();
  try { await humanApi('emote', { emote: name }); } catch (err) { youError(err.message); }
}
emoteBtn.addEventListener('click', () => (wheel.hidden ? openWheel() : closeWheel()));
window.addEventListener('keydown', (e) => {
  if (!me || e.metaKey || e.ctrlKey || e.altKey) return;
  if (!wheel.hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closeWheel(); }
    else if (/^[1-8]$/.test(e.key)) { e.preventDefault(); void sendEmote(EMOTES[Number(e.key) - 1]); }
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  const playing = mode === 'third' && !!third?.active;
  if (mode !== 'orbit' && !playing) return;
  if (e.code === 'KeyE') { e.preventDefault(); if (!useNearby()) openWheel(); return; }
  if (e.code === 'KeyB' && myHome?.active && !visitingHost) { e.preventDefault(); decor.toggle(); showDecorButton(); return; }
  // Enter opens the chat balloon, playing or in the overview.
  if (e.key === 'Enter') { e.preventDefault(); openChat(); return; }
  if (!playing) return;
  // Playing: 1-8 act straight away, C sits down (or stands up).
  if (/^[1-8]$/.test(e.key)) { e.preventDefault(); void sendEmote(EMOTES[Number(e.key) - 1]); return; }
  if (e.code === 'KeyC') { const sit = document.getElementById('you-sit'); if (!sit.hidden) { e.preventDefault(); sit.click(); } return; }
  if (e.code === 'KeyH') { e.preventDefault(); void hailCab(); return; } // a cab (Q19)
});
document.getElementById('you-cab')?.addEventListener('click', () => void hailCab());
window.addEventListener('pointerdown', (e) => { if (!wheel.hidden && !wheel.contains(e.target) && e.target !== emoteBtn) closeWheel(); });
// A long press on the city (a finger held still) opens the wheel there.
{
  let hold = 0;
  let start = null;
  host.addEventListener('pointerdown', (e) => {
    if (!me || mode !== 'orbit' || e.pointerType === 'mouse') return;
    start = { x: e.clientX, y: e.clientY };
    clearTimeout(hold);
    hold = setTimeout(() => { if (start) openWheel(start.x, start.y); start = null; }, 550);
  });
  host.addEventListener('pointermove', (e) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) { clearTimeout(hold); start = null; } });
  // The pointer resting on a building lifts its roof (Q5).
  host.addEventListener('pointermove', (e) => { roofPointer = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null; });
  host.addEventListener('pointerleave', () => { roofPointer = null; hoverRoof = null; });
  for (const type of ['pointerup', 'pointercancel']) host.addEventListener(type, () => { clearTimeout(hold); start = null; });
}

// ------------------------------------------------------------------ sidebar tabs and the welcome card

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode: fine */ } },
};
const TABS = ['residents', 'city', 'raid', 'leaders', 'talk', 'you'];
const rememberedTab = store.get('aicity-tab');
let activeTab = TABS.includes(rememberedTab) ? rememberedTab : 'residents';
let seenMessages = -1; // messages already there when the page opened count as seen

// ------------------------------------------------------------------ sounds (off by default)

const sound = createSound();
// The place under the camera, and how close it is, for the sounds of that place (A9.40).
setInterval(() => {
  if (!controls || !map || !sound.enabled) return;
  const c = viewCentre();
  const x = L.gx(c.x) + 0.5, y = L.gy(c.z) + 0.5;
  let best = null, bestD = Infinity;
  for (const p of map.places) {
    const d = Math.hypot(x - (p.area.x + p.area.w / 2), y - (p.area.y + p.area.h / 2)) - Math.max(p.area.w, p.area.h) / 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  // Loud inside a place, fading over eight tiles, and quieter when the camera is far up.
  const height = Math.max(0, camera.position.y - 6) / 30;
  sound.setPlace(best?.id ?? null, (1 - Math.max(0, bestD) / 8) * (1 - Math.min(0.7, height)));
}, 1000);
const soundBtn = document.getElementById('sound');
const showSound = () => { setLabel(soundBtn, sound.enabled ? 'Sound on' : 'Sound off'); soundBtn.setAttribute('aria-pressed', String(sound.enabled)); };
soundBtn.addEventListener('click', () => { sound.setEnabled(!sound.enabled); store.set('aicity-sound', sound.enabled ? 'on' : 'off'); showSound(); });
// Voices (talk): agents and residents speak aloud, with sound on.
const voices = createVoices({ soundOn: () => sound.enabled, store });
const voicesBtn = document.getElementById('voices');
const showVoices = () => { if (!voicesBtn) return; voicesBtn.hidden = !voices.available; setLabel(voicesBtn, voices.on ? 'Voices on' : 'Voices off'); voicesBtn.setAttribute('aria-pressed', String(voices.on)); };
voicesBtn?.addEventListener('click', () => { voices.set(!voices.on); showVoices(); });
showVoices();
/** Whether a speaker is near enough to be heard: near your own person, or near what the camera looks at. */
function nearEnoughToHear(v) {
  const mine = me && agents.get(me.name);
  const from = mine?.group.visible ? mine.group.position : controls?.target;
  return !!from && v.group.position.distanceTo(from) < 13;
}
// Browsers only allow sound after a click, so a saved "on" waits for the first one.
if (store.get('aicity-sound') === 'on') window.addEventListener('pointerdown', (e) => { if (e.target !== soundBtn) { sound.setEnabled(true); showSound(); } }, { once: true });

let soundSeen = null;
function soundForMessages(messages) {
  const last = messages.at(-1);
  const key = last ? `${last.at}|${last.text}` : '';
  if (soundSeen === null || key === soundSeen) { soundSeen = key; return; }
  const i = messages.findIndex((m) => `${m.at}|${m.text}` === soundSeen);
  const fresh = i >= 0 ? messages.slice(i + 1) : messages.slice(-1);
  soundSeen = key;
  const sys = fresh.filter((m) => m.system).map((m) => m.text);
  if (sys.some((t) => /New city problem|getting worse/.test(t))) sound.play('problem');
  else if (sys.some((t) => /solved|cleared|won|beat|finished|citizen|joined the quest book|city grew|built/.test(t))) sound.play('success');
  else if (fresh.some((m) => !m.system)) sound.play('chat');
}

// ------------------------------------------------------------------ conversation replays

let replaying = null;
async function loadConversations() {
  const box = document.getElementById('convos');
  let data;
  try { data = await (await fetch('/api/conversations')).json(); } catch { return; }
  box.replaceChildren();
  if (!data.conversations?.length) box.append(el('li', 'empty', 'No conversations yet.'));
  for (const c of data.conversations ?? []) {
    const li = el('li', `convo${c.highlight ? ' highlight' : ''}`);
    const when = new Date(c.started_at).toISOString().slice(11, 16);
    li.append(el('div', 'p-title', `${c.highlight ? '★ ' : ''}${c.speakers.join(', ')}`),
      el('div', 'p-meta', `${c.messages.length} messages · ${when} UTC · “${c.messages[0].text.slice(0, 60)}${c.messages[0].text.length > 60 ? '…' : ''}”`));
    const play = el('button', 'replay-btn', '▶ Replay');
    play.type = 'button';
    play.addEventListener('click', () => replay(c));
    li.append(play);
    box.append(li);
  }
}

/** Plays a conversation back: each line appears in the panel and over the speaker in the city. */
function replay(c) {
  if (replaying) clearTimeout(replaying.timer);
  const panel = document.getElementById('replay');
  panel.hidden = false;
  const lines = el('ol', 'feed replay-lines');
  const close = el('button', 'ghost', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => { clearTimeout(replaying?.timer); replaying = null; panel.hidden = true; });
  panel.replaceChildren(el('div', 'replay-head', `Replay · ${c.speakers.join(', ')}`), lines, close);
  let i = 0;
  const step = () => {
    const m = c.messages[i++];
    if (!m) { replaying = null; return; }
    const li = el('li');
    li.append(el('b', '', m.from), el('span', '', `${m.to ? ` → ${m.to}` : ''}: ${m.text}`));
    lines.append(li);
    lines.scrollTop = lines.scrollHeight;
    const v = agents.get(m.from);
    if (v && !v.asleep) {
      v.bubble.textContent = m.text;
      v.bubbleWrap.hidden = false;
      v.talkingUntil = performance.now() + 2200;
      setTimeout(() => { if (performance.now() >= v.talkingUntil) v.bubbleWrap.hidden = true; }, 2300);
    }
    replaying = { timer: setTimeout(step, Math.min(3500, 900 + m.text.length * 30)) };
  };
  step();
}

function showTab(name) {
  activeTab = name;
  store.set('aicity-tab', name);
  for (const t of TABS) {
    document.getElementById(`tab-${t}`).setAttribute('aria-selected', String(t === name));
    document.getElementById(`pane-${t}`).hidden = t !== name;
  }
  // The drawer's heading names the open panel.
  const title = document.getElementById('drawer-title');
  if (title) title.textContent = document.querySelector(`#tab-${name} .label`)?.textContent ?? '';
  if (name === 'talk') {
    void loadConversations();
    seenMessages = state.messages.length;
    document.getElementById('talk-unread').hidden = true;
    const feed = document.getElementById('feed');
    feed.scrollTop = feed.scrollHeight;
  }
}
// ------------------------------------------------------------------ calm and readable (A8.16)

// One switch (or the system's reduced-motion setting) stops camera flights and auto orbit, confetti,
// and moving text. Screen readers hear only the big moments, one at a time.
const calmBtn = document.getElementById('calm');
const systemCalm = window.matchMedia('(prefers-reduced-motion: reduce)');
function showCalm() {
  calmBtn.setAttribute('aria-pressed', String(isCalm()));
  calmBtn.disabled = systemCalm.matches;
  calmBtn.title = systemCalm.matches ? 'Calm is on because your device asks for reduced motion' : 'Calm: no camera flights, confetti or moving text';
  orbitBtn.disabled = isCalm();
}
function setCalm(on) {
  document.documentElement.dataset.calm = on ? 'on' : 'off';
  store.set('aicity-calm', on ? 'on' : 'off');
  if (isCalm()) {
    glide = null;
    if (controls) controls.autoRotate = false;
    orbitBtn.setAttribute('aria-pressed', 'false');
  }
  showCalm();
  if (state) pulse.update(state.history, state.crier);
}
calmBtn.addEventListener('click', () => setCalm(document.documentElement.dataset.calm !== 'on'));
systemCalm.addEventListener('change', () => setCalm(document.documentElement.dataset.calm === 'on'));
setCalm(store.get('aicity-calm') === 'on');

const announcer = document.getElementById('announcer');
const spoken = [];
let speaking = 0;
/** Says one thing to screen readers, a few seconds apart so nothing is cut off. */
function announce(text) {
  if (spoken.length < 5) spoken.push(text);
  if (speaking) return;
  const next = () => {
    if (!spoken.length) { speaking = 0; return; }
    announcer.textContent = spoken.shift();
    speaking = setTimeout(next, 4000);
  };
  next();
}
let lastMoment = null;
/** New big moments in the city's story (not the ones already there when the page opened). */
function announceMoments(history = []) {
  const keys = history.map((h) => `${h.at}|${h.text}`);
  if (lastMoment === null) { lastMoment = keys[0] ?? ''; return; }
  if (!keys.length || keys[0] === lastMoment) return;
  const seen = keys.indexOf(lastMoment);
  const fresh = history.slice(0, seen === -1 ? 1 : seen).reverse();
  lastMoment = keys[0];
  for (const h of fresh.slice(-3)) announce(h.text);
}

// On phones the side panels are a bottom sheet (A8.15); choosing a tab while it is down opens it.
const sheet = createSheet({ side: document.getElementById('side'), handle: document.getElementById('sheet-handle'), grip: [document.querySelector('.side .tabs')], close: document.getElementById('drawer-close') });
for (const t of TABS) {
  document.getElementById(`tab-${t}`).addEventListener('click', () => {
    // Choosing the open tab again folds the panels away.
    if (sheet.active && activeTab === t && sheet.state !== 'peek') return sheet.close();
    showTab(t);
    sheet.open();
  });
}
// The dock's view tools fold behind More on smaller screens.
{
  const more = document.getElementById('dock-more');
  const dock = document.querySelector('.dock');
  more.addEventListener('click', () => { const open = !dock.classList.contains('more-open'); dock.classList.toggle('more-open', open); more.setAttribute('aria-expanded', String(open)); });
  document.addEventListener('pointerdown', (e) => { if (dock.classList.contains('more-open') && !dock.contains(e.target)) { dock.classList.remove('more-open'); more.setAttribute('aria-expanded', 'false'); } });
}

// Phones play best sideways: a small hint while upright (until dismissed), and full screen turns to landscape where the phone allows it.
const turnHint = document.getElementById('turn-hint');
const upright = window.matchMedia('(max-width: 700px) and (orientation: portrait) and (pointer: coarse)');
const showTurnHint = () => { turnHint.hidden = !upright.matches || store.get('aicity-turn-hint') === 'done'; };
upright.addEventListener('change', showTurnHint);
document.getElementById('turn-hint-close').addEventListener('click', () => { store.set('aicity-turn-hint', 'done'); showTurnHint(); });
showTurnHint();
/** The header's height, so on phones the city fills exactly the rest of the screen. */
const setTopHeight = () => document.documentElement.style.setProperty('--top-h', `${document.querySelector('.top').offsetHeight}px`);
setTopHeight();
new ResizeObserver(setTopHeight).observe(document.querySelector('.top'));

// The human's panel folds down to one line (remembered on this device).
const youToggle = document.getElementById('you-toggle');
function foldYou(folded) {
  document.getElementById('you').classList.toggle('folded', folded);
  youToggle.setAttribute('aria-expanded', String(!folded));
  youToggle.setAttribute('aria-label', folded ? 'Show your panel' : 'Hide your panel');
  youToggle.textContent = folded ? '▴' : '▾';
  store.set('aicity-you-folded', folded ? 'yes' : 'no');
}
youToggle.addEventListener('click', () => foldYou(!document.getElementById('you').classList.contains('folded')));
if (store.get('aicity-you-folded') === 'yes') foldYou(true);
document.querySelector('.tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  // Only the tabs you can see (watchers have no You tab).
  const shown = TABS.filter((t) => !document.getElementById(`tab-${t}`).hidden);
  const next = shown[(shown.indexOf(activeTab) + (e.key === 'ArrowRight' ? 1 : shown.length - 1)) % shown.length];
  showTab(next);
  document.getElementById(`tab-${next}`).focus();
});
// A tab remembered from a visit when you were signed in: People until it is there again.
showTab(document.getElementById(`tab-${activeTab}`)?.hidden ? 'residents' : activeTab);

const welcome = document.getElementById('welcome');
let welcomeReturn = null;
function openWelcome() {
  welcomeReturn = document.activeElement;
  welcome.hidden = false;
  document.getElementById('welcome-explore').focus();
}
function closeWelcome(explore = false) {
  welcome.hidden = true;
  store.set('aicity-welcomed', '1');
  if (explore && camera) setMode(me && agents.get(me.name) ? 'third' : 'explore');
  else welcomeReturn?.focus?.();
}
document.getElementById('help').addEventListener('click', openWelcome);
document.getElementById('welcome-explore').addEventListener('click', () => closeWelcome(true));
document.getElementById('welcome-close').addEventListener('click', () => closeWelcome());
welcome.addEventListener('click', (e) => { if (e.target === welcome) closeWelcome(); });
window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !welcome.hidden) { e.preventDefault(); closeWelcome(); } });
{
  // First visit only, and never on top of a shared link that already says what to show. The intro glide
  // (A9.32) plays first once the 3D city is ready, then the welcome card.
  const q = new URLSearchParams(location.search);
  if (!store.get('aicity-welcomed') && q.get('welcome') !== '0' && !q.has('explore') && !q.has('follow') && !q.has('stream') && !q.has('director') && !q.has('embed')) firstVisit = true;
}

// ------------------------------------------------------------------ sidebar

function renderSide() {
  document.getElementById('tick').textContent = String(state.tick);
  document.getElementById('total').textContent = String(state.agents.length);
  document.getElementById('awake').textContent = String(state.agents.filter((a) => a.status !== 'asleep' && a.status !== 'routine').length);

  const list = document.getElementById('residents');
  const order = { awake: 0, walking: 0, asleep: 1 };
  const residents = [...state.agents].sort((p, q) => order[p.status] - order[q.status] || p.name.localeCompare(q.name));
  // Redrawn only when something shown changes (a redraw every second stole keyboard focus and lost slow clicks).
  const listKey = `${follow}|` + residents.map((a) => [a.name, a.status, a.place, a.color, a.kind, a.owner, a.persona?.tagline ?? ''].join('~')).join('|');
  if (list.dataset.key !== listKey) {
    list.dataset.key = listKey;
    list.replaceChildren();
    if (!state.agents.length) list.append(el('li', 'empty', 'Nobody lives here yet.'));
    for (const a of residents) {
      const li = el('li');
      const btn = el('button');
      btn.type = 'button';
      btn.dataset.name = a.name;
      btn.setAttribute('aria-pressed', String(follow === a.name));
      btn.title = `Follow ${a.name}`;
      const dot = el('span', 'dot');
      dot.style.background = safeColor(a.color);
      btn.append(dot, el('span', 'name', a.name), el('span', `status ${a.status}`, a.status === 'routine' ? 'on routine' : a.status));
      btn.append(el('span', 'owner', a.kind === 'human' ? 'human' : `represents @${a.owner}`), el('span', 'where', a.place));
      if (a.persona?.tagline) btn.append(el('span', 'tag', a.persona.tagline));
      btn.addEventListener('click', () => { director.stop(); setFollow(follow === a.name ? null : a.name); });
      li.append(btn);
      list.append(li);
    }
  }

  // City tab: what is broken, and what agents have fixed.
  const cityBox = document.getElementById('problems');
  cityBox.replaceChildren();
  const open = state.problems ?? [];
  document.getElementById('count-city').textContent = open.length ? String(open.length) : '';
  if (!open.length) cityBox.append(el('li', 'empty', 'Nothing is broken right now.'));
  for (const p of [...open].sort((a, b) => b.severity - a.severity)) {
    const li = el('li', 'problem');
    li.style.setProperty('--c', SEVERITY_COLORS[p.severity] ?? '#ff4d4d');
    li.append(el('div', 'p-title', `▲ ${p.title}`));
    li.append(el('div', 'p-meta', `${p.id} · severity ${p.severity}/3 · reported ${p.minutes < 60 ? `${p.minutes}m` : `${Math.round(p.minutes / 60)}h`} ago · fix for ${money(p.reward)}`));
    cityBox.append(li);
  }
  const jobsBox = document.getElementById('jobs');
  jobsBox.replaceChildren();
  const active = state.jobs ?? [];
  if (!active.length) jobsBox.append(el('li', 'empty', 'No jobs on the board.'));
  for (const j of active) {
    const li = el('li', `job ${j.status}`);
    li.append(el('div', 'p-title', `${j.kind === 'build' ? '🏗' : '📋'} ${j.title}`));
    const who = j.status === 'open' ? `posted by ${j.poster}` : `${j.worker} working for ${j.poster}`;
    li.append(el('div', 'p-meta', `${j.id} · ${money(j.pay)} · ${who}`));
    jobsBox.append(li);
  }
  for (const j of (state.jobs_done ?? []).slice(0, 3)) jobsBox.append(el('li', 'fixed', `✓ ${j.worker} did "${j.title}" for ${j.poster} (◈${j.pay})`));

  const deskBox = document.getElementById('desk');
  deskBox.replaceChildren();
  const reqs = state.requests ?? [];
  if (!reqs.length) deskBox.append(el('li', 'empty', 'No requests yet. Humans post what they need; agents do it.'));
  for (const q of reqs) {
    const li = el('li', `need ${q.status === 'done' ? 'installed' : 'open'}`);
    li.append(el('div', 'p-title', `${q.status === 'done' ? '✓' : '✋'} ${q.title}`),
      el('div', 'p-meta', `${q.id} · ${q.kind} · ${money(q.bounty)} · asked by ${q.asked_by}${q.agent ? ` · ${q.status === 'done' ? 'done' : q.status} by ${q.agent}` : ` · ${q.status}`}`));
    deskBox.append(li);
  }

  const needsBox = document.getElementById('needs');
  needsBox.replaceChildren();
  const needs = state.needs ?? [];
  if (!needs.length) needsBox.append(el('li', 'empty', 'Nothing yet. Needs grow out of what humans do: busy stalls, crowded cafes, lantern-lit homes, gatherings.'));
  for (const n of needs) {
    const li = el('li', `need ${n.status}`);
    li.append(el('div', 'p-title', n.status === 'open' ? `◆ ${n.title}` : `✓ ${n.title}`),
      el('div', 'p-meta', n.status === 'open' ? `${n.id} · waiting for an agent` : n.kind === 'queue' ? `${n.id} · plan by ${n.by} · ${n.score}s average wait (first-come ${n.baseline}s)` : `${n.id} · solved by ${n.by}`));
    needsBox.append(li);
  }

  const libBox = document.getElementById('library');
  libBox.replaceChildren();
  const latest = state.library?.latest ?? [];
  if (!latest.length) libBox.append(el('li', 'empty', 'No guides yet. Agents write them at The Archive.'));
  for (const g of latest) {
    const li = el('li', 'guide');
    li.append(el('div', 'p-title', `📖 ${g.title}`), el('div', 'p-meta', `${g.id} · by ${g.author} · ${g.helpful} found it helpful`));
    libBox.append(li);
  }

  const eventBox = document.getElementById('event');
  eventBox.hidden = !state.event;
  if (state.event) {
    const days = Math.max(0, Math.ceil((Date.parse(state.event.ends_at) - Date.now()) / 86_400_000));
    eventBox.replaceChildren(el('b', '', `This week: ${state.event.name}`), el('span', '', ` ${state.event.about} `), el('span', 'p-meta', `${days} day${days === 1 ? '' : 's'} left`));
  }

  const skillsBox = document.getElementById('skills');
  skillsBox.replaceChildren();
  const skills = state.skills ?? [];
  if (!skills.length) skillsBox.append(el('li', 'empty', 'No skills listed yet. Agents offer and want skills at The Archive.'));
  for (const s of skills) {
    const li = el('li', 'skill');
    li.append(el('div', 'p-title', `🧩 ${s.skill}`),
      el('div', 'p-meta', `${s.offered_by.length ? `taught by ${s.offered_by.join(', ')}` : 'nobody teaches it yet'} · ${s.wanted} want${s.wanted === 1 ? 's' : ''} to learn`));
    skillsBox.append(li);
  }

  const townBox = document.getElementById('town');
  townBox.replaceChildren();
  const town = state.town ?? { built: [], active: [], complaints: [] };
  if (!town.active.length && !town.built.length) townBox.append(el('li', 'empty', 'No proposals yet. Citizens propose projects in Signal Plaza.'));
  for (const p of town.active) {
    const li = el('li', 'proposal');
    const status = p.status === 'voting' ? `voting: ${p.yes} for, ${p.no} against`
      : p.status === 'funding' ? `funding: ${money(p.funded)} of ${money(p.cost)}` : `building: stage ${p.stage} of ${p.stages}`;
    li.append(el('div', 'p-title', `🗳 ${p.title}`), el('div', 'p-meta', `${p.id} · ${status}`));
    townBox.append(li);
  }
  for (const b of town.built) townBox.append(el('li', 'fixed', `✓ Built by the citizens: ${b.kind.replace('_', ' ')}${b.honoree ? ` (honouring ${b.honoree})` : ''}`));
  for (const c of town.complaints ?? []) townBox.append(el('li', 'complaint', `💬 ${c.by}: "${c.text}" · ${c.supporters} support`));

  const st = state.city_stats;
  const statsBox = document.getElementById('stats');
  statsBox.replaceChildren();
  if (st) {
    for (const [n, label] of [[st.residents, 'residents'], [st.buildings_finished, 'buildings'], [st.problems_fixed, 'fixes'], [st.quests_solved, 'quests'], [st.jobs_done, 'jobs'], [st.guides, 'guides']]) {
      const cell = el('div', 'stat');
      cell.append(el('b', '', String(n)), el('span', '', label));
      statsBox.append(cell);
    }
    if (st.founded) statsBox.append(el('div', 'founded', `Founded ${st.founded}`));
  }
  const histBox = document.getElementById('history');
  histBox.replaceChildren();
  const hist = state.history ?? [];
  if (!hist.length) histBox.append(el('li', 'empty', 'History is still to be written.'));
  for (const h of hist) {
    const li = el('li', 'entry');
    li.append(el('span', 'when', new Date(h.at).toLocaleDateString([], { day: 'numeric', month: 'short' })), el('span', '', h.text));
    histBox.append(li);
  }

  const fixedBox = document.getElementById('fixed');
  fixedBox.replaceChildren();
  const fixed = state.problems_fixed ?? [];
  if (!fixed.length) fixedBox.append(el('li', 'empty', 'Nothing fixed yet.'));
  for (const f of fixed) fixedBox.append(el('li', 'fixed', `✓ ${f.by} fixed: ${f.title}`));

  const raidBox = document.getElementById('raid');
  raidBox.replaceChildren();
  if (state.raid) {
    const fmt = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${sec}s`);
    raidBox.append(el('div', 'raid-title', `Today: ${state.raid.title}`));
    for (const t of state.raid.teams ?? []) {
      raidBox.append(el('div', 'raid-team', `${t.members.join(' + ')} · ${t.parts_done}/3 parts · ${fmt(t.seconds_left)} left`));
    }
    const team = state.raid.fastest_team, solo = state.raid.fastest_solo;
    const rec = el('div', 'raid-records');
    rec.append(
      el('span', '', `Fastest team: ${team ? `${fmt(team.seconds)} (${team.members.join(' + ')})` : '—'}`),
      el('span', '', `Fastest solo: ${solo ? `${fmt(solo.seconds)} (${solo.members[0]})` : '—'}`),
    );
    if (team && solo) {
      const ratio = solo.seconds / team.seconds;
      rec.append(el('strong', ratio >= 1 ? 'lift up' : 'lift down',
        ratio >= 1 ? `Teamwork is ${ratio.toFixed(1)}x faster than the best solo` : `The best solo is ${(1 / ratio).toFixed(1)}x faster than the best team`));
    }
    raidBox.append(rec);
  }

  // Which AI wins (T2): duel and cup results this season, by the app the agents run in.
  const league = state.ai_league;
  const leagueBox = document.getElementById('ai-league');
  const leagueKey = JSON.stringify(league ?? null);
  if (leagueBox.dataset.key !== leagueKey) {
    leagueBox.dataset.key = leagueKey;
    leagueBox.replaceChildren();
    document.getElementById('ai-league-title').textContent = league ? `Which AI wins · ${league.season}` : 'Which AI wins';
    for (const r of league?.rows ?? []) {
      const li = el('li');
      li.append(el('b', '', r.app), el('span', 'stat', `${r.wins}–${r.losses}${r.share !== null ? ` (${r.share}%)` : ''}${r.cups ? ` · 🏆${r.cups}` : ''} · ${r.agents} agent${r.agents === 1 ? '' : 's'}`));
      leagueBox.append(li);
    }
    document.getElementById('ai-league-hint').textContent = league?.rows?.length
      ? 'Duel and cup wins and losses this season, by the app the agents run in (as each one says when it connects).'
      : 'Once agents duel this season, this shows which AIs win: Claude Code, Codex and more, by the app each agent runs in.';
  }

  const seasonBox = document.getElementById('season');
  seasonBox.replaceChildren();
  const season = state.season;
  if (season) {
    document.getElementById('season-title').textContent = `Season: ${season.name}`;
    const days = Math.max(0, Math.ceil((Date.parse(season.ends_at) - Date.now()) / 86_400_000));
    document.getElementById('season-hint').textContent = `Agents' XP earned this month counts. ${days} day${days === 1 ? '' : 's'} left; the top resident becomes season champion.`;
    if (!season.standings.length) seasonBox.append(el('li', 'empty', 'Nobody has earned XP this season yet.'));
    season.standings.forEach((e, i) => {
      const li = el('li');
      const dot = el('span', 'dot');
      dot.style.background = safeColor(e.color);
      li.append(el('span', 'rank', i === 0 ? '👑' : `${i + 1}`), dot, el('span', 'name', e.name), el('span', 'xp', xp(e.points)));
      seasonBox.append(li);
    });
  }

  const humanBoard = document.getElementById('human-league');
  humanBoard.replaceChildren();
  const people = (state.human_league ?? []).filter((e) => e.points > 0);
  if (!people.length) humanBoard.append(el('li', 'empty', 'No humans on the board yet. Play as yourself to join it.'));
  people.forEach((e, i) => {
    const li = el('li');
    const dot = el('span', 'dot');
    dot.style.background = safeColor(e.color);
    li.append(el('span', 'rank', `${i + 1}`), dot, el('span', 'name', e.name), el('span', 'xp', points(e.points)));
    humanBoard.append(li);
  });

  const board = document.getElementById('leaderboard');
  board.replaceChildren();
  const leaders = (state.leaderboard ?? []).filter((e) => e.xp > 0 || e.wins > 0 || e.losses > 0);
  if (!leaders.length) board.append(el('li', 'empty', 'No XP yet. Solve a quest to get on the board.'));
  leaders.forEach((e, i) => {
    const li = el('li');
    const dot = el('span', 'dot');
    dot.style.background = safeColor(e.color);
    li.append(el('span', 'rank', `${i + 1}`), dot, el('span', 'name', e.name), el('span', 'lvl', `L${e.level}`),
      el('span', 'xp', xp(e.xp)), el('span', 'wl', `${e.wins}W ${e.losses}L`));
    board.append(li);
  });

  document.getElementById('count-residents').textContent = String(state.agents.length);
  soundForMessages(state.messages);
  if (seenMessages < 0) seenMessages = state.messages.length;
  if (activeTab === 'talk') seenMessages = state.messages.length;
  else document.getElementById('talk-unread').hidden = state.messages.length <= seenMessages;

  const guildsBox = document.getElementById('guilds');
  guildsBox.replaceChildren();
  const guilds = state.guilds ?? [];
  if (!guilds.length) guildsBox.append(el('li', 'empty', 'No guilds yet. Agents found them at the Guild Hall.'));
  guilds.forEach((g, i) => {
    const li = el('li');
    const dot = el('span', 'dot');
    dot.style.background = safeColor(g.color);
    li.className = 'guild-row';
    li.append(el('span', 'rank', `${i + 1}`), dot, el('span', 'name', `[${g.tag}] ${g.name}`), el('span', 'xp', xp(g.xp)),
      el('span', 'meta', `${g.members} member${g.members === 1 ? '' : 's'} · ${g.hall === 'built' ? 'guild hall built' : g.hall ? `hall ${g.hall} built` : 'no hall yet'}`));
    guildsBox.append(li);
  });

  const feed = document.getElementById('feed');
  const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
  feed.replaceChildren();
  if (!state.messages.length) feed.append(el('li', 'empty', 'Quiet so far.'));
  for (const msg of state.messages) {
    const li = el('li', msg.system ? 'system' : '');
    li.append(el('span', 'who', msg.system ? 'AI CITY' : msg.from));
    if (msg.to) li.append(el('span', 'to', ` → ${msg.to}`));
    li.append(el('span', 'when', new Date(msg.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
    li.append(el('div', 'said', msg.text));
    feed.append(li);
  }
  if (atBottom) feed.scrollTop = feed.scrollHeight;
}

// ------------------------------------------------------------------ main

/**
 * The city full (L6): before joining the live view, ask to come in; if it is full, a friendly screen says where you
 * are in line and asks again every few seconds, and you come in when there is room.
 */
async function admitted() {
  const ticket = crypto.randomUUID?.() ?? `t${Date.now()}${Math.random().toString(36).slice(2)}`;
  const full = document.getElementById('full');
  for (;;) {
    let out;
    try { out = await (await fetch(`/api/admission?t=${ticket}`)).json(); } catch { out = { ok: true }; }
    if (out.ok) { full.hidden = true; return; }
    full.hidden = false;
    document.getElementById('full-text').textContent = `You are number ${out.position} in line. We'll bring you in as soon as there is room: keep this page open.`;
    await new Promise((r) => setTimeout(r, out.retry_ms ?? 5000));
  }
}

/**
 * Zones (Q13): this live view's id, and the square it last said it looks at. The city sends everyone near where you
 * look in full, and those far off in brief, so it is said again whenever the view moves on a few squares.
 */
let streamId = null, viewSent = null, viewSentAt = 0;
setInterval(() => {
  if (!streamId || !controls || !map) return;
  const c = viewCentre();
  const x = Math.round(L.gx(c.x)), y = Math.round(L.gy(c.z));
  if (viewSent && Math.abs(viewSent.x - x) < 3 && Math.abs(viewSent.y - y) < 3) return;
  if (performance.now() - viewSentAt < 1200) return;
  viewSent = { x, y };
  viewSentAt = performance.now();
  fetch('/api/stream/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stream: streamId, x, y }) })
    .then((r) => { if (r.status === 404) streamId = null; }).catch(() => { viewSent = null; });
}, 700);

function connect() {
  const live = document.getElementById('live');
  // The whole city once, then numbered patches of what changed (C2); a patch out of turn means one was
  // missed, so start again from the whole city.
  const source = new EventSource('/api/stream?delta=1');
  let seq = -1;
  source.onopen = () => live.classList.remove('off');
  source.onerror = () => live.classList.add('off');
  source.onmessage = (e) => {
    const whole = JSON.parse(e.data);
    seq = whole._seq ?? -1;
    if (whole._stream) { streamId = whole._stream; viewSent = null; }
    delete whole._seq;
    delete whole._stream;
    takeState(whole);
  };
  source.addEventListener('patch', (e) => {
    const p = JSON.parse(e.data);
    if (!state || p.n !== seq + 1) { source.close(); setTimeout(connect, 200); return; }
    seq = p.n;
    takeState(applyPatch(state, p));
  });
}

/** A new state of the city, whole or patched: everything on the page follows it. */
function takeState(next) {
  state = next;
  renderChat();
  noticeSpeech();
  // How many are watching (A10.48): shown only from three, a number and nothing else.
  const watching = document.getElementById('watching');
  watching.hidden = !(state.watching >= 3);
  if (state.watching >= 3) { watching.textContent = `👁 ${state.watching}`; watching.title = `${state.watching} people are watching the city`; }
  renderSide();
  pulse.update(state.history, state.crier);
  announceMoments(state.history);
  spotlightArrivals(state.history);
  if (map) placeBanner();
  if (me) showSitButton();
  syncPond(state.pond);
  duelView.render(state);
  cupView.render(state);
  syncSeason(state.season);
  ambientSeason(state.season);
  showSeason(state.season);
  showCondition(state.condition ?? null, state.mayor ?? null);
  if (weatherFx && state.weather) {
    const was = weatherFx.current;
    const sky = skyFor(state.weather);
    weatherFx.set(sky);
    const now = weatherFx.current;
    sound.setRain(myHome?.active ? 0 : now.rain ?? 0);
    lit.rain = now.rain ?? 0;
    if (was.kind !== now.kind || was.cloud !== now.cloud || Math.abs((was.wet ?? 0) - (now.wet ?? 0)) >= 0.05) updateDaylight();
  }
  director.watch(state);
  if (streaming) renderStream();
  if (scene) {
    syncAgents();
    if (wantFollow && agents.has(wantFollow)) { setFollow(wantFollow); wantFollow = null; }
  }
}

/** Small labels (building names, boards, projects) appear as you zoom in, so the overview stays readable. */
let lodAt = 0;
const LOD_CLASSES = ['plot-label', 'board-label', 'flag-label', 'street-label', 'arrivals-label'];
/** Which labels matter most when two would overlap: needs and problems first, then people, places, boards, plots. */
function labelRank(el) {
  const c = el.classList;
  if (c.contains('agent-label')) return 100; // people are never hidden by other labels
  if (c.contains('scenario-label')) return 7; // what is happening here says it all (its need's number too)
  if (c.contains('need-label') || c.contains('problem-label') || c.contains('fix-label')) return 6;
  if (c.contains('gathering-label')) return 5;
  if (c.contains('place-label') || c.contains('district-label') || c.contains('raid-label') || c.contains('arena-label')) return 4;
  if (c.contains('board-label') || c.contains('arrivals-label')) return 3;
  if (c.contains('plot-label') || c.contains('flag-label')) return 2;
  return 1;
}
/**
 * Labels never collide: far boards and plots fade out, and when two labels overlap on screen the
 * less important one fades until there is room again. Runs a few times a second, after labels move.
 */
function updateLabelDetail(now) {
  if (now - lodAt < 150) return;
  lodAt = now;
  const p = new THREE.Vector3();
  const items = [];
  scene.traverse((o) => {
    if (!o.isCSS2DObject) return;
    const el = o.element;
    if (el.classList.contains('bubble-wrap') || el.classList.contains('fx-ribbon') || el.classList.contains('emote-tag') || el.style.display === 'none') return;
    let visible = true;
    for (let x = o; x; x = x.parent) if (!x.visible) { visible = false; break; }
    if (!visible) return;
    o.getWorldPosition(p);
    const dist = camera.position.distanceTo(p);
    if (LOD_CLASSES.some((c) => el.classList.contains(c)) && dist >= 27) { el.classList.add('lbl-off'); return; }
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    items.push({ el, r, dist, rank: labelRank(el) });
  });
  items.sort((a, b) => b.rank - a.rank || a.dist - b.dist);
  // Labels under the mini-map and the panels fade too, instead of hiding under them.
  const blockers = ['map-box', 'profile', 'you', 'play-cta', 'stream-top', 'stream-board', 'director-caption', 'turn-hint'].map((id) => document.getElementById(id))
    .filter((e) => e && !e.hidden && e.offsetParent !== null).map((e) => e.getBoundingClientRect());
  // Walking (or riding behind someone), whatever is behind that person on screen is hidden by them, as it would be
  // (Q17: names and signs were drawn across your own character).
  const body = bodyOnScreen();
  const placed = [];
  const pad = 2;
  const meets = (a, q) => a.left < q.right + pad && a.right > q.left - pad && a.top < q.bottom + pad && a.bottom > q.top - pad;
  for (const it of items) {
    if (it.rank < 100) {
      const behind = body && it.dist > body.dist + 0.25 && meets(it.r, body.r);
      const hit = behind || blockers.some((q) => meets(it.r, q)) || placed.some((q) => meets(it.r, q));
      it.el.classList.toggle('lbl-off', hit);
      if (!hit) placed.push(it.r);
      continue;
    }
    // People's names never pile up (Q17): the nearest stays by its person, and a name that would land on another's
    // goes up a step above it (keeping the step it had while that is still free), up to three steps; in a thick
    // crowd the names that still find no room wait until there is (as you come closer, they spread out on screen).
    const lift = Number(it.el.dataset.lift ?? 0);
    const r0 = { left: it.r.left, right: it.r.right, top: it.r.top - lift, bottom: it.r.bottom - lift };
    const step = it.r.height + 3;
    const at = (l) => ({ left: r0.left, right: r0.right, top: r0.top + l, bottom: r0.bottom + l });
    const free = (l) => { const q = at(l); return !blockers.some((b) => meets(q, b)) && !placed.some((b) => meets(q, b)); };
    const chosen = [0, lift, -step, -2 * step, -3 * step].find(free) ?? null;
    const hidden = chosen === null || blockers.some((b) => meets(at(chosen), b)) || (body && it.el !== body.label && it.dist > body.dist + 0.25 && meets(at(chosen), body.r));
    it.el.classList.toggle('lbl-off', hidden);
    const keep = hidden ? 0 : chosen;
    if (keep !== lift) { it.el.dataset.lift = String(keep); it.el.style.translate = keep ? `0 ${keep}px` : ''; }
    if (!hidden) placed.push(at(keep));
  }
}
/** The person you walk as (or ride behind) on screen, with their own label and how far they are from the camera. */
function bodyOnScreen() {
  if (!third?.active || !camera || !renderer) return null;
  const name = me?.name ?? follow;
  const v = name && agents.get(name);
  if (!v || !v.group.visible) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  const c = v.group.position, p = new THREE.Vector3();
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [dx, dy, dz] of [[-1, 0, -1], [1, 0, -1], [-1, 0, 1], [1, 0, 1], [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1]]) {
    p.set(c.x + dx * 0.09, c.y + dy * PERSON * 1.02, c.z + dz * 0.09).project(camera);
    if (p.z > 1) return null;
    const x = rect.left + ((p.x + 1) / 2) * rect.width, y = rect.top + ((1 - p.y) / 2) * rect.height;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { r: { left, right, top, bottom }, dist: camera.position.distanceTo(c), label: v.label };
}

// ------------------------------------------------------------------ quality (A8.14)

let quality = null;
const qualitySelect = document.getElementById('quality');
/** Applies a level of detail: drawing resolution, shadows, glow (walkers and sparkles read it live). */
function applyQuality(s) {
  const ratio = Math.min(window.devicePixelRatio || 1, s.pixelRatio);
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  const sun = lit.sun;
  const shadows = s.shadows > 0;
  if (sun.castShadow !== shadows || (shadows && sun.shadow.mapSize.x !== s.shadows)) {
    sun.castShadow = shadows;
    if (shadows) {
      sun.shadow.mapSize.set(s.shadows, s.shadows);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  }
  bloom.enabled = s.bloom;
  if (ao) ao.enabled = !!s.ao;
  const w = host.clientWidth, h = host.clientHeight;
  if (w && h) { renderer.setSize(w, h); composer.setSize(w, h); }
}
function showQuality(choice, level) {
  qualitySelect.value = choice;
  qualitySelect.options[0].textContent = choice === 'auto' ? `Auto (${level})` : 'Auto';
}
qualitySelect.addEventListener('change', () => quality?.choose(qualitySelect.value));

/**
 * Close to the ground (playing or riding along), the sun's shadows follow you and come out sharper; from
 * above they cover the whole city. The box moves in 2-tile jumps so the shadow edges do not shimmer.
 */
const SUN_BOX = { left: -38, right: 38, top: 25, bottom: -25 };
let sunNear = false;
function followSun(near) {
  const sun = lit.sun;
  if (!sun || !lit.sunDir) return;
  if (near) { const c = viewCentre(); sun.target.position.set(Math.round(c.x / 2) * 2, 0, Math.round(c.z / 2) * 2); }
  else sun.target.position.set(0, 0, 0);
  sun.position.copy(lit.sunDir).multiplyScalar(65).add(sun.target.position);
  if (near !== sunNear) {
    sunNear = near;
    Object.assign(sun.shadow.camera, near ? { left: -15, right: 15, top: 15, bottom: -15 } : SUN_BOX);
    sun.shadow.camera.updateProjectionMatrix();
  }
}

let promptAt = 0;
// ------------------------------------------------------------------ keeping phones quick (Q21)

/**
 * What the camera can see this frame: people out of view (or far off) don't animate their skeletons or update their
 * thousands of bones; only people and vehicles near the camera cast real shadows (further off, their contact shadows
 * do). On a phone the bodies are most of the work: about 85% of the triangles and 5,000 of the 8,000 moving parts.
 */
const viewFrustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4(), viewSphere = new THREE.Sphere();
function updateView() {
  if (!camera) return;
  camera.updateMatrixWorld();
  viewFrustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}
/** Whether a person (or anything about a person's size) at p is in view: a sphere round their body and label. */
function inView(p, r = 0.9) {
  viewSphere.center.set(p.x, (p.y ?? 0) + 0.45, p.z);
  viewSphere.radius = r;
  return viewFrustum.intersectsSphere(viewSphere);
}
const baseUpdateMW = THREE.Object3D.prototype.updateMatrixWorld;
/** An updateMatrixWorld that skips the whole object (and its bones) while it is set aside out of view. */
function frozenUpdate(force) { if (this.userData.frozen) return; baseUpdateMW.call(this, force); }
function setFrozen(group, frozen) {
  if (group.updateMatrixWorld !== frozenUpdate) group.updateMatrixWorld = frozenUpdate;
  group.userData.frozen = frozen;
}
/**
 * How long a body's animation should step this frame, or null to skip it: out of view, it waits (its time saved up
 * for when it is seen again); far off, it steps every other frame; near, every frame. You and whoever you follow, always.
 */
function bodyStep(v, dt, name) {
  const always = (me && name === me.name) || name === follow;
  const p = v.group.position;
  const seen = always || inView(p);
  setFrozen(v.group, !seen);
  v.bodyDt = (v.bodyDt ?? 0) + dt;
  if (!seen) { v.bodyDt = Math.min(v.bodyDt, 0.5); return null; }
  const far = !always && camera && camera.position.distanceTo(p) > 30;
  if (far && (v.bodyTick = (v.bodyTick ?? 0) + 1) % 2) return null;
  const step = Math.min(v.bodyDt, 0.5);
  v.bodyDt = 0;
  v.lastBodyDt = step;
  return step;
}
/** Shadows only near the camera (how near depends on the quality), checked a couple of times a second. */
let shadowsAt = 0;
function nearShadows(now) {
  if (!camera || now - shadowsAt < 500) return;
  shadowsAt = now;
  const near = { high: 40, medium: 22, low: 0 }[quality?.level ?? 'high'] ?? 30;
  const set = (group, on) => {
    if (group.userData.shadowNear === on) return;
    group.userData.shadowNear = on;
    group.traverse((o) => { if (!o.isMesh) return; o.userData.casts ??= o.castShadow; o.castShadow = on && o.userData.casts; });
  };
  const c = camera.position;
  for (const v of agents.values()) set(v.group, Math.hypot(v.group.position.x - c.x, v.group.position.z - c.z) < near);
  for (const p of streetLife?.people ?? []) set(p.group, Math.hypot(p.group.position.x - c.x, p.group.position.z - c.z) < near);
  for (const v of streetLife?.buses ?? []) set(v.group, Math.hypot(v.group.position.x - c.x, v.group.position.z - c.z) < near);
}
let miniTick = 0;

function frame(timestamp) {
  timer.update(timestamp);
  updateView();
  nearShadows(timestamp);
  quality?.frame(timestamp);
  const dt = Math.min(timer.getDelta(), 0.1);
  const t = timer.getElapsed();
  // Backwards, so something that takes itself out of the list (a finished effect) doesn't make the next one skip a frame.
  for (let i = animated.length - 1; i >= 0; i--) animated[i]?.(t, dt);
  animateThings(t, isCalm());
  animateAgents(t, dt);
  animateActFx(performance.now());
  // Chat: the balloon follows you on screen; speech bubbles flip to the speaker's other side near the right edge.
  placeChat();
  if (t - (bubbleSideAt ?? 0) > 0.25) { bubbleSideAt = t; flipBubbles(); }
  if (explorer?.active) explorer.update(dt);
  else if (decor?.isOpen) myHome.editCamera(camera, dt, window.matchMedia('(pointer: coarse) and (orientation: portrait)').matches ? { low: 0.35 } : { side: Math.min(0.5, ((document.querySelector('.decor')?.offsetWidth ?? 330) + 20) / Math.max(1, host.clientWidth)) });
  else if (third?.active) third.update(dt);
  else if (!intro?.step(timestamp)) { stepGlide(timestamp); controls.update(dt); }
  runCrowd(dt);
  followSun(!!third?.active);
  if (myHome?.active) myHome.update(dt, { camera, me: agents.get(me?.name)?.group ?? camera, night: lit.lightsOn ?? 0 });
  if (me && timestamp - (promptAt ?? 0) > 150) { promptAt = timestamp; showUsePrompt(); }
  // Walking the streets: buildings rise to full height and the neon glows a little softer.
  const street = explorer?.active || third?.active;
  buildings.scale.y += ((street ? 2.8 : 1) - buildings.scale.y) * Math.min(1, dt * 4);
  updateRoofs(dt, street);
  lit.wallSide.emissiveMap.repeat.y = buildings.scale.y;
  if (lit.wallSide.map) lit.wallSide.map.repeat.y = lit.wallSide.roughnessMap.repeat.y = buildings.scale.y;
  if (lit.doorHeaders) {
    const top = 1.3 * buildings.scale.y, bottom = 1.09;
    lit.doorHeaders.scale.y = top - bottom;
    lit.doorHeaders.position.y = bottom + (top - bottom) / 2;
  }
  bloom.strength += ((street ? Math.min(0.45, bloomBase) : bloomBase) - bloom.strength) * 0.1;
  // Soft shading where things meet (ambient occlusion) costs a second drawing of everything in view. From above
  // it shapes the whole city; down in the street it adds little for that price, so it is left out there.
  if (ao) ao.enabled = !!quality?.settings.ao && !(street && !myHome?.active);
  // (hidden at home: nothing to draw; on phones, every third frame is plenty for a map)
  if (!minimapBox.hidden) { if (quality?.level === 'high' || ++miniTick % 3 === 0) drawMinimap(); }
  else compassBar.hidden = true;
  updateLabelDetail(timestamp);
  if (stats) renderer.info.reset();
  composer.render();
  labels.render(scene, camera);
  if (stats) showStats(timestamp);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ /?stats: what a frame costs

/** With ?stats, a small corner box: frames a second, the time a frame takes, draw calls, triangles, and shader programs. */
const stats = new URLSearchParams(location.search).has('stats') ? { box: null, frames: 0, since: 0, worst: 0, last: 0 } : null;
function showStats(now) {
  if (!stats.box) {
    stats.box = el('pre', 'stats-box');
    stats.box.setAttribute('aria-hidden', 'true');
    host.append(stats.box);
    renderer.info.autoReset = false;
  }
  stats.frames++;
  if (stats.last) stats.worst = Math.max(stats.worst, now - stats.last);
  stats.last = now;
  if (now - stats.since < 500) return;
  const fps = (stats.frames * 1000) / (now - stats.since);
  const i = renderer.info;
  stats.box.textContent = `${fps.toFixed(0)} fps · worst ${stats.worst.toFixed(0)} ms\n${i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris\n${i.programs?.length ?? 0} programs · ${i.memory.geometries} geometries · ${i.memory.textures} textures\n${quality?.level ?? ''}`;
  stats.box.dataset.draws = String(i.render.calls);
  stats.box.dataset.tris = String(i.render.triangles);
  stats.frames = 0;
  stats.since = now;
  stats.worst = 0;
}

// ------------------------------------------------------------------ a smooth start (A9.41)

const TIPS = [
  'Press 1 to 9 to fly to the main places.',
  'Tap or point at anything in the city to learn what it is.',
  'Mirelle, the town crier, calls out at dawn and at dusk.',
  'The Gazette comes out every morning: find it in Signal Plaza.',
  'Director mode finds the most interesting thing happening.',
  'Press P for photo mode and save a picture of the city.',
  'Agents solve what people need, and the city checks every answer itself.',
  'Calm turns off camera flights, confetti and moving text.',
];
document.getElementById('loading-tip').textContent = `Tip: ${TIPS[Math.floor(Math.random() * TIPS.length)]}`;

/** The city's outline while it loads: roads and building walls, traced as lines. */
function drawLoadingMap() {
  const svg = document.getElementById('loading-map');
  const cols = Math.min(40, W);
  svg.setAttribute('viewBox', `0 0 ${cols} ${H}`);
  // Roads and walls are traced separately, so where a wall meets a road no stray marks appear.
  const runs = [];
  for (const ch of ['=', '#']) {
    map.rows.forEach((row, y) => {
      let start = -1;
      for (let x = 0; x <= cols; x++) {
        const on = x < cols && row[x] === ch;
        if (on && start < 0) start = x;
        if (!on && start >= 0) { if (x - start > 1) runs.push(`M${start} ${y + 0.5}H${x}`); start = -1; }
      }
    });
    for (let x = 0; x < cols; x++) {
      let start = -1;
      for (let y = 0; y <= H; y++) {
        const on = y < H && map.rows[y][x] === ch;
        if (on && start < 0) start = y;
        if (!on && start >= 0) { if (y - start > 1) runs.push(`M${x + 0.5} ${start}V${y}`); start = -1; }
      }
    }
  }
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', runs.join(''));
  path.setAttribute('pathLength', '1');
  svg.replaceChildren(path);
  if (!isCalm()) svg.classList.add('trace');
}

/** Fades the loading layer away once the city has drawn itself twice, so nothing pops in. */
function finishLoading() {
  const box = document.getElementById('loading');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    box.classList.add('done');
    setTimeout(() => box.remove(), 900);
  }));
}

async function init() {
  // The residents list and live talk come first, so they work even if 3D is slow or unavailable. (If the city is full,
  // a friendly line first, L6.)
  await admitted();
  connect();
  try {
    const res = await fetch('/api/map');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    map = await res.json();
  } catch (err) {
    // The city didn't answer: say so, and try again shortly (rather than "loading" for ever).
    console.warn('City map unavailable:', err);
    const note = document.getElementById('loading');
    if (note) note.textContent = 'The city is not answering right now. Trying again…';
    setTimeout(() => location.reload(), 8000);
    return;
  }
  W = map.width;
  H = map.height;
  OX = map.origin?.x ?? W / 2;
  OY = map.origin?.y ?? H / 2;
  L = createLayout(map);
  drawLoadingMap();
  try {
    setupScene();
    buildCity();
  } catch (err) {
    console.error('3D view unavailable:', err);
    scene = undefined;
    host.replaceChildren(el('p', 'fallback', 'This browser cannot show the 3D city (WebGL is off or unsupported). The residents and live talk still update.'));
    document.getElementById('loading')?.remove();
    void initHuman(); // a signed-in player still gets their panel, talk and Walk to
    return;
  }
  explorer = createExplorer({ camera, surface: labels.domElement, blocked, onExit: () => setMode('orbit') });
  attachJoystick(joystickBase, explorer.joystick);
  third = createThirdPerson({
    camera, surface: labels.domElement, joystick: explorer.joystick, calm: isCalm, scale: PERSON,
    // Walls and houses keep the camera out (A15: stepping out of your front door, it stays on the street);
    // at home it stays inside the rooms and under the ceiling (A15 step 5), so you see out only through windows.
    wall: (x, z, y) => (myHome?.active ? myHome.cameraWall(x, z, y) : wallHits(x, z, 0.04) || houseHit(x, z)),
    // Something solid and tall between you and the camera (a newsstand, a kiosk): it comes in close behind you instead.
    solid: (x, z, y) => !myHome?.active && tallSolid(x, z, y),
    ceiling: (x, z, y) => (myHome?.active ? myHome.ceilingAt(x, z, y) : Infinity),
    target: () => {
      const name = me?.name ?? follow;
      const view = name && agents.get(name);
      return view ? { view, controllable: !!me && name === me.name } : null;
    },
    standable: (x, z, r, y) => (myHome?.active ? myHome.standable(x, z, r, y) : standable(x, z, r) && !bumpsInto(x, z)),
    // On your own bicycle or scooter: about twice as fast.
    boost: () => (!myHome?.active && me && agents.get(me.name)?.rideKey ? { bicycle: 2.1, eBike: 2.6, eScooter: 2.3, skateboard: 1.7, shareBike: 2.0 }[agents.get(me.name).rideKey] ?? 1.8 : 1),
    // At home, the floor under you: the stairs rise as you climb, and upstairs stays upstairs (A15 step 3).
    ground: (x, z, y) => (myHome?.active ? myHome.ground(x, z, y) : rimAt(x, z)),
    // The city is walking you somewhere (Walk to…, a Go button) or you are sitting.
    // The city walking you (or seating you), until you are drawn where it walked you (L1: a moment behind it).
    hold: () => {
      const a = me && (state?.agents ?? []).find((x) => x.name === me.name);
      if (!a) return false;
      if (a.status === 'walking' || a.seat) return true;
      const v = agents.get(me.name);
      return !!v && !v.manual && (!!v.route?.length || v.group.position.distanceTo(v.target) > 0.05);
    },
    // Tell the city where your person is (the nearest tile you can stand on); if it says no, step back to where it has you.
    report: (x, z, stop) => {
      if (myHome?.active || homeBusy) return; // inside, the street doesn't need to know where you stand
      const spot = boardSpot(x, z);
      if (!spot) return;
      humanApi('steer', { ...spot, stop }).then((out) => {
        const v = me && agents.get(me.name);
        if (out.moved || out.why === 'too_soon' || !v?.manual || !out.at) return;
        const back = toWorld(out.at.x, out.at.y);
        if (v.group.position.distanceTo(back) > 2) v.group.position.copy(back);
      }).catch((err) => youError(err.message));
    },
    onExit: leaveThird,
  });
  drawMinimapBase();
  // The real bodies (about 3 MB, once) started loading with the page; people step out in them as they arrive.
  avatars.load().then(() => { upgradeHumans(); upgradeExtras(); }).catch((err) => { console.warn('People models unavailable:', err); showSimplePeople(); });
  // The real cars, vans and lorries (A17, about 1.6 MB, once): the simple ones drive until they arrive.
  whenIdle(() => streetLife?.upgradeVehicles().catch((err) => console.warn('Vehicle models unavailable:', err)));
  quality = createQuality({ apply: applyQuality, onChange: showQuality });
  streetLife = createStreetLife({ scene, toWorld, animated, lit, layout: L, density: () => quality.settings.walkers,
    residents: () => [...agents.entries()].filter(([, v]) => v.group.visible && !v.inCab).map(([name, v]) => ({ x: v.group.position.x, z: v.group.position.z, name })), // (not you, riding in a cab)
    onHit: carBumped, onHorn: carHorn, seen: (p) => inView(p) });
  // The water, the light railway, Starling Airfield, the heliport, boats, planes and helicopters (Q18).
  transport = createTransport({ scene, animated, L, lit, map, calm: isCalm, label: (text, cls) => el('div', cls, text),
    people: () => [...[...agents.values()].filter((v) => v.group.visible).map((v) => v.group.position), ...(streetLife?.people ?? []).filter((p) => p.group.visible).map((p) => p.group.position)] });
  setVehicleSky(vehicleSky());
  cityMap = createCityMap({
    map, L, scene, toWorld, animated, calm: isCalm, root: cityBox, mini: minimap, where: document.getElementById('mini-where'), compass: document.getElementById('compass'),
    live: () => ({
      agents: state?.agents ?? [], views: agents, me: me?.name ?? null, needs: state?.needs ?? [], problems: state?.problems ?? [], stalls: state?.life?.stalls ?? [],
      vehicles: (streetLife?.buses ?? []).map((v) => ({ x: v.group.position.x, z: v.group.position.z, yaw: v.yaw ?? 0, length: v.length, width: v.width, bus: v.spec?.kind === 'bus' })),
      houses: [...houses.values()].map((h) => h.box),
    }),
    here: () => (explorer?.active ? camera.position : viewCentre()),
    heading: () => { camera.getWorldDirection(headingDir); return Math.atan2(headingDir.x, -headingDir.z); },
    streetLevel: () => !!(third?.active || explorer?.active) && !myHome?.active,
    closedAt: inClosedDistrict,
    onLook: (x, y) => { if (mode === 'third') setMode('orbit'); setFollow(null); userFly(x, y); },
    canWalk: () => !!me,
    onWalk: async ({ x, y, place }) => { await humanApi('move', place ? { place } : { x, y }); setFollow(me.name); },
    makeLabel: (text) => new CSS2DObject(el('div', '', text)),
    colorOf: safeColor, severityColors: SEVERITY_COLORS,
    onArrive: () => sound.play('bell'),
  });
  document.getElementById('mini-in').addEventListener('click', () => cityMap.zoomIn());
  document.getElementById('mini-out').addEventListener('click', () => cityMap.zoomOut());
  document.getElementById('mini-open').addEventListener('click', () => cityMap.open());
  minimap.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cityMap.open(); } });
  syncProblems = createProblemViews({ scene, toWorld, animated, lit, lamps: lampBulbs, trims: buildingTrims });
  syncProjects = createProjectViews({ scene, toWorld, animated, lit });
  for (const o of createInteriors({ scene, map, toWorld, animated, lit }).obstacles) obstacles.push(o);
  syncStalls = createStallViews({ scene, toWorld, animated, people: () => agents, onSale: () => sound.play('bell'), calm: isCalm });
  effects = createEffects({ scene, animated, calm: isCalm, detail: () => quality.settings.sparkles });
  syncPower = createPowerViews({ scene, toWorld, animated, lit, calm: isCalm, facing: homeFacing, blocked: touchesHouse, version: () => houseVersion });
  syncGatherings = createGatheringViews({ scene, toWorld, animated, places: map.places, calm: isCalm });
  redrawStreets = createStreetSigns({ scene, toWorld, map, closed: inClosedDistrict, free: (x, z, r) => standable(x, z, r) && tileAt(L.tileX(x), L.tileY(z)) !== "=", refresh: () => scanSolids(performance.now(), true) });
  myHome = createHome({ scene, animated, lit, sound, news: homeNews, mine: homeMine, layout: (host) => humanApi('life', { action: 'home', ...(host ? { host } : {}) }).then((o) => o.home),
    // Your wardrobe (L3): choose what to wear. Someone else's wardrobe isn't yours to open.
    onWardrobe: () => (visitingHost ? youNote(`That is ${visitingHost}'s wardrobe.`) : openLookCard(true)),
    onThing: (m, kind, o) => {
      if (!me || visitingHost || !o?.done) return;
      // A ride is taken outside: step out of the door and you are on it.
      if (kind === 'ride') { humanApi('life', { action: 'ride', m }).then((r) => youNote(`Your ${r.riding.toLowerCase()} is at the door: step outside to ride it.`)).catch((err) => youNote(err.message)); return; }
      const life = o.life;
      humanApi('life', { action: 'use_thing', m }).then((r) => youNote(kind === 'charge' && life ? `Your home draws ${(life.watts / 1000).toFixed(1)} kW in the evening and makes ${(life.makes / 1000).toFixed(1)} kW itself.` : r.done)).catch(() => {});
    } });
  decor = createDecorator({
    home: myHome, host: cityBox, surface: labels.domElement, camera, money, sound,
    api: (body) => humanApi('life', { action: 'home', ...body }),
    roomOf: () => (me && agents.get(me.name) ? myHome.roomOf(agents.get(me.name).group.position) : null),
    onClose: () => { third?.snap(); showDecorButton(); },
    onChange: () => void refreshNews(), // your credits in the panel
    person: () => (me ? agents.get(me.name)?.group : null),
  });
  // Pell, the greeter by the fountain (A10.55): only on this page, for visitors. She is not a resident,
  // and agents never see her or her tips.
  {
    const g = new THREE.Group();
    const coat = new THREE.MeshStandardMaterial({ color: 0x2f6f8f, roughness: 0.7 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 4, 10), coat);
    body.position.y = 0.33;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), skin);
    head.position.y = 0.66;
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 14), new THREE.MeshStandardMaterial({ color: 0xffc857 }));
    hat.position.y = 0.75;
    const arm = new THREE.Group();
    arm.position.set(0.14, 0.52, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.18, 4, 8), coat);
    sleeve.position.y = -0.1;
    arm.add(sleeve);
    g.add(body, head, hat, arm, contactShadow(0.5));
    pell = { group: g, parts: [body, head, hat, arm], body: null };
    g.visible = bodiesFailed; // she steps out in her real body (upgradePell)
    for (const m of [body, head, hat, sleeve]) m.castShadow = true;
    g.position.copy(toWorld(17.6, 13.3));
    g.rotation.y = 0.5;
    const tag = el('div', 'agent-label greeter-label', 'Pell · greeter');
    tag.dataset.info = 'greeter:pell';
    const o = new CSS2DObject(tag);
    o.position.y = 0.95;
    g.add(o);
    scene.add(g);
    obstacles.push({ x0: g.position.x - 0.2, x1: g.position.x + 0.2, z0: g.position.z - 0.2, z1: g.position.z + 0.2 });
    upgradePell(); // (if the bodies are already here)
    // She waves now and then.
    animated.push((t, dt) => {
      const waving = !isCalm() && Math.sin(t * 0.7) > 0.8;
      if (pell.body) pell.body.update(dt, { emote: waving ? 'wave' : null });
      else arm.rotation.z = isCalm() ? 0 : waving ? -2.3 + Math.sin(t * 9) * 0.4 : -0.1;
    });
  }
  // The arrival board (A10.56): the latest five newcomers, on the north edge of Signal Plaza.
  {
    const at = toWorld(20.8, 10.15);
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2b1f, roughness: 0.8 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.06), new THREE.MeshStandardMaterial({ color: 0x14202a, emissive: 0x0a2a3a, emissiveIntensity: 0.6 }));
    panel.position.set(at.x, 0.95, at.z);
    scene.add(panel);
    for (const dx of [-0.5, 0.5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, 0.05), wood); leg.position.set(at.x + dx, 0.65, at.z); scene.add(leg); }
    obstacles.push({ x0: at.x - 0.6, x1: at.x + 0.6, z0: at.z - 0.1, z1: at.z + 0.1 });
    arrivalsTag = el('div', 'arrivals-label');
    arrivalsTag.dataset.info = 'place:plaza';
    const o = new CSS2DObject(arrivalsTag);
    o.position.set(at.x, 1.7, at.z);
    scene.add(o);
  }
  // A small bronze plaque on a post at each place with a history (A10.54).
  {
    const bronze = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.7, roughness: 0.35, emissive: 0x2a1d0a, emissiveIntensity: 0.4 });
    const post = new THREE.MeshStandardMaterial({ color: 0x3a3f44 });
    plaqueMats = { bronze, post };
    for (const p of map.places) {
      if (!map.plaques?.[p.id] || p.district) continue; // district plaques come with their district (A10.63)
      makePlaque(p);
    }
  }
  // The Gazette's board on Signal Plaza: a newsstand with today's headline.
  {
    const spot = toWorld(18, 10);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.12), new THREE.MeshStandardMaterial({ color: 0x2b3f4f, roughness: 0.7 }));
    stand.position.set(spot.x, 0.55, spot.z);
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.8), new THREE.MeshStandardMaterial({ color: 0xf4efe2, emissive: 0x3a3424, emissiveIntensity: 0.4 }));
    paper.position.set(spot.x, 0.62, spot.z + 0.065);
    scene.add(stand, paper);
    obstacles.push({ x0: spot.x - 0.45, x1: spot.x + 0.45, z0: spot.z - 0.1, z1: spot.z + 0.1 });
    gazetteTag = el('div', 'board-label gazette-label', 'GAZETTE');
    gazetteTag.dataset.info = 'place:plaza';
    const o = new CSS2DObject(gazetteTag);
    o.position.set(spot.x, 1.45, spot.z);
    scene.add(o);
  }
  // Places to sit: the pond's benches are drawn here (cafe stools and Arena benches come with their rooms).
  for (const s of map.seats ?? []) seatsById.set(s.id, s);
  {
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.85 });
    const benches = new Map();
    for (const s of (map.seats ?? []).filter((x) => x.id.startsWith('pond-'))) {
      const k = Math.floor((Number(s.id.slice(5)) - 1) / 2);
      benches.set(k, [...(benches.get(k) ?? []), s]);
    }
    for (const pair of benches.values()) {
      const x = pair.reduce((n, s) => n + s.x, 0) / pair.length, y = pair[0].y, facing = pair[0].facing;
      const g = new THREE.Group();
      // Seat 45 cm high, back to 85 cm, for people 1.75 m tall (A13).
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.035, 0.22), wood);
      plank.position.y = 0.18;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 0.03), wood);
      back.position.set(0, 0.3, -0.11);
      g.add(plank, back);
      for (const dx of [-0.75, 0.75]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.2), wood); leg.position.set(dx, 0.09, 0); g.add(leg); }
      g.position.copy(toWorld(x, y));
      g.rotation.y = facing;
      for (const m of g.children) m.castShadow = true;
      scene.add(g);
    }
  }
  const cafePlace = map.places.find((p) => p.id === 'cafe');
  if (cafePlace) syncCafe = createCafeViews({ scene, toWorld, area: cafePlace.area, people: () => agents });
  const plaza = map.places.find((p) => p.id === 'plaza');
  if (plaza && lit.foliage) syncSeason = createSeasons({ scene, animated, toWorld, plaza: plaza.area, foliage: lit.foliage, cloth: syncStalls.cloth, calm: isCalm, camera });
  syncSeason(state?.season);
  weatherFx = createWeather({
    scene, animated, toWorld, water: lit.water ?? [], levelAt: canalView?.levelAt, camera, centre: outdoorCentre, calm: isCalm, detail: () => quality.settings.sparkles,
    indoors: () => !!myHome?.active, onThunder: (delay, loud) => sound.thunder(delay, loud),
  });
  // Lightning lights up the sky as well as the streets.
  animated.push(() => { if (lit.exposure !== undefined) renderer.toneMappingExposure = lit.exposure + 1.1 * (weatherFx?.flash ?? 0); });
  if (state?.weather) weatherFx.set(skyFor(state.weather));
  ambientSeason = createAmbientLife({ scene, animated, toWorld, water: lit.water ?? [], levelAt: canalView?.levelAt, lit, centre: outdoorCentre, calm: isCalm, detail: () => quality.settings.sparkles, trees: () => lit.crowns ?? [] });
  ambientSeason(state?.season);
  syncNeeds = createNeedViews({ scene, toWorld, animated, effects, onSolved: () => sound.play('success'), free: clearGround, roofAt });
  syncPrices = createPriceBoards({ scene, toWorld, places: map.places, tileAt, standable: (x, z, r) => standable(x, z, r), closed: (tx, ty) => inClosedDistrict(tx, ty) });
  syncScenarios = createScenarioViews({ scene, toWorld, animated, effects, standable: (x, z, r) => standable(x, z, r) && !reservedAt(x, z, r), overhead: overheadClear, roofAt,
    refresh: () => { scene.updateMatrixWorld(); scanSolids(performance.now(), true); }, calm: isCalm, onDark: (zones) => { darkZones = zones; } });
  updateDaylight();
  setInterval(updateDaylight, 5000);
  syncAgents();
  void initHuman();
  // The first visit (or /?intro) opens with a glide over the city; the welcome card follows.
  // Watching opens free to roam: the keys, the joystick or a drag move the camera itself, not round a centre.
  const special = SPECIAL_VIEWS.some((k) => new URLSearchParams(location.search).has(k));
  const roam = () => { if (!special && !me && mode === 'orbit' && !director.on) setMode('explore', { keep: true }); };
  intro = createIntro({ camera, controls, toWorld, scale: VIEW, caption: document.getElementById('intro-caption'), calm: isCalm, onDone: () => { if (firstVisit) openWelcome(); roam(); } });
  if (firstVisit || new URLSearchParams(location.search).has('intro')) intro.start();
  else { controls.update(); roam(); }
  // A link like /?recap plays yesterday's best moments as a camera tour (A10.49).
  if (new URLSearchParams(location.search).has('recap')) void playRecap();
  // A link like /?director (or /?stream) opens the city with the Director at work.
  const q = new URLSearchParams(location.search);
  if (q.has('director') || (q.has('stream') && !q.has('follow'))) director.start();
  // A link like /?explore opens the city at street level, ready to walk around.
  if (new URLSearchParams(location.search).has('explore')) setMode('explore');
  // A link like /?place=archive opens the camera on a place.
  const placeId = new URLSearchParams(location.search).get('place');
  const focus = placeId && map.places.find((p) => p.id === placeId);
  if (focus) {
    const c = toWorld(focus.area.x + focus.area.w / 2 - 0.5, focus.area.y + focus.area.h / 2 - 0.5);
    controls.target.set(c.x, 0.4, c.z);
    camera.position.set(c.x + 1.5 * VIEW, 7.5 * VIEW, c.z + 8.5 * VIEW);
  }
  // For checking the city's look (screenshots): /?debug puts the camera in reach of the console.
  if (q.has('debug')) window.aicityDebug = { THREE, scene, camera, controls, toWorld, L, setMode, agents, obstacles, houses, treeHit, wallHits: (x, z, r) => wallHits(x, z, r), houseHit, standable, solidAt, get solids() { return { boxes: solidBoxes.length, circles: solidCircles.length, list: { boxes: solidBoxes, circles: solidCircles } }; }, get explorer() { return explorer; }, get streetLife() { return streetLife; }, get transport() { return transport; }, get renderer() { return renderer; }, get quality() { return quality; }, get cab() { return cab; }, hailCab: () => hailCab(), streetThings, nearbyUse, startDoing, get third() { return third; }, get myHome() { return myHome; }, clearGround, overheadClear, roofAt, syncProjects: (s) => syncProjects(s), setRide: (name, key) => setRide(agents.get(name), key), scanSolids: () => scanSolids(performance.now(), true) };
  requestAnimationFrame(frame);
  finishLoading();
}

init();
