// Homes you can walk into (A15). Every person's house on the Homes street has a front door: step through it
// and you are inside your own home, a real-size house (12 m by 9 m) with a living room, a kitchen, a bedroom,
// a study and a bathroom, furnished with Kenney's Furniture Kit (CC0). Things work: sit on the sofa, at the
// bar or at the desk, sleep in the bed, watch the city's news on the TV, play the radio, cook, take a drink
// from the fridge or a coffee from the machine, run the washing machine, wash, shower, and switch the lights.
//
// Decorating (A15 step 2): the city keeps each home's layout and paint; this draws it. In decorating mode the
// walls come down, the camera looks down on the whole house, and pieces can be picked up, moved, turned,
// stored, bought and sold (decorate.js runs the panel; the checks of what fits where are here).
//
// The house stands far from the city, so nothing of the street is drawn while you are in it. Walls between you
// and the camera drop to a low stub (as in a doll's house), so you always see yourself and the room.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileNoise, treeCrownGeometry, waterNormals } from './realism.js';
import { addRoof, BLOCK, buildFlatsBlock, buildStreetHouse, createParts, hashOf, paintFor, styleFor, textureMaterial } from './houses.js';
import { buildMade, disposeMade, madeKit } from './made.js';
import { buildThing, disposeThing } from './things.js';
import { HOME_POSES } from './acts.js';

/** World units in a metre (a unit is 2.5 m). */
const M = 0.4;
/** The kit's models are drawn about 2 m to their unit: a door 2 m, a kitchen counter 0.9 m, a bed 2.25 m. */
const SCALE = 2.0 * M;
/** Where the house stands: far from the city, beyond anything the camera draws from there. */
export const HOME_AT = new THREE.Vector3(0, 0, 1800);
const CEIL = 2.7;         // ceiling height, metres
const OUTER = 0.25;       // outside walls, metres
const INNER = 0.12;       // inside walls
const W = 6, D = 4.5;     // half the footprint: 12 m by 9 m
const IN_X = W - OUTER / 2, IN_Z = D - OUTER / 2; // the inside faces of the outer walls
const UP = 2.95;          // upstairs (A15 step 3): its floor, and its ceiling
const CEIL_UP = UP + 2.6;
/** The sunroom wing on the west side, and the stairs that climb in it (east, to a doorway upstairs). */
const WING = { x0: -10.6, x1: -W, z0: 0, z1: D };
const STAIRS = { x0: -9.85, x1: -6.2, z0: 2.8, z1: 4.36 };

/** A point in the house, in metres from its middle (x east, z toward the front door), as a world point. */
const P = (x, z, y = 0) => new THREE.Vector3(HOME_AT.x + x * M, y * M, HOME_AT.z + z * M);
/** A quarter turn in degrees (0: the front faces the front door, 90: east, 180: the back, 270: west) as radians. */
const rad = (r) => (r * Math.PI) / 180;
/** Whether something is there with what has been built: 'wing', '!wing', 'upstairs', 'wing&!upstairs'. */
const holds = (when, built) => !when || when.split('&').every((w) => (w.startsWith('!') ? !built[w.slice(1)] : !!built[w]));

/**
 * The walls, along their middle lines in metres, on their floor (`level` 1 upstairs), and only `when` built.
 * Openings sit at a point along the wall (x for walls running east-west, z for walls running north-south):
 * windows (sill and top heights), doorways, open arches, and the front door. The wing's walls are glass.
 */
const WALLS = [
  { a: [-W, D], b: [W, D], t: OUTER, open: [{ at: 0, w: 0.97, kind: 'front' }, { at: -3.4, w: 2.0, kind: 'window' }, { at: 3.2, w: 1.4, kind: 'window' }] },
  { a: [-W, -D], b: [W, -D], t: OUTER, open: [{ at: -3.2, w: 1.6, kind: 'window' }, { at: 1.25, w: 1.0, kind: 'window' }, { at: 4.6, w: 0.8, kind: 'window', sill: 1.5, top: 2.1 }] },
  { a: [-W, -D], b: [-W, D], t: OUTER, when: '!wing', open: [{ at: 2.0, w: 1.6, kind: 'window' }, { at: -2.5, w: 1.2, kind: 'window' }] },
  { a: [-W, -D], b: [-W, D], t: OUTER, when: 'wing', open: [{ at: 2.0, w: 1.2, kind: 'arch' }, { at: -2.5, w: 1.2, kind: 'window' }] },
  { a: [W, -D], b: [W, D], t: OUTER, open: [{ at: 1.93, w: 0.8, kind: 'window', sill: 1.15 }] },
  { a: [-W, -0.5], b: [W, -0.5], t: INNER, open: [{ at: -1.2, w: 0.97, kind: 'door' }, { at: 1.25, w: 0.97, kind: 'door' }, { at: 4.0, w: 0.97, kind: 'door' }] },
  { a: [0, -D], b: [0, -0.5], t: INNER, open: [] },
  { a: [2.5, -D], b: [2.5, -0.5], t: INNER, open: [] },
  // The wing: glass on three sides, one storey, or two once the stairs climb in it.
  ...[['wing&!upstairs', CEIL], ['upstairs', CEIL_UP]].flatMap(([when, top]) => [
    { a: [WING.x0, WING.z0], b: [WING.x1, WING.z0], t: OUTER, when, glass: top },
    { a: [WING.x0, WING.z1], b: [WING.x1, WING.z1], t: OUTER, when, glass: top },
    { a: [WING.x0, WING.z0], b: [WING.x0, WING.z1], t: OUTER, when, glass: top },
  ]),
  // Upstairs: the outer walls again, a doorway from the stairs in the west wall, and a wall between the two rooms.
  { level: 1, when: 'upstairs', a: [-W, D], b: [W, D], t: OUTER, open: [{ at: -3.4, w: 1.6, kind: 'window' }, { at: 0, w: 1.2, kind: 'window' }, { at: 3.6, w: 1.4, kind: 'window' }] },
  { level: 1, when: 'upstairs', a: [-W, -D], b: [W, -D], t: OUTER, open: [{ at: -3.2, w: 1.6, kind: 'window' }, { at: 0, w: 1.0, kind: 'window' }, { at: 3.6, w: 1.4, kind: 'window' }] },
  { level: 1, when: 'upstairs', a: [-W, -D], b: [-W, D], t: OUTER, open: [{ at: 3.58, w: 1.45, kind: 'arch' }, { at: -2.0, w: 1.2, kind: 'window' }] },
  { level: 1, when: 'upstairs', a: [W, -D], b: [W, D], t: OUTER, open: [{ at: -2.0, w: 1.2, kind: 'window' }, { at: 2.0, w: 1.2, kind: 'window' }] },
  { level: 1, when: 'upstairs', a: [1.5, -D], b: [1.5, D], t: INNER, open: [{ at: 0, w: 0.97, kind: 'door' }] },
];

/** The rooms (with the city's names for painting), their floor, where each one's light hangs. */
const ROOMS = [
  { name: 'living room', x: [-W, 1], z: [-0.5, D], light: [-3.2, 1.6] },
  { name: 'kitchen', x: [1, W], z: [-0.5, D], light: [3.6, 2.0] },
  { name: 'bedroom', x: [-W, 0], z: [-D, -0.5], light: [-3.2, -2.4] },
  { name: 'study', x: [0, 2.5], z: [-D, -0.5], light: [1.25, -2.5] },
  { name: 'bathroom', x: [2.5, W], z: [-D, -0.5], light: [4.2, -2.5] },
  { name: 'sunroom', x: [WING.x0, WING.x1], z: [WING.z0, WING.z1], light: [-8.3, 1.4], when: 'wing' },
  { name: 'loft', x: [-W, 1.5], z: [-D, D], light: [-2.2, 0], level: 1, when: 'upstairs' },
  { name: 'upstairs bedroom', x: [1.5, W], z: [-D, D], light: [3.75, 0], level: 1, when: 'upstairs' },
];
/** The room at a spot on a floor, as things stand (or would, with `built`). */
const roomAt = (x, z, level = 0, built = {}) => ROOMS.find((r) => (r.level ?? 0) === level && holds(r.when, built) && x >= r.x[0] && x <= r.x[1] && z >= r.z[0] && z <= r.z[1])?.name ?? null;

/** Fixed fittings: they stay where the pipes and wires are. */
const FIXTURES = [
  { m: 'kitchenSink', x: 5.43, z: 1.93, r: 270, use: 'sink' },
  { m: 'kitchenStove', x: 5.43, z: 3.65, r: 270, use: 'stove' },
  { m: 'hoodModern', x: 5.585, z: 3.65, r: 270, y: 1.55, solid: false },
  { m: 'kitchenCabinetUpper', x: 5.655, z: 1.07, r: 270, y: 1.45, solid: false },
  { m: 'kitchenCabinetUpperDouble', x: 5.655, z: 2.79, r: 270, y: 1.45, solid: false },
  { m: 'bathtub', x: 4.3, z: -3.815, r: 0, use: 'bath' },
  { m: 'showerRound', x: 5.315, z: -1.12, r: 270, use: 'shower', solid: false, keepClear: true },
  { m: 'toiletSquare', x: 2.95, z: -2.35, r: 90 },
  { m: 'bathroomSinkSquare', x: 2.86, z: -1.35, r: 90, use: 'basin' },
  { m: 'bathroomMirror', x: 2.61, z: -1.35, r: 90, y: 1.35, solid: false },
];

/**
 * What each piece is, for drawing and using it: `use` names what you can do with it; `surface` pieces carry
 * small things on top; `on` pieces sit on top of others (or the floor); `flat` pieces (rugs) lie under the rest.
 */
const KIT = {
  loungeSofa: { use: 'sofa' }, loungeSofaLong: { use: 'sofa' }, loungeSofaCorner: { use: 'sofa' }, loungeDesignSofa: { use: 'sofa' },
  loungeChair: { use: 'armchair' }, loungeChairRelax: { use: 'armchair' }, loungeDesignChair: { use: 'armchair' }, loungeSofaOttoman: {},
  tableCoffee: { surface: 1 }, tableCoffeeGlass: { surface: 1 }, tableCoffeeSquare: { surface: 1 },
  cabinetTelevision: { surface: 1 }, cabinetTelevisionDoors: { surface: 1 },
  televisionModern: { use: 'tv', on: 1 }, televisionVintage: { use: 'tv', on: 1 }, radio: { use: 'radio', on: 1 },
  speaker: {}, speakerSmall: { on: 1 },
  bookcaseOpen: { surface: 1 }, bookcaseOpenLow: { surface: 1 }, bookcaseClosed: { surface: 1 }, bookcaseClosedWide: { surface: 1 },
  sideTable: { surface: 1 }, sideTableDrawers: { surface: 1 },
  table: { surface: 1 }, tableCloth: { surface: 1 }, tableGlass: { surface: 1 }, tableCross: { surface: 1 },
  chair: { use: 'chair' }, chairCushion: { use: 'chair' }, chairModernCushion: { use: 'chair' }, chairRounded: { use: 'chair' }, benchCushion: { use: 'chair' },
  stoolBar: { use: 'stool' }, stoolBarSquare: { use: 'stool' },
  kitchenFridge: { use: 'fridge' }, kitchenFridgeLarge: { use: 'fridge' }, kitchenFridgeSmall: { use: 'fridge', surface: 1 },
  kitchenCabinet: { surface: 1 }, kitchenCabinetDrawer: { surface: 1 }, kitchenBar: { surface: 1 }, kitchenBarEnd: {},
  kitchenCoffeeMachine: { use: 'coffee', on: 1 }, kitchenMicrowave: { on: 1 }, kitchenBlender: { on: 1 }, toaster: { on: 1 },
  washer: { use: 'washer', surface: 1 }, dryer: { surface: 1 }, washerDryerStacked: { use: 'washer' }, trashcan: {},
  bedSingle: { use: 'bed', lift: 0.52 }, bedDouble: { use: 'bed', lift: 0.52 }, bedBunk: { use: 'bed', lift: 0.36 },
  cabinetBed: { surface: 1 }, cabinetBedDrawer: { surface: 1 }, bookcaseClosedDoors: { use: 'wardrobe' }, coatRackStanding: {},
  desk: { surface: 1 }, deskCorner: { surface: 1 }, chairDesk: { use: 'deskchair' },
  computerScreen: { use: 'computer', on: 1 }, laptop: { use: 'computer', on: 1 }, computerKeyboard: { on: 1 }, computerMouse: { on: 1 },
  lampRoundFloor: { use: 'lamp' }, lampSquareFloor: { use: 'lamp' }, lampRoundTable: { use: 'tablelamp', on: 1 }, lampSquareTable: { use: 'tablelamp', on: 1 },
  pottedPlant: {}, plantSmall1: { on: 1 }, plantSmall2: { on: 1 }, plantSmall3: { on: 1 },
  rugRectangle: { flat: 1 }, rugRound: { flat: 1 }, rugRounded: { flat: 1 }, rugSquare: { flat: 1 }, rugDoormat: { flat: 1 },
  books: { on: 1 }, bear: { on: 1 }, pillow: { on: 1 }, pillowBlue: { on: 1 },
};
/** Pieces agents made (M1), by key ("made:M3"): how to draw them, from the layout or the market. */
const madeInfo = new Map();
const isMade = (m) => typeof m === 'string' && m.startsWith('made:');
/** The things of daily life (O1), by key: their size, where they stand and what they are for (sent with the home). */
const thingInfo = new Map();
const isThing = (m) => thingInfo.has(m);
/** Things you sit on, lie in, or stand on and use, beyond their own use. */
const THING_SEATS = { massageChair: 'armchair', beanBag: 'armchair' };
function thingKit(m) {
  const t = thingInfo.get(m);
  const k = {};
  if (t.place === 'on') k.on = 1;
  else if (t.place === 'flat') k.flat = 1;
  else if (t.place?.wall) { k.wall = 1; k.wallY = t.place.wall; }
  if (t.surface) k.surface = 1;
  const use = m === 'hammock' ? 'bed' : THING_SEATS[m] ?? (t.use ? `t_${t.use}` : null);
  if (use) k.use = use;
  if (m === 'hammock') k.lift = 0.55;
  return k;
}
/** What a piece is (the kit's own, one an agent made, or a thing of daily life). */
const kitOf = (m) => (isMade(m) ? (madeInfo.has(m) ? madeKit(madeInfo.get(m)) : null) : isThing(m) ? thingKit(m) : KIT[m]);
const solidKit = (m) => { const k = kitOf(m); return !!k && !(k.on || k.flat || k.wall); };
/** Where a painting's middle hangs, metres above its floor. */
const HANG = 1.55;

/** What each thing does: the words on the prompt. */
const USES = {
  sofa: { label: 'Sit on the sofa', icon: '🛋️' },
  armchair: { label: 'Sit in the armchair', icon: '🪑' },
  chair: { label: 'Sit down', icon: '🪑' },
  stool: { label: 'Sit at the bar', icon: '🪑' },
  deskchair: { label: 'Sit at the desk', icon: '💻' },
  bed: { label: 'Go to sleep', icon: '🛏️' },
  tv: { label: 'Turn the TV on', off: 'Turn the TV off', icon: '📺' },
  radio: { label: 'Play the radio', off: 'Turn the radio off', icon: '📻' },
  fridge: { label: 'Take a cold drink', icon: '🧃' },
  coffee: { label: 'Make a coffee', icon: '☕' },
  sink: { label: 'Wash your hands', icon: '🚰' },
  basin: { label: 'Brush your teeth', icon: '🪥' },
  washer: { label: 'Run the washing machine', icon: '🧺' },
  stove: { label: 'Cook a meal', icon: '🍳' },
  shower: { label: 'Take a shower', icon: '🚿' },
  bath: { label: 'Have a bath', icon: '🛁' },
  wardrobe: { label: 'Change your clothes', icon: '👕' },
  lamp: { label: 'Switch the lamp', icon: '💡' },
  tablelamp: { label: 'Switch the lamp', icon: '💡' },
  computer: { label: 'Look at the computer', icon: '💻' },
  lights: { label: 'Switch the lights off', off: 'Switch the lights on', icon: '💡' },
  door: { label: 'Go outside', icon: '🚪' },
};

/** Doorways stay clear: nothing big may stand in them or right in front of them (and the stairs keep their way up). */
const DOOR_ZONES = [
  ...WALLS.flatMap((w) => w.open?.filter((o) => o.kind !== 'window').map((o) => {
    const alongX = w.a[1] === w.b[1];
    const c = alongX ? w.a[1] : w.a[0];
    const half = o.w / 2 + 0.05, deep = w.t / 2 + 0.8;
    return { level: w.level ?? 0, when: w.when, ...(alongX ? { x0: o.at - half, x1: o.at + half, z0: c - deep, z1: c + deep } : { x0: c - deep, x1: c + deep, z0: o.at - half, z1: o.at + half }) };
  }) ?? []),
  { level: 0, when: 'upstairs', x0: STAIRS.x0 - 0.9, x1: STAIRS.x1 + 0.1, z0: STAIRS.z0 - 0.05, z1: STAIRS.z1 + 0.1 },
];

/** A canvas texture made once: wood boards, floor tiles, plaster. */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function grainOver(g, w, h, amp, seed) {
  const n = tileNoise(64, 4, seed);
  const img = g.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (n[(y % 64) * 64 + (x % 64)] - 0.5) * amp + (Math.random() - 0.5) * amp * 0.4;
    const i = (y * w + x) * 4;
    img.data[i] += v; img.data[i + 1] += v; img.data[i + 2] += v;
  }
  g.putImageData(img, 0, 0);
}
function boards(base, hue, light) {
  return (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `hsl(${hue}, ${34 + (i * 7) % 12}%, ${light + ((i * 13) % 9)}%)`;
      g.fillRect(0, i * 32, w, 32);
      g.fillStyle = 'rgba(30,18,8,0.4)'; g.fillRect(0, i * 32, w, 1.5);
      g.fillRect(((i * 97) % 256), i * 32, 1.5, 32);
    }
    for (let k = 0; k < 140; k++) { g.strokeStyle = `rgba(60,35,15,${0.05 + Math.random() * 0.08})`; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w / 3, y + 3, w * 2 / 3, y - 3, w, y + 1); g.stroke(); }
    grainOver(g, w, h, 10, 3);
  };
}
function tiles(grout, face, n, seed) {
  return (g, w, h) => {
    g.fillStyle = grout; g.fillRect(0, 0, w, h);
    g.fillStyle = face;
    const s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g.fillRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
    grainOver(g, w, h, 8, seed);
  };
}

/**
 * @param {{ scene: THREE.Scene, animated: Function[], lit: any, sound: any, news: () => { title: string, lines: string[] },
 *   mine: () => { name: string, lines: string[] }, layout: () => Promise<any> }} opts
 */
export function createHome({ scene, sound, news, mine, layout, lit = {}, onThing = () => {}, onWardrobe = () => {} }) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  // Upstairs is drawn only while you are up there (or decorating it), like a doll's house with its top floor lifted off.
  const upper = new THREE.Group();
  upper.visible = false;
  root.add(upper);
  const furniture = [new THREE.Group(), new THREE.Group()]; // by floor
  root.add(furniture[0]);
  upper.add(furniture[1]);
  let built = null;
  let loading = null;
  let active = false;
  let editing = false;
  let view = null;        // the city's view of this home: { items, paint, catalogue, colours, floors, ... }
  let has = {};           // what has been built: { wing, upstairs, fence, patio, flowers, lights, tree }
  const parts = [];       // things that appear with what is built: { object, when, level }
  const fixedBoxes = [];  // fixed fittings
  let itemBoxes = [];     // furniture, with the item each belongs to
  const fixedUses = [];   // things you can do with the fittings, the light switch and the door
  let itemUses = [];      // ... and with the furniture
  const walls = [];       // { a, b (world xz), full: Group, stub: Mesh, cut, boxes (metres), level, when }
  const hangWalls = [];   // where pictures can hang: { alongX, c, t, lo, hi, level, when, inside, opens } (metres)
  const lights = [];      // room lights
  let lightsOn = true;
  let act = null;         // what you are doing: { kind, pos, yaw, lift?, until?, then?, seat? }
  let carrying = null;    // a cup or a can in your hand, until a time
  const fx = [];          // little effects: steam, water, notes; { mesh, until, step }
  let lampMeshes = [];    // every lamp's glowing part
  const holders = new Map(); // item id -> its group
  const keptOn = new Map(); // what was switched on, by item id, so a new layout keeps it

  // ------------------------------------------------------------------ materials

  const mats = {};
  const FLOOR_PER = { oak: 1.2, walnut: 1.2, tiles: 1.2, aqua: 1.0, slate: 1.2, carpet: 1.0, marble: 1.6 };
  function materials() {
    const plaster = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); grainOver(g, w, h, 6, 6); });
    plaster.repeat.set(4, 4);
    const floorTex = {
      oak: canvasTex(256, 256, boards('#b98a5a', 28, 44)),
      walnut: canvasTex(256, 256, boards('#6b4a32', 24, 26)),
      tiles: canvasTex(256, 256, tiles('#d9d4cb', '#efebe4', 4, 9)),
      aqua: canvasTex(256, 256, tiles('#8fa9b0', '#c9dadd', 8, 4)),
      slate: canvasTex(256, 256, tiles('#3d4144', '#5a6064', 4, 12)),
      carpet: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#b3a896'; g.fillRect(0, 0, w, h); grainOver(g, w, h, 18, 14); }),
      marble: canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#ece9e4'; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 18; k++) { g.strokeStyle = `rgba(120,120,125,${0.08 + Math.random() * 0.12})`; g.lineWidth = 0.5 + Math.random(); g.beginPath(); let x = Math.random() * w, y = 0; g.moveTo(x, y); while (y < h) { x += (Math.random() - 0.5) * 30; y += 12; g.lineTo(x, y); } g.stroke(); }
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h);
        grainOver(g, w, h, 5, 21);
      }),
    };
    mats.floor = Object.fromEntries(Object.entries(floorTex).map(([k, t]) => {
      t.repeat.set(1 / FLOOR_PER[k], 1 / FLOOR_PER[k]);
      const rough = { oak: 0.55, walnut: 0.5, tiles: 0.3, aqua: 0.25, slate: 0.45, carpet: 1, marble: 0.15 }[k];
      return [k, new THREE.MeshStandardMaterial({ map: t, roughness: rough, metalness: 0 })];
    }));
    // Each room's walls in its own paint (the city keeps the colour).
    mats.paint = Object.fromEntries(ROOMS.map((r) => [r.name, new THREE.MeshStandardMaterial({ color: 0xefe9df, map: plaster, roughness: 0.92, metalness: 0 })]));
    mats.plain = new THREE.MeshStandardMaterial({ color: 0xefe9df, map: plaster, roughness: 0.92 });
    mats.outside = new THREE.MeshStandardMaterial({ color: 0xf1e8d8, map: plaster, roughness: 0.95 });
    mats.skirting = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.5 });
    mats.ceiling = new THREE.MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.95 });
    mats.frame = new THREE.MeshStandardMaterial({ color: 0xf5f3ef, roughness: 0.4 });
    mats.glass = new THREE.MeshStandardMaterial({ color: 0xbfd9e6, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false });
    const grass = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#5f7d3e'; g.fillRect(0, 0, w, h); grainOver(g, w, h, 30, 2); });
    grass.repeat.set(20, 20);
    mats.grass = new THREE.MeshStandardMaterial({ map: grass, roughness: 1 });
    const paving = canvasTex(128, 128, tiles('#8d877c', '#b5ae9f', 2, 7));
    paving.repeat.set(1, 4);
    mats.paving = new THREE.MeshStandardMaterial({ map: paving, roughness: 0.9 });
    // The kit's materials, made real: wood with a sheen, soft fabrics, metal, glass, glowing lamps.
    mats.kit = {
      wood: { roughness: 0.5 }, woodDark: { roughness: 0.5 }, fur: { roughness: 1 },
      carpet: { roughness: 0.95 }, carpetDarker: { roughness: 0.95 }, carpetBlue: { roughness: 0.9, metalness: 0 }, carpetWhite: { roughness: 0.55 },
      metal: { roughness: 0.35, metalness: 0.55 }, metalLight: { roughness: 0.3, metalness: 0.45 }, metalMedium: { roughness: 0.35, metalness: 0.6 },
      metalDark: { roughness: 0.4, metalness: 0.5 }, plant: { roughness: 0.75 }, _defaultMat: { roughness: 0.25 },
      glass: { roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false },
      lamp: { roughness: 0.4, emissive: 0xffd9a0, emissiveIntensity: 0 },
    };
    mats.white = new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.45 });
    mats.stone = new THREE.MeshStandardMaterial({ color: 0x9a9286, roughness: 0.95 });
    mats.hedge = new THREE.MeshStandardMaterial({ color: 0x3f5f2c, roughness: 0.95 });
    mats.soil = new THREE.MeshStandardMaterial({ color: 0x4b3a2a, roughness: 1 });
    mats.slab = new THREE.MeshStandardMaterial({ color: 0xe7e1d6, roughness: 0.9 });
    // The roof over it all (seen from the garden and through the sunroom glass), in the roof colour you chose.
    mats.roof = textureMaterial('tiles', '#a4472d', { side: THREE.DoubleSide, roughness: 0.78 });
    mats.trim = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5 });
    mats.gutter = new THREE.MeshStandardMaterial({ color: 0xf1eee8, roughness: 0.5 });
    // The street outside: asphalt, kerbs, a white line down the middle, and lamps that light at dusk.
    const asphalt = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#3b3e42'; g.fillRect(0, 0, w, h); grainOver(g, w, h, 26, 17); });
    asphalt.repeat.set(60, 3);
    mats.asphalt = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 });
    mats.kerb = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.9 });
    mats.line = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.7 });
    mats.pole = new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.5, metalness: 0.4 });
    mats.streetLamp = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3 });
    // Footprints in decorating mode: green where a piece fits, red where it doesn't, amber for the chosen one.
    mats.fits = new THREE.MeshBasicMaterial({ color: 0x00ff9d, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
    mats.clash = new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
    mats.chosen = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
  }

  // ------------------------------------------------------------------ building

  /** A box from (x0, y0, z0) to (x1, y1, z1) in metres; `boxes` collects it as something you bump into. */
  const addBox = (parent, mat, x0, x1, y0, y1, z0, z1, boxes = null) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) * M, Math.abs(y1 - y0) * M, Math.abs(z1 - z0) * M), mat);
    m.position.copy(P((x0 + x1) / 2, (z0 + z1) / 2, (y0 + y1) / 2));
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    if (boxes) boxes.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
    return m;
  };
  /** Something that appears with what is built. */
  const part = (object, when, level = 0) => { parts.push({ object, when, level }); return object; };

  /** A wall's two faces each take the paint of the room they face (or the outside render). */
  function wallMaterials(alongX, c, t, u, level, built) {
    const side = (s) => {
      const x = alongX ? u : c + s * (t / 2 + 0.05), z = alongX ? c + s * (t / 2 + 0.05) : u;
      const room = roomAt(x, z, level, built);
      return room ? mats.paint[room] : mats.outside;
    };
    const plain = t === OUTER ? mats.outside : mats.plain;
    // Box faces: +x, -x, +y, -y, +z, -z.
    return alongX ? [plain, plain, plain, plain, side(1), side(-1)] : [side(1), side(-1), plain, plain, plain, plain];
  }

  function buildWalls(kit) {
    for (const w of WALLS) {
      const level = w.level ?? 0;
      const base = level ? UP : 0, top = level ? CEIL_UP : CEIL;
      // What the wall would face, built as it is drawn (the wing's walls see the sunroom, upstairs walls the rooms up there).
      const built = Object.fromEntries((w.when ?? '').split('&').filter((x) => x && !x.startsWith('!')).map((x) => [x, true]));
      if (built.upstairs) built.wing = true;
      const alongX = w.a[1] === w.b[1];
      const full = new THREE.Group();
      const boxes = [];
      const lo = alongX ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]);
      const hi = alongX ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
      const c = alongX ? w.a[1] : w.a[0]; // where the wall line is across
      const ext = w.t === OUTER ? OUTER / 2 : 0; // outside walls overlap at the corners
      if (w.glass) glassWall(full, boxes, alongX, c, lo - ext, hi + ext, w.glass);
      else {
        // Where the rooms change along this wall, so each stretch takes the right paint.
        const cuts = [...new Set(ROOMS.flatMap((r) => (alongX ? r.x : r.z)))].filter((v) => v > lo && v < hi);
        const piece = (u0, u1, y0, y1, solid = true) => {
          const stops = [u0, ...cuts.filter((v) => v > u0 && v < u1), u1];
          for (let i = 0; i < stops.length - 1; i++) {
            const a = stops[i], b = stops[i + 1];
            if (b - a < 0.001) continue;
            const mat = wallMaterials(alongX, c, w.t, (a + b) / 2, level, built);
            const into = solid && y0 < base + 1 ? boxes : null;
            if (alongX) addBox(full, mat, a, b, y0, y1, c - w.t / 2, c + w.t / 2, into);
            else addBox(full, mat, c - w.t / 2, c + w.t / 2, y0, y1, a, b, into);
          }
        };
        let u = lo - ext;
        for (const o of [...w.open].sort((p, q) => p.at - q.at)) {
          const a = o.at - o.w / 2, b = o.at + o.w / 2;
          piece(u, a, base, top);
          const head = base + (o.top ?? (o.kind === 'window' ? 2.15 : o.kind === 'arch' ? 2.2 : 2.02));
          piece(a, b, head, top, false);
          if (o.kind === 'window') {
            const sill = base + (o.sill ?? 0.9);
            piece(a, b, base, sill);
            windowAt(full, alongX, c, o.at, o.w, sill, head, w.t);
          } else if (o.kind === 'arch') {
            // An open arch: a painted reveal and a white casing round it.
            const f = 0.07;
            const box = (u0, u1, y0, y1) => (alongX ? addBox(full, mats.white, u0, u1, y0, y1, c - w.t / 2 - 0.02, c + w.t / 2 + 0.02) : addBox(full, mats.white, c - w.t / 2 - 0.02, c + w.t / 2 + 0.02, y0, y1, u0, u1));
            box(a, a + f, base, head); box(b - f, b, base, head); box(a, b, head - f, head);
          } else {
            // A doorway: the kit's frame; the front door is a real door with glass, painted your colour.
            const model = place(kit, o.kind === 'front' ? 'doorwayFront' : 'doorwayOpen', alongX ? o.at : c, alongX ? c : o.at, alongX ? 0 : 90, base, full);
            if (o.kind === 'front') {
              model.position.z += 0.02;
              model.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); if (m.material.name === 'carpetWhite') mats.door = m.material; } });
            }
          }
          u = b;
        }
        piece(u, hi + ext, base, top);
        // Skirting boards along the inside.
        if (w.t === INNER) for (const side of [-1, 1]) {
          const d = c + side * (w.t / 2 + 0.006);
          if (alongX) addBox(full, mats.skirting, lo, hi, base, base + 0.09, d - 0.006, d + 0.006);
          else addBox(full, mats.skirting, d - 0.006, d + 0.006, base, base + 0.09, lo, hi);
        }
      }
      (level ? upper : root).add(full);
      // The stub left when the wall drops away: 30 cm of it.
      const stubMat = w.glass ? mats.outside : w.t === OUTER ? mats.outside : mats.plain;
      const stub = alongX
        ? addBox(level ? upper : root, stubMat, lo - ext, hi + ext, base, base + 0.3, c - w.t / 2, c + w.t / 2)
        : addBox(level ? upper : root, stubMat, c - w.t / 2, c + w.t / 2, base, base + 0.3, lo - ext, hi + ext);
      stub.visible = false;
      const A = alongX ? P(lo, c) : P(c, lo), B = alongX ? P(hi, c) : P(c, hi);
      walls.push({ a: [A.x, A.z], b: [B.x, B.z], full, stub, cut: false, outer: w.t === OUTER, boxes, level, when: w.when });
      // For hanging pictures (M1): solid walls, their openings, and (outside walls) which face is inside.
      if (!w.glass) {
        const inside = w.t !== OUTER ? 0 : alongX ? (c > 0 ? -1 : 1) : (c > 0 ? -1 : 1);
        hangWalls.push({ alongX, c, t: w.t, lo, hi, level, when: w.when, inside, opens: (w.open ?? []).map((o) => ({ a: o.at - o.w / 2, b: o.at + o.w / 2 })) });
      }
    }
  }

  /** A wall of glass (the wing): a low base, slim posts, a beam on top (and one between the storeys), glass between. */
  function glassWall(parent, boxes, alongX, c, lo, hi, top) {
    const t = 0.16;
    const box = (u0, u1, y0, y1, mat, d = t) => (alongX ? addBox(parent, mat, u0, u1, y0, y1, c - d / 2, c + d / 2) : addBox(parent, mat, c - d / 2, c + d / 2, y0, y1, u0, u1));
    box(lo, hi, 0, 0.45, mats.outside, OUTER);
    box(lo, hi, top - 0.14, top, mats.white);
    if (top > CEIL + 0.5) box(lo, hi, CEIL - 0.07, UP, mats.white);
    const n = Math.max(1, Math.round((hi - lo) / 1.15));
    for (let i = 0; i <= n; i++) { const u = lo + ((hi - lo) * i) / n; box(u - 0.05, u + 0.05, 0.45, top - 0.14, mats.white); }
    const pane = box(lo, hi, 0.45, top - 0.14, mats.glass, 0.02);
    pane.castShadow = false;
    boxes.push(alongX ? { x0: lo, x1: hi, z0: c - t / 2, z1: c + t / 2 } : { x0: c - t / 2, x1: c + t / 2, z0: lo, z1: hi });
  }

  /** A window: a white frame with a middle bar, glass, and a sill inside. */
  function windowAt(parent, alongX, c, at, w, sill, top, t) {
    const f = 0.06;
    const box = (u0, u1, y0, y1, d0, d1, mat) => (alongX ? addBox(parent, mat, u0, u1, y0, y1, c + d0, c + d1) : addBox(parent, mat, c + d0, c + d1, y0, y1, u0, u1));
    const a = at - w / 2, b = at + w / 2, d = t / 2;
    box(a, b, sill, sill + f, -d, d, mats.frame);
    box(a, b, top - f, top, -d, d, mats.frame);
    box(a, a + f, sill, top, -d, d, mats.frame);
    box(b - f, b, sill, top, -d, d, mats.frame);
    if (w > 1.1) box(at - f / 2, at + f / 2, sill, top, -0.03, 0.03, mats.frame);
    const pane = box(a + f, b - f, sill + f, top - f, -0.008, 0.008, mats.glass);
    pane.castShadow = false;
    box(a - 0.05, b + 0.05, sill - 0.03, sill + 0.01, -d - 0.12, d + 0.12, mats.skirting);
  }

  /** Puts a kit model in the house: its middle at (x, z) metres, turned r degrees (0: its front to the front door), raised y metres. */
  function place(kit, name, x, z, r, y = 0, parent = root) {
    if (isMade(name)) return placeMade(name, x, z, r, y, parent);
    if (isThing(name)) return placeThing(name, x, z, r, y, parent);
    const src = kit.get(name);
    if (!src) { console.warn('home: no model', name); return new THREE.Group(); }
    const model = src.object.clone(true);
    const b = src.box;
    model.scale.setScalar(SCALE);
    model.position.set(-(b.min.x + b.max.x) / 2 * SCALE, -b.min.y * SCALE, -(b.min.z + b.max.z) / 2 * SCALE);
    const holder = new THREE.Group();
    holder.add(model);
    holder.rotation.y = rad(r);
    holder.position.copy(P(x, z, y));
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      // Each lamp its own glow, so lamps switch one at a time.
      if (o.material.name === 'lamp') { o.material = o.material.clone(); o.userData.holder = holder; lampMeshes.push(o); }
    });
    parent.add(holder);
    holder.userData.size = { w: (b.max.x - b.min.x) * SCALE, h: (b.max.y - b.min.y) * SCALE, d: (b.max.z - b.min.z) * SCALE };
    return holder;
  }

  /** Puts a piece an agent made in the house, as place() does a kit model (its lamp parts switch like the kit's lamps). */
  function placeMade(m, x, z, r, y = 0, parent = root) {
    const info = madeInfo.get(m);
    const holder = new THREE.Group();
    holder.add(buildMade(info, M));
    holder.rotation.y = rad(r);
    holder.position.copy(P(x, z, y));
    holder.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = info?.kind !== 'painting';
      o.receiveShadow = true;
      if (o.material.name === 'lamp') { o.userData.holder = holder; lampMeshes.push(o); }
    });
    parent.add(holder);
    const [w, h, d] = info?.size ?? [0.5, 0.5, 0.5];
    holder.userData.size = { w: w * M, h: h * M, d: d * M };
    holder.userData.made = true;
    return holder;
  }

  /** Puts a thing of daily life in the house (O1): built from its parts at its real size; its screens glow, its fans turn. */
  function placeThing(m, x, z, r, y = 0, parent = root) {
    const holder = new THREE.Group();
    const model = buildThing(m) ?? new THREE.Group();
    model.scale.setScalar(M);
    holder.add(model);
    holder.rotation.y = rad(r);
    holder.position.copy(P(x, z, y));
    parent.add(holder);
    const [w, h, d] = thingInfo.get(m)?.size ?? [0.5, 0.5, 0.5];
    holder.userData.size = { w: w * M, h: h * M, d: d * M };
    holder.userData.thing = model;
    return holder;
  }

  /** The garden round the house: a lawn and a path always; a fence, a patio, flower beds, lights and a tree once built. */
  /** A house's garden and street (a flat has the block and the quay instead: showFlat). */
  const garden = new THREE.Group();
  root.add(garden);
  function buildGarden(kit) {
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(240 * M, 240 * M), mats.grass);
    mats.grass.map.repeat.set(70, 70);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.copy(P(0, 0, -0.01));
    lawn.receiveShadow = true;
    garden.add(lawn);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(1.4 * M, 12 * M), mats.paving);
    path.rotation.x = -Math.PI / 2;
    path.position.copy(P(0, D + 6, 0.005));
    path.receiveShadow = true;
    garden.add(path);
    // The fence, in three kinds, round the garden (open at the front path).
    const line = [[-14, 14, -12, -11.7], [-14, -13.7, -12, 13], [13.7, 14, -12, 13], [-14, -1.2, 12.7, 13], [1.2, 14, 12.7, 13]];
    for (const kind of ['picket', 'hedge', 'stone']) {
      const g = new THREE.Group();
      for (const [x0, x1, z0, z1] of line) {
        if (kind === 'hedge') addBox(g, mats.hedge, x0, x1, 0, 1.2, z0 - 0.2, z1 + 0.2);
        else if (kind === 'stone') addBox(g, mats.stone, x0, x1, 0, 0.9, z0, z1);
        else {
          const alongX = x1 - x0 > z1 - z0;
          const len = alongX ? x1 - x0 : z1 - z0;
          for (const y of [0.35, 0.75]) (alongX ? addBox(g, mats.white, x0, x1, y, y + 0.07, z0 + 0.1, z0 + 0.15) : addBox(g, mats.white, x0 + 0.1, x0 + 0.15, y, y + 0.07, z0, z1));
          for (let k = 0; k <= len / 0.18; k++) { const u = (alongX ? x0 : z0) + k * 0.18; (alongX ? addBox(g, mats.white, u, u + 0.08, 0, 1.0, z0 + 0.15, z0 + 0.18) : addBox(g, mats.white, x0 + 0.15, x0 + 0.18, 0, 1.0, u, u + 0.08)); }
        }
      }
      garden.add(part(g, `fence:${kind}`));
    }
    // The patio behind the house: paving, a table, four chairs and a parasol.
    {
      const g = new THREE.Group();
      const pave = new THREE.Mesh(new THREE.PlaneGeometry(8 * M, 4.4 * M), mats.paving);
      pave.rotation.x = -Math.PI / 2;
      pave.position.copy(P(0, -D - 2.4, 0.006));
      pave.receiveShadow = true;
      g.add(pave);
      place(kit, 'table', 0, -D - 2.6, 0, 0, g);
      for (const [x, z, r] of [[-0.55, -D - 3.35, 0], [0.55, -D - 3.35, 0], [-0.55, -D - 1.85, 180], [0.55, -D - 1.85, 180]]) place(kit, 'chairCushion', x, z, r, 0, g);
      addBox(g, mats.white, -0.03, 0.03, 0, 2.3, -D - 2.63, -D - 2.57);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(1.3 * M, 0.45 * M, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: 0.8, side: THREE.DoubleSide }));
      shade.position.copy(P(0, -D - 2.6, 2.3));
      shade.castShadow = true;
      g.add(shade);
      garden.add(part(g, 'patio'));
    }
    // Flower beds along the front of the house, either side of the door.
    {
      const g = new THREE.Group();
      const colours = [0xd94f6a, 0xf2c14e, 0xffffff, 0x9b6fd1, 0xf08a4b, 0xe76fa8];
      const bloom = new THREE.SphereGeometry(0.07 * M, 8, 6);
      for (const [x0, x1] of [[-5.8, -0.8], [0.8, 5.8]]) {
        addBox(g, mats.soil, x0, x1, 0, 0.12, D + 0.2, D + 0.75);
        for (let k = 0; k < 26; k++) {
          const f = new THREE.Mesh(bloom, new THREE.MeshStandardMaterial({ color: colours[(k * 7 + (x0 > 0 ? 3 : 0)) % colours.length], roughness: 0.7 }));
          f.position.copy(P(x0 + 0.15 + ((x1 - x0 - 0.3) * ((k * 37) % 26)) / 26, D + 0.3 + ((k * 13) % 5) * 0.09, 0.2 + ((k * 7) % 4) * 0.05));
          g.add(f);
        }
        const leaves = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0 - 0.1) * M, 0.12 * M, 0.45 * M), new THREE.MeshStandardMaterial({ color: 0x3f6b30, roughness: 0.9 }));
        leaves.position.copy(P((x0 + x1) / 2, D + 0.47, 0.17));
        g.add(leaves);
      }
      garden.add(part(g, 'flowers'));
    }
    // Lamps along the path, lit at dusk.
    {
      const g = new THREE.Group();
      mats.gardenBulb = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3 });
      for (const z of [D + 2, D + 5, D + 8]) for (const x of [-1.0, 1.0]) {
        addBox(g, mats.stone, x - 0.05, x + 0.05, 0, 0.9, z - 0.05, z + 0.05);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09 * M, 12, 8), mats.gardenBulb);
        bulb.position.copy(P(x, z, 0.98));
        g.add(bulb);
      }
      garden.add(part(g, 'lights'));
    }
    // An apple tree in the front garden.
    {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 }));
      trunk.scale.setScalar(M);
      trunk.position.copy(P(-8, D + 4, 0.8));
      const crown = new THREE.Mesh(treeCrownGeometry(mergeGeometries), new THREE.MeshStandardMaterial({ color: 0x4f8a34, vertexColors: true, roughness: 0.85 }));
      crown.scale.setScalar(2.2 * M * 1.4);
      crown.position.copy(P(-8, D + 4, 2.6));
      g.add(trunk, crown);
      const apple = new THREE.SphereGeometry(0.06 * M, 8, 6), red = new THREE.MeshStandardMaterial({ color: 0xc2302b, roughness: 0.5 });
      for (let k = 0; k < 14; k++) { const a = new THREE.Mesh(apple, red); const t = k * 2.4; a.position.copy(P(-8 + Math.cos(t) * 1.1, D + 4 + Math.sin(t) * 1.1, 2.2 + (k % 3) * 0.35)); g.add(a); }
      trunk.castShadow = crown.castShadow = true;
      garden.add(part(g, 'tree'));
    }
    // The outside of the roof: never drawn, but it keeps the sun from pouring in from above (over the wing too once built).
    for (const [when, top, x0] of [['!wing', CEIL, -W], ['wing&!upstairs', CEIL, WING.x0], ['upstairs', CEIL_UP, WING.x0]]) {
      const w = W - x0 + 0.6;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * M, 0.12 * M, (2 * D + 0.6) * M), new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false }));
      roof.position.copy(P((x0 + W) / 2, 0, top + 0.1));
      roof.castShadow = true;
      root.add(part(roof, when));
    }
  }

  /**
   * What you see out of the windows (A15 step 5): your own roof, and the street your house stands on: a road
   * with pavements and lamps, neighbours' houses either side and across the road, back gardens behind, trees.
   * You can only look at it; the front door takes you back to the real street.
   */
  const roofs = new THREE.Group();
  function buildOutside() {
    for (const [when, y] of [['!upstairs', CEIL], ['upstairs', CEIL_UP]]) {
      const g = new THREE.Group();
      const parts = createParts();
      addRoof(parts, { kind: 'gable', x0: -W - OUTER / 2, x1: W + OUTER / 2, z0: -D - OUTER / 2, z1: D + OUTER / 2, y, pitch: 30, over: 0.45, roofMat: mats.roof, wallMat: mats.outside, trimMat: mats.trim, gutterMat: mats.gutter });
      parts.into(g);
      g.position.copy(P(0, 0));
      g.scale.setScalar(M);
      roofs.add(part(g, when));
    }
    root.add(roofs);
    const street = new THREE.Group();
    const road = new THREE.Mesh(new THREE.PlaneGeometry(240 * M, 12 * M), new THREE.MeshStandardMaterial({ map: roadStrip(40), roughness: 0.92 }));
    road.rotation.x = -Math.PI / 2;
    road.position.copy(P(0, 20.5, 0.02));
    road.receiveShadow = true;
    street.add(road);
    for (const z of [17, 24.2]) addBox(street, mats.kerb, -120, 120, 0, 0.12, z - 0.12, z + 0.12);
    // Low hedges between the gardens, and along the back.
    addBox(street, mats.hedge, -120, 120, 0, 1.05, -21.3, -20.7);
    for (const x of [-18, 18]) addBox(street, mats.hedge, x - 0.3, x + 0.3, 0, 1.05, -20.7, 13.2);
    // The houses: either side of yours, across the road (facing you) and behind (their backs to you).
    const lookOf = (seed) => {
      const h = hashOf(seed);
      const style = styleFor(seed);
      return { style, storeys: h % 3 === 0 || style === 'villa' ? 2 : 1, ...paintFor(seed), flowers: h % 2 === 0, lights: h % 5 === 0, tree: h % 4 === 1, fence: ['picket', undefined, 'hedge', undefined, 'stone'][(h >>> 3) % 5] };
    };
    const house = (seed, x, z, turn, at) => {
      const g = buildStreetHouse(lookOf(seed), { windowMat: lit.homeWindows });
      const hd = g.userData.half[1];
      g.rotation.y = turn;
      g.position.copy(P(x, at(hd)));
      g.scale.setScalar(M);
      g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      street.add(g);
    };
    for (const x of [-38, -25, 25, 38]) house(`side${x}`, x, 0, 0, (hd) => D - hd);
    for (const x of [-39, -26, -13, 0, 13, 26, 39]) house(`across${x}`, x, 0, Math.PI, (hd) => 27.5 + hd);
    for (const x of [-32, -19, -6, 7, 20, 33]) house(`behind${x}`, x, 0, Math.PI, (hd) => -24 - hd);
    // Trees along the pavements and in the gardens round about.
    const crownGeo = treeCrownGeometry(mergeGeometries);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x4f8a34, vertexColors: true, roughness: 0.85 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 });
    for (const [x, z, s] of [[-27, 15.6, 1], [-16, 15.6, 0.9], [16, 15.6, 1], [27, 15.6, 0.95], [-19.5, 25.6, 1.05], [-6.5, 25.6, 0.9], [6.5, 25.6, 1], [19.5, 25.6, 0.95], [-26, -15, 1.3], [11, -17, 1.2], [29, -13, 1.1], [-31, 9, 1], [31, 9, 1.1]]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * M, 0.2 * M, 2.4 * M * s, 8), trunkMat);
      trunk.position.copy(P(x, z, 1.2 * s));
      const crown = new THREE.Mesh(crownGeo, crownMat);
      crown.scale.setScalar(4.4 * M * s);
      crown.position.copy(P(x, z, 3.7 * s));
      crown.rotation.y = x * 1.7;
      street.add(trunk, crown);
    }
    // Street lamps, lit at dusk.
    for (const [x, z, toward] of [[-10, 16.5, 1], [30, 16.5, 1], [-32, 24.7, -1], [10, 24.7, -1]]) {
      addBox(street, mats.pole, x - 0.07, x + 0.07, 0, 5.6, z - 0.07, z + 0.07);
      addBox(street, mats.pole, x - 0.05, x + 0.05, 5.5, 5.6, z, z + toward * 1.1);
      const head = addBox(street, mats.streetLamp, x - 0.18, x + 0.18, 5.38, 5.5, z + toward * 0.85, z + toward * 1.25);
      head.castShadow = false;
    }
    garden.add(street);
  }

  /** The road and its pavements, one strip 12 m across: pavement, kerb, two lanes with a dashed line, kerb, pavement. */
  function roadStrip(repeat) {
    const strip = canvasTex(128, 256, (g, w, h) => {
      const m = h / 12;
      g.fillStyle = '#a8a298'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(k * (w / 6), 0, 1, 2.5 * m); g.fillRect(k * (w / 6), 9.9 * m, 1, 2.1 * m); }
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 1.25 * m, w, 1); g.fillRect(0, 11 * m, w, 1);
      g.fillStyle = '#d2cdc3'; g.fillRect(0, 2.5 * m, w, 0.2 * m); g.fillRect(0, 9.7 * m, w, 0.2 * m);
      g.fillStyle = '#3b3e42'; g.fillRect(0, 2.7 * m, w, 7 * m);
      g.fillStyle = '#ecebe6'; g.fillRect(0, 6.15 * m, w / 2, 0.12 * m);
      g.fillStyle = 'rgba(236,235,230,0.8)'; g.fillRect(0, 2.85 * m, w, 0.1 * m); g.fillRect(0, 9.45 * m, w, 0.1 * m);
      grainOver(g, w, h, 18, 27);
    });
    strip.repeat.set(repeat, 1);
    return strip;
  }

  // ------------------------------------------------------------------ a flat's view (A15 step 7)

  /**
   * What you see from a flat: the block itself round you (the walkway and its railing outside your front door,
   * the stair tower beside you, the floors above and below), at your floor's height over the quay; the avenue
   * below the front windows with the market across it, the bay under the back windows, the road and the streets
   * of houses beyond. All of it in the block's own metres from the middle of its front, then set so that your
   * flat is exactly where the rooms you walk in are.
   */
  const flatView = new THREE.Group();
  flatView.visible = false;
  root.add(flatView);
  let flat = null;            // the flat you are in: { place, number, floor, side, floors }
  let flatBlock = null, flatAround = null, flatKey = '', ripples = null;
  function showFlat() {
    garden.visible = !flat;
    flatView.visible = !!flat;
    if (!flat || !built) return;
    flatAround ??= buildQuay();
    const key = `${flat.floor}:${flat.side}:${flat.floors}`;
    if (key !== flatKey) {
      flatKey = key;
      if (flatBlock) {
        flatView.remove(flatBlock);
        flatBlock.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.map?.isCanvasTexture) { o.material.map.dispose(); o.material.dispose(); } } });
        for (const f of flatBlock.userData.flats) { f.glass.dispose(); f.door.dispose(); }
      }
      flatBlock = buildFlatsBlock({ name: flat.place, floors: flat.floors ?? 5, perFloor: 2, litMat: lit.homeWindows, cut: { floor: flat.floor, side: flat.side } });
      // The neighbours' windows: lived in, so lit in the evening like the rest of the city's.
      const glass = new Set(flatBlock.userData.flats.map((f) => f.glass));
      flatBlock.traverse((o) => { if (o.isMesh && glass.has(o.material) && lit.homeWindows) o.material = lit.homeWindows; });
      flatView.add(flatBlock);
    }
    // Your flat's middle, in the block: west or east of the stair tower, behind the walkway, up on its floor.
    const xc = (flat.side === 'west' ? -1 : 1) * (BLOCK.core / 2 + BLOCK.flatW / 2);
    const zc = -BLOCK.gallery - BLOCK.flatD / 2;
    const y = BLOCK.ground + (flat.floor - 1) * BLOCK.storey;
    flatView.position.copy(P(-xc, -zc, -y));
    flatView.scale.setScalar(M);
  }

  /** The quay and the city round the block, at the ground (metres, from the middle of the block's front). */
  function buildQuay() {
    const g = new THREE.Group();
    const flatBox = (m, x0, x1, y0, y1, z0, z1, shadow = false) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
      b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      b.receiveShadow = true;
      b.castShadow = shadow;
      g.add(b);
      return b;
    };
    const plane = (m, w, d, x, y, z, turn = 0) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      p.rotation.x = -Math.PI / 2;
      p.rotation.z = turn;
      p.position.set(x, y, z);
      p.receiveShadow = true;
      g.add(p);
      return p;
    };
    // Grass everywhere, the paving in front of the block, and the stone quay round the water.
    const grass = mats.grass.clone();
    grass.map = mats.grass.map.clone();
    grass.map.repeat.set(140, 140);
    grass.map.needsUpdate = true;
    plane(grass, 480, 480, 0, -0.02, 0);
    const paving = mats.paving.clone();
    paving.map = mats.paving.map.clone();
    paving.map.repeat.set(18, 1);
    paving.map.needsUpdate = true;
    plane(paving, 40, 1.4, 0, 0.012, 0.6);
    // The bay behind: from the quay to the far shore, between the two roads' pavements.
    ripples = waterNormals();
    const water = new THREE.MeshStandardMaterial({ color: 0x2b5966, roughness: 0.05, metalness: 0.1, normalMap: ripples, normalScale: new THREE.Vector2(0.45, 0.45) });
    const wp = plane(water, 36, 16, 0, 0.03, -12.4);
    const uv = wp.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 9, uv.getY(i) * 4);
    // Past the trees at the city's northern edge, the bay opens out to open water as far as you can see.
    const open = plane(water, 480, 210, 0, 0.0, -136);
    const ouv = open.geometry.attributes.uv;
    for (let i = 0; i < ouv.count; i++) ouv.setXY(i, ouv.getX(i) * 120, ouv.getY(i) * 52);
    for (const [x0, x1, z0, z1] of [[-18.3, 18.3, -20.7, -20.4], [-18.3, -18, -20.4, -4.4], [18, 18.3, -20.4, -4.4], [-18.3, -14.5, -4.7, -4.4], [14.5, 18.3, -4.7, -4.4]]) flatBox(mats.stone, x0, x1, -0.4, 0.1, z0, z1);
    // The avenue along the front (west to east), and Tidewater Road crossing it to the west (north to south).
    plane(new THREE.MeshStandardMaterial({ map: roadStrip(40), roughness: 0.92 }), 480, 12, 0, 0.02, 7.1);
    for (const [z0, z1] of [[-240, 1.1], [13.1, 240]]) {
      const len = z1 - z0;
      plane(new THREE.MeshStandardMaterial({ map: roadStrip(len / 6), roughness: 0.92 }), len, 12, -25.5, 0.021, (z0 + z1) / 2, Math.PI / 2);
    }
    for (const z of [1.1 + 2.5, 13.1 - 2.5]) flatBox(mats.kerb, -240, 240, 0, 0.12, z - 0.12, z + 0.12);
    // Across the avenue: the market's buildings, facing the block; houses on the streets to the west and south.
    const look = (seed, style) => {
      const h = hashOf(seed);
      return { style: style ?? styleFor(seed), storeys: h % 3 === 0 ? 2 : 1, ...paintFor(seed), flowers: h % 2 === 0, lights: h % 5 === 0, tree: h % 4 === 1, fence: ['picket', undefined, 'hedge', undefined, 'stone'][(h >>> 3) % 5] };
    };
    const house = (seed, x, z, south, style) => {
      const hg = buildStreetHouse(look(seed, style), { windowMat: lit.homeWindows });
      const hd = hg.userData.half[1];
      hg.rotation.y = south ? 0 : Math.PI;
      hg.position.set(x, 0, z - (south ? hd : -hd));
      hg.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      g.add(hg);
    };
    for (const [k, x] of [-12, -2, 9, 16].entries()) house(`market${k}`, x, 18, false, k % 2 ? 'modern' : 'townhouse');
    for (const [i, x] of [-43, -55, -67].entries()) for (const [j, [z, south]] of [[1.6, true], [-6.4, false], [-14.4, true]].entries()) house(`moonwater${i}${j}`, x, z, south);
    for (const [i, x] of [-16, -4, 8].entries()) house(`amberleaf${i}`, x, 47.6, false);
    // Trees: along the pavements, the shores and the city's edge, and the woods beyond.
    const spots = [];
    for (let x = -110; x <= 110; x += 7) spots.push([x, -27.5 - (Math.abs(x * 7) % 5), 1 + (Math.abs(x) % 3) * 0.12]);
    for (let z = -26; z <= 60; z += 6.5) spots.push([25 + (Math.abs(z * 3) % 4), z, 1.05], [31 + (Math.abs(z * 5) % 5), z + 3, 1.2]);
    for (let x = -100; x <= 100; x += 9) spots.push([x + 4, 76 + (Math.abs(x * 7) % 11), 1.3]);
    spots.push([-20.5, -6, 1], [-20.5, -18, 1.1], [-30.5, 20, 0.95], [-30.5, 34, 1], [-36, 16, 1.1], [-48, 22, 1], [-60, 18, 1.15], [4, 26, 0.9], [-24, 28, 1]);
    const crownGeo = treeCrownGeometry(mergeGeometries);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x4f8a34, vertexColors: true, roughness: 0.85 }), spots.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.2, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 }), spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    spots.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(up, x * 1.7 + z);
      crowns.setMatrixAt(i, m.compose(new THREE.Vector3(x, 3.7 * s, z), q, new THREE.Vector3(4.4 * s, 4.4 * s, 4.4 * s)));
      trunks.setMatrixAt(i, m.compose(new THREE.Vector3(x, 1.2 * s, z), q, new THREE.Vector3(s, s, s)));
    });
    crowns.receiveShadow = trunks.receiveShadow = true;
    g.add(crowns, trunks);
    // Street lamps along the avenue, lit at dusk.
    for (const x of [-34, -18, 0, 18, 34]) for (const [z, toward] of [[3.0, 1], [11.2, -1]]) {
      flatBox(mats.pole, x - 0.07, x + 0.07, 0, 5.6, z - 0.07, z + 0.07);
      flatBox(mats.pole, x - 0.05, x + 0.05, 5.5, 5.6, Math.min(z, z + toward * 1.1), Math.max(z, z + toward * 1.1));
      flatBox(mats.streetLamp, x - 0.18, x + 0.18, 5.38, 5.5, Math.min(z + toward * 0.85, z + toward * 1.25), Math.max(z + toward * 0.85, z + toward * 1.25));
    }
    flatView.add(g);
    return g;
  }

  const floors = new Map(); // room name -> floor mesh
  function buildFloorsAndCeiling() {
    for (const r of ROOMS) {
      const level = r.level ?? 0;
      const w = r.x[1] - r.x[0], d = r.z[1] - r.z[0];
      const geo = new THREE.PlaneGeometry(w * M, d * M);
      // Texture coordinates in metres: each floor's texture says how many metres it covers.
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
      const floor = new THREE.Mesh(geo, mats.floor.oak);
      floor.rotation.x = -Math.PI / 2;
      floor.position.copy(P((r.x[0] + r.x[1]) / 2, (r.z[0] + r.z[1]) / 2, (level ? UP : 0) + 0.01));
      floor.receiveShadow = true;
      (level ? upper : root).add(floor);
      if (r.when) part(floor, r.when, level);
      floors.set(r.name, floor);
    }
    // The ceilings face down: seen from inside, gone when the camera looks in from above.
    const ceiling = (x0, x1, y, when, glass = false) => {
      const c = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * M, 2 * D * M), glass ? mats.glass : mats.ceiling);
      c.rotation.x = Math.PI / 2;
      c.position.copy(P((x0 + x1) / 2, 0, y));
      c.receiveShadow = !glass;
      (y > CEIL + 0.5 && !glass ? upper : root).add(c);
      if (when) part(c, when, y > CEIL + 0.5 && !glass ? 1 : 0);
      return c;
    };
    ceiling(-W, W, CEIL);
    ceiling(-W, W, CEIL_UP, 'upstairs');
    const wingRoof = (when, y) => { const c = ceiling(WING.x0, WING.x1, y, when, true); c.scale.y = (WING.z1 - WING.z0) / (2 * D); c.position.copy(P((WING.x0 + WING.x1) / 2, (WING.z0 + WING.z1) / 2, y)); };
    wingRoof('wing&!upstairs', CEIL);
    wingRoof('upstairs', CEIL_UP);
    // The floor between the storeys, its edge seen from outside.
    // (Just above the ceiling below, so the two never flicker against each other.)
    part(addBox(upper, mats.outside, -W - OUTER / 2, W + OUTER / 2, CEIL + 0.02, UP, -D - OUTER / 2, D + OUTER / 2), 'upstairs', 1);
  }

  /** The stairs in the wing, climbing east to the doorway upstairs, with a glass rail on the open side. */
  function buildStairs(kit) {
    const g = new THREE.Group();
    const s = place(kit, 'stairs', (STAIRS.x0 + STAIRS.x1) / 2, (STAIRS.z0 + STAIRS.z1) / 2, 0, 0, g);
    s.scale.set((STAIRS.x1 - STAIRS.x0) / (s.userData.size.w / M), UP / (s.userData.size.h / M), (STAIRS.z1 - STAIRS.z0) / (s.userData.size.d / M));
    // A glass rail along the open side, following the rise.
    const run = STAIRS.x1 - STAIRS.x0, angle = Math.atan2(UP, run), len = Math.hypot(run, UP);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len * M, 0.9 * M, 0.02 * M), mats.glass);
    rail.rotation.z = angle;
    rail.position.copy(P((STAIRS.x0 + STAIRS.x1) / 2, STAIRS.z0 + 0.02, UP / 2 + 0.45));
    const top = new THREE.Mesh(new THREE.BoxGeometry(len * M, 0.05 * M, 0.06 * M), mats.white);
    top.rotation.z = angle;
    top.position.copy(P((STAIRS.x0 + STAIRS.x1) / 2, STAIRS.z0 + 0.02, UP / 2 + 0.92));
    g.add(rail, top);
    root.add(part(g, 'upstairs'));
  }

  function buildLights(kit) {
    for (const r of ROOMS) {
      const level = r.level ?? 0;
      const y = (level ? CEIL_UP : CEIL) - 0.55;
      const light = new THREE.PointLight(0xffe0b8, 0, 6.5 * M * 2, 1.6);
      light.position.copy(P(r.light[0], r.light[1], y));
      (level ? upper : root).add(light);
      lights.push({ light, room: r.name, when: r.when });
      // The lamp itself, under the ceiling (a glass pendant in the tall wing once upstairs is built).
      const lamp = place(kit, 'lampSquareCeiling', r.light[0], r.light[1], 0, y + 0.09, level ? upper : root);
      lamp.traverse((o) => { if (o.isMesh && o.material.name === 'lamp') o.userData.roomLamp = true; });
      if (r.when) part(lamp, r.when, level);
    }
  }

  /** The footprint of a piece in metres (turned), for what fits where. */
  function footprint(m, x, z, r, kit = built?.kit) {
    let w, d, h;
    if (isMade(m)) [w, h, d] = madeInfo.get(m)?.size ?? [0.5, 0.5, 0.5];
    else if (isThing(m)) [w, h, d] = thingInfo.get(m).size;
    else {
      const src = kit.get(m);
      w = (src.box.max.x - src.box.min.x) * SCALE / M; d = (src.box.max.z - src.box.min.z) * SCALE / M; h = (src.box.max.y - src.box.min.y) * SCALE / M;
    }
    const across = r === 90 || r === 270;
    const hw = (across ? d : w) / 2, hd = (across ? w : d) / 2;
    return { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, h };
  }

  function buildFixtures(kit) {
    for (const f of FIXTURES) {
      const h = place(kit, f.m, f.x, f.z, f.r, f.y ?? 0);
      const fp = footprint(f.m, f.x, f.z, f.r, kit);
      if (f.solid !== false || f.keepClear) fixedBoxes.push({ ...fp, solid: f.solid !== false });
      if (f.use) fixedUses.push(useOf(f.use, h, f.r));
    }
  }

  /** Shows what has been built (and hides what hasn't), and paints the outside. */
  function applyBuilt() {
    for (const p of parts) {
      const [what, style] = p.when.split(':');
      p.object.visible = style ? has[what] === style : holds(p.when, has);
    }
    for (const w of walls) w.on = holds(w.when, has);
    // A flat's walls are the block's brick outside; a house's are painted as its owner chose.
    mats.outside.color.set(flat ? '#d2a682' : view?.outside_colours?.wall?.[view?.outside?.wall] ?? '#f1e8d8');
    if (mats.door) mats.door.color.set(view?.outside_colours?.door?.[view?.outside?.door] ?? '#2f7d5b');
    mats.roof.color.set(view?.outside_colours?.roof?.[view?.outside?.roof] ?? '#a4472d');
  }

  /** Draws the home the city keeps: what is built, the furniture where it stands on each floor, and each room's paint. */
  function setLayout(next) {
    view = next;
    has = { ...(view?.built ?? {}) };
    flat = view?.flat ?? null;
    if (!built) return;
    showFlat();
    applyBuilt();
    // What is switched on stays on.
    for (const u of itemUses) if (u.item && (u.on || u.holder?.userData.on)) keptOn.set(u.item, true); else if (u.item) keptOn.delete(u.item);
    // The old pieces go: a radio's tune stops with its old self (its new self carries on below), and each TV's
    // own screen texture is freed (the models' shapes are shared, so they stay).
    for (const u of itemUses) { u.on = false; u.tex?.dispose(); }
    for (const h of holders.values()) { h.parent?.remove(h); if (h.userData.made) disposeMade(h); if (h.userData.thing) disposeThing(h.userData.thing); }
    holders.clear();
    for (const it of view.items) if (it.made) madeInfo.set(it.m, it.made);
    for (const [m, t] of Object.entries(view.things ?? {})) thingInfo.set(m, t);
    for (const [k, u] of Object.entries(view.thing_uses ?? {})) USES[`t_${k}`] ??= { label: u.label, icon: u.icon };
    lampMeshes = lampMeshes.filter((o) => o.userData.holder && !o.userData.holder.userData.item);
    itemBoxes = [];
    itemUses = [];
    for (const it of view.items) {
      if (it.stored || (isMade(it.m) && !madeInfo.has(it.m))) continue;
      const level = it.l ? 1 : 0;
      const h = place(built.kit, it.m, it.x, it.z, it.r, (level ? UP : 0) + (it.y ?? 0), furniture[level]);
      h.userData.item = it.id;
      h.userData.level = level;
      holders.set(it.id, h);
      if (solidKit(it.m)) itemBoxes.push({ ...footprint(it.m, it.x, it.z, it.r), item: it.id, level });
      const k = kitOf(it.m);
      if (k?.use === 'lamp' || k?.use === 'tablelamp') {
        const bulb = new THREE.PointLight(0xffd9a0, 0, 3.5 * M, 1.8);
        bulb.position.set(0, (k.glowY ?? (k.use === 'lamp' ? 1.55 : 0.25)) * M, 0);
        h.add(bulb);
        h.userData.bulb = bulb;
        h.userData.on = keptOn.has(it.id);
      }
      if (k?.use) {
        const u = useOf(k.use, h, it.r, it);
        if (u.key === 'tv' || u.key === 'radio') { u.on = keptOn.has(it.id); if (u.key === 'tv') drawTv(u); }
        if (u.key === 'radio' && u.on) setTimeout(() => playTune(u), 2400); // still playing, after the old tune's last note
        itemUses.push(u);
      } else if (it.made && !it.made.hidden) {
        // Something an agent made, to look at (M1): who made it, and what it is.
        const words = `“${it.made.title}” by ${it.made.maker}`;
        const about = it.made.about.length > 150 ? `${it.made.about.slice(0, 147)}…` : it.made.about;
        itemUses.push({
          key: 'admire', label: `Look at ${words}`, off: `${words}: ${about}`, icon: it.made.kind === 'painting' ? '🖼️' : '✨', holder: h, item: it.id, level,
          at: frontOf(h, rad(it.r), (it.made.kind === 'painting' ? 0.9 : 0.6) * M + h.userData.size.d / 2).pos, reach: 1.0 * M, on: false,
          run: () => { const u = itemUses.find((x) => x.item === it.id); if (u) u.on = !u.on; sound?.play('click'); },
        });
      }
    }
    // Paint.
    for (const r of ROOMS) {
      const p = view.paint?.[r.name];
      if (!p) continue;
      mats.paint[r.name].color.set(view.colours?.[p.wall] ?? '#efe9df');
      const floor = floors.get(r.name);
      if (floor) floor.material = mats.floor[p.floor] ?? mats.floor.oak;
    }
  }

  // ------------------------------------------------------------------ things you can do

  /**
   * A switch flicked or a knob turned (L2): a quick reach toward it, where you stand. Only when you are standing
   * free (not in the middle of something else).
   */
  function reach(at, yaw) {
    if (act) return;
    act = { kind: 'use', pos: null, yaw: null, until: performance.now() + 900 };
  }

  /** Where to stand for a piece: a spot in front of it, facing it. */
  function frontOf(h, yaw, dist) {
    const p = h.position.clone();
    p.x += Math.sin(yaw) * dist; p.z += Math.cos(yaw) * dist; p.y = 0;
    return { pos: p, yaw: yaw + Math.PI };
  }

  function useOf(key, h, r, item) {
    const yaw = rad(r);
    const entry = { key, ...USES[key], holder: h, item: item?.id, level: h.userData.level ?? 0, at: h.position.clone().setY(0) };
    const s = h.userData.size;
    const across = (o, back = 0.05) => { const p = h.position.clone().setY(0); p.x += Math.cos(yaw) * o * M - Math.sin(yaw) * back * M; p.z += -Math.sin(yaw) * o * M - Math.cos(yaw) * back * M; return { pos: p, yaw }; };
    switch (key) {
      case 'sofa': {
        // Places along the sofa, a seat every 60 cm or so, facing where it faces.
        const n = Math.max(2, Math.min(4, Math.floor(s.w / M / 0.62)));
        entry.spots = Array.from({ length: n }, (_, i) => across((i - (n - 1) / 2) * 0.62));
        entry.reach = Math.max(0.95, s.w / M / 2) * M;
        entry.run = (me) => sitAt(me, entry);
        break;
      }
      case 'armchair': case 'chair': case 'stool': case 'deskchair':
        entry.spots = [across(0, 0)];
        entry.run = (me) => sitAt(me, entry);
        break;
      case 'bed': {
        // Lying on your back, head on the pillows at the headboard (the back of the bed).
        const foot = h.position.clone().setY(0);
        foot.x += Math.sin(yaw) * (s.d / 2 - 0.25 * M); foot.z += Math.cos(yaw) * (s.d / 2 - 0.25 * M);
        entry.spots = [{ pos: foot, yaw, lift: (kitOf(item?.m)?.lift ?? 0.52) * M }];
        entry.reach = 1.6 * M;
        // Asleep (L2): one arm across the chest, the head turned on the pillow.
        entry.run = () => { act = { kind: 'lie', pose: 'sleep', pos: entry.spots[0].pos, yaw, lift: entry.spots[0].lift, seat: 'bed' }; sound?.play('click'); };
        break;
      }
      case 'tv': {
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(s.w * 0.92, s.h * 0.78), new THREE.MeshBasicMaterial({ color: 0x050607, toneMapped: false }));
        screen.position.set(0, s.h * 0.56, item?.m === 'televisionVintage' ? s.d / 2 + 0.003 : 0.031 * SCALE + 0.004);
        if (item?.m === 'televisionVintage') screen.scale.set(0.62, 0.7, 1);
        h.add(screen);
        entry.screen = screen;
        entry.on = false;
        entry.at = frontOf(h, yaw, 1.0 * M).pos;
        entry.reach = 1.1 * M;
        entry.run = () => { entry.on = !entry.on; sound?.play('click'); drawTv(entry); reach(entry.at, yaw); };
        break;
      }
      case 'computer': {
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(s.w * 0.86, s.h * 0.72), new THREE.MeshBasicMaterial({ color: 0x0b1420, toneMapped: false }));
        screen.position.set(0, s.h * 0.58, 0.018 * SCALE);
        if (item?.m === 'laptop') { screen.scale.set(0.8, 0.9, 1); screen.position.set(0, s.h * 0.62, -s.d * 0.3); screen.rotation.x = -0.2; }
        h.add(screen);
        entry.screen = screen;
        entry.reach = 1.2 * M;
        entry.at = frontOf(h, yaw, 0.9 * M).pos;
        entry.run = (me) => {
          // Sit at the nearest desk chair, if there is one by the computer, and type (L2); with no chair, type standing.
          const chair = itemUses.filter((x) => x.key === 'deskchair' || x.key === 'chair').sort((a, b) => a.at.distanceTo(entry.at) - b.at.distanceTo(entry.at))[0];
          if (chair && chair.at.distanceTo(entry.at) < 1.4 * M) { sitAt(me, chair); if (act) act.pose = 'type'; }
          else act = { kind: 'stand', pose: 'type', pos: entry.at.clone(), yaw: yaw + Math.PI, until: performance.now() + 8000 };
          drawComputer(entry);
        };
        break;
      }
      case 'radio':
        entry.on = false;
        entry.at = frontOf(h, yaw, 0.6 * M).pos;
        entry.run = () => { entry.on = !entry.on; sound?.play('click'); if (entry.on) playTune(entry); reach(entry.at, yaw); };
        break;
      case 'lamp': case 'tablelamp':
        entry.reach = 1.3 * M;
        entry.run = () => { h.userData.on = !h.userData.on; sound?.play('click'); reach(frontOf(h, yaw, 0.55 * M).pos, yaw); };
        break;
      case 'fridge': case 'coffee': case 'sink': case 'basin': case 'washer': case 'stove': {
        const spot = frontOf(h, yaw, ({ coffee: 0.75, basin: 0.6 }[key] ?? 0.78) * M);
        entry.at = spot.pos;
        entry.run = () => {
          const kind = key === 'washer' ? 'kneel' : key === 'fridge' ? 'pickup' : key === 'basin' ? 'stand' : 'use';
          const ms = { fridge: 1800, coffee: 2600, sink: 2600, basin: 3600, washer: 2200, stove: 5200 }[key];
          // At the basin you brush your teeth (L3).
          act = { kind, ...(key === 'basin' ? { pose: 'brush' } : {}), pos: spot.pos.clone(), yaw: spot.yaw, until: performance.now() + ms, then: () => afterUse(key, entry) };
          startEffect(key, h);
        };
        break;
      }
      default: if (key.startsWith('t_')) useThing(key.slice(2), entry, h, yaw, item); break;
      case 'wardrobe': {
        // Clothes are changed at home (L3): open the wardrobe, then choose what to wear.
        const spot = frontOf(h, yaw, 0.6 * M);
        entry.at = spot.pos;
        entry.reach = 1.1 * M;
        entry.run = () => {
          act = { kind: 'use', pos: spot.pos.clone(), yaw: spot.yaw, until: performance.now() + 1100, then: () => onWardrobe() };
          sound?.play('click');
        };
        break;
      }
      case 'bath': {
        // A bath (L3): in, sitting low in the water, washing, for a while.
        entry.reach = 1.3 * M;
        entry.run = () => {
          act = { kind: 'sit', pose: 'wash', pos: h.position.clone().setY(0), yaw: yaw + Math.PI / 2, lift: -0.22 * M, until: performance.now() + 12000, then: () => {} };
          startEffect('bath', h);
        };
        break;
      }
      case 'shower': {
        entry.reach = 1.1 * M;
        entry.run = () => {
          // Washing their hair under the water (L2).
          act = { kind: 'stand', pose: 'wash', pos: h.position.clone().setY(0), yaw: yaw + Math.PI, until: performance.now() + 7000, then: () => {} };
          startEffect('shower', h);
        };
        break;
      }
    }
    return entry;
  }

  /**
   * Using a thing of daily life (O1): stand at it (or sit at it, or get on it) and do what it is for, for a while;
   * the city hears what you did. Switch-on things (fans, heaters, music, a film) switch; a ride is taken outside.
   */
  function useThing(kind, entry, h, yaw, item) {
    const m = item?.m;
    const s = h.userData.size;
    const stand = frontOf(h, yaw, s.d / 2 + 0.45 * M);
    entry.at = stand.pos;
    entry.reach = Math.max(1.0 * M, s.w / 2 + 0.55 * M);
    const SWITCH = { cool: 'Switch it off', warm: 'Switch it off', listen: 'Turn the music off', watch: 'Switch it off', rest: 'Switch it off' };
    if (SWITCH[kind]) {
      entry.off = SWITCH[kind];
      entry.run = () => { entry.on = !entry.on; sound?.play('click'); if (entry.on) onThing(m, kind, { done: true, life: view?.life }); };
      return;
    }
    // Where you are while you use it, and how: on the treadmill jogging, on the bike's saddle, at the drums...
    const at = (dz, lift = 0) => { const p = h.position.clone().setY(0); p.x += Math.sin(yaw) * dz * M; p.z += Math.cos(yaw) * dz * M; return { pos: p, lift: lift * M }; };
    const how = {
      treadmill: { kind: 'jog', ...at(0.15, 0.17), face: yaw + Math.PI },
      exerciseBike: { kind: 'sit', ...at(-0.25, 0.42), face: yaw },
      rowingMachine: { kind: 'sit', ...at(-0.2, 0), face: yaw },
      weightBench: { kind: 'sit', ...at(0, 0), face: yaw + Math.PI / 2 },
      drumKit: { kind: 'sit', ...at(0.42, 0.05), face: yaw + Math.PI },
      digitalPiano: { kind: 'sit', ...at(0.55, 0), face: yaw + Math.PI },
      karaoke: { kind: 'dance', ...stand, face: stand.yaw },
      recordPlayer: { kind: 'dance', ...stand, face: stand.yaw },
      yogaMat: { kind: 'kneel', ...at(0, 0), face: yaw },
      robotVacuum: { kind: 'kneel', ...stand, face: stand.yaw },
      aquarium: { kind: 'pickup', ...stand, face: stand.yaw },
    }[m] ?? { kind: { clean: 'use', laundry: 'use', check: 'use', feed: 'pickup', ride: 'use', exercise: 'use', play: 'use', music: 'use' }[kind] ?? 'use', ...stand, face: stand.yaw };
    const ms = { cook: 5200, drink: 2600, wash: 2400, clean: 4200, laundry: 3600, play: 7000, music: 7000, read: 6000, call: 5000, browse: 5000, make: 6500, paint: 6500,
      stargaze: 5000, study: 4000, exercise: 9000, ride: 1800, check: 1800, health: 3000, admire: 3000, feed: 2200, charge: 2200, groom: 3200 }[kind] ?? 3000;
    // What the hands do (L2): a book read, a call made, a canvas painted... on top of standing or sitting at it.
    const hands = how.kind === 'use' || how.kind === 'stand' || how.kind === 'sit' ? HOME_POSES[kind] : null;
    entry.run = () => {
      act = { kind: how.kind, ...(hands ? { pose: hands.pose, ...(hands.prop ? { prop: hands.prop } : {}) } : {}), pos: how.pos.clone(), yaw: how.face, ...(how.lift ? { lift: how.lift } : {}), until: performance.now() + ms,
        then: () => { if (kind === 'cook') afterUse('stove', entry); if (kind === 'drink') afterUse('coffee', entry); onThing(m, kind, { done: true, life: view?.life }); } };
      if (kind === 'cook' || kind === 'drink') startEffect(kind === 'cook' ? 'stove' : 'coffee', h);
      else if (kind === 'wash') startEffect('sink', h);
      else sound?.play('click');
    };
  }

  /** Sits down on the nearest place of a seat. */
  function sitAt(me, entry) {
    const spot = entry.spots.slice().sort((a, b) => a.pos.distanceTo(me.position) - b.pos.distanceTo(me.position))[0];
    act = { kind: 'sit', pos: spot.pos.clone(), yaw: spot.yaw, seat: entry.key };
    sound?.play('click');
  }

  /** Something in your hand for a while (a can from the fridge, a cup of coffee), a meal on the table, the washing going round. */
  function afterUse(kind, entry) {
    if (kind === 'fridge' || kind === 'coffee') carrying = { kind, until: performance.now() + 25_000 };
    if (kind === 'stove') {
      // A meal on the nearest table or bar, for a while.
      const surfaces = (view?.items ?? []).filter((i) => !i.stored && kitOf(i.m)?.surface && /table|Bar|desk/i.test(i.m));
      const near = surfaces.map((i) => ({ i, d: Math.hypot(P(i.x, i.z).x - entry.at.x, P(i.x, i.z).z - entry.at.z) })).sort((a, b) => a.d - b.d)[0]?.i;
      const plate = new THREE.Group();
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * M, 0.11 * M, 0.02 * M, 20), new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 }));
      const food = new THREE.Mesh(new THREE.SphereGeometry(0.08 * M, 12, 8), new THREE.MeshStandardMaterial({ color: 0xc9772f, roughness: 0.7 }));
      food.scale.y = 0.45;
      food.position.y = 0.02 * M;
      plate.add(dish, food);
      plate.position.copy(near ? P(near.x, near.z, footprint(near.m, near.x, near.z, near.r).h + 0.01) : P(entry.at.x, entry.at.z, 0.92));
      root.add(plate);
      fx.push({ mesh: plate, until: performance.now() + 120_000, step: () => {} });
    }
    if (kind === 'washer') entry.spinUntil = performance.now() + 30_000;
  }

  // ------------------------------------------------------------------ screens, sounds and effects

  function screenTexture(entry, w, h, draw) {
    const c = entry.canvas ?? (entry.canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }));
    draw(c.getContext('2d'), w, h);
    if (!entry.tex) { entry.tex = new THREE.CanvasTexture(c); entry.tex.colorSpace = THREE.SRGBColorSpace; }
    entry.tex.needsUpdate = true;
    entry.screen.material.map = entry.tex;
    entry.screen.material.color.set(0xffffff);
    entry.screen.material.needsUpdate = true;
  }

  function wrapText(g, text, x, y, width, line) {
    let row = '';
    for (const w of String(text).split(/\s+/)) {
      const test = row ? `${row} ${w}` : w;
      if (g.measureText(test).width > width && row) { g.fillText(row, x, y); row = w; y += line; } else row = test;
    }
    if (row) g.fillText(row, x, y);
    return y + line;
  }

  /** The TV: the city's news channel, a new item every few seconds. */
  function drawTv(entry) {
    if (!entry.on) { entry.screen.material.map = null; entry.screen.material.color.set(0x050607); entry.screen.material.needsUpdate = true; return; }
    const n = news();
    entry.item_ = ((entry.item_ ?? -1) + 1) % Math.max(1, n.lines.length);
    screenTexture(entry, 512, 288, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0c2a3a'); sky.addColorStop(1, '#091820');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffc857'; g.fillRect(0, 0, w, 44);
      g.fillStyle = '#10161c'; g.font = 'bold 22px sans-serif'; g.fillText('AI CITY NEWS', 18, 30);
      g.font = '16px sans-serif'; g.fillText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), w - 70, 29);
      g.fillStyle = '#ffffff'; g.font = 'bold 26px sans-serif';
      const y = wrapText(g, n.title, 18, 90, w - 36, 32);
      g.fillStyle = '#9fd8ff'; g.font = '20px sans-serif';
      wrapText(g, n.lines[entry.item_] ?? '', 18, y + 14, w - 36, 26);
      g.fillStyle = '#00ff9d'; g.fillRect(0, h - 6, (w * ((entry.item_ + 1) / Math.max(1, n.lines.length))), 6);
    });
  }

  /** The computer: your own day in the city. */
  function drawComputer(entry) {
    const you = mine();
    screenTexture(entry, 384, 256, (g, w) => {
      g.fillStyle = '#0b1420'; g.fillRect(0, 0, w, 256);
      g.fillStyle = '#00ff9d'; g.font = 'bold 20px monospace'; g.fillText(`Hello, ${you.name}`, 16, 34);
      g.fillStyle = '#d6e6f2'; g.font = '16px monospace';
      you.lines.forEach((line, i) => g.fillText(line, 16, 70 + i * 26));
    });
  }

  function playTune(entry) {
    if (!entry.on || !active) { entry.on = false; return; }
    sound?.play('tune');
    note(entry.holder);
    setTimeout(() => playTune(entry), 2400);
  }

  const noteMat = new THREE.SpriteMaterial({ map: canvasTex(64, 64, (g) => { g.fillStyle = '#ffc857'; g.font = 'bold 48px serif'; g.fillText('♪', 14, 48); }), transparent: true, depthWrite: false });
  function note(at) {
    const s = new THREE.Sprite(noteMat.clone());
    s.scale.setScalar(0.12);
    s.position.copy(at.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.1, 0.45, 0));
    root.add(s);
    const t0 = performance.now();
    fx.push({ mesh: s, until: t0 + 2200, step: (t) => { s.position.y += 0.0012; s.material.opacity = 1 - (t - t0) / 2200; } });
  }

  /** Steam over the hob, water from a tap or the shower, a coffee machine's hiss. */
  function startEffect(kind, h) {
    const now = performance.now();
    if (kind === 'bath') {
      // The bath fills: a sheet of water inside the tub, a little below its rim.
      sound?.play('water');
      const s = h.userData.size;
      const water = new THREE.Mesh(new THREE.PlaneGeometry(s.w * 0.84, s.d * 0.7), new THREE.MeshStandardMaterial({ color: 0x9fd8f0, transparent: true, opacity: 0.72, roughness: 0.15, metalness: 0.1 }));
      water.rotation.x = -Math.PI / 2;
      water.position.copy(h.position);
      water.position.y += s.h * 0.78;
      water.rotation.z = -h.rotation.y;
      root.add(water);
      fx.push({ mesh: water, until: now + 12000, step: () => {} });
      return;
    }
    if (kind === 'stove' || kind === 'coffee') sound?.play('sizzle');
    if (kind === 'sink' || kind === 'basin' || kind === 'shower') sound?.play('water');
    if (kind === 'fridge' || kind === 'washer') sound?.play('click');
    const water = kind === 'sink' || kind === 'basin' || kind === 'shower';
    if (!water && kind !== 'stove' && kind !== 'coffee') return;
    const count = kind === 'shower' ? 40 : 14;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: water ? 0xbfe6ff : 0xffffff, size: water ? 0.018 : 0.06, transparent: true, opacity: water ? 0.8 : 0.35, depthWrite: false }));
    const top = (kind === 'shower' ? 2.0 : kind === 'stove' ? 0.95 : kind === 'coffee' ? 1.1 : 1.05) * M - h.position.y;
    const seeds = Array.from({ length: count }, () => Math.random());
    pts.position.copy(h.position);
    root.add(pts);
    fx.push({
      mesh: pts, until: now + (kind === 'shower' ? 7000 : kind === 'stove' ? 5200 : 2600),
      step: (t) => {
        for (let i = 0; i < count; i++) {
          const k = ((t / (water ? 600 : 1800)) + seeds[i]) % 1;
          const r = kind === 'shower' ? 0.18 * M : 0.05 * M;
          pos[i * 3] = Math.cos(seeds[i] * 40) * r * (water ? 1 : 1 + k);
          pos[i * 3 + 2] = Math.sin(seeds[i] * 40) * r * (water ? 1 : 1 + k);
          pos[i * 3 + 1] = water ? top - k * (kind === 'shower' ? 2.0 * M : 0.2 * M) : top + k * 0.5 * M;
        }
        geo.attributes.position.needsUpdate = true;
      },
    });
  }

  // ------------------------------------------------------------------ loading and building

  function load() {
    loading ??= new GLTFLoader().loadAsync('./models/home/furniture.gltf').then((gltf) => {
      const kit = new Map();
      for (const child of gltf.scene.children) {
        child.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(child);
        child.position.set(0, 0, 0);
        kit.set(child.name, { object: child, box });
      }
      kit.scene = gltf.scene;
      return kit;
    });
    return loading;
  }

  async function build() {
    if (built) return built;
    materials();
    const kit = await load();
    // The kit's flat colours, made into real materials (shared by name).
    kit.scene.traverse((o) => {
      if (!o.isMesh) return;
      Object.assign(o.material, { metalness: 0 }, mats.kit[o.material.name] ?? {});
      if (o.material.name === 'lamp') o.material.emissive = new THREE.Color(0xffd9a0);
      o.material.needsUpdate = true;
    });
    built = { kit };
    buildFloorsAndCeiling();
    buildWalls(kit);
    buildFixtures(kit);
    buildStairs(kit);
    buildLights(kit);
    buildGarden(kit);
    buildOutside();
    // The light switch by the front door, and the front door itself.
    fixedUses.push({ key: 'lights', ...USES.lights, level: 0, at: P(-0.75, IN_Z - 0.45), reach: 0.7 * M, run: () => { lightsOn = !lightsOn; sound?.play('click'); } });
    fixedUses.push({ key: 'door', ...USES.door, level: 0, at: P(0, IN_Z - 0.4), reach: 0.85 * M, run: () => leave?.() });
    applyBuilt(); // a fresh home: nothing extra built yet
    if (view) setLayout(view);
    return built;
  }

  // ------------------------------------------------------------------ moving about: two floors and the stairs

  let leave = null;
  const entryAt = P(0, IN_Z - 1.35); // a step inside, past the doormat
  const toM = (wx, wz) => ({ x: (wx - HOME_AT.x) / M, z: (wz - HOME_AT.z) / M });
  const inStairs = (x, z, r = 0) => has.upstairs && x > STAIRS.x0 - 0.05 && x < STAIRS.x1 + 0.12 && z > STAIRS.z0 + r && z < STAIRS.z1 - r;
  const stairY = (x) => THREE.MathUtils.clamp((x - STAIRS.x0) / (STAIRS.x1 - STAIRS.x0), 0, 1) * UP;
  const inMain = (x, z, r = 0) => x - r >= -IN_X && x + r <= IN_X && z - r >= -IN_Z && z + r <= IN_Z;
  const inWing = (x, z, r = 0) => has.wing && x - r >= WING.x0 + OUTER / 2 && x + r <= WING.x1 && z - r >= WING.z0 + 0.08 && z + r <= WING.z1 - OUTER / 2;
  /** Which floor a height (world units) is on. */
  const floorOf = (wy) => (wy > (UP * M) / 2 ? 1 : 0);

  /** The height of the floor under you (world units): on the stairs it rises as you climb; upstairs stays upstairs. */
  function ground(wx, wz, wy = 0) {
    if (!active) return 0;
    const { x, z } = toM(wx, wz);
    if (inStairs(x, z)) return stairY(x) * M;
    return floorOf(wy) && has.upstairs && x > STAIRS.x1 - 0.05 ? UP * M : 0;
  }

  const hits = (b, x, z, r) => x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1;
  /** Whether a person (with a radius) can stand at a world point inside the house, coming from height wy. */
  function standable(wx, wz, r = 0.12, wy = 0) {
    const { x, z } = toM(wx, wz), rr = r / M;
    const to = ground(wx, wz, wy);
    // A step of more than 40 cm is the side of the stairs: a wall.
    if (Math.abs(to - wy) > 0.4 * M) return false;
    if (inStairs(x, z)) return z - rr * 0.8 > STAIRS.z0 && z + rr * 0.8 < STAIRS.z1 + 0.1;
    const level = floorOf(to);
    if (level ? !(inMain(x, z, rr) || (x > STAIRS.x1 - 0.05 && z > STAIRS.z0 && z < STAIRS.z1)) : !(inMain(x, z, rr) || inWing(x, z, rr))) return false;
    for (const w of walls) if (w.on && w.level === level) for (const b of w.boxes) if (hits(b, x, z, rr)) return false;
    if (!level) for (const b of fixedBoxes) if (b.solid && hits(b, x, z, rr * 0.92)) return false;
    // A piece put down where you already stand (from another window, say) doesn't trap you: you can walk out of it.
    const inside = (b) => standing && standing.x > b.x0 && standing.x < b.x1 && standing.z > b.z0 && standing.z < b.z1;
    for (const b of itemBoxes) if (b.level === level && hits(b, x, z, rr * 0.92 - 0.04) && !inside(b)) return false;
    return true;
  }

  /**
   * Indoors the camera stays inside (A15 step 5): whether a camera point is outside the rooms or too close to
   * a wall. A point above the ground floor's ceiling is upstairs; the wing with the stairs is open to the roof.
   */
  function cameraWall(wx, wz, wy) {
    if (!active || !built) return false;
    const { x, z } = toM(wx, wz), y = wy / M, r = 0.18;
    const level = y > CEIL + 0.05 ? 1 : 0;
    const inMainRoom = x >= -IN_X && x <= IN_X && z >= -IN_Z && z <= IN_Z;
    const inWingRoom = has.wing && (!level || has.upstairs) && x >= WING.x0 + OUTER / 2 && x <= WING.x1 && z >= WING.z0 && z <= WING.z1 - OUTER / 2;
    if (!inMainRoom && !inWingRoom) return true;
    for (const w of walls) if (w.on && w.level === level) for (const b of w.boxes) if (hits(b, x, z, r)) return true;
    return false;
  }
  /** The highest the camera may go over a point (world units): under the ceiling of the floor you are on. */
  function ceilingAt(wx, wz, wy) {
    if (!active || !built) return Infinity;
    const { x } = toM(wx, wz);
    const tall = has.upstairs && x < -W + 0.1; // the stairwell in the wing rises through both floors
    const level = wy / M > CEIL + 0.05 ? 1 : 0;
    return ((tall || level ? CEIL_UP : CEIL) - 0.22) * M;
  }


  /** What you can reach from a seat: the TV's remote on the sofa or in an armchair, the bedside lamp from bed. */
  const FROM_SEAT = { sofa: ['tv'], armchair: ['tv'], bed: ['tablelamp'] };
  /** The nearest thing you can use, within reach, on your floor. */
  function nearest(me) {
    let best = null, bestD = Infinity;
    const resting = act && (act.kind === 'sit' || act.kind === 'lie');
    const level = floorOf(me.position.y);
    for (const u of [...fixedUses, ...itemUses]) {
      if ((u.level ?? 0) !== level) continue;
      if (resting && !(FROM_SEAT[act.seat] ?? []).includes(u.key)) continue;
      const from = resting && u.holder ? u.holder.position : u.at;
      const d = Math.hypot(from.x - me.position.x, from.z - me.position.z);
      if (d < (resting ? 4 * M : u.reach ?? 0.95 * M) && d < bestD) { best = u; bestD = d; }
    }
    return best;
  }

  let standing = null; // where you are, in metres, so nothing is put down on top of you
  let shownUp = false;
  function update(dt, { camera, me, now = performance.now(), night = 0 }) {
    if (!active || !built) return;
    standing = toM(me.position.x, me.position.z);
    // Walking about, the whole house stands, roof and all (the camera stays in the room). Decorating, it opens
    // like a doll's house: the roof lifts off, the walls of the floor you're doing drop, and downstairs the top
    // floor comes off too.
    const level = editing ? editLevel : floorOf(me.position.y);
    const up = !!has.upstairs && (!editing || level === 1);
    if (up !== shownUp) { shownUp = up; upper.visible = up; }
    roofs.visible = !editing && !flat;
    // In a flat, decorating lifts the block off round it, as a house's roof lifts off.
    if (flatBlock) flatBlock.visible = !editing;
    if (ripples && flat) { ripples.offset.x += dt * 0.012; ripples.offset.y += dt * 0.007; }
    for (const w of walls) {
      if (!w.on) { w.full.visible = w.stub.visible = false; w.cut = null; continue; }
      const cut = editing && w.level === level;
      if (cut !== w.cut) { w.cut = cut; w.full.visible = !cut; w.stub.visible = cut; }
    }
    mats.streetLamp.emissiveIntensity = 0.05 + 1.8 * night;
    // Lights: the room lights when switched on (brighter after dark), and the lamps.
    const want = lightsOn ? 0.22 + 0.3 * night : 0; // a warm room light: about half as bright as daylight
    for (const l of lights) { const to = holds(l.when, has) ? want : 0; l.light.intensity += (to - l.light.intensity) * Math.min(1, dt * 6); }
    for (const o of lampMeshes) {
      const h = o.userData.holder?.userData;
      const on = o.userData.roomLamp ? lightsOn : h?.bulb ? h.on : lightsOn;
      o.material.emissiveIntensity = on ? 0.45 : 0;
      if (h?.bulb) h.bulb.intensity = h.on ? 0.18 : 0;
    }
    if (mats.gardenBulb) mats.gardenBulb.emissiveIntensity = 0.2 + 1.4 * night;
    // The TV changes item every few seconds; the washing machine shakes as it spins.
    for (const u of itemUses) {
      if (u.key === 'tv' && u.on && now - (u.drawnAt ?? 0) > 6000) { u.drawnAt = now; drawTv(u); }
      if (u.key === 'washer') u.holder.children[0].rotation.z = u.spinUntil > now ? Math.sin(now / 90) * 0.004 : 0;
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      if (now > f.until) { root.remove(f.mesh); f.mesh.geometry?.dispose?.(); f.mesh.material?.dispose?.(); fx.splice(i, 1); continue; }
      f.step(now);
    }
    // An act that ends by itself (cooking, washing): finish it.
    if (act?.until && now > act.until) { const then = act.then; act = null; then?.(); }
    if (carrying && now > carrying.until) carrying = null;
  }

  // ------------------------------------------------------------------ decorating: what fits where

  let editLevel = 0;
  const overlap = (a, b, gap = 0.02) => a.x0 + gap < b.x1 && a.x1 - gap > b.x0 && a.z0 + gap < b.z1 && a.z1 - gap > b.z0;

  /**
   * Whether a piece fits at (x, z) turned r, on a floor: inside the house (or the wing), clear of walls,
   * fittings, doorways, the stairs and other furniture. Small things go on the table, shelf or counter under
   * them (or the floor); rugs go anywhere. Returns { ok, y, why }.
   */
  function fits(m, x, z, r, ignore, level = editLevel) {
    if (!built || !kitOf(m)) return { ok: false, y: 0, why: 'Unknown piece' };
    if (kitOf(m).wall) return hangAt(m, x, z, level, ignore);
    const fp = footprint(m, x, z, r);
    const inside = (b) => b.x0 >= -IN_X && b.x1 <= IN_X && b.z0 >= -IN_Z && b.z1 <= IN_Z;
    const inWingBox = (b) => has.wing && !level && b.x0 >= WING.x0 + OUTER / 2 && b.x1 <= WING.x1 && b.z0 >= WING.z0 + 0.08 && b.z1 <= WING.z1 - OUTER / 2;
    // Across the doorway into the wing is fine as long as each part is in a room.
    const straddles = has.wing && !level && fp.x0 < -IN_X && fp.x1 > -IN_X;
    if (!inside(fp) && !inWingBox(fp) && !straddles) return { ok: false, y: 0, why: 'Too close to the outside wall' };
    for (const w of walls) if (w.on && w.level === level) for (const b of w.boxes) if (overlap(fp, b)) return { ok: false, y: 0, why: 'In the way of a wall' };
    const k = kitOf(m);
    if (k.flat) return { ok: true, y: 0 };
    if (k.on) {
      // On top of whatever table, shelf or counter is under its middle.
      const under = (view?.items ?? []).filter((i) => !i.stored && i.id !== ignore && kitOf(i.m)?.surface && (i.l ? 1 : 0) === level)
        .map((i) => footprint(i.m, i.x, i.z, i.r)).filter((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1).sort((a, b) => b.h - a.h)[0];
      return { ok: true, y: under ? Math.round(under.h * 100) / 100 : 0 };
    }
    if (!level) for (const b of fixedBoxes) if (overlap(fp, b)) return { ok: false, y: 0, why: 'In the way of a fitting' };
    for (const b of DOOR_ZONES) if (b.level === level && holds(b.when, has) && overlap(fp, b)) return { ok: false, y: 0, why: 'Blocking a doorway or the stairs' };
    for (const b of itemBoxes) if (b.level === level && b.item !== ignore && overlap(fp, b)) return { ok: false, y: 0, why: 'Bumping into something' };
    if (standing && level === standingLevel && fp.x0 < standing.x + 0.3 && fp.x1 > standing.x - 0.3 && fp.z0 < standing.z + 0.3 && fp.z1 > standing.z - 0.3) return { ok: false, y: 0, why: 'That is where you are standing' };
    return { ok: true, y: 0 };
  }
  let standingLevel = 0;

  /**
   * Where a painting would hang near (x, z): on the nearest wall face within reach (inside faces only for the
   * outside walls; never glass), clear of windows, doorways and other pictures, its middle 1.55 m up. Returns
   * { ok, y, at: { x, z, r }, why }: `at` is the spot on the wall, turned to face into the room.
   */
  function hangAt(m, x, z, level, ignore) {
    const [pw, ph, pd] = madeInfo.get(m)?.size ?? thingInfo.get(m)?.size ?? [0.6, 0.6, 0.04];
    // A picture's middle at eye height; a thing for the wall (a smoke alarm, a heater) at its own height.
    const y = Math.round(((kitOf(m)?.wallY ?? HANG) - ph / 2) * 100) / 100;
    let best = null;
    for (const w of hangWalls) {
      if (w.level !== level || !holds(w.when, has) || w.hi - w.lo < pw + 0.1) continue;
      const across = w.alongX ? z : x, along = w.alongX ? x : z;
      const side = across >= w.c ? 1 : -1;
      if (w.inside && side !== w.inside) continue;
      const face = w.c + side * w.t / 2;
      const d = Math.abs(across - face);
      if (d > 0.9 || (best && d >= best.d)) continue;
      const u = Math.round(THREE.MathUtils.clamp(along, w.lo + pw / 2 + 0.05, w.hi - pw / 2 - 0.05) / 0.05) * 0.05;
      best = { w, side, face, u, d };
    }
    if (!best) return { ok: false, y, why: 'Hang it on a wall: bring it close to one' };
    const { w, side, face, u } = best;
    const r = w.alongX ? (side > 0 ? 0 : 180) : (side > 0 ? 90 : 270);
    const off = Math.round((face + side * (pd / 2 + 0.005)) * 1000) / 1000;
    const at = w.alongX ? { x: u, z: off, r } : { x: off, z: u, r };
    // In a room that is there (a wall of the wing only once the wing is built).
    if (!roomAt(at.x + (w.alongX ? 0 : side * 0.1), at.z + (w.alongX ? side * 0.1 : 0), level, has)) return { ok: false, y, at, why: 'Not inside a room' };
    if (w.opens.some((o) => u + pw / 2 > o.a - 0.05 && u - pw / 2 < o.b + 0.05)) return { ok: false, y, at, why: 'Over a window or a doorway' };
    for (const it of view?.items ?? []) {
      if (it.stored || it.id === ignore || (it.l ? 1 : 0) !== level || !kitOf(it.m)?.wall || it.r !== r) continue;
      const s = madeInfo.get(it.m)?.size ?? thingInfo.get(it.m)?.size;
      if (!s || Math.abs((w.alongX ? it.z : it.x) - (w.alongX ? at.z : at.x)) > 0.1) continue;
      if (Math.abs((w.alongX ? it.x : it.z) - u) < (s[0] + pw) / 2 + 0.04) return { ok: false, y, at, why: 'Overlapping another picture' };
    }
    return { ok: true, y, at };
  }

  // A footprint under the piece being moved or bought, and under the chosen one.
  let marker = null;
  function showMarker(m, x, z, r, kind) {
    if (!built) return;
    if (!marker) {
      marker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.fits);
      marker.rotation.x = -Math.PI / 2;
      marker.renderOrder = 2;
      root.add(marker);
    }
    if (!m) { marker.visible = false; return; }
    const fp = footprint(m, x, z, r);
    marker.visible = true;
    marker.material = kind === 'clash' ? mats.clash : kind === 'chosen' ? mats.chosen : mats.fits;
    marker.scale.set((fp.x1 - fp.x0) * M, (fp.z1 - fp.z0) * M, 1);
    marker.position.copy(P(x, z, (editLevel ? UP : 0) + 0.03));
  }

  // The piece being bought: drawn where it would go, until it is placed or let go.
  let ghost = null;
  function setGhost(m, r = 0) {
    if (ghost) {
      ghost.holder.parent?.remove(ghost.holder);
      if (ghost.holder.userData.made) { lampMeshes = lampMeshes.filter((o) => o.userData.holder !== ghost.holder); disposeMade(ghost.holder); }
      ghost = null;
    }
    if (!m || !built) { showMarker(null); return; }
    const holder = place(built.kit, m, 0, 0, r, 0, root);
    holder.visible = false;
    ghost = { m, r, holder, x: 0, z: 0, y: 0, ok: false };
  }
  function moveGhost(x, z) {
    if (!ghost) return null;
    const f = fits(ghost.m, x, z, ghost.r);
    if (f.at) { ({ x, z } = f.at); ghost.r = f.at.r; }
    Object.assign(ghost, { x, z, y: f.y, ok: f.ok, why: f.why });
    ghost.holder.visible = true;
    ghost.holder.rotation.y = rad(ghost.r);
    ghost.holder.position.copy(P(x, z, (editLevel ? UP : 0) + f.y));
    showMarker(ghost.m, x, z, ghost.r, f.ok ? 'fits' : 'clash');
    return { ...f };
  }

  // The edit camera: looking down on the whole house (and the wing), turned in quarter turns, zoomed with the wheel.
  const editCam = { yaw: 0, want: 0, dist: 7.2, pitch: 0.95 };
  const camAt = new THREE.Vector3();
  /** `side`: the panel's share of the screen on the right (the house moves left of it); `low`: a sheet at the bottom. */
  function editCamera(camera, dt, { side = 0, low = 0 } = {}) {
    editCam.yaw += (editCam.want - editCam.yaw) * Math.min(1, dt * 6);
    const d = editCam.dist * (has.wing ? 1.2 : 1);
    // A shift of the lens, not of the camera: the house stays square to the view, just moved off the panel.
    const film = side * camera.filmGauge * 0.5;
    if (Math.abs(camera.filmOffset - film) > 0.01) { camera.filmOffset = film; camera.updateProjectionMatrix(); }
    const target = P(has.wing ? -2.3 : 0, 0.3 + low * 6, editLevel ? UP : 0);
    camAt.set(target.x + Math.sin(editCam.yaw) * Math.cos(editCam.pitch) * d, target.y + Math.sin(editCam.pitch) * d, target.z + Math.cos(editCam.yaw) * Math.cos(editCam.pitch) * d);
    camera.position.lerp(camAt, Math.min(1, dt * 6));
    camera.lookAt(target);
  }

  const ray = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  /** The floor under a point on screen (on the floor being decorated), in metres. */
  function floorAt(ndc, camera) {
    floorPlane.constant = -(editLevel ? UP : 0) * M;
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(floorPlane, hitPoint)) return null;
    return toM(hitPoint.x, hitPoint.z);
  }
  /** The piece of furniture under a point on screen (its id), if any, on the floor being decorated. */
  function pick(ndc, camera) {
    ray.setFromCamera(ndc, camera);
    for (const hit of ray.intersectObjects(furniture[editLevel].children, true)) {
      let o = hit.object;
      while (o && !o.userData.item) o = o.parent;
      if (o) return o.userData.item;
    }
    return null;
  }

  return {
    HOME_AT,
    get active() { return active; },
    get act() { return act; },
    get carrying() { return carrying; },
    get view() { return view; },
    get lightsOn() { return lightsOn; },
    load,
    /** Builds the house (once) with the layout the city keeps (yours, or `host`'s on a visit), then puts you just inside the front door. */
    async enter(me, { onLeave, night = 0, host = null }) {
      const [, next] = await Promise.all([build(), layout(host).catch(() => null)]);
      // Without this home's layout, don't show the last one drawn (it may be someone else's).
      if (!next) throw new Error('That home could not be opened just now. Try again in a moment.');
      setLayout(next);
      lightsOn = night > 0.3; // by day the windows light the rooms
      leave = onLeave;
      root.visible = true;
      active = true;
      act = null;
      me.position.copy(entryAt);
      return { yaw: Math.PI }; // facing in, away from the door
    },
    exit() {
      active = false;
      editing = false;
      root.visible = false;
      act = null;
      carrying = null;
      setGhost(null);
      for (const u of itemUses) if (u.key === 'radio') u.on = false;
    },
    standable,
    ground,
    cameraWall,
    ceilingAt,
    update,
    setLayout,
    /** The nearest thing you can use and what using it would do, for the prompt. */
    prompt(me) {
      if (!active || !built || editing) return null;
      const resting = act && (act.kind === 'sit' || act.kind === 'lie');
      if (act && !resting) return null;
      const u = nearest(me);
      if (!u) return resting ? { label: act.kind === 'lie' ? 'Get up (or walk)' : 'Stand up (or walk)', icon: '⬆️' } : null;
      const lampOn = (u.key === 'lamp' || u.key === 'tablelamp') && u.holder?.userData.on;
      return { label: u.on && u.off ? u.off : u.key === 'lights' && !lightsOn ? u.off : lampOn ? 'Switch the lamp off' : u.label, icon: u.icon };
    },
    /** Uses the nearest thing (or, resting with nothing to switch, stands you up). */
    use(me) {
      if (!active || !built || editing) return false;
      const u = nearest(me);
      if (!u) {
        if (act && (act.kind === 'sit' || act.kind === 'lie')) { act = null; return true; }
        return false;
      }
      u.run(me);
      return true;
    },
    /** Walking stands you up, and stops what you were doing. */
    standUp() { act = null; },

    // Decorating (decorate.js drives these).
    get editing() { return editing; },
    get editLevel() { return editLevel; },
    /** Decorate downstairs (0) or upstairs (1). */
    setEditLevel(l) { editLevel = l && has.upstairs ? 1 : 0; setGhost(ghost?.m ?? null, ghost?.r ?? 0); },
    edit(on, camera, me) {
      editing = on;
      act = null;
      if (me) standingLevel = floorOf(me.position.y);
      if (!on) { setGhost(null); showMarker(null); if (camera?.filmOffset) { camera.filmOffset = 0; camera.updateProjectionMatrix(); } }
      else { editLevel = standingLevel && has.upstairs ? 1 : 0; editCam.want = editCam.yaw = Math.round(editCam.yaw / (Math.PI / 2)) * (Math.PI / 2); }
    },
    editCamera,
    turnView(dir) { editCam.want += dir * Math.PI / 2; },
    zoom(k) { editCam.dist = THREE.MathUtils.clamp(editCam.dist * k, 3.2, 12); },
    /** Which way the view looks, in quarter turns, so arrow keys move pieces the way you see them. */
    get viewTurn() { return Math.round(editCam.want / (Math.PI / 2)); },
    floorAt, pick, fits, setGhost, moveGhost,
    get ghost() { return ghost; },
    showMarker,
    /** Shows a piece being dragged somewhere (before the city agrees): where it would stand. */
    preview(id, x, z, r) {
      const h = holders.get(id);
      const it = view?.items.find((i) => i.id === id);
      if (!h || !it) return null;
      const f = fits(it.m, x, z, r, id, it.l ? 1 : 0);
      if (f.at) ({ x, z, r } = f.at);
      h.position.copy(P(x, z, (it.l ? UP : 0) + f.y));
      h.rotation.y = rad(r);
      showMarker(it.m, x, z, r, f.ok ? 'fits' : 'clash');
      return f;
    },
    /** Puts a dragged piece back where the city has it. */
    revert(id) {
      const h = holders.get(id);
      const it = view?.items.find((i) => i.id === id);
      if (h && it) { h.position.copy(P(it.x, it.z, (it.l ? UP : 0) + (it.y ?? 0))); h.rotation.y = rad(it.r); }
    },
    item(id) { return view?.items.find((i) => i.id === id) ?? null; },
    /** Tells the house how to draw a piece an agent made before it is in the layout (one being bought). */
    knowMade(m, made) { if (made) madeInfo.set(m, made); },
    /** Whether a piece hangs on a wall (a painting). */
    hangs(m) { return !!kitOf(m)?.wall; },
    /** Where a world point is in the house: metres, and the floor (for telling the city where you stand). */
    local(pos) { const { x, z } = toM(pos.x, pos.z); return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, l: floorOf(pos.y) }; },
    /** A spot in the house (metres, floor) as a world point, on the floor there (the stairs rise). */
    world(x, z, l = 0) { const p = P(x, z); p.y = ground(p.x, p.z, l ? UP * M : 0); return p; },
    /** The room a world point is in (for the paint tab). */
    roomOf(pos) { const { x, z } = toM(pos.x, pos.z); return roomAt(x, z, floorOf(pos.y), has); },
  };
}
