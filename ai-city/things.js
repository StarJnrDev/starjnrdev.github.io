// The things of daily life in 3D (O1): every appliance, gadget and treasure a home can have, and the city's street
// tech, each built here from simple parts at its real size in metres (its middle on its spot, its lowest point on
// the floor, its front facing +z, like the kit's furniture). Screens and lights glow; fans turn, the clock's
// pendulum swings, fish swim, lava rises. animateThings(t) moves whatever is moving.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------------------------------------------------------------- materials and shapes
const FINISH = {
  m: { roughness: 0.8, metalness: 0 },            // matte
  p: { roughness: 0.35, metalness: 0 },           // plastic, a little gloss
  w: { roughness: 0.7, metalness: 0 },            // wood
  f: { roughness: 0.97, metalness: 0 },           // fabric
  s: { roughness: 0.28, metalness: 0.8 },         // steel
  c: { roughness: 0.12, metalness: 1 },           // chrome
  g: { roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32 }, // glass
  gl: { roughness: 0.4, metalness: 0, glow: 1.2 }, // glowing: screens, lights
  dim: { roughness: 0.4, metalness: 0, glow: 0.35 }, // a softer glow
};
const mats = new Map();
const textures = {};
function mat(color, finish = 'm', map = null) {
  const key = `${color}|${finish}|${map ?? ''}`;
  if (mats.has(key)) return mats.get(key);
  const f = FINISH[finish] ?? FINISH.m;
  const m = new THREE.MeshStandardMaterial({ color, roughness: f.roughness, metalness: f.metalness, transparent: !!f.transparent, opacity: f.opacity ?? 1 });
  if (f.transparent) m.depthWrite = false;
  if (f.glow) { m.emissive = new THREE.Color(color); m.emissiveIntensity = f.glow; }
  if (map) { m.map = texture(map); if (f.glow) m.emissiveMap = m.map; m.color.set(0xffffff); if (f.glow) m.emissive.set(0xffffff); }
  mats.set(key, m);
  return m;
}
const geos = new Map();
const geo = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
const SHAPES = {
  b: () => geo('b', () => new THREE.BoxGeometry(1, 1, 1)),
  r: () => geo('r', () => new RoundedBoxGeometry(1, 1, 1, 3, 0.12)),
  c: () => geo('c', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 28)),
  ct: () => geo('ct', () => new THREE.CylinderGeometry(0.38, 0.5, 1, 28)),   // tapering in to the top
  cw: () => geo('cw', () => new THREE.CylinderGeometry(0.5, 0.34, 1, 28)),   // wider at the top (a bowl, a bucket)
  s: () => geo('s', () => new THREE.SphereGeometry(0.5, 24, 16)),
  h: () => geo('h', () => new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), // a dome
  n: () => geo('n', () => new THREE.ConeGeometry(0.5, 1, 24)),
  t: () => geo('t', () => new THREE.TorusGeometry(0.5, 0.06, 10, 36)),     // a ring (scale x,y for size; its tube scales too)
  k: () => geo('k', () => new THREE.TorusKnotGeometry(0.3, 0.09, 96, 12, 2, 3)),
  p: () => geo('p', () => new THREE.PlaneGeometry(1, 1)),                  // a flat face, toward +z
};

/** Canvas pictures for screens and surfaces, drawn once. */
function texture(name) {
  if (textures[name]) return textures[name];
  const c = document.createElement('canvas');
  const draw = PICTURES[name];
  const [w, h] = draw.size ?? [128, 128];
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  textures[name] = tx;
  return tx;
}
const PICTURES = {
  solar: Object.assign((g, w, h) => { g.fillStyle = '#16264a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9fb4d6'; g.lineWidth = 2; for (let x = 0; x <= w; x += w / 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += h / 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } g.fillStyle = 'rgba(160,200,255,0.12)'; g.fillRect(0, 0, w, h * 0.3); }, { size: [192, 256] }),
  keys: Object.assign((g, w, h) => { g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a8a8a'; for (let i = 0; i <= 52; i++) { const x = (i / 52) * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.fillStyle = '#111'; for (let i = 0; i < 52; i++) { const n = i % 7; if (n === 2 || n === 6) continue; g.fillRect(((i + 0.7) / 52) * w, 0, (0.6 / 52) * w, h * 0.62); } }, { size: [1024, 64] }),
  canvasArt: Object.assign((g, w, h) => { g.fillStyle = '#f3ead8'; g.fillRect(0, 0, w, h); const sky = g.createLinearGradient(0, 0, 0, h * 0.6); sky.addColorStop(0, '#f6b38a'); sky.addColorStop(1, '#f7d9a8'); g.fillStyle = sky; g.fillRect(8, 8, w - 16, h * 0.6); g.fillStyle = '#e8743b'; g.beginPath(); g.arc(w * 0.68, h * 0.42, 18, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2f6f62'; g.beginPath(); g.moveTo(8, h * 0.68); g.quadraticCurveTo(w * 0.3, h * 0.38, w * 0.55, h * 0.62); g.quadraticCurveTo(w * 0.8, h * 0.45, w - 8, h * 0.6); g.lineTo(w - 8, h - 8); g.lineTo(8, h - 8); g.fill(); g.fillStyle = '#1f4e79'; g.fillRect(8, h * 0.8, w - 16, h * 0.2 - 8); }, { size: [128, 112] }),
  board: Object.assign((g, w, h) => { g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h); g.lineWidth = 3; g.strokeStyle = '#1f4e79'; g.beginPath(); g.moveTo(20, 30); g.lineTo(110, 30); g.stroke(); g.strokeStyle = '#c43b3b'; g.strokeRect(24, 50, 60, 36); g.beginPath(); g.moveTo(84, 68); g.lineTo(140, 68); g.lineTo(130, 60); g.stroke(); g.strokeStyle = '#2f9c95'; g.beginPath(); g.arc(170, 70, 22, 0, Math.PI * 2); g.stroke(); g.strokeStyle = '#333'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(20, 104 + i * 14); g.lineTo(150 - i * 30, 104 + i * 14); g.stroke(); } }, { size: [224, 160] }),
  globe: Object.assign((g, w, h) => { g.fillStyle = '#2d6fa3'; g.fillRect(0, 0, w, h); g.fillStyle = '#6aa457'; for (const [x, y, rx, ry] of [[40, 40, 26, 18], [52, 72, 14, 22], [120, 38, 34, 16], [128, 70, 14, 20], [180, 46, 30, 20], [205, 82, 14, 10], [100, 104, 40, 8]]) { g.beginPath(); g.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2); g.fill(); } g.fillStyle = '#eef4f6'; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7); }, { size: [256, 128] }),
  screen: Object.assign((g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1d6fa5'); gr.addColorStop(1, '#5b2a86'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(w * 0.1, h * 0.14, w * 0.5, h * 0.08); g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 3; i++) g.fillRect(w * 0.1 + i * w * 0.28, h * 0.4, w * 0.24, h * 0.36); }, { size: [128, 80] }),
  game: Object.assign((g, w, h) => { g.fillStyle = '#0b0b22'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd166'; g.font = 'bold 14px monospace'; g.fillText('HI 98450', 8, 16); g.fillStyle = '#00ff9d'; for (let x = 10; x < w - 10; x += 14) for (let y = 30; y < 62; y += 12) g.fillRect(x, y, 9, 6); g.fillStyle = '#ff5d8f'; g.fillRect(w / 2 - 8, h - 18, 16, 8); }, { size: [128, 96] }),
  graph: Object.assign((g, w, h) => { g.fillStyle = '#071a12'; g.fillRect(0, 0, w, h); g.strokeStyle = '#00ff9d'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x < w; x += 8) g.lineTo(x, h * 0.65 - Math.sin(x * 0.08) * h * 0.2 - x * 0.1); g.stroke(); g.fillStyle = '#c9ffe9'; g.font = 'bold 16px sans-serif'; g.fillText('1.4 kW', 8, 20); }, { size: [128, 96] }),
  drinks: Object.assign((g, w, h) => { g.fillStyle = '#10161c'; g.fillRect(0, 0, w, h); const cols = ['#d7263d', '#ffc857', '#2f9c95', '#5fa8d3', '#ff8a3d', '#f1ede4']; for (let r = 0; r < 6; r++) for (let i = 0; i < 6; i++) { g.fillStyle = cols[(r + i) % cols.length]; g.fillRect(10 + i * 19, 10 + r * 38, 12, 28); } }, { size: [128, 240] }),
  lockers: Object.assign((g, w, h) => { g.fillStyle = '#dfe3e6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a949c'; g.lineWidth = 2; for (let x = 0; x <= w; x += w / 5) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += h / 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } g.fillStyle = '#5f6b73'; for (let x = 0; x < 5; x++) for (let y = 0; y < 6; y++) g.fillRect(x * w / 5 + w / 5 - 10, y * h / 6 + h / 12 - 2, 5, 4); }, { size: [200, 240] }),
  cityMap: Object.assign((g, w, h) => { g.fillStyle = '#0a1820'; g.fillRect(0, 0, w, h); g.fillStyle = '#3b4248'; g.fillRect(0, h * 0.35, w, 10); g.fillRect(0, h * 0.62, w, 10); g.fillRect(w * 0.3, 0, 10, h); g.fillRect(w * 0.7, 0, 10, h); g.fillStyle = '#2f6f62'; g.fillRect(w * 0.4, h * 0.42, w * 0.24, h * 0.16); g.fillStyle = '#1d6fa5'; g.fillRect(w * 0.82, 0, 8, h); g.fillStyle = '#ffd166'; g.beginPath(); g.arc(w * 0.52, h * 0.5, 6, 0, Math.PI * 2); g.fill(); g.fillStyle = '#e6eef3'; g.font = 'bold 14px sans-serif'; g.fillText('YOU ARE HERE', 8, 18); }, { size: [128, 200] }),
  air: Object.assign((g, w, h) => { g.fillStyle = '#081420'; g.fillRect(0, 0, w, h); g.fillStyle = '#7fd8ef'; g.font = 'bold 15px sans-serif'; g.fillText('AIR', 10, 22); g.fillStyle = '#00ff9d'; g.font = 'bold 30px sans-serif'; g.fillText('Good', 10, 58); g.fillStyle = '#e6eef3'; g.font = '13px sans-serif'; g.fillText('Wi-Fi free', 10, 84); }, { size: [128, 96] }),
  heart: Object.assign((g, w, h) => { g.fillStyle = '#0b7a3e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w / 2, h * 0.78); g.bezierCurveTo(w * 0.1, h * 0.5, w * 0.2, h * 0.15, w / 2, h * 0.35); g.bezierCurveTo(w * 0.8, h * 0.15, w * 0.9, h * 0.5, w / 2, h * 0.78); g.fill(); g.strokeStyle = '#0b7a3e'; g.lineWidth = 5; g.beginPath(); g.moveTo(w * 0.3, h * 0.5); g.lineTo(w * 0.42, h * 0.5); g.lineTo(w * 0.48, h * 0.38); g.lineTo(w * 0.55, h * 0.62); g.lineTo(w * 0.6, h * 0.5); g.lineTo(w * 0.72, h * 0.5); g.stroke(); }, { size: [96, 96] }),
  cross: Object.assign((g, w, h) => { g.fillStyle = '#1f8a4c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w * 0.4, h * 0.2, w * 0.2, h * 0.6); g.fillRect(w * 0.2, h * 0.4, w * 0.6, h * 0.2); }, { size: [64, 64] }),
  clockFace: Object.assign((g, w, h) => { g.fillStyle = '#f6efdc'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2b2620'; g.font = 'bold 14px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][i - 1], w / 2 + Math.sin(a) * w * 0.36, h / 2 - Math.cos(a) * h * 0.36); } g.strokeStyle = '#2b2620'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + 18, h / 2 - 22); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 - 6, h / 2 + 34); g.stroke(); }, { size: [128, 128] }),
  dart: Object.assign((g, w, h) => { const cx = w / 2, cy = h / 2; for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#111' : '#f1e5c4'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, w / 2 - 6, (i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2); g.fill(); } for (const [r, a, b] of [[0.47, '#c43b3b', '#1f8a4c'], [0.3, '#c43b3b', '#1f8a4c']]) for (let i = 0; i < 20; i++) { g.strokeStyle = i % 2 ? a : b; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, w * r - 3, (i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2); g.stroke(); } g.fillStyle = '#1f8a4c'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#c43b3b'; g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fill(); }, { size: [128, 128] }),
};

/**
 * One part: [shape, width, height, depth, x, y, z, colour, finish, turnX, turnY, turnZ, extra]. Sizes and places in
 * metres (y is the part's middle above the floor), turns in degrees. `extra` may name a picture ({ map }) or a
 * movement ({ spin: 'y' | 'z', speed }, { swing }, { swim }, { float }).
 */
function build(parts) {
  const group = new THREE.Group();
  const moving = [];
  for (const [shape, w, h, d, x, y, z, color, finish = 'm', rx = 0, ry = 0, rz = 0, extra = {}] of parts) {
    const mesh = new THREE.Mesh(SHAPES[shape](), mat(color, finish, extra.map));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx * Math.PI / 180, ry * Math.PI / 180, rz * Math.PI / 180);
    mesh.castShadow = finish !== 'g' && finish !== 'gl' && w * h * d > 0.0004;
    mesh.receiveShadow = true;
    if (extra.spin || extra.swing || extra.swim || extra.float) { mesh.userData.move = { ...extra, base: mesh.position.clone(), rot: mesh.rotation.clone(), phase: Math.random() * 6 }; moving.push(mesh); }
    group.add(mesh);
  }
  group.userData.moving = moving;
  return group;
}

// ---------------------------------------------------------------- a few shared pieces
const WHITE = '#eef0f0', STEEL = '#c9ced2', BLACK = '#1e2124', DARK = '#33383d', GREY = '#8d959b', WOOD = '#8a5a35', LIGHT_WOOD = '#c49a6c';
const screen = (w, h, x, y, z, map = 'screen', rx = 0) => ['p', w, h, 1, x, y, z, '#ffffff', 'gl', rx, 0, 0, { map }];
const led = (x, y, z, color = '#00ff9d', s = 0.012) => ['s', s, s, s, x, y, z, color, 'gl'];
const knob = (x, y, z, d = 0.03) => ['c', d, 0.015, d, x, y, z, DARK, 'p', 90, 0, 0];
const legs = (w, d, h, t, color, finish = 'm', inset = 0.03) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ['b', t, h, t, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset), color, finish]);
const wheel = (d, x, y, z, color = BLACK) => [['t', d, d, d * 1.6, x, y, z, color, 'p'], ['c', d * 0.18, 0.04, d * 0.18, x, y, z, GREY, 's', 90, 0, 0]];
/** A bicycle along x: wheels, frame, saddle, bars. */
function bike(color, { battery = false } = {}) {
  const W = 0.68, y = W / 2, f = 0.62;
  return [
    ...wheel(W, -f, y, 0), ...wheel(W, f, y, 0),
    ['b', 0.62, 0.035, 0.035, -0.02, 0.62, 0, color, 'p', 0, 0, -8],        // top tube
    ['b', 0.7, 0.04, 0.04, -0.06, 0.48, 0, color, 'p', 0, 0, 38],           // down tube
    ['b', 0.04, 0.5, 0.04, -0.3, 0.55, 0, color, 'p', 0, 0, -14],           // seat tube
    ['b', 0.36, 0.03, 0.03, -0.46, 0.36, 0, color, 'p', 0, 0, -6],          // chain stay
    ['b', 0.42, 0.03, 0.03, -0.46, 0.5, 0, color, 'p', 0, 0, 40],           // seat stay
    ['b', 0.04, 0.42, 0.04, 0.5, 0.62, 0, color, 'p', 0, 0, -18],           // fork
    ['b', 0.04, 0.2, 0.04, 0.46, 0.86, 0, DARK, 'p'],                       // stem
    ['c', 0.03, 0.5, 0.03, 0.46, 0.96, 0, DARK, 'p', 90, 0, 0],             // bars
    ['r', 0.24, 0.05, 0.12, -0.36, 0.83, 0, BLACK, 'p'],                    // saddle
    ['c', 0.16, 0.03, 0.16, -0.12, 0.32, 0, GREY, 's', 90, 0, 0],           // chainring
    ...(battery ? [['r', 0.32, 0.1, 0.09, 0.02, 0.5, 0, BLACK, 'p', 0, 0, 38], led(0.16, 0.6, 0.05, '#00e1ff')] : []),
  ];
}

// ---------------------------------------------------------------- every thing a home can have
const MODELS = {
  cookerRange: () => [['b', 0.6, 0.86, 0.58, 0, 0.43, 0, WHITE, 'p'], ['b', 0.6, 0.02, 0.58, 0, 0.87, 0, BLACK, 'p'], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ['c', 0.14, 0.012, 0.14, a * 0.14, 0.885, b * 0.13, DARK, 's']), ['b', 0.5, 0.36, 0.012, 0, 0.42, 0.293, '#151a1f', 'g'], ['b', 0.5, 0.36, 0.01, 0, 0.42, 0.287, '#2a2f33', 'p'], ['c', 0.02, 0.44, 0.02, 0, 0.66, 0.32, STEEL, 'c', 0, 0, 90], ...[-0.2, -0.07, 0.07, 0.2].map((x) => knob(x, 0.79, 0.3)), led(0.24, 0.66, 0.3, '#ff8a3d')],
  hobInduction: () => [['b', 0.6, 0.012, 0.52, 0, 0.006, 0, '#0e1013', 'p'], ...[[-1, -1, 0.18], [1, -1, 0.14], [-1, 1, 0.14], [1, 1, 0.2]].map(([a, b, s]) => ['t', s, s, 0.02, a * 0.14, 0.014, b * 0.12, '#5a6168', 'dim', 90, 0, 0]), ['b', 0.3, 0.004, 0.04, 0, 0.014, 0.22, '#ff8a3d', 'dim']],
  airFryer: () => [['r', 0.28, 0.3, 0.3, 0, 0.15, 0, BLACK, 'p'], ['r', 0.24, 0.13, 0.04, 0, 0.1, 0.16, DARK, 'p'], ['b', 0.09, 0.03, 0.05, 0, 0.11, 0.2, '#555b60', 'p'], ['b', 0.1, 0.006, 0.05, 0, 0.302, 0.07, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }]],
  riceCooker: () => [['c', 0.28, 0.18, 0.28, 0, 0.09, 0, WHITE, 'p'], ['h', 0.27, 0.12, 0.27, 0, 0.18, 0, '#e3e6e6', 'p'], ['b', 0.12, 0.02, 0.03, 0, 0.255, 0, GREY, 'p'], ['b', 0.06, 0.025, 0.01, 0, 0.11, 0.14, '#ff8a3d', 'dim']],
  pressureCooker: () => [['c', 0.26, 0.19, 0.26, 0, 0.095, 0, STEEL, 's'], ['c', 0.27, 0.03, 0.27, 0, 0.205, 0, '#9ea5aa', 's'], ['b', 0.2, 0.03, 0.04, 0.2, 0.21, 0, BLACK, 'p'], ['c', 0.03, 0.05, 0.03, 0, 0.245, 0, BLACK, 'p'], ['b', 0.05, 0.03, 0.04, -0.15, 0.17, 0, BLACK, 'p']],
  standMixer: () => [['r', 0.2, 0.06, 0.32, 0, 0.03, 0, '#c43b3b', 'p'], ['r', 0.08, 0.24, 0.1, 0, 0.17, -0.11, '#c43b3b', 'p'], ['r', 0.13, 0.1, 0.28, 0, 0.3, -0.01, '#c43b3b', 'p'], ['cw', 0.2, 0.13, 0.2, 0, 0.13, 0.04, STEEL, 'c'], ['c', 0.012, 0.08, 0.012, 0, 0.22, 0.04, STEEL, 'c']],
  breadMaker: () => [['r', 0.28, 0.3, 0.36, 0, 0.15, 0, WHITE, 'p'], ['b', 0.13, 0.008, 0.12, 0, 0.302, -0.03, '#1a2026', 'g'], ['b', 0.07, 0.03, 0.006, 0, 0.24, 0.181, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], ...[-0.08, 0.08].map((x) => knob(x, 0.18, 0.18, 0.022))],
  chestFreezer: () => [['b', 1, 0.82, 0.6, 0, 0.41, 0, WHITE, 'p'], ['b', 1.01, 0.05, 0.61, 0, 0.83, 0, '#e2e5e5', 'p'], ['b', 0.3, 0.03, 0.03, 0, 0.78, 0.315, STEEL, 'c'], led(0.42, 0.74, 0.302), ['b', 1, 0.06, 0.6, 0, 0.03, 0, DARK, 'm']],
  dishwasher: () => [['b', 0.6, 0.85, 0.58, 0, 0.425, 0, STEEL, 's'], ['b', 0.6, 0.09, 0.01, 0, 0.8, 0.292, BLACK, 'p'], ['c', 0.02, 0.42, 0.02, 0, 0.7, 0.315, '#e9ecef', 'c', 0, 0, 90], ['b', 0.6, 0.07, 0.56, 0, 0.035, 0, DARK, 'm'], ['b', 0.12, 0.02, 0.003, 0.18, 0.8, 0.298, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }]],
  bbqGrill: () => [...legs(0.62, 0.42, 0.7, 0.04, BLACK, 's', 0.04), ['b', 0.66, 0.24, 0.44, 0, 0.8, 0, BLACK, 'p'], ['c', 0.44, 0.66, 0.44, 0, 0.92, 0, BLACK, 'p', 0, 0, 90], ['b', 0.66, 0.02, 0.44, 0, 0.93, 0, '#3b3b3b', 's'], ['c', 0.02, 0.3, 0.02, 0, 1.0, 0.25, STEEL, 'c', 0, 0, 90], ...[-1, 1].map((s) => ['b', 0.15, 0.02, 0.4, s * 0.41, 0.84, 0, WOOD, 'w']), ['b', 0.6, 0.02, 0.38, 0, 0.3, 0, BLACK, 's']],
  waterFilter: () => [['b', 0.11, 0.24, 0.16, 0, 0.12, 0, '#cfe8f5', 'g'], ['b', 0.095, 0.15, 0.14, 0, 0.08, 0, '#7fc4e8', 'g'], ['r', 0.11, 0.05, 0.16, 0, 0.245, 0, WHITE, 'p'], ['b', 0.02, 0.16, 0.035, 0, 0.13, -0.095, '#2a6fa3', 'p'], ['b', 0.04, 0.02, 0.04, 0, 0.21, 0.09, '#cfe8f5', 'g']],
  waterDispenser: () => [['r', 0.3, 0.76, 0.3, 0, 0.38, 0, WHITE, 'p'], ['c', 0.27, 0.34, 0.27, 0, 0.93, 0, '#7fc4e8', 'g'], ['c', 0.1, 0.04, 0.1, 0, 0.78, 0, '#7fc4e8', 'g'], ['b', 0.03, 0.04, 0.04, -0.05, 0.62, 0.16, '#2a6fa3', 'p'], ['b', 0.03, 0.04, 0.04, 0.05, 0.62, 0.16, '#c43b3b', 'p'], ['b', 0.2, 0.02, 0.08, 0, 0.5, 0.13, GREY, 'p'], ['b', 0.2, 0.18, 0.005, 0, 0.6, 0.152, '#3a4248', 'p']],
  kettle: () => [['c', 0.2, 0.02, 0.2, 0, 0.01, 0, BLACK, 'p'], ['ct', 0.17, 0.2, 0.17, 0, 0.12, 0, STEEL, 'c'], ['n', 0.04, 0.08, 0.04, 0.1, 0.17, 0, STEEL, 'c', 0, 0, -70], ['b', 0.03, 0.16, 0.05, -0.1, 0.13, 0, BLACK, 'p'], ['c', 0.07, 0.03, 0.07, 0, 0.235, 0, BLACK, 'p'], led(-0.085, 0.04, 0.05, '#5fa8d3', 0.01)],
  waterHeater: () => [['c', 0.44, 0.74, 0.44, 0, 0.4, 0, WHITE, 'p'], ['h', 0.44, 0.06, 0.44, 0, 0.77, 0, '#e3e6e6', 'p'], ...[-0.08, 0.08].map((x) => ['c', 0.03, 0.1, 0.03, x, 0.03, 0.05, x < 0 ? '#2a6fa3' : '#c43b3b', 'c']), ['c', 0.08, 0.02, 0.08, 0, 0.45, 0.222, '#ffffff', 'dim', 90, 0, 0], led(0.1, 0.55, 0.22, '#ff8a3d')],
  waterTank: () => [['c', 0.88, 1.24, 0.88, 0, 0.66, 0, '#1f3f5c', 'p'], ...[0.25, 0.55, 0.85, 1.12].map((y) => ['t', 0.9, 0.9, 0.3, 0, y, 0, '#1a3550', 'p', 90, 0, 0]), ['c', 0.3, 0.06, 0.3, 0, 1.3, 0, '#16324d', 'p'], ['c', 0.04, 0.08, 0.04, 0, 0.12, 0.47, STEEL, 'c', 90, 0, 0], ['b', 0.9, 0.04, 0.9, 0, 0.02, 0, '#777', 'm']],
  massageChair: () => [['r', 0.66, 0.28, 0.8, 0, 0.16, 0.05, '#2b2b2f', 'p'], ['r', 0.6, 0.14, 0.62, 0, 0.38, 0.05, '#a07a56', 'f'], ['r', 0.6, 0.86, 0.22, 0, 0.72, -0.4, '#a07a56', 'f', -18, 0, 0], ...[-1, 1].map((s) => ['r', 0.14, 0.34, 0.74, s * 0.33, 0.52, 0.02, '#2b2b2f', 'p']), ['r', 0.5, 0.12, 0.45, 0, 0.2, 0.55, '#a07a56', 'f', 55, 0, 0], ['b', 0.1, 0.04, 0.003, 0.33, 0.7, 0.4, '#ffffff', 'gl', -30, 0, 0, { map: 'screen' }]],
  beanBag: () => [['s', 0.85, 0.56, 0.85, 0, 0.27, 0, '#d36b2e', 'f'], ['s', 0.6, 0.32, 0.45, 0, 0.48, -0.18, '#c7612a', 'f']],
  hammock: () => [...[-1, 1].flatMap((s) => [['b', 0.05, 1.05, 0.05, s * 1.05, 0.52, 0.32, WOOD, 'w', 12 * 1, 0, s * 8], ['b', 0.05, 1.05, 0.05, s * 1.05, 0.52, -0.32, WOOD, 'w', -12, 0, s * 8]]), ['b', 2.2, 0.06, 0.06, 0, 0.03, 0.3, WOOD, 'w'], ['b', 2.2, 0.06, 0.06, 0, 0.03, -0.3, WOOD, 'w'], ['b', 0.75, 0.02, 0.7, -0.55, 0.62, 0, '#2f9c95', 'f', 0, 0, -14], ['b', 0.5, 0.02, 0.7, 0, 0.53, 0, '#2f9c95', 'f'], ['b', 0.75, 0.02, 0.7, 0.55, 0.62, 0, '#2f9c95', 'f', 0, 0, 14], ...[-1, 1].map((s) => ['b', 0.2, 0.01, 0.01, s * 0.97, 0.78, 0, '#ddd', 'm', 0, 0, s * -35])],
  sleepSounds: () => [['c', 0.14, 0.07, 0.14, 0, 0.035, 0, WHITE, 'p'], ['t', 0.11, 0.11, 0.08, 0, 0.072, 0, '#8fb4ff', 'gl', 90, 0, 0], ['c', 0.09, 0.004, 0.09, 0, 0.072, 0, '#d9dee0', 'f']],
  aromaDiffuser: () => [['ct', 0.15, 0.08, 0.15, 0, 0.04, 0, LIGHT_WOOD, 'w'], ['h', 0.14, 0.14, 0.14, 0, 0.08, 0, '#f2f2ef', 'p'], ['c', 0.02, 0.02, 0.02, 0, 0.155, 0, GREY, 'p'], ['t', 0.14, 0.14, 0.05, 0, 0.08, 0, '#ffb870', 'gl', 90, 0, 0]],
  vacuumUpright: () => [['r', 0.3, 0.07, 0.25, 0, 0.035, 0.02, DARK, 'p'], ['c', 0.15, 0.4, 0.15, 0, 0.32, -0.04, '#c43b3b', 'p', -6, 0, 0], ['c', 0.11, 0.3, 0.11, 0, 0.32, -0.04, '#d9c0c0', 'g', -6, 0, 0], ['c', 0.035, 0.5, 0.035, 0, 0.78, -0.08, GREY, 's', -6, 0, 0], ['t', 0.12, 0.08, 0.16, 0, 1.05, -0.1, BLACK, 'p']],
  robotVacuum: () => [['c', 0.34, 0.07, 0.34, 0, 0.04, 0, '#2a2e33', 'p'], ['c', 0.3, 0.012, 0.3, 0, 0.078, 0, '#3d434a', 'p'], ['c', 0.08, 0.03, 0.08, 0, 0.088, -0.06, GREY, 'p'], led(0, 0.086, 0.09, '#00e1ff', 0.015), ['b', 0.26, 0.04, 0.03, 0, 0.04, 0.16, '#555b60', 'p']],
  ironBoard: () => [['r', 1.2, 0.03, 0.34, 0, 0.88, 0, '#d7dfe6', 'f'], ['b', 0.04, 0.04, 0.38, -0.25, 0.43, 0, GREY, 's', 0, 0, 38], ['b', 0.04, 0.95, 0.04, -0.1, 0.43, 0.12, GREY, 's', 0, 0, 34], ['b', 0.04, 0.95, 0.04, -0.1, 0.43, -0.12, GREY, 's', 0, 0, -34], ['r', 0.24, 0.1, 0.12, 0.3, 0.95, 0, '#2f9c95', 'p'], ['b', 0.24, 0.02, 0.12, 0.3, 0.905, 0, STEEL, 'c'], ['b', 0.05, 0.05, 0.12, 0.48, 0.91, 0, '#2f9c95', 'p']],
  clothesAirer: () => [['b', 0.03, 1.05, 0.03, -0.48, 0.52, 0.2, GREY, 's', 10, 0, 0], ['b', 0.03, 1.05, 0.03, -0.48, 0.52, -0.2, GREY, 's', -10, 0, 0], ['b', 0.03, 1.05, 0.03, 0.48, 0.52, 0.2, GREY, 's', 10, 0, 0], ['b', 0.03, 1.05, 0.03, 0.48, 0.52, -0.2, GREY, 's', -10, 0, 0], ...[0.1, -0.1].flatMap((z) => [0.6, 0.85].map((y) => ['c', 0.012, 0.98, 0.012, 0, y + (z > 0 ? 0 : 0.02), z * (1 - (y - 0.5) * 0.4), GREY, 's', 0, 0, 90])), ['b', 0.35, 0.3, 0.005, -0.2, 0.72, 0.11, '#5fa8d3', 'f'], ['b', 0.28, 0.22, 0.005, 0.25, 0.75, 0.11, '#e9c46a', 'f'], ['b', 0.32, 0.26, 0.005, 0.05, 0.5, -0.09, '#e07a5f', 'f']],
  mopBucket: () => [['cw', 0.32, 0.28, 0.32, 0, 0.14, 0, '#ffc857', 'p'], ['c', 0.28, 0.01, 0.28, 0, 0.26, 0, '#7fc4e8', 'g'], ['c', 0.025, 1.15, 0.025, 0.03, 0.75, -0.02, '#2a6fa3', 'p', 0, 0, -6], ['s', 0.16, 0.12, 0.16, -0.02, 0.2, 0, '#e8e2d3', 'f'], ['t', 0.3, 0.3, 0.1, 0, 0.27, 0, GREY, 's', 90, 0, 0]],
  hairDryer: () => [['c', 0.08, 0.17, 0.08, 0, 0.17, 0, '#5b2a86', 'p', 0, 0, 90], ['ct', 0.06, 0.05, 0.06, 0.11, 0.17, 0, BLACK, 'p', 0, 0, -90], ['r', 0.04, 0.13, 0.045, -0.03, 0.07, 0, '#5b2a86', 'p', 0, 0, -10]],
  toothbrush: () => [['c', 0.07, 0.04, 0.07, 0, 0.02, 0, WHITE, 'p'], ['c', 0.028, 0.17, 0.028, 0, 0.125, 0, WHITE, 'p'], ['b', 0.014, 0.04, 0.014, 0, 0.225, 0, '#5fa8d3', 'p'], ['b', 0.012, 0.02, 0.016, 0, 0.23, 0.012, '#e6eef3', 'f'], led(0, 0.08, 0.015, '#00e1ff', 0.008)],
  deskFan: () => [['c', 0.18, 0.03, 0.14, 0, 0.015, 0, WHITE, 'p'], ['c', 0.03, 0.2, 0.03, 0, 0.13, 0, WHITE, 'p'], ['c', 0.08, 0.08, 0.08, 0, 0.27, -0.06, WHITE, 'p', 90, 0, 0], ['t', 0.3, 0.3, 0.12, 0, 0.27, 0.01, '#d9dee0', 'p'], ['c', 0.27, 0.004, 0.27, 0, 0.27, 0.025, '#d9dee0', 'g', 90, 0, 0], ...[0, 120, 240].map((a) => ['b', 0.12, 0.05, 0.004, Math.cos(a * Math.PI / 180) * 0.06, 0.27 + Math.sin(a * Math.PI / 180) * 0.06, 0.01, '#5fa8d3', 'p', 0, 0, a, { spin: 'z', speed: 14, pivot: [0, 0.27, 0.01] }])],
  standFan: () => [['c', 0.4, 0.04, 0.4, 0, 0.02, 0, BLACK, 'p'], ['c', 0.035, 1.0, 0.035, 0, 0.52, 0, BLACK, 's'], ['c', 0.12, 0.12, 0.12, 0, 1.12, -0.08, BLACK, 'p', 90, 0, 0], ['t', 0.42, 0.42, 0.1, 0, 1.12, 0.02, '#2b2f33', 's'], ['c', 0.39, 0.004, 0.39, 0, 1.12, 0.04, '#999', 'g', 90, 0, 0], ...[0, 120, 240].map((a) => ['b', 0.17, 0.07, 0.004, Math.cos(a * Math.PI / 180) * 0.085, 1.12 + Math.sin(a * Math.PI / 180) * 0.085, 0.02, '#cfd6db', 'p', 0, 0, a, { spin: 'z', speed: 12, pivot: [0, 1.12, 0.02] }])],
  airConditioner: () => [['r', 0.45, 0.76, 0.38, 0, 0.38, 0, WHITE, 'p'], ...[0.58, 0.62, 0.66, 0.7].map((y) => ['b', 0.36, 0.012, 0.01, 0, y, 0.19, '#c9ced2', 'p']), ['b', 0.1, 0.04, 0.004, 0, 0.5, 0.192, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], ['c', 0.12, 0.3, 0.12, 0, 0.3, -0.25, '#d9dee0', 'p', 90, 0, 0], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ['c', 0.05, 0.03, 0.05, a * 0.17, 0.015, b * 0.14, DARK, 'p'])],
  oilHeater: () => [...[-3, -2, -1, 0, 1, 2, 3].map((i) => ['r', 0.065, 0.55, 0.22, i * 0.08, 0.36, 0, WHITE, 'p']), ['b', 0.6, 0.03, 0.05, 0, 0.62, 0, WHITE, 'p'], ['b', 0.1, 0.12, 0.2, 0.31, 0.5, 0, '#dfe3e6', 'p'], knob(0.31, 0.54, 0.105), ...[-1, 1].flatMap((s) => [['b', 0.03, 0.03, 0.34, s * 0.22, 0.05, 0, GREY, 's'], ...wheel(0.05, s * 0.22, 0.025, 0.15).slice(0, 1)])],
  airPurifier: () => [['c', 0.28, 0.58, 0.28, 0, 0.29, 0, WHITE, 'p'], ['c', 0.24, 0.02, 0.24, 0, 0.59, 0, '#3a4248', 'p'], ['t', 0.25, 0.25, 0.1, 0, 0.6, 0, '#7fd8ef', 'gl', 90, 0, 0], ...[0.15, 0.25, 0.35, 0.45].map((y) => ['t', 0.285, 0.285, 0.05, 0, y, 0, '#d9dee0', 'p', 90, 0, 0])],
  dehumidifier: () => [['r', 0.36, 0.55, 0.26, 0, 0.275, 0, WHITE, 'p'], ['b', 0.28, 0.2, 0.006, 0, 0.16, 0.132, '#9cc9e3', 'g'], ['b', 0.3, 0.012, 0.2, 0, 0.552, 0, '#a7adb2', 'p'], ['b', 0.12, 0.03, 0.04, 0, 0.5, 0.11, GREY, 'p'], led(0.12, 0.47, 0.132, '#5fa8d3')],
  solarPanel: () => [['b', 1.0, 0.035, 0.7, 0, 0.82, 0, '#ffffff', 'p', -35, 0, 0, { map: 'solar' }], ['b', 1.03, 0.03, 0.73, 0, 0.805, -0.012, '#b9c0c6', 's', -35, 0, 0], ['b', 0.05, 0.95, 0.05, -0.42, 0.47, -0.2, '#b9c0c6', 's'], ['b', 0.05, 0.95, 0.05, 0.42, 0.47, -0.2, '#b9c0c6', 's'], ['b', 0.05, 0.55, 0.05, -0.42, 0.27, 0.22, '#b9c0c6', 's'], ['b', 0.05, 0.55, 0.05, 0.42, 0.27, 0.22, '#b9c0c6', 's'], ['b', 0.95, 0.05, 0.05, 0, 0.03, 0, '#b9c0c6', 's'], ['b', 0.1, 0.08, 0.05, 0.3, 0.55, -0.28, BLACK, 'p']],
  homeBattery: () => [['r', 0.6, 1.0, 0.2, 0, 0.5, 0, WHITE, 'p'], ...[0.35, 0.45, 0.55, 0.65].map((y) => ['b', 0.04, 0.05, 0.004, 0, y, 0.101, '#00ff9d', 'gl']), ['b', 0.2, 0.03, 0.004, 0, 0.85, 0.101, '#8d959b', 'p']],
  inverter: () => [['r', 0.42, 0.52, 0.18, 0, 0.26, 0, '#dfe3e6', 'p'], ['b', 0.16, 0.08, 0.004, 0, 0.36, 0.091, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], ...[0.08, 0.11, 0.14].map((y) => ['b', 0.3, 0.012, 0.004, 0, y, 0.091, GREY, 'p']), led(0.15, 0.44, 0.092)],
  generator: () => [['b', 0.6, 0.38, 0.4, 0, 0.3, 0, '#d7263d', 'p'], ['r', 0.42, 0.14, 0.32, 0.04, 0.55, 0, '#d7263d', 'p'], ['c', 0.05, 0.03, 0.05, 0.12, 0.63, 0, BLACK, 'p'], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ['c', 0.03, 0.55, 0.03, a * 0.33, 0.3, b * 0.23, BLACK, 's']), ['b', 0.7, 0.03, 0.03, 0, 0.56, 0.23, BLACK, 's'], ['b', 0.7, 0.03, 0.03, 0, 0.56, -0.23, BLACK, 's'], ...wheel(0.16, -0.3, 0.08, 0.27), ...wheel(0.16, -0.3, 0.08, -0.27), ['b', 0.2, 0.14, 0.01, -0.12, 0.3, 0.205, BLACK, 'p'], ['c', 0.08, 0.12, 0.08, 0.2, 0.3, 0.2, GREY, 's', 90, 0, 0]],
  powerStrip: () => [['r', 0.4, 0.04, 0.08, 0, 0.02, 0, WHITE, 'p'], ...[-0.13, -0.07, -0.01, 0.05, 0.11].map((x) => ['b', 0.035, 0.004, 0.035, x, 0.042, 0, '#b9c0c6', 'p']), ['b', 0.03, 0.01, 0.03, 0.17, 0.044, 0, '#d7263d', 'gl'], ['c', 0.012, 0.5, 0.012, -0.45, 0.01, 0, BLACK, 'p', 0, 0, 90]],
  upsBackup: () => [['r', 0.15, 0.3, 0.4, 0, 0.15, 0, BLACK, 'p'], ['b', 0.08, 0.05, 0.004, 0, 0.22, 0.201, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], led(0, 0.12, 0.2), knob(0, 0.08, 0.2, 0.025)],
  energyMonitor: () => [['b', 0.14, 0.1, 0.02, 0, 0.06, 0, BLACK, 'p', -15, 0, 0], ['p', 0.12, 0.08, 1, 0, 0.062, 0.012, '#ffffff', 'gl', -15, 0, 0, { map: 'graph' }], ['b', 0.08, 0.012, 0.06, 0, 0.006, -0.02, BLACK, 'p']],
  smokeAlarm: () => [['c', 0.13, 0.04, 0.13, 0, 0.065, 0, WHITE, 'p', 90, 0, 0], ['c', 0.08, 0.01, 0.08, 0, 0.065, 0.024, '#e3e6e6', 'p', 90, 0, 0], led(0.035, 0.065, 0.026, '#ff3030', 0.008)],
  fireExtinguisher: () => [['c', 0.14, 0.42, 0.14, 0, 0.21, 0, '#d7263d', 'p'], ['h', 0.14, 0.07, 0.14, 0, 0.42, 0, '#d7263d', 'p'], ['c', 0.04, 0.06, 0.04, 0, 0.47, 0, BLACK, 'p'], ['b', 0.1, 0.02, 0.03, 0.03, 0.51, 0, BLACK, 's', 0, 0, -12], ['c', 0.015, 0.3, 0.015, 0.08, 0.32, 0.04, BLACK, 'p', 0, 0, 14], ['b', 0.1, 0.12, 0.004, 0, 0.25, 0.071, '#f1ede4', 'p']],
  firstAidKit: () => [['r', 0.34, 0.26, 0.12, 0, 0.13, 0, '#1f8a4c', 'p'], ['p', 0.12, 0.12, 1, 0, 0.13, 0.061, '#ffffff', 'p', 0, 0, 0, { map: 'cross' }], ['b', 0.1, 0.02, 0.03, 0, 0.27, 0, BLACK, 'p']],
  homeSafe: () => [['b', 0.45, 0.5, 0.45, 0, 0.25, 0, '#2b3035', 's'], ['b', 0.38, 0.42, 0.01, 0, 0.25, 0.228, '#363c42', 's'], ['c', 0.09, 0.03, 0.09, -0.06, 0.28, 0.24, STEEL, 'c', 90, 0, 0], ['b', 0.02, 0.12, 0.02, 0.1, 0.28, 0.245, STEEL, 'c'], ['b', 0.05, 0.03, 0.004, -0.06, 0.4, 0.234, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }]],
  securityCamera: () => [['b', 0.06, 0.06, 0.03, 0, 0.06, -0.085, WHITE, 'p'], ['b', 0.02, 0.02, 0.06, 0, 0.06, -0.05, WHITE, 'p'], ['c', 0.08, 0.14, 0.08, 0, 0.06, 0.03, WHITE, 'p', 90, 0, 0], ['c', 0.05, 0.01, 0.05, 0, 0.06, 0.1, BLACK, 'g', 90, 0, 0], led(0.025, 0.08, 0.1, '#ff3030', 0.007)],
  bloodPressure: () => [['r', 0.11, 0.05, 0.11, 0.02, 0.025, 0, WHITE, 'p'], ['b', 0.06, 0.004, 0.04, 0.02, 0.052, 0.01, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], ['r', 0.1, 0.04, 0.14, -0.06, 0.02, 0, '#3a4248', 'f', 0, 20, 0]],
  bathroomScale: () => [['r', 0.32, 0.025, 0.32, 0, 0.012, 0, '#e8eef2', 'g'], ['b', 0.3, 0.008, 0.3, 0, 0.004, 0, WHITE, 'p'], ['b', 0.07, 0.003, 0.03, 0, 0.027, 0.1, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }]],
  carbonAlarm: () => [['r', 0.12, 0.12, 0.04, 0, 0.06, 0, WHITE, 'p'], led(-0.03, 0.09, 0.02, '#00ff9d', 0.008), ...[0.03, 0.045, 0.06].map((y) => ['b', 0.06, 0.004, 0.004, 0.01, y, 0.021, GREY, 'p'])],
  wifiRouter: () => [['r', 0.24, 0.04, 0.16, 0, 0.02, 0, BLACK, 'p'], ...[-0.08, 0, 0.08].map((x, i) => ['c', 0.012, 0.16, 0.012, x, 0.12, -0.07, BLACK, 'p', -10, 0, (i - 1) * 12]), ...[-0.06, -0.03, 0, 0.03].map((x) => led(x, 0.03, 0.08, '#00e1ff', 0.007))],
  smartphone: () => [['r', 0.075, 0.008, 0.155, 0, 0.004, 0, BLACK, 'p'], ['p', 0.068, 0.145, 1, 0, 0.0085, 0, '#ffffff', 'gl', -90, 0, 0, { map: 'screen' }]],
  tablet: () => [['b', 0.12, 0.012, 0.1, 0, 0.006, 0, GREY, 's'], ['b', 0.02, 0.12, 0.02, 0, 0.06, -0.02, GREY, 's', -15, 0, 0], ['r', 0.25, 0.17, 0.008, 0, 0.1, 0, BLACK, 'p', -15, 0, 0], ['p', 0.235, 0.155, 1, 0, 0.101, 0.005, '#ffffff', 'gl', -15, 0, 0, { map: 'screen' }]],
  smartSpeaker: () => [['c', 0.1, 0.14, 0.1, 0, 0.07, 0, '#5a6168', 'f'], ['c', 0.098, 0.01, 0.098, 0, 0.143, 0, '#2a2e33', 'p'], ['t', 0.085, 0.085, 0.1, 0, 0.149, 0, '#00e1ff', 'gl', 90, 0, 0]],
  printer: () => [['r', 0.42, 0.16, 0.34, 0, 0.08, 0, WHITE, 'p'], ['b', 0.3, 0.004, 0.22, 0, 0.162, 0.02, '#c9ced2', 'p'], ['b', 0.28, 0.16, 0.004, 0, 0.22, -0.14, '#f7f7f2', 'p', -20, 0, 0], ['b', 0.3, 0.01, 0.12, 0, 0.05, 0.22, '#d9dee0', 'p'], ['b', 0.06, 0.03, 0.004, 0.14, 0.13, 0.171, '#ffffff', 'gl', 0, 0, 0, { map: 'screen' }]],
  deskPhone: () => [['b', 0.2, 0.06, 0.2, 0, 0.03, 0, DARK, 'p', -8, 0, 0], ['r', 0.05, 0.04, 0.2, -0.06, 0.08, 0, DARK, 'p'], ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => ['b', 0.018, 0.006, 0.018, 0.02 + c * 0.024, 0.066 - r * 0.002, -0.03 + r * 0.024, '#c9ced2', 'p'])), ['b', 0.07, 0.02, 0.004, 0.045, 0.06, -0.06, '#ffffff', 'gl', -60, 0, 0, { map: 'screen' }]],
  satelliteDish: () => [['c', 0.06, 0.7, 0.06, 0, 0.35, -0.1, GREY, 's'], ['b', 0.45, 0.04, 0.3, 0, 0.02, -0.1, GREY, 's'], ['h', 0.6, 0.16, 0.6, 0, 0.62, 0.05, '#f2f2ef', 'p', 70, 0, 0], ['c', 0.02, 0.35, 0.02, 0, 0.55, 0.22, GREY, 's', 60, 0, 0], ['b', 0.05, 0.05, 0.08, 0, 0.46, 0.36, '#2a2e33', 'p']],
  gameConsole: () => [['r', 0.3, 0.07, 0.26, 0, 0.035, 0, '#f2f2ef', 'p'], ['b', 0.3, 0.01, 0.26, 0, 0.035, 0, BLACK, 'p'], led(0.13, 0.04, 0.131, '#00e1ff', 0.008), ['r', 0.15, 0.04, 0.09, 0.25, 0.02, 0.08, BLACK, 'p'], ['s', 0.03, 0.03, 0.03, 0.22, 0.045, 0.08, '#555', 'p'], ['s', 0.03, 0.03, 0.03, 0.28, 0.045, 0.08, '#555', 'p']],
  vrHeadset: () => [['r', 0.19, 0.1, 0.1, 0, 0.06, 0.03, '#f2f2ef', 'p'], ['b', 0.17, 0.08, 0.004, 0, 0.06, 0.081, BLACK, 'g'], ['t', 0.19, 0.12, 0.5, 0, 0.06, -0.04, '#2a2e33', 'p', 90, 0, 0], ['r', 0.08, 0.04, 0.1, 0.18, 0.02, 0.02, '#f2f2ef', 'p']],
  recordPlayer: () => [['r', 0.45, 0.1, 0.36, 0, 0.05, 0, WOOD, 'w'], ['c', 0.3, 0.012, 0.3, -0.05, 0.106, 0, DARK, 's'], ['c', 0.29, 0.004, 0.29, -0.05, 0.114, 0, '#111', 'p', 0, 0, 0, { spin: 'y', speed: 3.5 }], ['c', 0.09, 0.005, 0.09, -0.05, 0.117, 0, '#c43b3b', 'p'], ['b', 0.2, 0.01, 0.01, 0.14, 0.13, 0.02, STEEL, 'c', 0, 30, 0], ['b', 0.45, 0.12, 0.004, 0, 0.17, -0.2, '#cfd8de', 'g', 60, 0, 0], knob(0.18, 0.1, 0.17)],
  projector: () => [['r', 0.3, 0.1, 0.24, 0, 0.05, 0, WHITE, 'p'], ['c', 0.07, 0.03, 0.07, -0.07, 0.05, 0.125, BLACK, 'p', 90, 0, 0], ['c', 0.05, 0.005, 0.05, -0.07, 0.05, 0.142, '#9fd8ff', 'gl', 90, 0, 0], ...[0.04, 0.06, 0.08].map((x) => ['b', 0.004, 0.06, 0.004, x + 0.03, 0.05, 0.121, GREY, 'p'])],
  projectorScreen: () => [['b', 1.8, 1.05, 0.006, 0, 1.25, 0, '#ffffff', 'dim', 0, 0, 0, { map: 'screen' }], ['b', 1.86, 0.05, 0.05, 0, 1.8, 0, BLACK, 'p'], ['c', 0.03, 1.8, 0.03, 0, 0.9, -0.05, BLACK, 's'], ...[0, 120, 240].map((a) => ['b', 0.03, 0.03, 0.55, Math.sin(a * Math.PI / 180) * 0.2, 0.12, -0.05 + Math.cos(a * Math.PI / 180) * 0.2, BLACK, 's', 20, a, 0])],
  guitar: () => [['b', 0.03, 0.4, 0.03, -0.12, 0.2, 0.06, BLACK, 's', 0, 0, 8], ['b', 0.03, 0.4, 0.03, 0.12, 0.2, 0.06, BLACK, 's', 0, 0, -8], ['b', 0.03, 0.55, 0.03, 0, 0.3, -0.12, BLACK, 's', 18, 0, 0], ['b', 0.3, 0.03, 0.05, 0, 0.1, 0.08, BLACK, 's'], ['c', 0.38, 0.09, 0.38, 0, 0.31, 0.03, '#b36a2a', 'p', 78, 0, 0], ['c', 0.29, 0.09, 0.29, 0, 0.53, -0.02, '#b36a2a', 'p', 78, 0, 0], ['b', 0.2, 0.09, 0.16, 0, 0.42, 0.005, '#b36a2a', 'p', -12, 0, 0], ['c', 0.36, 0.092, 0.36, 0, 0.31, 0.03, '#f1d9b5', 'p', 78, 0, 0, { }], ['c', 0.085, 0.094, 0.085, 0, 0.45, 0.005, '#2b1a0e', 'p', 78, 0, 0], ['b', 0.1, 0.02, 0.03, 0, 0.27, 0.07, '#2b1a0e', 'p', -12, 0, 0], ['b', 0.048, 0.44, 0.025, 0, 0.82, -0.06, '#4a2e17', 'w', -12, 0, 0], ['b', 0.07, 0.13, 0.022, 0, 1.0, -0.1, '#2b1a0e', 'w', -12, 0, 0], ['b', 0.03, 0.62, 0.003, 0, 0.66, -0.005, '#e6e6e6', 's', -12, 0, 0]],
  digitalPiano: () => [['b', 1.35, 0.14, 0.36, 0, 0.76, 0, BLACK, 'p'], ['b', 1.25, 0.02, 0.14, 0, 0.84, 0.1, '#ffffff', 'p', 0, 0, 0, { map: 'keys' }], ['b', 1.35, 0.12, 0.05, 0, 0.9, -0.14, BLACK, 'p'], ['b', 0.5, 0.25, 0.01, 0, 1.02, -0.13, '#1a1a1a', 'p', -10, 0, 0], ...[-1, 1].map((s) => ['b', 0.04, 0.7, 0.34, s * 0.64, 0.35, 0, BLACK, 'p']), ['b', 1.26, 0.6, 0.02, 0, 0.36, -0.16, '#141414', 'p'], ...[-0.06, 0, 0.06].map((x) => ['b', 0.04, 0.02, 0.1, x, 0.06, 0.05, '#c9a227', 'c'])],
  drumKit: () => [['c', 0.55, 0.4, 0.55, 0, 0.3, -0.05, '#c43b3b', 'p', 90, 0, 0], ['c', 0.52, 0.41, 0.52, 0, 0.3, -0.05, '#f1ede4', 'f', 90, 0, 0], ['c', 0.3, 0.24, 0.3, -0.18, 0.72, -0.1, '#c43b3b', 'p', 20, 0, 0], ['c', 0.3, 0.24, 0.3, 0.18, 0.72, -0.1, '#c43b3b', 'p', 20, 0, 0], ['c', 0.36, 0.14, 0.36, -0.42, 0.6, 0.15, '#d9dee0', 's'], ['c', 0.4, 0.38, 0.4, 0.45, 0.32, 0.2, '#c43b3b', 'p'], ...[[-0.55, 1.0, -0.2], [0.55, 1.05, -0.25]].flatMap(([x, y, z]) => [['c', 0.42, 0.006, 0.42, x, y, z, '#d4af37', 'c', 8, 0, 0], ['c', 0.015, y, 0.015, x, y / 2, z, GREY, 's']]), ['c', 0.32, 0.01, 0.32, -0.6, 0.78, 0.2, '#d4af37', 'c'], ['c', 0.015, 0.78, 0.015, -0.6, 0.39, 0.2, GREY, 's'], ['c', 0.34, 0.06, 0.34, 0, 0.5, 0.42, BLACK, 'f'], ['c', 0.03, 0.45, 0.03, 0, 0.23, 0.42, GREY, 's']],
  arcadeCabinet: () => [...[-1, 1].map((s) => ['b', 0.04, 1.75, 0.78, s * 0.33, 0.875, 0, '#1f1a33', 'p']), ['b', 0.62, 0.9, 0.7, 0, 0.45, -0.02, '#2a2347', 'p'], ['b', 0.62, 0.14, 0.38, 0, 0.96, 0.18, '#2a2347', 'p', 12, 0, 0], ...[-0.15, -0.05].map((x) => ['c', 0.012, 0.06, 0.012, x, 1.06, 0.2, BLACK, 's']), ['s', 0.04, 0.04, 0.04, -0.15, 1.1, 0.2, '#d7263d', 'p'], ...[0.05, 0.12, 0.19].map((x, i) => ['c', 0.035, 0.015, 0.035, x, 1.04, 0.22, ['#ffd166', '#00e1ff', '#ff5d8f'][i], 'gl']), ['p', 0.5, 0.4, 1, 0, 1.3, 0.03, '#ffffff', 'gl', -14, 0, 0, { map: 'game' }], ['b', 0.62, 0.16, 0.06, 0, 1.66, 0.3, '#ffd166', 'gl'], ['b', 0.62, 0.1, 0.5, 0, 1.72, 0.05, '#1f1a33', 'p'], ['b', 0.14, 0.2, 0.01, 0, 0.45, 0.335, '#c9a227', 's']],
  poolTable: () => [['b', 2.1, 0.04, 1.1, 0, 0.78, 0, '#1f7a46', 'f'], ...[-1, 1].flatMap((s) => [['b', 2.3, 0.1, 0.1, 0, 0.8, s * 0.6, '#5a341c', 'w'], ['b', 0.1, 0.1, 1.3, s * 1.1, 0.8, 0, '#5a341c', 'w']]), ['b', 2.1, 0.18, 1.1, 0, 0.66, 0, '#5a341c', 'w'], ...legs(2.0, 1.0, 0.6, 0.14, '#4a2a16', 'w', 0.12), ...[[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]].map(([a, b]) => ['c', 0.1, 0.02, 0.1, a * 1.04, 0.805, b * 0.54, '#111', 'm']), ...[['#f2f2ef', 0.5, 0], ['#ffd166', -0.4, 0.1], ['#d7263d', -0.45, -0.05], ['#1f4e79', -0.5, 0.15], ['#111', -0.55, 0.02], ['#5b2a86', -0.35, -0.12]].map(([c, x, z]) => ['s', 0.057, 0.057, 0.057, x, 0.83, z, c, 'p']), ['c', 0.014, 1.45, 0.014, 0.2, 0.84, 0.3, '#c49a6c', 'w', 0, 0, 88]],
  boardGames: () => [['b', 0.4, 0.06, 0.3, 0, 0.03, 0, '#1f4e79', 'p'], ['b', 0.34, 0.055, 0.26, 0.02, 0.088, 0.01, '#c43b3b', 'p', 0, 8, 0], ['b', 0.3, 0.05, 0.24, -0.01, 0.14, 0, '#ffc857', 'p', 0, -6, 0]],
  karaoke: () => [['r', 0.38, 0.8, 0.34, 0, 0.4, 0, BLACK, 'p'], ['c', 0.26, 0.02, 0.26, 0, 0.34, 0.171, '#2a2e33', 'p', 90, 0, 0], ['t', 0.28, 0.28, 0.08, 0, 0.34, 0.175, '#ff5d8f', 'gl'], ['c', 0.1, 0.02, 0.1, 0, 0.64, 0.171, '#2a2e33', 'p', 90, 0, 0], ['t', 0.12, 0.12, 0.08, 0, 0.64, 0.175, '#00e1ff', 'gl'], ['c', 0.03, 0.14, 0.03, 0.12, 0.87, 0.05, BLACK, 'p', 0, 0, -20], ['s', 0.05, 0.06, 0.05, 0.14, 0.94, 0.05, '#c9ced2', 's'], ...wheel(0.06, -0.15, 0.03, 0.15)],
  dartboard: () => [['c', 0.46, 0.04, 0.46, 0, 0.23, 0, '#ffffff', 'm', 90, 0, 0, { map: 'dart' }], ['t', 0.47, 0.47, 0.1, 0, 0.23, 0.02, '#222', 's'], ['b', 0.01, 0.01, 0.07, 0.03, 0.26, 0.05, '#c9a227', 's', 10, 0, 0], ['b', 0.01, 0.01, 0.07, -0.05, 0.2, 0.05, '#c9a227', 's', -8, 5, 0]],
  treadmill: () => [['b', 0.72, 0.14, 1.8, 0, 0.09, 0.05, BLACK, 'p'], ['b', 0.5, 0.012, 1.55, 0, 0.165, 0.1, '#2a2e33', 'f'], ...[-1, 1].flatMap((s) => [['b', 0.06, 1.15, 0.08, s * 0.33, 0.68, -0.75, GREY, 's', -10, 0, 0], ['c', 0.035, 0.5, 0.035, s * 0.33, 1.05, -0.5, GREY, 's', 90, 0, 0]]), ['r', 0.7, 0.2, 0.14, 0, 1.3, -0.82, DARK, 'p', -30, 0, 0], ['p', 0.3, 0.12, 1, 0, 1.32, -0.75, '#ffffff', 'gl', -30, 0, 0, { map: 'graph' }], ['b', 0.72, 0.1, 0.2, 0, 0.13, -0.8, DARK, 'p']],
  exerciseBike: () => [['b', 0.5, 0.05, 0.08, 0, 0.025, 0.4, BLACK, 's'], ['b', 0.5, 0.05, 0.08, 0, 0.025, -0.4, BLACK, 's'], ['b', 0.08, 0.08, 0.85, 0, 0.12, 0, BLACK, 's'], ['c', 0.45, 0.08, 0.45, 0, 0.35, 0.32, '#c43b3b', 'p', 0, 0, 90], ['c', 0.43, 0.085, 0.43, 0, 0.35, 0.32, DARK, 's', 0, 0, 90], ['b', 0.07, 0.75, 0.07, 0, 0.5, -0.18, BLACK, 's', -18, 0, 0], ['r', 0.22, 0.07, 0.3, 0, 0.9, -0.3, BLACK, 'p'], ['b', 0.06, 0.7, 0.06, 0, 0.58, 0.32, BLACK, 's', 18, 0, 0], ['c', 0.03, 0.5, 0.03, 0, 1.0, 0.42, GREY, 's', 0, 0, 90], ['b', 0.16, 0.1, 0.04, 0, 1.1, 0.42, DARK, 'p', -40, 0, 0], ['p', 0.13, 0.07, 1, 0, 1.11, 0.44, '#ffffff', 'gl', -40, 0, 0, { map: 'graph' }], ['c', 0.14, 0.04, 0.14, 0, 0.35, 0.05, GREY, 's', 0, 0, 90]],
  rowingMachine: () => [['b', 0.1, 0.06, 1.9, 0, 0.3, -0.05, '#b9c0c6', 's', 4, 0, 0], ['r', 0.3, 0.07, 0.3, 0, 0.4, -0.2, BLACK, 'p'], ['c', 0.42, 0.18, 0.42, 0, 0.42, 0.78, BLACK, 'p', 0, 0, 90], ['c', 0.36, 0.19, 0.36, 0, 0.42, 0.78, '#2f9c95', 'g', 0, 0, 90], ...[-1, 1].map((s) => ['b', 0.12, 0.03, 0.25, s * 0.1, 0.34, 0.45, DARK, 'p', -40, 0, 0]), ['c', 0.02, 0.4, 0.02, 0, 0.5, 0.55, BLACK, 'p', 0, 0, 90], ['b', 0.55, 0.05, 0.08, 0, 0.025, 0.85, BLACK, 's'], ['b', 0.4, 0.05, 0.08, 0, 0.12, -0.95, BLACK, 's'], ['b', 0.12, 0.06, 0.004, 0, 0.66, 0.7, '#ffffff', 'gl', -20, 0, 0, { map: 'graph' }], ['b', 0.04, 0.3, 0.04, 0, 0.55, 0.72, BLACK, 's', -20, 0, 0]],
  dumbbellRack: () => [...[-1, 1].map((s) => ['b', 0.05, 0.8, 0.35, s * 0.42, 0.4, 0, BLACK, 's']), ['b', 0.9, 0.04, 0.2, 0, 0.42, 0.06, BLACK, 's', 15, 0, 0], ['b', 0.9, 0.04, 0.2, 0, 0.72, -0.04, BLACK, 's', 15, 0, 0], ...[0, 1].flatMap((tier) => [-0.3, -0.1, 0.1, 0.3].flatMap((x, i) => { const y = tier ? 0.79 : 0.49, z = tier ? -0.04 : 0.06, d = 0.07 + i * 0.012 + tier * 0.02; return [['c', 0.02, 0.18, 0.02, x, y, z, STEEL, 'c', 0, 0, 90], ['c', d, 0.04, d, x - 0.07, y, z, '#2a2e33', 'p', 0, 0, 90], ['c', d, 0.04, d, x + 0.07, y, z, '#2a2e33', 'p', 0, 0, 90]]; }))],
  weightBench: () => [['r', 0.3, 0.08, 1.2, 0, 0.45, 0, BLACK, 'f'], ['b', 0.06, 0.4, 0.06, 0, 0.21, 0.45, GREY, 's'], ['b', 0.06, 0.4, 0.06, 0, 0.21, -0.45, GREY, 's'], ['b', 0.45, 0.05, 0.06, 0, 0.025, 0.45, GREY, 's'], ['b', 0.45, 0.05, 0.06, 0, 0.025, -0.45, GREY, 's'], ['c', 0.08, 0.3, 0.08, 0, 0.2, 0.58, BLACK, 'f', 0, 0, 90]],
  yogaMat: () => [['r', 0.62, 0.008, 1.7, 0, 0.004, 0.06, '#8e5aa8', 'f'], ['c', 0.1, 0.62, 0.1, 0, 0.05, -0.82, '#8e5aa8', 'f', 0, 0, 90]],
  punchingBag: () => [['c', 0.5, 0.24, 0.5, 0, 0.12, 0, BLACK, 'p'], ['c', 0.07, 0.55, 0.07, 0, 0.5, 0, '#c9ced2', 's'], ['c', 0.38, 0.95, 0.38, 0, 1.25, 0, '#a3241f', 'p'], ['h', 0.38, 0.06, 0.38, 0, 1.72, 0, '#8a1f1a', 'p'], ...[0.9, 1.6].map((y) => ['t', 0.385, 0.385, 0.06, 0, y, 0, '#111', 'p', 90, 0, 0])],
  bicycle: () => bike('#2f9c95'),
  eBike: () => bike('#1f4e79', { battery: true }),
  eScooter: () => [['r', 0.75, 0.05, 0.16, 0, 0.13, 0, BLACK, 'p'], ...wheel(0.22, -0.42, 0.11, 0), ...wheel(0.22, 0.42, 0.11, 0), ['c', 0.035, 1.05, 0.035, 0.46, 0.62, 0, '#c9ced2', 's', 0, 0, 10], ['c', 0.025, 0.45, 0.025, 0.55, 1.14, 0, BLACK, 'p', 90, 0, 0], led(0.5, 0.9, 0, '#fff6d8', 0.03), ['b', 0.06, 0.03, 0.004, 0.53, 1.14, 0.02, '#ffffff', 'gl', 0, 90, 0, { map: 'graph' }]],
  skateboard: () => [['r', 0.21, 0.015, 0.8, 0, 0.1, 0, '#d36b2e', 'w'], ...[-0.27, 0.27].flatMap((z) => [['b', 0.16, 0.03, 0.04, 0, 0.075, z, STEEL, 's'], ...[-1, 1].map((s) => ['c', 0.055, 0.04, 0.055, s * 0.09, 0.03, z, '#f2f2ef', 'p', 0, 0, 90])])],
  printer3d: () => [...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ['b', 0.025, 0.5, 0.025, a * 0.2, 0.25, b * 0.2, BLACK, 's']), ['b', 0.45, 0.025, 0.45, 0, 0.49, 0, BLACK, 's'], ['b', 0.45, 0.05, 0.45, 0, 0.025, 0, BLACK, 'p'], ['b', 0.32, 0.01, 0.32, 0, 0.12, 0, '#3a4248', 's'], ['b', 0.07, 0.06, 0.07, 0.04, 0.3, 0.02, '#d7263d', 'p'], ['c', 0.01, 0.4, 0.01, 0, 0.32, 0.02, STEEL, 'c', 0, 0, 90], ['n', 0.07, 0.1, 0.07, -0.03, 0.18, -0.02, '#00e1ff', 'p'], ['c', 0.16, 0.05, 0.16, 0.24, 0.42, 0, '#ffc857', 'p', 0, 0, 90], ['b', 0.07, 0.04, 0.004, 0.12, 0.03, 0.226, '#ffffff', 'gl', 0, 0, 0, { map: 'screen' }]],
  sewingMachine: () => [['r', 0.42, 0.06, 0.2, 0, 0.03, 0, '#efe7d6', 'p'], ['r', 0.1, 0.24, 0.16, 0.15, 0.17, 0, '#efe7d6', 'p'], ['r', 0.38, 0.08, 0.15, -0.02, 0.26, 0, '#efe7d6', 'p'], ['b', 0.05, 0.08, 0.05, -0.18, 0.18, 0, '#efe7d6', 'p'], ['c', 0.006, 0.06, 0.006, -0.18, 0.11, 0, STEEL, 'c'], ['c', 0.09, 0.03, 0.09, 0.21, 0.22, 0, '#c9ced2', 's', 0, 0, 90], ['b', 0.12, 0.03, 0.004, 0, 0.26, 0.076, '#1f4e79', 'p'], ['c', 0.03, 0.04, 0.03, 0.05, 0.32, -0.03, '#d7263d', 'f']],
  toolbox: () => [['b', 0.5, 0.22, 0.25, 0, 0.11, 0, '#c43b3b', 'p'], ['b', 0.5, 0.06, 0.25, 0, 0.25, 0, '#b0332f', 'p'], ['c', 0.02, 0.24, 0.02, 0, 0.32, 0, BLACK, 'p', 0, 0, 90], ...[-0.15, 0.15].map((x) => ['b', 0.03, 0.03, 0.06, x, 0.29, 0, BLACK, 'p']), ...[-0.15, 0.15].map((x) => ['b', 0.05, 0.04, 0.01, x, 0.21, 0.13, STEEL, 'c'])],
  workbench: () => [['b', 1.5, 0.06, 0.7, 0, 0.92, 0, LIGHT_WOOD, 'w'], ...legs(1.45, 0.65, 0.89, 0.07, WOOD, 'w'), ['b', 1.36, 0.03, 0.56, 0, 0.25, 0, WOOD, 'w'], ['b', 0.16, 0.1, 0.12, 0.6, 0.95, 0.34, '#2f4f5a', 's'], ['b', 0.25, 0.03, 0.04, -0.3, 0.965, 0.1, '#c43b3b', 'p'], ['b', 0.05, 0.05, 0.1, -0.18, 0.97, 0.1, GREY, 's'], ['r', 0.2, 0.16, 0.08, 0.15, 1.0, -0.1, '#ffc857', 'p'], ['b', 0.35, 0.18, 0.25, -0.45, 0.35, 0, '#c43b3b', 'p']],
  telescope: () => [...[0, 120, 240].map((a) => ['b', 0.035, 0.95, 0.035, Math.sin(a * Math.PI / 180) * 0.16, 0.45, Math.cos(a * Math.PI / 180) * 0.16, '#2a2e33', 's', -14 * Math.cos(a * Math.PI / 180), 0, 14 * Math.sin(a * Math.PI / 180)]), ['c', 0.1, 0.1, 0.1, 0, 0.95, 0, BLACK, 'p'], ['c', 0.14, 0.95, 0.14, 0, 1.16, 0.05, '#f2f2ef', 'p', -55, 0, 0], ['c', 0.16, 0.05, 0.16, 0, 1.43, 0.24, BLACK, 'p', -55, 0, 0], ['c', 0.035, 0.12, 0.035, 0, 0.98, -0.25, BLACK, 'p', -55, 0, 0], ['c', 0.04, 0.3, 0.04, 0.09, 1.2, 0.06, '#2a2e33', 'p', -55, 0, 0]],
  microscope: () => [['r', 0.16, 0.03, 0.22, 0, 0.015, 0, BLACK, 'p'], ['b', 0.05, 0.26, 0.06, 0, 0.16, -0.07, '#f2f2ef', 'p', -10, 0, 0], ['b', 0.12, 0.012, 0.12, 0, 0.12, 0.02, BLACK, 'p'], led(0, 0.1, 0.02, '#fff6d8', 0.02), ['c', 0.04, 0.16, 0.04, 0, 0.26, 0.01, '#f2f2ef', 'p', -30, 0, 0], ['c', 0.025, 0.06, 0.025, 0, 0.34, -0.04, BLACK, 'p', -30, 0, 0], ['c', 0.03, 0.05, 0.03, 0, 0.17, 0.04, STEEL, 'c']],
  globe: () => [['c', 0.16, 0.025, 0.16, 0, 0.012, 0, WOOD, 'w'], ['c', 0.02, 0.08, 0.02, 0, 0.06, 0, '#c9a227', 'c'], ['s', 0.3, 0.3, 0.3, 0, 0.28, 0, '#ffffff', 'p', 0, 0, 23, { map: 'globe', spin: 'y', speed: 0.3 }], ['t', 0.33, 0.33, 0.12, 0, 0.28, 0, '#c9a227', 'c', 0, 90, 23]],
  easel: () => [['b', 0.04, 1.7, 0.04, -0.28, 0.83, 0.08, LIGHT_WOOD, 'w', 8, 0, 9], ['b', 0.04, 1.7, 0.04, 0.28, 0.83, 0.08, LIGHT_WOOD, 'w', 8, 0, -9], ['b', 0.04, 1.6, 0.04, 0, 0.78, -0.22, LIGHT_WOOD, 'w', -18, 0, 0], ['b', 0.62, 0.04, 0.06, 0, 0.72, 0.06, LIGHT_WOOD, 'w'], ['b', 0.56, 0.48, 0.025, 0, 1.0, 0.07, '#ffffff', 'm', -8, 0, 0, { map: 'canvasArt' }], ['b', 0.12, 0.04, 0.12, 0.2, 0.75, 0.1, '#ffffff', 'p']],
  whiteboard: () => [['b', 1.2, 0.9, 0.02, 0, 1.3, 0, '#ffffff', 'p', 0, 0, 0, { map: 'board' }], ['b', 1.22, 0.92, 0.015, 0, 1.3, -0.012, '#b9c0c6', 's'], ...[-1, 1].flatMap((s) => [['b', 0.04, 1.75, 0.04, s * 0.62, 0.9, 0, '#b9c0c6', 's'], ['b', 0.04, 0.04, 0.46, s * 0.62, 0.06, 0, '#b9c0c6', 's'], ...wheel(0.06, s * 0.62, 0.03, 0.2), ...wheel(0.06, s * 0.62, 0.03, -0.2)]), ['b', 1.1, 0.02, 0.06, 0, 0.84, 0.03, '#b9c0c6', 's'], ['c', 0.015, 0.12, 0.015, 0.3, 0.86, 0.04, '#1f4e79', 'p', 0, 0, 90]],
  eReader: () => [['r', 0.12, 0.008, 0.17, 0, 0.004, 0, '#3a3f44', 'p'], ['p', 0.1, 0.13, 1, 0, 0.0085, -0.01, '#d9dad2', 'dim', -90, 0, 0]],
  aquarium: () => [['b', 0.95, 0.7, 0.42, 0, 0.35, 0, BLACK, 'w'], ['b', 1.0, 0.5, 0.45, 0, 0.95, 0, '#cfe8f5', 'g'], ['b', 0.96, 0.4, 0.41, 0, 0.92, 0, '#3aa6d0', 'g'], ['b', 0.96, 0.05, 0.41, 0, 0.73, 0, '#c9b38a', 'm'], ['b', 1.0, 0.06, 0.45, 0, 1.23, 0, BLACK, 'p'], ['b', 0.9, 0.012, 0.3, 0, 1.195, 0, '#e8f6ff', 'gl'], ...[[-0.35, 0.12], [-0.25, -0.1], [0.3, -0.08], [0.38, 0.1]].map(([x, z], i) => ['n', 0.07, 0.25 + i * 0.04, 0.07, x, 0.86 + i * 0.02, z, '#3f9a3c', 'p']), ['s', 0.12, 0.1, 0.1, 0.05, 0.78, 0.05, '#8d959b', 'm'], ...[['#ff8a3d', 0, 0.98, 0.05], ['#ffd166', 0.2, 0.9, -0.06], ['#ff5d8f', -0.2, 1.04, 0.08], ['#00e1ff', 0.1, 0.84, -0.1], ['#ff8a3d', -0.3, 0.94, 0.0]].map(([c, x, y, z]) => ['s', 0.07, 0.04, 0.025, x, y, z, c, 'p', 0, 0, 0, { swim: 0.25 }])],
  longcaseClock: () => [['b', 0.46, 1.4, 0.3, 0, 0.7, 0, '#5a341c', 'w'], ['b', 0.5, 0.5, 0.32, 0, 1.65, 0, '#4a2a16', 'w'], ['b', 0.54, 0.08, 0.34, 0, 1.94, 0, '#4a2a16', 'w'], ['c', 0.32, 0.01, 0.32, 0, 1.66, 0.162, '#ffffff', 'p', 90, 0, 0, { map: 'clockFace' }], ['b', 0.26, 0.9, 0.01, 0, 0.85, 0.152, '#cfd8de', 'g'], ['c', 0.01, 0.6, 0.01, 0, 1.05, 0.13, '#c9a227', 'c', 0, 0, 0, { swing: 0.18, pivot: [0, 1.35, 0.13] }], ['c', 0.14, 0.02, 0.14, 0, 0.75, 0.13, '#d4af37', 'c', 90, 0, 0, { swing: 0.18, pivot: [0, 1.35, 0.13] }]],
  camera: () => [['r', 0.14, 0.09, 0.06, 0, 0.045, 0, BLACK, 'p'], ['c', 0.07, 0.06, 0.07, 0.01, 0.045, 0.055, '#2a2e33', 'p', 90, 0, 0], ['c', 0.05, 0.004, 0.05, 0.01, 0.045, 0.087, '#4a6a8a', 'g', 90, 0, 0], ['c', 0.025, 0.015, 0.025, -0.04, 0.097, 0, GREY, 's'], ['b', 0.035, 0.09, 0.03, -0.05, 0.045, 0.03, '#2a2e33', 'f']],
  watchBox: () => [['b', 0.3, 0.02, 0.2, 0, 0.01, 0, '#4a2a16', 'w'], ...[-1, 1].map((s) => ['b', 0.3, 0.07, 0.015, 0, 0.045, s * 0.093, '#4a2a16', 'w']), ...[-1, 1].map((s) => ['b', 0.015, 0.07, 0.2, s * 0.143, 0.045, 0, '#4a2a16', 'w']), ['b', 0.27, 0.03, 0.17, 0, 0.035, 0, '#1f4e79', 'f'], ...[-0.085, 0, 0.085].flatMap((x, i) => [['c', 0.052, 0.014, 0.052, x, 0.06, 0, ['#d4af37', STEEL, BLACK][i], 'c'], ['c', 0.04, 0.003, 0.04, x, 0.068, 0, ['#f6efdc', '#1f4e79', '#e6eef3'][i], 'p'], ['b', 0.026, 0.012, 0.16, x, 0.05, 0, ['#5a341c', STEEL, BLACK][i], 'f']]), ['b', 0.3, 0.012, 0.2, 0, 0.16, -0.1, '#4a2a16', 'w', -70, 0, 0], ['b', 0.26, 0.004, 0.16, 0, 0.16, -0.095, '#cfd8de', 'g', -70, 0, 0]],
  trophyCabinet: () => [['b', 0.9, 0.04, 0.4, 0, 0.02, 0, '#2a2e33', 'w'], ['b', 0.9, 0.06, 0.4, 0, 1.77, 0, '#2a2e33', 'w'], ...[-1, 1].map((s) => ['b', 0.04, 1.8, 0.4, s * 0.43, 0.9, 0, '#2a2e33', 'w']), ['b', 0.86, 1.76, 0.02, 0, 0.9, -0.19, '#3a3036', 'w'], ['b', 0.84, 1.7, 0.008, 0, 0.9, 0.195, '#cfd8de', 'g'], ...[0.45, 0.95, 1.45].map((y) => ['b', 0.82, 0.015, 0.34, 0, y, 0, '#cfd8de', 'g']), ...[[0.45, -0.2], [0.45, 0.15], [0.95, -0.05], [0.95, 0.22], [1.45, -0.18], [1.45, 0.18]].flatMap(([y, x], i) => [['c', 0.07, 0.04, 0.07, x, y + 0.03, 0, '#2a2e33', 'p'], ['c', 0.02, 0.08, 0.02, x, y + 0.09, 0, '#d4af37', 'c'], ['cw', 0.12 + (i % 2) * 0.03, 0.13, 0.12, x, y + 0.19, 0, i === 3 ? '#c9ced2' : i === 5 ? '#cd7f32' : '#d4af37', 'c'], ...(i % 2 ? [] : [['t', 0.06, 0.06, 0.3, x + 0.07, y + 0.2, 0, '#d4af37', 'c', 0, 90, 0]])]), ['b', 0.8, 0.02, 0.02, 0, 1.72, 0.15, '#fff6d8', 'gl']],
  sculpture: () => [['b', 0.45, 0.85, 0.45, 0, 0.425, 0, '#d9d3c7', 'm'], ['b', 0.5, 0.05, 0.5, 0, 0.875, 0, '#c9c2b4', 'm'], ['k', 0.75, 0.75, 0.75, 0, 1.15, 0, '#9a6a35', 's', 0, 0, 0, { spin: 'y', speed: 0.15 }]],
  bonsai: () => [['b', 0.32, 0.08, 0.22, 0, 0.04, 0, '#5a3a2a', 'p'], ['b', 0.3, 0.01, 0.2, 0, 0.082, 0, '#3a2a1e', 'm'], ['c', 0.03, 0.14, 0.03, 0, 0.15, 0, '#5a3a24', 'w', 0, 0, -18], ['c', 0.02, 0.1, 0.02, 0.06, 0.22, 0, '#5a3a24', 'w', 0, 0, 40], ['s', 0.18, 0.07, 0.14, -0.04, 0.24, 0, '#3f7a3c', 'p'], ['s', 0.14, 0.06, 0.12, 0.09, 0.27, 0.01, '#4a8a44', 'p'], ['s', 0.1, 0.05, 0.1, 0.01, 0.31, -0.02, '#3f7a3c', 'p']],
  lavaLamp: () => [['ct', 0.12, 0.12, 0.12, 0, 0.06, 0, STEEL, 'c'], ['ct', 0.09, 0.24, 0.09, 0, 0.24, 0, '#ff8a3d', 'g'], ...[0.18, 0.26, 0.32].map((y, i) => ['s', 0.04 + i * 0.008, 0.05, 0.04, 0, y, 0, '#ff5d3d', 'gl', 0, 0, 0, { float: 0.07 }]), ['n', 0.06, 0.06, 0.06, 0, 0.39, 0, STEEL, 'c']],
};

// ---------------------------------------------------------------- the city's street tech (metres too)
const STREET = {
  fountain: () => [['b', 0.5, 0.05, 0.5, 0, 0.025, 0, '#8d959b', 's'], ['ct', 0.3, 0.85, 0.3, 0, 0.47, 0, '#b9b2a6', 'm'], ['cw', 0.5, 0.12, 0.5, 0, 0.94, 0, '#c9ced2', 's'], ['c', 0.03, 0.08, 0.03, 0.05, 1.02, 0, STEEL, 'c'], ['s', 0.04, 0.03, 0.04, 0.05, 1.07, 0, '#9fd8ff', 'g']],
  vending: () => [['b', 0.9, 1.85, 0.8, 0, 0.925, 0, '#b0242b', 'p'], ['p', 0.58, 1.3, 1, -0.1, 1.08, 0.401, '#ffffff', 'gl', 0, 0, 0, { map: 'drinks' }], ['b', 0.6, 1.32, 0.01, -0.1, 1.08, 0.405, '#cfd8de', 'g'], ['b', 0.16, 0.5, 0.01, 0.31, 1.2, 0.402, '#1e2124', 'p'], ['b', 0.1, 0.06, 0.004, 0.31, 1.38, 0.408, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], ['b', 0.5, 0.18, 0.06, -0.1, 0.22, 0.4, '#1e2124', 'p']],
  bankKiosk: () => [['b', 0.75, 1.55, 0.6, 0, 0.775, 0, '#3a4c5c', 'p'], ['b', 0.85, 0.12, 0.7, 0, 1.94, 0.04, '#1f4e79', 'p'], ['b', 0.75, 0.32, 0.04, 0, 1.73, 0.04, '#2a3a48', 'p'], ['p', 0.36, 0.26, 1, 0, 1.25, 0.31, '#ffffff', 'gl', -15, 0, 0, { map: 'screen' }], ['b', 0.3, 0.02, 0.16, 0, 1.03, 0.34, '#2a2e33', 'p', 10, 0, 0], ['b', 0.12, 0.012, 0.004, 0.15, 1.13, 0.302, '#00ff9d', 'gl'], ['b', 0.6, 0.12, 0.004, 0, 1.73, 0.062, '#ffffff', 'dim']],
  infoKiosk: () => [['b', 0.62, 2.1, 0.32, 0, 1.05, 0, '#1e2124', 'p'], ['p', 0.5, 1.0, 1, 0, 1.25, 0.162, '#ffffff', 'gl', 0, 0, 0, { map: 'cityMap' }], ['p', 0.5, 1.0, 1, 0, 1.25, -0.162, '#ffffff', 'gl', 0, 180, 0, { map: 'cityMap' }], ['b', 0.62, 0.14, 0.34, 0, 2.03, 0, '#00a8c6', 'gl'], ['b', 0.7, 0.06, 0.4, 0, 0.03, 0, '#8d959b', 's']],
  phoneCharger: () => [['b', 0.48, 1.3, 0.36, 0, 0.65, 0, '#2f9c95', 'p'], ...[0, 1, 2].flatMap((r) => [['b', 0.38, 0.22, 0.02, 0, 0.52 + r * 0.26, 0.18, '#1e2124', 'p'], ['b', 0.34, 0.18, 0.01, 0, 0.52 + r * 0.26, 0.192, '#9fd8ff', 'g'], ['b', 0.06, 0.12, 0.004, -0.06, 0.52 + r * 0.26, 0.188, '#ffffff', 'gl', 0, 0, 0, { map: 'screen' }], led(0.15, 0.6 + r * 0.26, 0.195, r === 1 ? '#ffd166' : '#00ff9d', 0.012)]), ['b', 0.48, 0.12, 0.38, 0, 1.36, 0, '#1e2124', 'p'], ['b', 0.4, 0.06, 0.004, 0, 1.36, 0.191, '#00e1ff', 'gl'], ['b', 0.5, 0.06, 0.4, 0, 0.03, 0, '#8d959b', 's']],
  evCharger: () => [['r', 0.36, 1.45, 0.26, 0, 0.725, 0, WHITE, 'p'], ['t', 0.2, 0.2, 0.12, 0, 1.15, 0.131, '#00e1ff', 'gl'], ['b', 0.12, 0.06, 0.004, 0, 1.15, 0.132, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], ['b', 0.1, 0.16, 0.08, 0.13, 0.85, 0.12, BLACK, 'p'], ['t', 0.3, 0.5, 0.06, 0.18, 0.55, 0.15, BLACK, 'p', 0, 90, 0], ['b', 0.5, 0.05, 0.4, 0, 0.025, 0, '#8d959b', 's']],
  bikeDock: () => [['b', 2.4, 0.05, 0.12, 0, 0.025, -0.3, '#8d959b', 's'], ...[-0.9, -0.3, 0.3, 0.9].flatMap((x, i) => [['b', 0.12, 0.8, 0.12, x, 0.4, -0.3, '#2f9c95', 'p'], led(x, 0.7, -0.235, i === 2 ? '#ff3030' : '#00ff9d', 0.015)]), ['b', 0.3, 1.5, 0.2, 1.4, 0.75, -0.3, '#2f9c95', 'p'], ['p', 0.22, 0.3, 1, 1.4, 1.15, -0.199, '#ffffff', 'gl', 0, 0, 0, { map: 'cityMap' }], ...[-0.9, -0.3, 0.9].flatMap((x) => bike('#2f9c95').map((p) => { const q = [...p]; const px = q[4], pz = q[6]; q[4] = x + pz; q[6] = -px * 0.95 + 0.25; q[10] = (q[10] ?? 0) + 90; return q; }))],
  parcelLockers: () => [['b', 2.0, 2.0, 0.6, 0, 1.0, 0, '#ffffff', 'p', 0, 0, 0, { map: 'lockers' }], ['b', 2.06, 0.08, 0.66, 0, 2.04, 0, '#ffc857', 'p'], ['b', 0.36, 0.5, 0.02, 0.6, 1.2, 0.305, '#2a2e33', 'p'], ['p', 0.28, 0.2, 1, 0.6, 1.32, 0.317, '#ffffff', 'gl', 0, 0, 0, { map: 'screen' }], ['b', 2.0, 0.06, 0.6, 0, 0.03, 0, '#8d959b', 's']],
  defibrillator: () => [['c', 0.08, 1.2, 0.08, 0, 0.6, -0.1, '#8d959b', 's'], ['b', 0.42, 0.52, 0.2, 0, 1.45, 0, '#1f8a4c', 'p'], ['p', 0.28, 0.28, 1, 0, 1.5, 0.101, '#ffffff', 'gl', 0, 0, 0, { map: 'heart' }], ['b', 0.36, 0.08, 0.004, 0, 1.27, 0.102, '#fff6d8', 'dim']],
  hydrant: () => [['c', 0.22, 0.5, 0.22, 0, 0.25, 0, '#d7263d', 'p'], ['h', 0.24, 0.12, 0.24, 0, 0.5, 0, '#d7263d', 'p'], ['c', 0.05, 0.04, 0.05, 0, 0.58, 0, '#c9a227', 's'], ...[-1, 1].map((s) => ['c', 0.08, 0.08, 0.08, s * 0.14, 0.33, 0, '#c9a227', 's', 0, 0, 90]), ['c', 0.1, 0.06, 0.1, 0, 0.33, 0.13, '#c9a227', 's', 90, 0, 0], ['c', 0.3, 0.04, 0.3, 0, 0.02, 0, '#b0242b', 'p']],
  recycling: () => [...[['#1f4e79', -0.5], ['#3f9a3c', 0], ['#ffc857', 0.5]].flatMap(([c, x]) => [['r', 0.44, 0.95, 0.5, x, 0.475, 0, c, 'p'], ['r', 0.46, 0.06, 0.52, x, 0.97, -0.01, c, 'p', -4, 0, 0], ['b', 0.2, 0.03, 0.004, x, 0.85, 0.252, '#f2f2ef', 'p']])],
  solarBench: () => [...[-0.75, 0.75].map((x) => ['b', 0.08, 0.45, 0.45, x, 0.225, 0, '#3a3f44', 's']), ...[-0.15, 0, 0.15].map((z) => ['b', 1.6, 0.04, 0.12, 0, 0.45, z, LIGHT_WOOD, 'w']), ['b', 1.6, 0.04, 0.5, 0, 1.25, -0.12, '#ffffff', 's', -20, 0, 0, { map: 'solar' }], ...[-0.75, 0.75].map((x) => ['b', 0.05, 0.85, 0.05, x, 0.85, -0.22, '#3a3f44', 's']), ['b', 0.14, 0.06, 0.004, 0, 0.36, 0.23, '#ffffff', 'gl', 0, 0, 0, { map: 'graph' }], led(0.1, 0.36, 0.232, '#00ff9d', 0.012)],
  smartPole: () => [['c', 0.14, 4.2, 0.14, 0, 2.1, 0, '#3a3f44', 's'], ['b', 0.8, 0.08, 0.2, 0.35, 4.15, 0, '#3a3f44', 's'], ['b', 0.5, 0.03, 0.16, 0.5, 4.1, 0, '#fff6d8', 'gl'], ['b', 0.32, 0.5, 0.06, 0, 1.6, 0.08, '#1e2124', 'p'], ['p', 0.26, 0.4, 1, 0, 1.6, 0.111, '#ffffff', 'gl', 0, 0, 0, { map: 'air' }], ['c', 0.18, 0.12, 0.18, 0, 3.4, 0, WHITE, 'p'], led(0, 3.47, 0.08, '#00e1ff', 0.02)],
  postBox: () => [['c', 0.46, 1.25, 0.46, 0, 0.625, 0, '#c4161c', 'p'], ['h', 0.5, 0.18, 0.5, 0, 1.25, 0, '#c4161c', 'p'], ['b', 0.24, 0.04, 0.05, 0, 1.05, 0.22, '#1e2124', 'p'], ['b', 0.16, 0.1, 0.01, 0, 0.8, 0.232, '#f2f2ef', 'p'], ['c', 0.5, 0.06, 0.5, 0, 0.03, 0, '#1e2124', 'p']],
  weatherStation: () => [['c', 0.05, 2.6, 0.05, 0, 1.3, 0, '#c9ced2', 's'], ...[0, 120, 240].map((a) => ['b', 0.03, 0.9, 0.03, Math.sin(a * Math.PI / 180) * 0.25, 0.4, Math.cos(a * Math.PI / 180) * 0.25, '#c9ced2', 's', -18 * Math.cos(a * Math.PI / 180), 0, 18 * Math.sin(a * Math.PI / 180)]), ...[0, 120, 240].map((a) => ['h', 0.07, 0.07, 0.07, Math.cos(a * Math.PI / 180) * 0.12, 2.68, Math.sin(a * Math.PI / 180) * 0.12, WHITE, 'p', 90, 0, 0, { spin: 'y', speed: 6, pivot: [0, 2.68, 0] }]), ['b', 0.36, 0.02, 0.04, 0, 2.5, 0, '#c9ced2', 's', 0, 0, 0, { spin: 'y', speed: 0.4, pivot: [0, 2.5, 0] }], ['b', 0.3, 0.4, 0.18, 0, 1.4, 0.1, WHITE, 'p'], ...[1.3, 1.36, 1.42, 1.48].map((y) => ['b', 0.26, 0.012, 0.19, 0, y, 0.1, '#d9dee0', 'p']), ['b', 0.36, 0.03, 0.26, 0, 2.0, 0.12, '#ffffff', 's', -30, 0, 0, { map: 'solar' }], ['b', 0.2, 0.12, 0.004, 0, 1.0, 0.03, '#ffffff', 'gl', 0, 0, 0, { map: 'air' }]],
};

/** Moving parts that turn round a point other than their own middle (fan blades round the hub). */
function pivots(group) {
  for (const m of group.userData.moving) {
    const p = m.userData.move.pivot;
    if (!p) continue;
    // Hang the part on a pivot at that point, keeping where it is.
    const pivot = new THREE.Group();
    pivot.userData.isPivot = true;
    pivot.position.set(...p);
    group.add(pivot);
    m.position.sub(pivot.position);
    pivot.add(m);
    m.userData.move.base = m.position.clone();
    m.userData.move.host = pivot;
  }
  return group;
}

const live = new Set(); // things with moving parts, now in the scene
/**
 * A thing's 3D model by its key (an appliance or treasure in a home, or a kind of street tech), or null.
 * Its parts are shared: call disposeThing only to stop it moving.
 */
export function buildThing(key) {
  const make = MODELS[key] ?? STREET[key];
  if (!make) return null;
  const group = pivots(build(make()));
  group.userData.thing = key;
  if (group.userData.moving.length) live.add(group);
  return group;
}
export const isThingKey = (key) => typeof key === 'string' && Object.hasOwn(MODELS, key);
export const THING_KEYS = Object.keys(MODELS);
export const STREET_KEYS = Object.keys(STREET);
export function disposeThing(group) { live.delete(group); }

/** Everything that moves: fans spin, the pendulum swings, fish swim, lava rises. Calm mode stills them. */
export function animateThings(t, calm = false) {
  for (const g of live) {
    if (!g.parent) { live.delete(g); continue; }
    if (calm) continue;
    for (const m of g.userData.moving) {
      const mv = m.userData.move;
      if (mv.spin) {
        const target = mv.host ?? m;
        if (mv.spin === 'z') target.rotation.z = t * mv.speed;
        else target.rotation.y = t * mv.speed;
      } else if (mv.swing) {
        (mv.host ?? m).rotation.z = Math.sin(t * 2.2) * mv.swing;
      } else if (mv.swim) {
        m.position.x = mv.base.x + Math.sin(t * 0.6 + mv.phase) * mv.swim;
        m.position.y = mv.base.y + Math.sin(t * 1.3 + mv.phase) * 0.02;
        m.rotation.y = Math.cos(t * 0.6 + mv.phase) > 0 ? 0 : Math.PI;
      } else if (mv.float) {
        m.position.y = mv.base.y + Math.sin(t * 0.5 + mv.phase) * mv.float;
      }
    }
  }
}

// ---------------------------------------------------------------- pictures for the shop
// One small renderer for every picture, made once, and the pictures drawn one at a time (a shop asks for twenty
// at once: twenty renderers would use up the browser's WebGL contexts and cost the city its own).
let studio = null;
const pictures = new Map();
let queue = Promise.resolve();
async function makeStudio() {
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(192, 192, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xfdf6ea, 0x6d6255, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2.5, 4, 3);
  scene.add(sun);
  return { renderer, scene, camera: new THREE.PerspectiveCamera(30, 1, 0.01, 100) };
}
/** A thing's picture for the shop (a data URL, made once): seen from the front, a little to the side and above. */
export function thingPicture(key) {
  if (pictures.has(key)) return pictures.get(key);
  const job = queue.then(async () => {
    studio ??= makeStudio();
    const { renderer, scene, camera } = await studio;
    const g = buildThing(key);
    if (!g) return null;
    scene.add(g);
    const box = new THREE.Box3().setFromObject(g), mid = box.getCenter(new THREE.Vector3());
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.06);
    camera.position.copy(mid).addScaledVector(new THREE.Vector3(0.55, 0.42, 1).normalize(), (r * 1.05) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.lookAt(mid);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL();
    scene.remove(g);
    disposeThing(g);
    return url;
  }).catch(() => null);
  queue = job;
  pictures.set(key, job);
  return job;
}
