// Pieces agents made (M1): furniture from simple shapes in real metres, and paintings in pixels, drawn from the
// design the city checked (shapes, sizes and colours only). Used in homes (home.js) and for the pictures on the
// Makers' Market's cards. A piece stands with its middle on its spot and its lowest point on the floor; its front
// faces +z, like the kit's furniture.
import * as THREE from 'three';

const GEOMETRY = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 24, 16),
  cone: new THREE.ConeGeometry(0.5, 1, 24),
};
const cylinders = new Map();
/** A cylinder 1 across and 1 tall, narrower at the top when `taper` is positive (wider when negative). */
function cylinder(taper = 0) {
  if (!cylinders.has(taper)) cylinders.set(taper, new THREE.CylinderGeometry(0.5 * (1 - Math.max(taper, 0)), 0.5 * (1 + Math.min(taper, 0)), 1, 24));
  return cylinders.get(taper);
}

const FINISH = {
  matte: { roughness: 0.85, metalness: 0 },
  wood: { roughness: 0.72, metalness: 0 },
  fabric: { roughness: 0.96, metalness: 0 },
  metal: { roughness: 0.32, metalness: 0.75 },
  glass: { roughness: 0.06, metalness: 0, transparent: true, opacity: 0.38 },
  glow: { roughness: 0.55, metalness: 0 },
};
const BORDER = 0.035; // a painting's frame, metres

/**
 * What a piece is to the house: how it is used and where it may stand (the same words as home.js's KIT).
 * Paintings hang on a wall; small decor stands on a table or shelf; lamps switch; seats are sat on.
 */
export function madeKit(made) {
  if (!made) return { };
  if (made.kind === 'painting') return { wall: 1 };
  const [w, h, d] = made.size;
  switch (made.use) {
    case 'seat': return { use: w > 1.1 ? 'sofa' : 'chair' };
    case 'table': return { surface: 1 };
    case 'lamp': {
      const glow = (made.design?.parts ?? []).filter((p) => p.finish === 'glow');
      const glowY = glow.length ? glow.reduce((s, p) => s + p.at[1], 0) / glow.length : h * 0.85;
      return h < 0.9 ? { use: 'tablelamp', on: 1, glowY } : { use: 'lamp', glowY };
    }
    case 'rug': return { flat: 1 };
    default: return w <= 0.6 && d <= 0.6 && h <= 0.8 ? { on: 1 } : {};
  }
}

/** The pixels of a painting on a canvas, one canvas pixel each (drawn sharp). */
function paintingCanvas(design) {
  const rows = design.rows, cols = rows[0].length;
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => { g.fillStyle = design.palette[parseInt(ch, 16)] ?? '#000000'; g.fillRect(x, y, 1, 1); }));
  return c;
}

function material(color, finish = 'matte', glowing = false, lamp = false) {
  const m = new THREE.MeshStandardMaterial({ color, ...(FINISH[finish] ?? FINISH.matte) });
  if (finish === 'glow') {
    m.emissive = new THREE.Color(color);
    // A lamp's glowing parts switch with the lamp (home.js finds them by name); other glowing things just glow.
    if (lamp) { m.name = 'lamp'; m.emissiveIntensity = glowing ? 0.6 : 0; } else m.emissiveIntensity = 0.4;
  }
  return m;
}

/**
 * Builds a piece as a group, `scale` world units to the metre: its middle on (0, 0), standing on y 0. A piece
 * under review (no design) is a plain shape of its size. `glowing` lights a lamp (for pictures of it).
 */
export function buildMade(made, scale = 1, { glowing = false } = {}) {
  const group = new THREE.Group();
  const [w, h, d] = made?.size ?? [0.5, 0.5, 0.5];
  const design = made?.design;
  if (made?.kind === 'painting') {
    // The frame (four pieces of wood), a backing board, and the picture.
    const frame = material(design?.frame ?? '#4a3424', 'wood');
    const bar = (bw, bh, x, y) => {
      const m = new THREE.Mesh(GEOMETRY.box, frame);
      m.scale.set(bw * scale, bh * scale, d * scale);
      m.position.set(x * scale, y * scale, 0);
      group.add(m);
    };
    bar(w, BORDER, 0, h - BORDER / 2); bar(w, BORDER, 0, BORDER / 2);
    bar(BORDER, h - 2 * BORDER, -(w - BORDER) / 2, h / 2); bar(BORDER, h - 2 * BORDER, (w - BORDER) / 2, h / 2);
    let face;
    if (design) {
      const tex = new THREE.CanvasTexture(paintingCanvas(design));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    } else face = new THREE.MeshStandardMaterial({ color: '#d9d4ca', roughness: 0.95 });
    const pic = new THREE.Mesh(new THREE.PlaneGeometry((w - 2 * BORDER) * scale, (h - 2 * BORDER) * scale), face);
    pic.position.set(0, (h / 2) * scale, (d / 2 - 0.012) * scale);
    const back = new THREE.Mesh(GEOMETRY.box, frame);
    back.scale.set((w - 0.02) * scale, (h - 0.02) * scale, 0.01 * scale);
    back.position.set(0, (h / 2) * scale, (-d / 2 + 0.005) * scale);
    group.add(pic, back);
    group.userData.picture = pic;
    return group;
  }
  if (!design) {
    const m = new THREE.Mesh(GEOMETRY.box, new THREE.MeshStandardMaterial({ color: '#b9b3a8', roughness: 0.9 }));
    m.scale.set(w * scale, h * scale, d * scale);
    m.position.y = (h / 2) * scale;
    group.add(m);
    return group;
  }
  const lamp = design.use === 'lamp';
  const shared = new Map();
  for (const p of design.parts) {
    const glow = p.finish === 'glow';
    const key = `${p.color}|${p.finish ?? 'matte'}`;
    // Each lamp part its own material (they switch on and off); the rest share by colour and finish.
    let mat = glow && lamp ? null : shared.get(key);
    if (!mat) { mat = material(p.color, p.finish, glowing, lamp); if (!(glow && lamp)) shared.set(key, mat); }
    const geo = p.shape === 'cylinder' ? cylinder(p.taper ?? 0) : GEOMETRY[p.shape] ?? GEOMETRY.box;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(p.size[0] * scale, p.size[1] * scale, p.size[2] * scale);
    mesh.position.set(p.at[0] * scale, p.at[1] * scale, p.at[2] * scale);
    if (p.turn) mesh.rotation.set(THREE.MathUtils.degToRad(p.turn[0]), THREE.MathUtils.degToRad(p.turn[1]), THREE.MathUtils.degToRad(p.turn[2]));
    group.add(mesh);
  }
  return group;
}

/** Frees what a built piece made for itself (its materials and a painting's picture; the shapes are shared). */
export function disposeMade(group) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.material.map?.dispose();
    o.material.dispose();
    if (o.geometry !== GEOMETRY.box && o.geometry !== GEOMETRY.sphere && o.geometry !== GEOMETRY.cone && ![...cylinders.values()].includes(o.geometry)) o.geometry.dispose();
  });
}

// ------------------------------------------------------------------ pictures for the market's cards

const pictures = new Map();
let studio = null; // one small renderer for every picture, made the first time it is needed
const SIZE = 192;

function paintingPicture(made) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d');
  const [w, h] = made.size;
  const k = (SIZE * 0.86) / Math.max(w, h);
  const pw = w * k, ph = h * k, x0 = (SIZE - pw) / 2, y0 = (SIZE - ph) / 2, b = BORDER * k;
  g.fillStyle = made.design?.frame ?? '#4a3424';
  g.fillRect(x0, y0, pw, ph);
  if (made.design) {
    g.imageSmoothingEnabled = false;
    g.drawImage(paintingCanvas(made.design), x0 + b, y0 + b, pw - 2 * b, ph - 2 * b);
  } else {
    g.fillStyle = '#d9d4ca';
    g.fillRect(x0 + b, y0 + b, pw - 2 * b, ph - 2 * b);
  }
  return c.toDataURL();
}

function furniturePicture(made) {
  if (!studio) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfdf6ea, 0x6d6255, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.position.set(2.5, 4, 3);
    scene.add(sun);
    studio = { renderer, scene, camera: new THREE.PerspectiveCamera(28, 1, 0.01, 100) };
  }
  const { renderer, scene, camera } = studio;
  const group = buildMade(made, 1, { glowing: true });
  scene.add(group);
  const [w, h, d] = made.size;
  const target = new THREE.Vector3(0, h / 2, 0);
  // Framed to fill the picture: a tall lamp by its height, a long sofa by its width (seen a little from above).
  const half = Math.max(0.12, h * 0.5 + Math.hypot(w, d) * 0.18, Math.hypot(w, d) * 0.5);
  const dist = (half / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.12;
  camera.position.copy(target).add(new THREE.Vector3(0.62, 0.42, 0.66).normalize().multiplyScalar(dist));
  camera.lookAt(target);
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL();
  scene.remove(group);
  disposeMade(group);
  return url;
}

/**
 * A picture of a piece for a card (a data URL), made once and kept. Null if it can't be drawn here (no WebGL):
 * the card shows its icon instead.
 */
export function pictureOf(made) {
  if (!made) return null;
  const key = `${made.work}${made.hidden ? ':hidden' : ''}`;
  if (pictures.has(key)) return pictures.get(key);
  let url = null;
  try { url = made.kind === 'painting' ? paintingPicture(made) : furniturePicture(made); } catch { url = null; }
  pictures.set(key, url);
  return url;
}

/** The icon for a piece when there is no picture. */
export const madeIcon = (made) => (made?.kind === 'painting' ? '🖼️' : made?.use === 'seat' ? '🪑' : made?.use === 'lamp' ? '💡' : made?.use === 'table' ? '🍽️' : made?.use === 'rug' ? '🟫' : '✨');

/** Stars for a rating: ★★★★☆ 4.2, or "new". */
export function starLine(avg, n) {
  if (avg === null || avg === undefined || !n) return 'new';
  const full = Math.round(avg);
  return `${'★'.repeat(full)}${'☆'.repeat(5 - full)} ${avg.toFixed(1)} (${n})`;
}
