// Houses on the Homes street (A15 step 5): real houses, built in metres, in five styles: a cottage, a bungalow,
// a modern house, a brick townhouse and a villa. Each has proper windows (frames, sills, glass that lights at
// night), a front door with its frame and step, a porch of its own kind, roof edges with gutters, and often a
// chimney; one storey or two; and the garden its owner built. Every house picks its style and paint from its
// owner's name unless they chose, so no two neighbours look the same. The street scales them to the city
// (1 unit = 2.5 m); a home's view out of the window uses the same houses for the neighbours.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tileNoise, treeCrownGeometry } from './realism.js';

export const HOUSE_STYLES = { cottage: 'Cottage', bungalow: 'Bungalow', modern: 'Modern', townhouse: 'Townhouse', villa: 'Villa' };
const STYLES = Object.keys(HOUSE_STYLES);
const STOREY = 2.9; // floor to floor, metres

export const hashOf = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** The style of a house nobody chose one for: from its owner's name, so it never changes. */
export const styleFor = (name) => STYLES[hashOf(name) % STYLES.length];

const WALLS = ['#efe6d6', '#e9dcc4', '#ddc9a3', '#cfa98a', '#b9c4ae', '#d6d9da', '#f4f1ea', '#a65a43', '#c98a64'];
const ROOFS = ['#a4472d', '#4b535c', '#2e3133', '#6b4a32', '#8a3f2b', '#5b6e45'];
const DOORS = ['#2f7d5b', '#2c3e63', '#a83a32', '#202224', '#f2f0ea', '#6b4a32', '#e0b43c'];
/** Paint for a house nobody painted: from its owner's name too. */
export function paintFor(name) {
  const h = hashOf(`${name}#paint`);
  return { wall: WALLS[h % WALLS.length], roof: ROOFS[(h >>> 7) % ROOFS.length], door: DOORS[(h >>> 14) % DOORS.length] };
}

// ------------------------------------------------------------------ textures and materials, made once and shared

let tex = null;
function canvasTex(w, h, metres, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(1 / metres[0], 1 / metres[1]); // the geometry's texture coordinates are in metres
  return t;
}
function grain(g, w, h, amp, seed) {
  const n = tileNoise(64, 4, seed);
  const img = g.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (n[(y % 64) * 64 + (x % 64)] - 0.5) * amp + (Math.random() - 0.5) * amp * 0.35;
    const i = (y * w + x) * 4;
    img.data[i] += v; img.data[i + 1] += v; img.data[i + 2] += v;
  }
  g.putImageData(img, 0, 0);
}
function textures() {
  if (tex) return tex;
  tex = {
    // Render: nearly white (the paint colour tints it), with a soft trowelled grain.
    plaster: canvasTex(128, 128, [2, 2], (g, w, h) => { g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h); grain(g, w, h, 14, 31); }),
    // Brick: courses of 6.5 cm, bricks 23 cm, each a little different; light mortar.
    brick: canvasTex(256, 256, [1, 1], (g, w, h) => {
      g.fillStyle = '#ece8e2'; g.fillRect(0, 0, w, h);
      const ch = 16, bw = 60;
      for (let r = 0; r < h / ch; r++) for (let k = -1; k < w / bw + 1; k++) {
        const x = k * bw + (r % 2 ? bw / 2 : 0), l = 150 + ((k * 53 + r * 29) % 7) * 11;
        g.fillStyle = `rgb(${l},${l - 6},${l - 10})`;
        g.fillRect(x + 2, r * ch + 2, bw - 3, ch - 3);
      }
      grain(g, w, h, 18, 7);
    }),
    // Weatherboards (the cottage): 18 cm boards, each with a shadow under its lip.
    siding: canvasTex(64, 128, [0.7, 0.72], (g, w, h) => {
      g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const y = i * 32;
        const sh = g.createLinearGradient(0, y, 0, y + 32);
        sh.addColorStop(0, 'rgba(0,0,0,0.22)'); sh.addColorStop(0.12, 'rgba(0,0,0,0.04)'); sh.addColorStop(1, 'rgba(255,255,255,0.06)');
        g.fillStyle = sh; g.fillRect(0, y, w, 32);
      }
      grain(g, w, h, 8, 13);
    }),
    // Roof tiles: rows of 25 cm up the slope, joints offset row by row, each tile a little lighter or darker.
    tiles: canvasTex(256, 256, [1.2, 1.0], (g, w, h) => {
      g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, w, h);
      const rh = 64, tw = 52;
      for (let r = 0; r < h / rh; r++) for (let k = -1; k < w / tw + 1; k++) {
        const x = k * tw + (r % 2 ? tw / 2 : 0), l = 196 + ((k * 37 + r * 17) % 6) * 9;
        const gr = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
        gr.addColorStop(0, `rgb(${l - 40},${l - 40},${l - 40})`); gr.addColorStop(0.25, `rgb(${l},${l},${l})`); gr.addColorStop(1, `rgb(${l - 12},${l - 12},${l - 12})`);
        g.fillStyle = gr; g.fillRect(x + 1, r * rh, tw - 2, rh);
      }
      grain(g, w, h, 14, 19);
    }),
    // Timber cladding (the modern house): vertical boards in warm wood.
    wood: canvasTex(128, 128, [0.9, 2], (g, w, h) => {
      for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(${26 + (i % 3) * 3}, ${38 + (i * 7) % 10}%, ${36 + (i * 11) % 9}%)`; g.fillRect(i * 16, 0, 16, h); g.fillStyle = 'rgba(20,10,4,0.45)'; g.fillRect(i * 16, 0, 1.5, h); }
      grain(g, w, h, 16, 23);
    }),
    // Stone for plinths, walls and steps.
    stone: canvasTex(128, 128, [1.2, 1.2], (g, w, h) => {
      g.fillStyle = '#9a958c'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { const l = 140 + ((r * 3 + k * 5) % 5) * 10; g.fillStyle = `rgb(${l},${l - 4},${l - 10})`; g.fillRect(k * 43 + (r % 2) * 20 + 2, r * 32 + 2, 40, 28); }
      grain(g, w, h, 22, 5);
    }),
    paving: canvasTex(128, 128, [1.2, 1.2], (g, w, h) => {
      g.fillStyle = '#8d877c'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 2; r++) for (let k = 0; k < 2; k++) { const l = 176 + ((r + k * 2) % 3) * 8; g.fillStyle = `rgb(${l},${l - 6},${l - 14})`; g.fillRect(k * 64 + 2, r * 64 + 2, 60, 60); }
      grain(g, w, h, 12, 9);
    }),
    leaves: canvasTex(64, 64, [1, 1], (g, w, h) => { g.fillStyle = '#3f5f2c'; g.fillRect(0, 0, w, h); grain(g, w, h, 60, 41); }),
  };
  return tex;
}

const mats = new Map();
/** A shared material: a texture (or none) tinted a colour. */
function mat(kind, color, extra = {}) {
  const key = `${kind}|${color}|${JSON.stringify(extra)}`;
  if (!mats.has(key)) {
    const t = textures();
    const rough = { plaster: 0.92, brick: 0.9, siding: 0.8, tiles: 0.78, wood: 0.7, stone: 0.95, paving: 0.92, leaves: 0.95 }[kind] ?? 0.6;
    const m = new THREE.MeshStandardMaterial({ color, map: t[kind] ?? null, roughness: rough, metalness: 0, ...extra });
    m.userData.shared = true; // createParts joins it with others that differ only in colour
    mats.set(key, m);
  }
  return mats.get(key);
}

/**
 * Pieces that differ only in colour are drawn as one (C3: a house was 12 to 22 draws, one per colour): the colour
 * moves into the shape's corners, and every house shares one material per kind of surface. Roughness is kept
 * to a tenth.
 */
const families = new Map();
function familyOf(m) {
  const rough = Math.round(m.roughness * 10) / 10;
  const key = `${m.map?.uuid ?? ''}|${rough}|${m.metalness}|${m.transparent}|${m.opacity}|${m.side}|${m.depthWrite}`;
  let f = families.get(key);
  if (!f) {
    f = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: m.map, roughness: rough, metalness: m.metalness, transparent: m.transparent, opacity: m.opacity, side: m.side, depthWrite: m.depthWrite });
    f.userData.family = true;
    families.set(key, f);
  }
  return f;
}
/** A material of its own (not shared), for a house whose paint changes while you look at it. */
export function textureMaterial(kind, color, extra = {}) {
  const t = textures();
  return new THREE.MeshStandardMaterial({ color, map: t[kind] ?? null, roughness: 0.8, metalness: 0, ...extra });
}
const GLASS = () => mat('none', '#bfd9e6', { roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.42, depthWrite: false });

// ------------------------------------------------------------------ geometry: boxes, faces and beams, merged per material

/** Texture coordinates in metres, projected from whichever axis a face looks along (walls line up from box to box). */
function metricUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i), p.getY(i));
    else if (ay >= az) uv.setXY(i, p.getX(i), p.getZ(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  uv.needsUpdate = true;
}

/** Collects boxes and faces by material, then merges each material into one mesh (a house is a handful of draws). */
export function createParts() {
  const byMat = new Map();
  const add = (m, geo) => { const g = geo.index ? geo.toNonIndexed() : geo; if (!byMat.has(m)) byMat.set(m, []); byMat.get(m).push(g); return g; };
  return {
    add,
    /** A box from (x0, y0, z0) to (x1, y1, z1), metres. */
    box(m, x0, x1, y0, y1, z0, z1) {
      const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      metricUV(g);
      return add(m, g);
    },
    /** A flat face through points given anticlockwise as seen from outside; `wall` maps its texture like a wall's. */
    face(m, pts, wall = false) {
      const v = pts.map((p) => new THREE.Vector3(...p));
      const pos = [], uvs = [];
      const n = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0])).normalize();
      const u = v[1].clone().sub(v[0]).normalize(), w = new THREE.Vector3().crossVectors(n, u);
      const uvOf = (p) => {
        if (!wall) { const d = p.clone().sub(v[0]); return [d.dot(u), d.dot(w)]; }
        return Math.abs(n.x) > Math.abs(n.z) ? [p.z, p.y] : [p.x, p.y];
      };
      for (let i = 1; i < v.length - 1; i++) for (const p of [v[0], v[i], v[i + 1]]) { pos.push(p.x, p.y, p.z); uvs.push(...uvOf(p)); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.computeVertexNormals();
      return add(m, g);
    },
    /** A beam from a to b, w wide and h deep (h measured toward `up`): rafters, barge boards, sloping roofs. */
    beam(m, a, b, w, h, up = [0, 1, 0]) {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
      const x = B.clone().sub(A), len = x.length();
      x.normalize();
      const U = new THREE.Vector3(...up);
      const y = U.sub(x.clone().multiplyScalar(U.dot(x))).normalize();
      const z = new THREE.Vector3().crossVectors(x, y);
      const g = new THREE.BoxGeometry(len, h, w);
      metricUV(g);
      g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.add(B).multiplyScalar(0.5)));
      return add(m, g);
    },
    /** Something round (a column, a post, a pot): any geometry, moved into place. */
    shape(m, geo, x, y, z) { geo.translate(x, y, z); if (geo.attributes.uv) metricUV(geo); return add(m, geo); },
    /**
     * One mesh per material, into the group; the shared materials (mat()) are joined by kind of surface, their
     * colour in the corners. `shadows`: true for all; 'big' for only the textured surfaces (walls, roofs, stone,
     * timber), so the small painted details (trims, frames, doors, gutters, flowers) cast none.
     */
    into(group, { shadows = true } = {}) {
      const byFamily = new Map();
      for (const [m, list] of byMat) {
        const target = m.userData.shared ? familyOf(m) : m;
        for (const g of list) {
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          if (target !== m) {
            const n = g.attributes.position.count, c = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { c[i * 3] = m.color.r; c[i * 3 + 1] = m.color.g; c[i * 3 + 2] = m.color.b; }
            g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
          }
        }
        if (!byFamily.has(target)) byFamily.set(target, []);
        byFamily.get(target).push(...list);
      }
      for (const [m, list] of byFamily) {
        const mesh = new THREE.Mesh(mergeGeometries(list), m);
        mesh.castShadow = !m.transparent && (shadows === 'big' ? !!m.map : !!shadows);
        mesh.receiveShadow = true;
        group.add(mesh);
        list.forEach((g) => g.dispose());
      }
      byMat.clear();
    },
  };
}

// ------------------------------------------------------------------ roofs

const RAD = Math.PI / 180;
/**
 * A roof over the walls from x0..x1, z0..z1 whose tops are at y: 'gable' (ridge along x, the gable ends painted
 * like the walls), 'front' (a gable facing the street), 'hip' (sloping on all four sides) or 'flat' (with a parapet).
 * Returns the height of its top.
 */
export function addRoof(parts, { kind, x0, x1, z0, z1, y, pitch = 35, over = 0.4, roofMat, wallMat, trimMat, gutterMat }) {
  const t = Math.tan(pitch * RAD);
  if (kind === 'flat') {
    parts.box(roofMat, x0 - 0.12, x1 + 0.12, y, y + 0.22, z0 - 0.12, z1 + 0.12);
    // A parapet with a coping along the edges.
    for (const [a, b, c, d] of [[x0 - 0.12, x1 + 0.12, z1 - 0.06, z1 + 0.12], [x0 - 0.12, x1 + 0.12, z0 - 0.12, z0 + 0.06], [x0 - 0.12, x0 + 0.06, z0, z1], [x1 - 0.06, x1 + 0.12, z0, z1]]) {
      parts.box(wallMat, a, b, y + 0.22, y + 0.5, c, d);
      parts.box(trimMat, a - 0.03, b + 0.03, y + 0.5, y + 0.56, c - 0.03, d + 0.03);
    }
    return y + 0.56;
  }
  // Ridge across the street ('front') is the same roof turned: build it with x and z swapped, then swap back.
  const swap = kind === 'front';
  const P = swap ? ([a, b, c]) => [c, b, a] : (p) => p;
  const pts = (list) => (swap ? list.map(P).reverse() : list); // swapping mirrors, so the faces turn round too
  const [ax0, ax1, az0, az1] = swap ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
  const hd = (az1 - az0) / 2, zc = (az0 + az1) / 2;
  const ex0 = ax0 - over, ex1 = ax1 + over, ez0 = az0 - over, ez1 = az1 + over;
  const ye = y - over * t, rise = (hd + over) * t, yr = ye + rise;
  if (kind === 'hip') {
    const hw = (ex1 - ex0) / 2, xc = (ex0 + ex1) / 2;
    const run = Math.min(hd + over, hw);
    const rx0 = Math.min(xc, ex0 + run), rx1 = Math.max(xc, ex1 - run);
    parts.face(roofMat, pts([[ex0, ye, ez1], [ex1, ye, ez1], [rx1, yr, zc], [rx0, yr, zc]]));
    parts.face(roofMat, pts([[ex1, ye, ez0], [ex0, ye, ez0], [rx0, yr, zc], [rx1, yr, zc]]));
    parts.face(roofMat, pts([[ex0, ye, ez0], [ex0, ye, ez1], [rx0, yr, zc]]));
    parts.face(roofMat, pts([[ex1, ye, ez1], [ex1, ye, ez0], [rx1, yr, zc]]));
    // The soffit under the eaves, and a fascia board round them.
    parts.face(trimMat, pts([[ex0, ye, ez0], [ex1, ye, ez0], [ex1, ye, ez1], [ex0, ye, ez1]]));
    for (const [a, b] of [[[ex0, ez1], [ex1, ez1]], [[ex1, ez0], [ex0, ez0]], [[ex0, ez0], [ex0, ez1]], [[ex1, ez1], [ex1, ez0]]]) parts.beam(trimMat, P([a[0], ye - 0.08, a[1]]), P([b[0], ye - 0.08, b[1]]), 0.05, 0.2);
    // A ridge cap and hip caps.
    parts.beam(roofMat, P([rx0, yr + 0.03, zc]), P([rx1, yr + 0.03, zc]), 0.22, 0.08);
    for (const [cx, cz] of [[ex0, ez0], [ex0, ez1], [ex1, ez0], [ex1, ez1]]) parts.beam(roofMat, P([cx, ye + 0.03, cz]), P([cx < xc ? rx0 : rx1, yr + 0.03, zc]), 0.16, 0.06);
  } else {
    parts.face(roofMat, pts([[ex0, ye, ez1], [ex1, ye, ez1], [ex1, yr, zc], [ex0, yr, zc]]));
    parts.face(roofMat, pts([[ex1, ye, ez0], [ex0, ye, ez0], [ex0, yr, zc], [ex1, yr, zc]]));
    // Under the overhang, the slopes seen from below (the roof boards).
    parts.face(trimMat, pts([[ex1, ye - 0.01, ez1], [ex0, ye - 0.01, ez1], [ex0, yr - 0.01, zc], [ex1, yr - 0.01, zc]]));
    parts.face(trimMat, pts([[ex0, ye - 0.01, ez0], [ex1, ye - 0.01, ez0], [ex1, yr - 0.01, zc], [ex0, yr - 0.01, zc]]));
    // The gable ends: wall up to the ridge, and barge boards along the slopes.
    const yw = y + hd * t;
    parts.face(wallMat, pts([[ax0, y, az0], [ax0, y, az1], [ax0, yw, zc]]), true);
    parts.face(wallMat, pts([[ax1, y, az1], [ax1, y, az0], [ax1, yw, zc]]), true);
    for (const x of [ex0, ex1]) for (const ez of [ez0, ez1]) parts.beam(trimMat, P([x, ye - 0.06, ez]), P([x, yr - 0.06, zc]), 0.06, 0.24);
    parts.beam(roofMat, P([ex0, yr + 0.04, zc]), P([ex1, yr + 0.04, zc]), 0.26, 0.1);
    for (const ez of [ez0, ez1]) parts.beam(trimMat, P([ex0, ye - 0.08, ez]), P([ex1, ye - 0.08, ez]), 0.05, 0.2);
  }
  // Gutters along the low edges, and a downpipe at two corners.
  if (gutterMat) {
    for (const ez of [ez0, ez1]) parts.beam(gutterMat, P([ex0, ye - 0.16, ez + Math.sign(ez - zc) * 0.06]), P([ex1, ye - 0.16, ez + Math.sign(ez - zc) * 0.06]), 0.12, 0.1);
    for (const [px, pz] of [[ax0 + 0.15, az1 + 0.08], [ax1 - 0.15, az0 - 0.08]]) parts.beam(gutterMat, P([px, 0.1, pz]), P([px, ye - 0.16, pz]), 0.07, 0.07, swap ? [1, 0, 0] : [0, 0, 1]);
  }
  return yr + 0.1;
}

// ------------------------------------------------------------------ the house

// Sizes in metres. The street's plots are 12 m wide and two rows share 8 m back to back, so houses are wide
// and shallow, like a terrace's: about 7 m across and 3.8 m deep, one storey or two.
const SPEC = {
  cottage: { w: 7.0, d: 3.8, roof: 'gable', pitch: 42, over: 0.35, walls: 'siding', chimney: [1, -0.2] },
  bungalow: { w: 7.6, d: 3.8, roof: 'hip', pitch: 24, over: 0.5, walls: 'plaster', chimney: [-0.45, -0.35] },
  modern: { w: 7.4, d: 3.8, roof: 'flat', walls: 'plaster' },
  townhouse: { w: 6.4, d: 3.8, roof: 'front', pitch: 38, over: 0.3, walls: 'brick', chimney: [-0.55, -0.6] },
  villa: { w: 7.6, d: 3.8, roof: 'hip', pitch: 22, over: 0.6, walls: 'plaster' },
};

/**
 * Builds a house in metres, its front (and front door) toward +z, the middle of its front wall's foot at
 * (0, 0, d/2). `look`: { style, storeys, wall, roof, door, wing, fence, flowers, lights, patio, tree, flag };
 * `windowMat`: the glass that lights up at night (each house its own, so lights flicker one at a time).
 * Returns a group with userData: { half: [w/2, d/2], wingW, top, front, windows, silhouette, flag }.
 */
export function buildStreetHouse(look, { windowMat, size = 1 } = {}) {
  const style = HOUSE_STYLES[look.style] ? look.style : 'cottage';
  const S = SPEC[style];
  const storeys = look.storeys === 2 ? 2 : 1;
  const hw = (S.w * size) / 2, hd = (S.d * size) / 2;
  const H = STOREY * storeys + 0.1;
  const group = new THREE.Group();
  const parts = createParts();
  const glassParts = createParts();
  const wallMat = mat(S.walls, look.wall ?? '#efe6d6');
  const trimHex = style === 'modern' ? '#2b2f33' : '#f4f1ea';
  const trimMat = mat('none', trimHex, { roughness: 0.5 });
  const roofMat = mat(style === 'modern' ? 'none' : 'tiles', look.roof ?? '#a4472d', { side: THREE.DoubleSide, ...(style === 'modern' ? { roughness: 0.9 } : {}) });
  const doorMat = mat('none', look.door ?? '#2f7d5b', { roughness: 0.45 });
  const metal = mat('none', '#3a3f44', { roughness: 0.35, metalness: 0.6 });
  const stone = mat('stone', '#d8d2c6');
  const gutter = mat('none', style === 'villa' || style === 'cottage' ? '#f1eee8' : '#3a3f44', { roughness: 0.5 });
  const glow = windowMat ?? mat('none', '#1c2a33', { roughness: 0.1 });
  const windows = [];
  const front = hd;

  // Walls on a plinth, with a band between the storeys.
  parts.box(wallMat, -hw, hw, 0, H, -hd, hd);
  parts.box(style === 'bungalow' ? mat('brick', '#a65a43') : stone, -hw - 0.04, hw + 0.04, 0, 0.38, -hd - 0.04, hd + 0.04);
  if (storeys === 2 && style !== 'modern') parts.box(trimMat, -hw - 0.03, hw + 0.03, STOREY - 0.05, STOREY + 0.1, -hd - 0.03, hd + 0.03);
  if (style === 'cottage' || style === 'bungalow') for (const x of [-hw, hw]) for (const z of [-hd, hd]) parts.box(trimMat, x - 0.08, x + 0.08, 0.38, H, z - 0.08, z + 0.08);

  /**
   * A window on a wall ('front', 'back', 'left', 'right') at u along it (from the middle, as seen from outside),
   * sill to top: a frame, glass, glazing bars, a sill; shutters, a lintel or an arched top by style.
   */
  const win = (side, u, sill, top, w, opt = {}) => {
    const out = side === 'front' || side === 'right' ? 1 : -1;
    const alongX = side === 'front' || side === 'back';
    const at = alongX ? hd : hw;
    const uu = side === 'back' || side === 'left' ? -u : u; // seen from outside
    const dz = opt.out ?? 0; // a window set on cladding stands out with it
    const B = (m, u0, u1, y0, y1, d0, d1) => (alongX
      ? parts.box(m, uu + u0, uu + u1, y0, y1, out * (at + dz + d0), out * (at + dz + d1))
      : parts.box(m, out * (at + dz + d0), out * (at + dz + d1), y0, y1, uu + u0, uu + u1));
    const G = (u0, u1, y0, y1) => (alongX
      ? glassParts.box(glow, uu + u0, uu + u1, y0, y1, out * (at + dz + 0.004), out * (at + dz + 0.016))
      : glassParts.box(glow, out * (at + dz + 0.004), out * (at + dz + 0.016), y0, y1, uu + u0, uu + u1));
    const f = style === 'modern' ? 0.05 : 0.07, frame = opt.frame ?? trimMat;
    const h = top - sill;
    G(-w / 2 + f, w / 2 - f, sill + f, top - f);
    B(frame, -w / 2, w / 2, sill, sill + f, 0, 0.05);
    B(frame, -w / 2, w / 2, top - f, top, 0, 0.05);
    B(frame, -w / 2, -w / 2 + f, sill, top, 0, 0.05);
    B(frame, w / 2 - f, w / 2, sill, top, 0, 0.05);
    if (!opt.plain && style !== 'modern') {
      if (w > 0.8) B(frame, -0.025, 0.025, sill, top, 0, 0.035);
      B(frame, -w / 2, w / 2, sill + h * (style === 'villa' ? 0.62 : 0.6) - 0.02, sill + h * (style === 'villa' ? 0.62 : 0.6) + 0.02, 0, 0.035);
    }
    // The sill sticks out to shed the rain.
    if (sill > 0.2) B(style === 'townhouse' ? stone : trimMat, -w / 2 - 0.08, w / 2 + 0.08, sill - 0.06, sill + 0.01, 0, 0.12);
    if (style === 'townhouse') B(stone, -w / 2 - 0.12, w / 2 + 0.12, top, top + 0.2, 0, 0.04);
    if (opt.shutters) for (const s of [-1, 1]) B(doorMat, s > 0 ? w / 2 + 0.04 : -w / 2 - 0.04 - w * 0.45, s > 0 ? w / 2 + 0.04 + w * 0.45 : -w / 2 - 0.04, sill, top, 0, 0.04);
    if (opt.box) {
      // A window box of flowers.
      B(mat('wood', '#ffffff'), -w / 2, w / 2, sill - 0.3, sill - 0.06, 0.06, 0.3);
      const cols = ['#d94f6a', '#f2c14e', '#ffffff', '#9b6fd1'];
      for (let k = 0; k < 6; k++) B(mat('none', cols[k % 4], { roughness: 0.7 }), -w / 2 + 0.08 + k * (w - 0.16) / 6, -w / 2 + 0.16 + k * (w - 0.16) / 6, sill - 0.06, sill + 0.06, 0.12, 0.24);
    }
    if (opt.arch) {
      // An arched top: a half-round of glass in a half-round frame.
      const r = w / 2;
      const semi = new THREE.CircleGeometry(r - f, 16, 0, Math.PI);
      const ring = new THREE.TorusGeometry(r - f / 2, f / 2, 6, 16, Math.PI);
      for (const g of [semi, ring]) {
        if (!alongX) g.rotateY(Math.PI / 2 * out);
        else if (out < 0) g.rotateY(Math.PI);
      }
      const px = alongX ? uu : out * (at + 0.012), pz = alongX ? out * (at + 0.012) : uu;
      glassParts.shape(glow, semi, px, top, pz);
      parts.shape(frame, ring, alongX ? uu : out * (at + 0.03), top, alongX ? out * (at + 0.03) : uu);
    }
    const centre = alongX ? new THREE.Vector3(uu, (sill + top) / 2, out * (at + 0.02)) : new THREE.Vector3(out * (at + 0.02), (sill + top) / 2, uu);
    windows.push({ side, centre, sill, top, w });
  };

  // ---- the front door: frame, door, panels, handle, step; a fanlight over it on the townhouse and villa
  const doorW = style === 'villa' ? 1.25 : 1.0, doorH = 2.15;
  const D = (m, x0, x1, y0, y1, d0, d1) => parts.box(m, x0, x1, y0, y1, front + d0, front + d1);
  D(trimMat, -doorW / 2 - 0.1, doorW / 2 + 0.1, 0.05, doorH + 0.1, 0, 0.06);
  D(doorMat, -doorW / 2, doorW / 2, 0.05, doorH, 0.04, 0.09);
  for (const [y0, y1] of [[0.3, 1.0], [1.2, 1.95]]) for (const s of style === 'modern' ? [] : [-1, 1]) D(doorMat, s < 0 ? -doorW / 2 + 0.1 : 0.06, s < 0 ? -0.06 : doorW / 2 - 0.1, y0, y1, 0.09, 0.11);
  if (style === 'modern') D(metal, doorW / 2 - 0.16, doorW / 2 - 0.12, 0.7, 1.6, 0.09, 0.16);
  else D(metal, doorW / 2 - 0.18, doorW / 2 - 0.1, 1.02, 1.08, 0.09, 0.15);
  if (style === 'townhouse') {
    glassParts.box(glow, -doorW / 2 + 0.05, doorW / 2 - 0.05, doorH + 0.14, doorH + 0.5, front + 0.004, front + 0.016);
    D(trimMat, -doorW / 2 - 0.1, doorW / 2 + 0.1, doorH + 0.1, doorH + 0.16, 0, 0.06);
    D(trimMat, -doorW / 2 - 0.1, doorW / 2 + 0.1, doorH + 0.5, doorH + 0.6, 0, 0.08);
  }
  D(stone, -doorW / 2 - 0.35, doorW / 2 + 0.35, 0, 0.06, 0, 0.6); // the step, nearly flush, so whoever stands there stands on it

  // ---- windows by style
  const wx = Math.min(hw - 1.0, hw * 0.56);
  const upper = (sill, top, w, opt) => { if (storeys === 2) for (const u of [-wx, 0, wx]) win('front', u, STOREY + sill, STOREY + top, w, opt); };
  if (style === 'cottage') {
    for (const u of [-wx, wx]) win('front', u, 0.9, 2.15, 1.1, { shutters: true, box: true });
    upper(0.9, 2.1, 0.9, { shutters: true });
  } else if (style === 'bungalow') {
    for (const u of [-wx, wx]) win('front', u, 0.85, 2.2, 1.5);
    upper(0.9, 2.1, 1.2);
  } else if (style === 'modern') {
    win('front', -wx + 0.2, 0.35, 2.5, 2.3, { plain: true });
    win('front', Math.min(hw - 0.6, wx + 0.35), 0.6, 2.4, 0.55, { plain: true, out: 0.05 });
    if (storeys === 2) win('front', 0, STOREY + 0.9, STOREY + 2.0, hw * 1.6, { plain: true });
    // Timber cladding on the right of the front, and a flat canopy over the door.
    parts.box(mat('wood', '#ffffff'), 0.75, hw + 0.02, 0.38, storeys === 2 ? STOREY : H, front, front + 0.05);
    parts.box(mat('none', '#2b2f33', { roughness: 0.6 }), -1.3, 1.3, 2.45, 2.6, front, front + 1.3);
  } else if (style === 'townhouse') {
    win('front', -wx, 0.8, 2.3, 0.95);
    upper(0.8, 2.2, 0.95);
    // A bay window on the right: three windows in a box that steps out, under its own little roof.
    const bx0 = 0.85, bx1 = Math.min(hw - 0.25, 2.9), bz = 0.6;
    parts.box(wallMat, bx0, bx1, 0, 0.9, front, front + bz);
    parts.box(stone, bx0 - 0.04, bx1 + 0.04, 0, 0.38, front, front + bz + 0.04);
    glassParts.box(glow, bx0 + 0.08, bx1 - 0.08, 0.98, 2.2, front + bz - 0.01, front + bz + 0.005);
    for (const x of [bx0 - 0.006, bx1 - 0.004]) glassParts.box(glow, x, x + 0.01, 0.98, 2.2, front + 0.06, front + bz - 0.06);
    for (const k of [0, 1 / 3, 2 / 3, 1]) { const x = bx0 + (bx1 - bx0) * k; parts.box(trimMat, x - 0.04, x + 0.04, 0.9, 2.3, front + bz - 0.04, front + bz + 0.03); }
    for (const x of [bx0, bx1]) parts.box(trimMat, x - 0.04, x + 0.04, 0.9, 2.3, front, front + 0.08);
    parts.box(trimMat, bx0, bx1, 0.9, 0.98, front, front + bz + 0.04);
    parts.box(trimMat, bx0, bx1, 2.2, 2.32, front, front + bz + 0.04);
    addRoof(parts, { kind: 'flat', x0: bx0, x1: bx1, z0: front, z1: front + bz, y: 2.32, roofMat: mat('none', look.roof ?? '#4b535c', { roughness: 0.7 }), wallMat: trimMat, trimMat });
    windows.push({ side: 'front', centre: new THREE.Vector3((bx0 + bx1) / 2, 1.6, front + bz + 0.01), sill: 0.98, top: 2.2, w: bx1 - bx0 });
    // A hood over the door on two brackets.
    D(trimMat, -0.75, 0.75, 2.62, 2.72, 0, 0.55);
    for (const x of [-0.65, 0.6]) D(trimMat, x, x + 0.05, 2.3, 2.62, 0, 0.45);
  } else {
    for (const u of [-wx, wx]) win('front', u, 0.7, 1.85, 1.0, { arch: true });
    if (storeys === 2) for (const u of [-wx, wx]) win('front', u, STOREY + 0.6, STOREY + 1.7, 0.9, { arch: true });
  }
  // Windows round the sides and the back.
  const backW = style === 'modern' ? 1.8 : 1.1;
  for (let s = 0; s < storeys; s++) {
    const y = s * STOREY;
    for (const u of [-wx * 0.8, wx * 0.8]) win('back', u, y + 0.9, y + 2.1, backW, { plain: style === 'modern' });
    for (const side of ['left', 'right']) win(side, 0, y + 1.0, y + 2.1, style === 'modern' ? 1.4 : 0.8, { plain: style === 'modern' });
  }

  // ---- porches
  if (style === 'cottage') {
    // A little gabled porch on two posts.
    for (const x of [-0.85, 0.85]) parts.box(trimMat, x - 0.06, x + 0.06, 0.05, 2.45, front + 1.15, front + 1.27);
    addRoof(parts, { kind: 'front', x0: -0.95, x1: 0.95, z0: front, z1: front + 1.3, y: 2.45, pitch: 40, over: 0.12, roofMat, wallMat: trimMat, trimMat });
  } else if (style === 'bungalow') {
    // A veranda the width of the house: posts and a lean-to roof.
    const vd = 1.6;
    for (const x of [-hw + 0.15, -hw / 3, hw / 3, hw - 0.15]) parts.box(trimMat, x - 0.08, x + 0.08, 0.05, 2.5, front + vd - 0.16, front + vd);
    parts.box(trimMat, -hw - 0.05, hw + 0.05, 2.36, 2.5, front + vd - 0.18, front + vd + 0.02);
    parts.beam(roofMat, [0, Math.min(H, 2.95) - 0.05, front], [0, 2.48, front + vd + 0.3], 2 * hw + 0.3, 0.08);
    parts.box(mat('paving', '#ffffff'), -hw, hw, 0, 0.025, front, front + vd);
  } else if (style === 'villa') {
    // A portico: two columns and a flat top with a cornice (a balcony with a rail when there is an upper floor).
    const col = mat('plaster', '#f6f3ec');
    for (const x of [-1.05, 1.05]) {
      parts.shape(col, new THREE.CylinderGeometry(0.14, 0.16, 2.3, 14), x, 0.1 + 1.15, front + 1.35);
      parts.box(col, x - 0.22, x + 0.22, 0.02, 0.14, front + 1.13, front + 1.57);
    }
    parts.box(col, -1.45, 1.45, 2.4, 2.64, front, front + 1.6);
    parts.box(trimMat, -1.52, 1.52, 2.64, 2.72, front, front + 1.67);
    if (storeys === 2) {
      for (let k = 0; k <= 14; k++) parts.box(col, -1.4 + k * 0.2 - 0.03, -1.4 + k * 0.2 + 0.03, 2.72, 3.6, front + 1.52, front + 1.58);
      parts.box(col, -1.48, 1.48, 3.6, 3.68, front + 1.48, front + 1.62);
    }
    parts.box(mat('paving', '#ffffff'), -1.45, 1.45, 0, 0.03, front, front + 1.6);
  }

  // ---- the roof, and a chimney
  const top = addRoof(parts, { kind: S.roof, x0: -hw, x1: hw, z0: -hd, z1: hd, y: H, pitch: S.pitch, over: S.over, roofMat, wallMat, trimMat, gutterMat: gutter });
  if (S.chimney) {
    const [cx, cz] = S.chimney;
    const x = cx * hw, z = cz * hd;
    const brick = mat('brick', '#a65a43');
    parts.box(brick, x - 0.3, x + 0.3, H - 0.5, top + 0.5, z - 0.3, z + 0.3);
    parts.box(stone, x - 0.36, x + 0.36, top + 0.5, top + 0.6, z - 0.36, z + 0.36);
    for (const dx of [-0.12, 0.12]) parts.shape(mat('none', '#8a4b36', { roughness: 0.8 }), new THREE.CylinderGeometry(0.07, 0.08, 0.3, 8), x + dx, top + 0.75, z);
  }

  // ---- the glass sunroom on the west (left as you face the house), as tall as the house once the stairs climb in it
  let wingW = 0;
  if (look.wing) {
    wingW = 2.6;
    const x0 = -hw - wingW, x1 = -hw, z0 = front - 3.2, z1 = front;
    const wh = storeys === 2 ? H : 2.8;
    const white = mat('none', '#f4f2ee', { roughness: 0.4 });
    parts.box(wallMat, x0, x1, 0, 0.5, z0, z1);
    const glass = GLASS();
    glassParts.box(glass, x0 + 0.05, x1, 0.5, wh - 0.12, z1 - 0.03, z1 - 0.01);
    glassParts.box(glass, x0 + 0.01, x0 + 0.03, 0.5, wh - 0.12, z0, z1);
    glassParts.box(glass, x0 + 0.05, x1, 0.5, wh - 0.12, z0 + 0.01, z0 + 0.03);
    for (let k = 0; k <= 3; k++) { const x = x0 + (wingW * k) / 3; for (const z of [z0, z1]) parts.box(white, x - 0.05, x + 0.05, 0.5, wh, z - 0.05, z + 0.05); }
    for (let k = 1; k < 3; k++) { const z = z0 + (3.2 * k) / 3; parts.box(white, x0 - 0.05, x0 + 0.05, 0.5, wh, z - 0.05, z + 0.05); }
    parts.box(white, x0 - 0.1, x1, wh - 0.14, wh, z0 - 0.1, z1 + 0.1);
    glassParts.box(glass, x0, x1, wh - 0.02, wh, z0, z1);
    if (storeys === 2) parts.box(white, x0 - 0.05, x1, STOREY - 0.08, STOREY + 0.04, z0 - 0.05, z1 + 0.05);
  }

  // ---- the garden, in front and beside the house (behind it, the next row's back wall): a path always; a
  // fence with a gate, flowers, lamps, a patio at the side and a tree once built
  const paving = mat('paving', '#ffffff');
  parts.box(paving, -0.65, 0.65, 0, 0.02, front + 0.6, front + 2.2);
  if (look.fence) {
    const lx = -hw - (look.wing ? wingW + 0.25 : 0.9), rx = hw + (look.patio ? 2.2 : 0.9), fz = front + 1.8, back = -hd + 0.1;
    const lines = [[lx, -0.9, fz, fz], [0.9, rx, fz, fz], [lx, lx, back, fz], [rx, rx, back, fz]];
    for (const [x0, x1, z0, z1] of lines) {
      const alongX = z0 === z1;
      if (look.fence === 'hedge') parts.box(mat('leaves', '#ffffff'), x0 - 0.3, x1 + 0.3, 0, 1.15, z0 - 0.3, z1 + 0.3);
      else if (look.fence === 'stone') parts.box(mat('stone', '#ffffff'), x0 - 0.15, x1 + 0.15, 0, 0.85, z0 - 0.15, z1 + 0.15);
      else {
        const white = mat('none', '#f4f2ee', { roughness: 0.6 });
        for (const y of [0.32, 0.72]) parts.box(white, x0 - 0.02, x1 + 0.02, y, y + 0.07, z0 - 0.02, z1 + 0.02);
        const len = alongX ? x1 - x0 : z1 - z0;
        for (let k = 0; k <= len / 0.16; k++) { const u = (alongX ? x0 : z0) + k * 0.16; if (alongX) parts.box(white, u - 0.035, u + 0.035, 0, 0.95, z0 + 0.03, z0 + 0.06); else parts.box(white, x0 + 0.03, x0 + 0.06, 0, 0.95, u - 0.035, u + 0.035); }
      }
    }
  }
  if (look.flowers) {
    const soil = mat('none', '#4b3a2a', { roughness: 1 }), leaf = mat('none', '#3f6b30', { roughness: 0.9 });
    const cols = ['#d94f6a', '#f2c14e', '#ffffff', '#9b6fd1', '#f08a4b'].map((c) => mat('none', c, { roughness: 0.7 }));
    for (const [x0, x1] of [[-hw + 0.2, -0.9], [0.9, hw - 0.2]]) {
      if (style === 'townhouse' && x0 > 0) continue;
      parts.box(stone, x0 - 0.05, x1 + 0.05, 0, 0.22, front + 0.65, front + 1.1);
      parts.box(soil, x0, x1, 0.22, 0.25, front + 0.7, front + 1.05);
      parts.box(leaf, x0 + 0.05, x1 - 0.05, 0.25, 0.42, front + 0.74, front + 1.01);
      for (let k = 0; k < Math.floor((x1 - x0) / 0.14); k++) parts.shape(cols[k % cols.length], new THREE.SphereGeometry(0.07, 7, 5), x0 + 0.1 + k * 0.14, 0.45 + (k % 3) * 0.04, front + 0.78 + ((k * 7) % 3) * 0.08);
    }
  }
  if (look.lights) for (const x of [-0.95, 0.95]) {
    parts.box(metal, x - 0.05, x + 0.05, 0, 0.75, front + 1.45, front + 1.55);
    glassParts.box(glow, x - 0.08, x + 0.08, 0.75, 0.95, front + 1.42, front + 1.58);
    parts.box(metal, x - 0.1, x + 0.1, 0.95, 1.0, front + 1.4, front + 1.6);
  }
  if (look.patio) {
    // A terrace beside the house (on the right as you face it): a table, two chairs and a parasol.
    const px = hw + 1.15;
    parts.box(paving, hw + 0.15, hw + 2.1, 0, 0.03, -hd + 0.15, hd - 0.15);
    const wood = mat('wood', '#ffffff');
    parts.shape(wood, new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16), px, 0.74, 0);
    parts.box(metal, px - 0.04, px + 0.04, 0, 0.74, -0.04, 0.04);
    for (const z of [-0.8, 0.8]) { parts.box(wood, px - 0.22, px + 0.22, 0.42, 0.47, z - 0.22, z + 0.22); parts.box(wood, px - 0.22, px + 0.22, 0.47, 0.9, z + (z < 0 ? -0.22 : 0.18), z + (z < 0 ? -0.18 : 0.22)); }
    parts.box(metal, px - 0.03, px + 0.03, 0.74, 2.3, -0.03, 0.03);
    parts.shape(mat('none', '#e9e1cf', { roughness: 0.8, side: THREE.DoubleSide }), new THREE.ConeGeometry(1.2, 0.4, 10, 1, true), px, 2.32, 0);
  }
  if (look.tree) {
    const tx = hw + 0.5, tz = front + 1.15;
    parts.shape(mat('none', '#5a4330', { roughness: 0.95 }), new THREE.CylinderGeometry(0.1, 0.16, 2.0, 8), tx, 1.0, tz);
    const crown = new THREE.Mesh(treeCrownGeometry(mergeGeometries), new THREE.MeshStandardMaterial({ color: 0x4f8a34, vertexColors: true, roughness: 0.85 }));
    crown.scale.setScalar(3.4);
    crown.position.set(tx, 3.0, tz);
    crown.castShadow = true;
    group.add(crown);
  }

  parts.into(group, { shadows: 'big' });
  glassParts.into(group, { shadows: false });

  // Someone at home: a shape in the first lit window at the front.
  const first = windows.find((w) => w.side === 'front');
  let silhouette = null;
  if (first) {
    const dark = new THREE.MeshBasicMaterial({ color: 0x1c140c });
    silhouette = new THREE.Group();
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.12, 14), dark);
    head.position.y = 0.06;
    const shoulders = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.22), dark);
    shoulders.position.y = -0.2;
    silhouette.add(head, shoulders);
    silhouette.position.set(first.centre.x - 0.1, Math.min(first.top - 0.35, first.sill + 0.75), first.centre.z + 0.01);
    silhouette.visible = false;
    group.add(silhouette);
  }
  // An agent's flag on a pole by the door, in their colour (the grand houses).
  let flag = null;
  if (look.flag) {
    parts.box(metal, hw - 0.3, hw - 0.24, 0, 6.2, front + 1.6, front + 1.66);
    parts.into(group);
    flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), new THREE.MeshBasicMaterial({ color: look.flag, side: THREE.DoubleSide, toneMapped: false }));
    flag.geometry.translate(0.55, 0, 0);
    flag.position.set(hw - 0.24, 5.8, front + 1.63);
    group.add(flag);
  }
  group.userData = { half: [hw, hd], wingW, top, front, windows, silhouette, flag, style, storeys };
  return group;
}

/** By an open door, a lantern lit on the wall; over the home of the week, a gold star turning slowly. Returns what turns. */
export function addHouseExtras(group, { open, star }) {
  const { front = 2.3, top = 6 } = group.userData;
  let spin = null;
  if (open) {
    const iron = mat('none', '#2b2f33', { roughness: 0.5 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2), new THREE.MeshBasicMaterial({ color: 0xffc46b, toneMapped: false }));
    lamp.position.set(0.85, 2.0, front + 0.2);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 4), iron);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(0.85, 2.22, front + 0.2);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.2), iron);
    arm.position.set(0.85, 2.15, front + 0.08);
    group.add(lamp, cap, arm);
  }
  if (star) {
    spin = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffd34d, toneMapped: false }));
    spin.scale.y = 1.4;
    spin.position.set(0, top + 1.3, 0);
    group.add(spin);
  }
  return spin;
}

// ------------------------------------------------------------------ a block of flats (A15 step 7)

/**
 * The block's measures, in metres. Each flat is the same 12 m by 9 m as a house's inside (home.js), its front
 * door on a walkway along the front; the flats on a floor stand west and east of a glass stair tower.
 */
export const BLOCK = { flatW: 12, flatD: 9, gallery: 1.8, core: 4, ground: 3.4, storey: 3.0 };
/** Where each flat's windows are, as inside a home (x east and z toward the front door, from its middle). */
const FLAT_WINDOWS = {
  front: [[-3.4, 2.0], [3.2, 1.4]],
  back: [[-3.2, 1.6], [1.25, 1.0], [4.6, 0.8, 1.5, 2.1]],
  west: [[2.0, 1.6], [-2.5, 1.2]],
  east: [[1.93, 0.8, 1.15]],
};

/**
 * A block of flats in metres, its front (+z) on the street and its middle at the origin: brick, with a white
 * band at every floor; open walkways along the front with glass railings, where each flat's own front door
 * is; a glass stair tower in the middle whose foot is the way in, under a canopy with the block's name; the
 * back over the water on a stone quay; a flat roof with a garden and solar panels. Each flat has its own glass
 * (lit at night when someone lives there) and its own front door to paint: userData.flats lists them.
 * `cut` ({ floor, side }) leaves one flat out, walls, windows and all, for the view from inside it (home.js).
 */
export function buildFlatsBlock({ name = 'Halcyon Quay', floors = 5, perFloor = 2, litMat, cut = null }) {
  const { flatW, flatD, gallery, core, ground, storey } = BLOCK;
  const group = new THREE.Group();
  const parts = createParts();
  const brick = mat('brick', '#d2a682');
  const band = mat('none', '#ebe6dc', { roughness: 0.7 });
  const frame = mat('none', '#2b2f33', { roughness: 0.45, metalness: 0.3 });
  const steel = mat('none', '#3d4348', { roughness: 0.35, metalness: 0.6 });
  const stone = mat('stone', '#c9c2b5');
  const paving = mat('paving', '#cfc8bb');
  const concrete = mat('none', '#b9b4ab', { roughness: 0.9 });
  const glass = GLASS();
  const lamp = litMat ?? mat('none', '#ffd9a0');
  const hw = core / 2 + flatW, zf = -gallery, zb = -gallery - flatD;
  const top = ground + floors * storey;
  const yOf = (f) => ground + (f - 1) * storey;

  // The quay the back stands on, paving under the walkways, and the two wings and the tower.
  parts.box(stone, -hw - 0.5, hw + 0.5, -0.8, 0.06, zb - 0.5, zf);
  parts.box(paving, -hw, hw, 0, 0.04, zf, 0);
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -hw : core / 2, x1 = s < 0 ? -core / 2 : hw;
    if (cut && (cut.side === 'west') === (s < 0)) {
      // The flat left out: the wing below it and above it, nothing where it is.
      parts.box(brick, x0, x1, 0.06, yOf(cut.floor) - 0.3, zb, zf);
      if (cut.floor < floors) parts.box(brick, x0, x1, yOf(cut.floor + 1) - 0.26, top, zb, zf);
    } else parts.box(brick, x0, x1, 0.06, top, zb, zf);
  }
  // A plinth of stone along the ground floor, and a white band at every floor and at the top.
  parts.box(stone, -hw - 0.03, hw + 0.03, 0.06, 0.6, zb - 0.03, zf + 0.03);
  for (let f = 1; f <= floors + 1; f++) {
    const y = f > floors ? top : yOf(f);
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -hw : core / 2, x1 = s < 0 ? -core / 2 : hw;
      if (cut && (cut.side === 'west') === (s < 0) && (f === cut.floor || f === cut.floor + 1)) continue;
      parts.box(band, x0 - 0.04, x1 + 0.04, y - 0.28, y, zb - 0.04, zf + 0.02);
    }
  }

  // Windows: a dark frame, the glass (each flat its own), a stone sill.
  const win = (g, side, u, sill, head, w) => {
    const f = 0.06, d = 0.05;
    const alongX = side === 'front' || side === 'back';
    const out = side === 'front' || side === 'east' ? 1 : -1;
    const face = alongX ? (side === 'front' ? zf : zb) : side === 'east' ? (u.x1 ?? hw) : (u.x0 ?? -hw);
    const at = u.u;
    const B = (m, a0, a1, y0, y1, d0, d1) => (alongX
      ? parts.box(m, at + a0, at + a1, y0, y1, face + out * d0, face + out * d1)
      : parts.box(m, face + out * d0, face + out * d1, y0, y1, at + a0, at + a1));
    if (alongX) parts.box(g, at - w / 2 + f, at + w / 2 - f, sill + f, head - f, face + out * 0.004, face + out * 0.014);
    else parts.box(g, face + out * 0.004, face + out * 0.014, sill + f, head - f, at - w / 2 + f, at + w / 2 - f);
    B(frame, -w / 2, w / 2, sill, sill + f, 0, d); B(frame, -w / 2, w / 2, head - f, head, 0, d);
    B(frame, -w / 2, -w / 2 + f, sill, head, 0, d); B(frame, w / 2 - f, w / 2, sill, head, 0, d);
    if (w > 1.1) B(frame, -0.02, 0.02, sill, head, 0, 0.03);
    B(stone, -w / 2 - 0.06, w / 2 + 0.06, sill - 0.07, sill, 0, 0.1);
  };

  const flats = [];
  for (let f = 1; f <= floors; f++) {
    const y = yOf(f);
    for (let k = 0; k < perFloor; k++) {
      const side = k === 0 ? 'west' : 'east';
      const xc = (side === 'west' ? -1 : 1) * (core / 2 + flatW / 2), zc = zf - flatD / 2;
      const g = new THREE.MeshBasicMaterial({ color: 0x1c2a33, toneMapped: false });
      const doorMat = new THREE.MeshStandardMaterial({ color: '#5d646b', roughness: 0.45 });
      if (cut && cut.floor === f && cut.side === side) continue;
      for (const [u, w, sill = 0.9, head = 2.15] of FLAT_WINDOWS.front) win(g, 'front', { u: xc + u }, y + sill, y + head, w);
      for (const [u, w, sill = 0.9, head = 2.15] of FLAT_WINDOWS.back) win(g, 'back', { u: xc + u }, y + sill, y + head, w);
      // The side walls: on the gable end, out over the city; toward the tower, into the stair hall.
      for (const [u, w, sill = 0.9, head = 2.15] of FLAT_WINDOWS.west) win(g, 'west', { u: zc + u, x0: xc - flatW / 2 }, y + sill, y + head, w);
      for (const [u, w, sill = 0.9, head = 2.15] of FLAT_WINDOWS.east) win(g, 'east', { u: zc + u, x1: xc + flatW / 2 }, y + sill, y + head, w);
      // The front door on the walkway: its frame, the door in its owner's colour, a handle, and a lamp over it.
      parts.box(frame, xc - 0.6, xc + 0.6, y, y + 2.2, zf, zf + 0.05);
      parts.box(doorMat, xc - 0.49, xc + 0.49, y, y + 2.08, zf + 0.03, zf + 0.08);
      parts.box(steel, xc + 0.3, xc + 0.38, y + 1.0, y + 1.06, zf + 0.08, zf + 0.13);
      parts.box(lamp, xc + 0.75, xc + 0.95, y + 2.05, y + 2.3, zf, zf + 0.12);
      // A Juliet balcony at the bedroom window at the back, over the water.
      const bx = xc + FLAT_WINDOWS.back[0][0];
      parts.box(steel, bx - 0.95, bx + 0.95, y + 1.02, y + 1.07, zb - 0.32, zb - 0.26);
      for (let p = -0.9; p <= 0.91; p += 0.15) parts.box(steel, bx + p - 0.012, bx + p + 0.012, y + 0.1, y + 1.02, zb - 0.3, zb - 0.28);
      parts.box(steel, bx - 0.95, bx + 0.95, y + 0.06, y + 0.1, zb - 0.32, zb);
      flats.push({ number: (f - 1) * perFloor + k + 1, floor: f, side, glass: g, door: doorMat });
    }
    // The walkway: a slab out to the front, a glass railing with a steel rail and posts, closed at the ends.
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -hw : core / 2, x1 = s < 0 ? -core / 2 : hw;
      parts.box(band, x0, x1, y - 0.28, y, zf, 0);
      parts.box(glass, x0 + 0.05, x1 - 0.05, y + 0.08, y + 1.0, -0.07, -0.05);
      parts.box(steel, x0, x1, y + 1.0, y + 1.06, -0.1, -0.02);
      for (let x = x0 + 0.04; x <= x1; x += (x1 - x0 - 0.08) / 8) parts.box(steel, x - 0.025, x + 0.025, y, y + 1.0, -0.09, -0.04);
      const end = s < 0 ? x0 : x1;
      parts.box(glass, end - 0.03, end + 0.03, y + 0.08, y + 1.0, zf, -0.08);
      parts.box(steel, end - 0.04, end + 0.04, y + 1.0, y + 1.06, zf, -0.02);
    }
  }
  // Over the top walkway, the roof reaches out; the walkways' undersides are the slabs above.
  for (const s of [-1, 1]) parts.box(band, s < 0 ? -hw : core / 2, s < 0 ? -core / 2 : hw, top - 0.28, top + 0.05, zf, 0.05);

  // ---- the ground floor: a residents' lounge (west, lit in the evening) and the bike store (east), under the walkway.
  for (const u of [-12.4, -9.2, -6.0]) {
    parts.box(lamp, u - 1.2, u + 1.2, 0.75, 2.75, zf + 0.004, zf + 0.014);
    for (const [a, b] of [[-1.26, -1.2], [1.2, 1.26], [-0.03, 0.03]]) parts.box(frame, u + a, u + b, 0.7, 2.8, zf, zf + 0.06);
    parts.box(frame, u - 1.26, u + 1.26, 2.74, 2.8, zf, zf + 0.06);
    parts.box(frame, u - 1.26, u + 1.26, 0.6, 0.75, zf, zf + 0.06);
  }
  for (const u of [5.5, 9.5]) {
    parts.box(frame, u - 0.75, u + 0.75, 0.06, 2.4, zf, zf + 0.04);
    parts.box(steel, u - 0.7, u + 0.7, 0.06, 2.35, zf + 0.02, zf + 0.07);
    for (let y = 0.3; y < 2.3; y += 0.12) parts.box(frame, u - 0.68, u + 0.68, y, y + 0.03, zf + 0.07, zf + 0.08);
  }
  for (const u of [3.2, 7.5, 11.5, 13.2]) win(lamp, 'front', { u }, 2.0, 2.75, u > 13 ? 1.0 : 1.4);

  // ---- the stair tower: glass front and back between steel mullions, floors showing through, stairs inside.
  for (const z of [0, zb]) {
    parts.box(glass, -core / 2, core / 2, 0.06, top + 1.6, z - 0.03, z + 0.03);
    for (const x of [-core / 2, -core / 6, core / 6, core / 2]) parts.box(steel, x - 0.05, x + 0.05, 0.06, top + 1.6, z - 0.06, z + 0.06);
    for (let f = 1; f <= floors; f++) parts.box(steel, -core / 2, core / 2, yOf(f) - 0.28, yOf(f), z - 0.06, z + 0.06);
  }
  for (const x of [-core / 2, core / 2]) {
    // Above the wings, the tower's sides are glass too.
    parts.box(glass, x - 0.03, x + 0.03, top, top + 1.6, zb, 0);
    parts.box(steel, x - 0.06, x + 0.06, top + 1.55, top + 1.65, zb, 0);
  }
  parts.box(steel, -core / 2 - 0.06, core / 2 + 0.06, top + 1.6, top + 1.8, zb - 0.06, 0.06);
  for (let f = 1; f <= floors; f++) parts.box(concrete, -core / 2 + 0.05, core / 2 - 0.05, yOf(f) - 0.25, yOf(f), zf - 2.2, -0.05);
  // Two flights a storey, up one side and back down the other, with a landing halfway.
  for (let f = 0; f <= floors - 1; f++) {
    const y0 = f === 0 ? 0.06 : yOf(f), y1 = yOf(f + 1), mid = (y0 + y1) / 2;
    parts.beam(concrete, [-0.95, y0, zf - 2.2], [-0.95, mid, zb + 1.6], 1.6, 0.2);
    parts.box(concrete, -core / 2 + 0.05, core / 2 - 0.05, mid - 0.2, mid, zb + 0.1, zb + 1.6);
    parts.beam(concrete, [0.95, mid, zb + 1.6], [0.95, y1, zf - 2.2], 1.6, 0.2);
    parts.beam(steel, [0.12, y0 + 0.9, zf - 2.2], [0.12, mid + 0.9, zb + 1.6], 0.05, 0.05);
  }
  // The lift shaft at the back of the tower, rising over the roof.
  parts.box(band, -core / 2 + 0.1, core / 2 - 0.1, top, top + 2.6, zb + 0.1, zb + 2.4);

  // ---- the way in: glass doors at the foot of the tower, a canopy, and the block's name over them.
  parts.box(frame, -1.05, 1.05, 0.06, 2.5, 0.0, 0.06);
  parts.box(glass, -0.98, 0.98, 0.06, 2.42, 0.02, 0.05);
  parts.box(steel, -0.03, 0.03, 0.06, 2.42, 0.02, 0.08);
  for (const x of [-0.25, 0.25]) parts.box(steel, x - 0.015, x + 0.015, 0.7, 1.6, 0.08, 0.12);
  parts.box(stone, -1.6, 1.6, 0, 0.1, 0, 0.9);
  parts.box(steel, -2.3, 2.3, 2.85, 3.0, -0.2, 1.6);
  parts.box(lamp, -1.6, 1.6, 2.83, 2.85, 0.2, 1.4);
  parts.into(group);
  // The name on the canopy's front, lit like the windows at night.
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g2 = c.getContext('2d');
  g2.fillStyle = '#20252a'; g2.fillRect(0, 0, 512, 64);
  g2.fillStyle = '#f3ead8'; g2.font = '600 34px Georgia, serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
  g2.fillText(name.toUpperCase().split('').join(String.fromCharCode(8202)), 256, 34);
  const signTex = new THREE.CanvasTexture(c);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.55), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  sign.position.set(0, 3.27, 1.61);
  group.add(sign);
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.62, 0.08), steel);
  signBack.position.set(0, 3.27, 1.56);
  group.add(signBack);

  // ---- the roof: a parapet all round, a garden of planters on the west wing and solar panels on the east.
  const roof = createParts();
  addRoof(roof, { kind: 'flat', x0: -hw, x1: hw, z0: zb, z1: 0.05, y: top, roofMat: concrete, wallMat: brick, trimMat: band });
  const leaves = mat('leaves', '#6e9a4a');
  for (const [x, z] of [[-12, -4], [-8, -4], [-12, -8], [-8, -8], [-4.5, -6]]) {
    roof.box(mat('wood', '#c9a27e'), x - 0.9, x + 0.9, top + 0.22, top + 0.7, z - 0.6, z + 0.6);
    roof.shape(leaves, new THREE.SphereGeometry(0.75, 10, 7).scale(1.1, 0.6, 0.75), x, top + 0.95, z);
  }
  for (const x of [5, 7.4, 9.8, 12.2]) for (const z of [-4.2, -7.6]) roof.beam(mat('none', '#1d2b3a', { roughness: 0.25, metalness: 0.5 }), [x - 1.0, top + 0.8, z], [x + 1.0, top + 0.8, z], 2.2, 0.06, [0, 1, 0.45]);
  roof.into(group);

  group.userData = { half: [hw, -zb / 2], front: 0, back: zb, top: top + 2.6, flats, wings: [[-hw, -core / 2], [core / 2, hw]], zf, core };
  return group;
}
