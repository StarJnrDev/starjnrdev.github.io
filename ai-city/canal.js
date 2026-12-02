// The Lumen Canal and the city's bridges (W2). The canal is cut into the ground between the old town and
// Lumen Bay: water two metres down between stone quay walls with iron railings, running from a culvert at the
// north edge of town, under the two avenues' stone bridges and the Lumen Footbridge, out past a sea lock to
// the bay in the south. Two narrowboats are moored along it and lamps light the quays at night. The Pond
// Bridge is a timber footbridge across the pond by the cafe. Everything is in world units (1 = 2.5 m).
import * as THREE from 'three';

/** How far below the street the canal's water lies: 2 m. */
export const CANAL_WATER = -0.8;
const COPING = 0.16; // the stone edge along the top of each quay wall, 40 cm wide

/** A canvas texture drawn by `draw(ctx, w, h)`. */
function canvasTexture(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  return t;
}

/** Dressed stone blocks, laid in courses. */
const stoneTexture = () => canvasTexture(256, 128, (g, w, h) => {
  g.fillStyle = '#a79f92'; g.fillRect(0, 0, w, h);
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const y = (r * h) / rows, off = r % 2 ? 32 : 0;
    for (let x = -off; x < w; x += 64) {
      const shade = 150 + Math.floor(Math.random() * 40);
      g.fillStyle = `rgb(${shade + 8},${shade + 2},${shade - 10})`;
      g.fillRect(x + 2, y + 2, 60, h / rows - 4);
    }
  }
  // Damp near the bottom.
  const damp = g.createLinearGradient(0, h * 0.55, 0, h);
  damp.addColorStop(0, 'rgba(40,52,40,0)');
  damp.addColorStop(1, 'rgba(40,52,40,0.45)');
  g.fillStyle = damp; g.fillRect(0, 0, w, h);
});

/** Planks for the footbridge decks. */
const plankTexture = () => canvasTexture(128, 128, (g, w, h) => {
  g.fillStyle = '#7a5636'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) {
    const s = 105 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgb(${s + 20},${s - 10},${s - 50})`;
    g.fillRect(0, i * 16 + 1, w, 14);
    g.fillStyle = 'rgba(40,25,10,0.5)';
    g.fillRect(((i * 37) % 100) + 10, i * 16 + 6, 3, 3);
  }
});

/**
 * Builds the canal and the bridges.
 * @param {{ scene: THREE.Scene, L: any, map: any, lit: any, animated: Function[], waterNormals: () => THREE.Texture,
 *   mergeGeometries: Function, obstacles: { x0: number, x1: number, z0: number, z1: number }[] }} opts
 */
export function buildCanal({ scene, L, map, lit, animated, waterNormals, waterMaterial, mergeGeometries, obstacles }) {
  const canal = map.canal;
  if (!canal) return null;
  const bridges = map.bridges ?? [];
  const roadRows = [...L.roadRows].filter((y) => y >= canal.y0 && y <= canal.y1);
  const r = L.rect({ x: canal.x, y: canal.y0, w: canal.w, h: canal.y1 - canal.y0 + 1 });
  const x0 = r.x0, x1 = r.x1, zN = r.z0, zEnd = r.z1;
  // Beyond the south edge of town the canal runs on through open ground to a sea lock on the bay.
  const zSea = L.bottom + 25;
  const width = x1 - x0, cx = (x0 + x1) / 2;
  const stoneMap = stoneTexture();
  const stone = new THREE.MeshStandardMaterial({ map: stoneMap, roughness: 0.92 });
  const coping = new THREE.MeshStandardMaterial({ color: 0xc9c2b4, roughness: 0.8 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d2226, roughness: 0.5, metalness: 0.6 });
  const group = new THREE.Group();
  group.name = 'canal';
  scene.add(group);
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };

  // The open stretches of water (where the ground is cut away): between the road bridges.
  const spans = [];
  let from = canal.y0;
  for (const y of [...roadRows, canal.y1 + 1]) {
    if (y > from) {
      const s = L.rect({ x: canal.x, y: from, w: canal.w, h: y - from });
      spans.push({ z0: s.z0, z1: y === canal.y1 + 1 ? zSea : s.z1, y0: from, y1: y - 1, south: y === canal.y1 + 1 });
    }
    from = y + 1;
  }

  // Water, the whole length (it runs on under the bridges), catching the sky.
  // (Q20: realistic water, realism.js; the canal flows gently south, to the sea.)
  const waterMat = waterMaterial ? waterMaterial({ color: 0x163e44, repeat: [width / 4, (zSea - zN) / 4], opacity: 1, flow: [0.003, 0.01], waves: 0.36 })
    : new THREE.MeshStandardMaterial({ color: 0x1f4a4e, roughness: 0.06, metalness: 0.15, normalMap: waterNormals() });
  waterMat.emissive.set(0x0a3a44);
  lit.canal = waterMat;
  animated.push((t) => { waterMat.emissiveIntensity = 0.02 + 0.06 * (lit.lightsOn ?? 0) * (1 + 0.2 * Math.sin(t)); });
  const water = add(new THREE.PlaneGeometry(width, zSea - zN).rotateX(-Math.PI / 2), waterMat, false);
  water.position.set(cx, CANAL_WATER, (zN + zSea) / 2);

  // Quay walls down to the water on both sides, and the north end (with the culvert the water comes in by).
  const depth = -CANAL_WATER + 0.2;
  const wallGeo = (len) => {
    const g = new THREE.BoxGeometry(0.3, depth, len);
    // The stone runs along the wall at its real size (a course every 50 cm).
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.6, uv.getY(i) * depth / 0.8);
    return g;
  };
  for (const side of [-1, 1]) {
    const w = add(wallGeo(zSea - zN), stone);
    w.position.set(side < 0 ? x0 - 0.15 : x1 + 0.15, -depth / 2 + 0.001, (zN + zSea) / 2);
  }
  const north = add(new THREE.BoxGeometry(width + 0.6, depth, 0.3), stone);
  north.position.set(cx, -depth / 2, zN - 0.15);
  // The culvert: a dark arch in the north wall.
  const culvert = new THREE.Shape();
  culvert.absellipse(0, 0, width * 0.32, 0.42, 0, Math.PI, false);
  culvert.lineTo(-width * 0.32, 0);
  const dark = new THREE.MeshBasicMaterial({ color: 0x050708 });
  const hole = add(new THREE.ShapeGeometry(culvert, 16), dark, false);
  hole.position.set(cx, CANAL_WATER, zN + 0.005);

  // The stone edging along the top of each quay, and iron railings on the open stretches (with a gap where
  // the footbridge lands).
  const footRows = new Set(bridges.filter((b) => b.over === 'canal' && b.kind === 'foot').map((b) => b.y));
  const copings = [], rails = [], posts = [];
  for (const s of spans) {
    const zA = s.z0, zB = s.south ? L.bottom : s.z1;
    for (const side of [-1, 1]) {
      const x = side < 0 ? x0 - COPING / 2 : x1 + COPING / 2;
      copings.push(new THREE.BoxGeometry(COPING, 0.06, s.z1 - zA).translate(x, 0.03, (zA + s.z1) / 2));
      // Railings: in town only, in runs broken at the footbridges.
      const runs = [];
      let a = zA;
      for (let y = s.y0; y <= s.y1; y++) {
        if (!footRows.has(y)) continue;
        const f = L.rect({ x: canal.x, y, w: 1, h: 1 });
        runs.push([a, f.z0]);
        a = f.z1;
      }
      runs.push([a, zB]);
      const rx = side < 0 ? x0 - 0.04 : x1 + 0.04;
      for (const [p, q] of runs) {
        if (q - p < 0.2) continue;
        rails.push(new THREE.BoxGeometry(0.03, 0.03, q - p).translate(rx, 0.42, (p + q) / 2));
        rails.push(new THREE.BoxGeometry(0.015, 0.015, q - p).translate(rx, 0.22, (p + q) / 2));
        const n = Math.max(2, Math.round((q - p) / 0.5));
        for (let i = 0; i <= n; i++) posts.push([rx, p + ((q - p) * i) / n]);
        obstacles.push({ x0: rx - 0.04, x1: rx + 0.04, z0: p, z1: q });
      }
    }
  }
  add(mergeGeometries(copings), coping);
  add(mergeGeometries(rails), iron);
  const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.018, 0.44, 6), iron, posts.length);
  const m = new THREE.Matrix4();
  posts.forEach(([x, z], i) => postMesh.setMatrixAt(i, m.makeTranslation(x, 0.22, z)));
  postMesh.castShadow = true;
  group.add(postMesh);

  // The sea lock at the south end: a wall across the channel with two timber gates, a footway along its top.
  {
    const lock = add(new THREE.BoxGeometry(width + 0.6, depth + 0.1, 0.4), stone);
    lock.position.set(cx, -depth / 2 + 0.05, zSea);
    const timber = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85 });
    for (const side of [-1, 1]) {
      const gate = add(new THREE.BoxGeometry(width / 2 - 0.05, depth - 0.1, 0.08), timber);
      gate.position.set(cx + side * (width / 4), -depth / 2 + 0.1, zSea - 0.6);
      gate.rotation.y = side * 0.18;
      const beam = add(new THREE.BoxGeometry(0.08, 0.08, 1.3), timber);
      beam.position.set(cx + side * (width / 2 + 0.25), 0.1, zSea - 1.2);
      beam.rotation.y = side * 0.35;
    }
  }

  // The avenues' bridges: the road runs straight on over the water; under it, a stone arch each side, a vault
  // beneath, and a parapet a metre high along each edge.
  const archRise = 0.62, archHalf = width / 2 - 0.12;
  for (const b of bridges.filter((q) => q.over === 'canal' && q.kind === 'road')) {
    const row = L.rect({ x: b.x, y: b.y, w: b.w, h: b.h });
    for (const z of [row.z0, row.z1]) {
      const face = new THREE.Shape();
      face.moveTo(-width / 2 - 0.3, 0); face.lineTo(width / 2 + 0.3, 0); face.lineTo(width / 2 + 0.3, depth); face.lineTo(-width / 2 - 0.3, depth); face.lineTo(-width / 2 - 0.3, 0);
      const arch = new THREE.Path();
      arch.moveTo(archHalf, 0.2);
      arch.absellipse(0, 0.2, archHalf, archRise, 0, Math.PI, false);
      arch.lineTo(archHalf, 0.2);
      face.holes.push(arch);
      const geo = new THREE.ExtrudeGeometry(face, { depth: 0.12, bevelEnabled: false, curveSegments: 20 });
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.6, uv.getY(i) / 0.8);
      geo.translate(0, -depth + 0.001, -0.06);
      const mesh = add(geo, stone);
      mesh.position.set(cx, 0, z);
      // A keystone, a touch lighter, at the top of each arch.
      const key = add(new THREE.BoxGeometry(0.22, 0.2, 0.16), coping);
      key.position.set(cx, -depth + 0.2 + archRise + 0.06, z);
    }
    // The vault under the road.
    const vault = new THREE.CylinderGeometry(archHalf, archHalf, row.z1 - row.z0, 20, 1, true, Math.PI / 2, Math.PI);
    vault.rotateX(Math.PI / 2);
    vault.scale(1, archRise / archHalf, 1);
    const vm = add(vault, new THREE.MeshStandardMaterial({ map: stoneMap, color: 0x6c665d, roughness: 1, side: THREE.DoubleSide }), false);
    vm.position.set(cx, -depth + 0.2, (row.z0 + row.z1) / 2);
    // Parapets: stone, with a coping, from quay to quay.
    for (const z of [row.z0, row.z1]) {
      const inward = z === row.z0 ? 1 : -1;
      const pz = z + inward * 0.07;
      const wall = add(new THREE.BoxGeometry(width + 0.8, 0.36, 0.14), stone);
      wall.position.set(cx, 0.18, pz);
      const top = add(new THREE.BoxGeometry(width + 0.9, 0.05, 0.2), coping);
      top.position.set(cx, 0.385, pz);
      for (const side of [-1, 1]) {
        const pier = add(new THREE.BoxGeometry(0.26, 0.5, 0.26), coping);
        pier.position.set(cx + side * (width / 2 + 0.45), 0.25, pz);
      }
      obstacles.push({ x0: cx - width / 2 - 0.6, x1: cx + width / 2 + 0.6, z0: pz - 0.1, z1: pz + 0.1 });
    }
  }

  // The Lumen Footbridge: a timber deck between two steel bows, with hangers and railings, lit at night.
  const plank = plankTexture();
  const deckMat = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.8 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xdfe4e6, roughness: 0.35, metalness: 0.7 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffc777, toneMapped: false });
  lit.canalLamps = lampMat;
  for (const b of bridges.filter((q) => q.over === 'canal' && q.kind === 'foot')) {
    const row = L.rect({ x: b.x, y: b.y, w: b.w, h: b.h });
    const len = width + 0.5, wide = row.z1 - row.z0;
    const deckGeo = new THREE.BoxGeometry(len, 0.08, wide);
    const uv = deckGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 0.8, uv.getY(i) * wide / 0.8);
    const deck = add(deckGeo, deckMat);
    deck.position.set(cx, -0.025, (row.z0 + row.z1) / 2);
    // A beam under each edge, and a shallow steel arch beneath.
    for (const z of [row.z0 + 0.08, row.z1 - 0.08]) {
      const beam = add(new THREE.BoxGeometry(len, 0.12, 0.08), steel);
      beam.position.set(cx, -0.12, z);
      // Bows above the deck: a curve from bank to bank, 1.5 m high, with hangers down to the deck.
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(cx - width / 2 - 0.1, 0.02, z), new THREE.Vector3(cx, 1.2, z), new THREE.Vector3(cx + width / 2 + 0.1, 0.02, z));
      add(new THREE.TubeGeometry(curve, 24, 0.035, 8), steel);
      for (let i = 1; i < 8; i++) {
        const p = curve.getPoint(i / 8);
        const h = add(new THREE.CylinderGeometry(0.008, 0.008, Math.max(0.05, p.y - 0.02), 4), steel, false);
        h.position.set(p.x, (p.y + 0.02) / 2, z);
      }
      // A rail and a lamp at the top of each bow.
      const rail = add(new THREE.BoxGeometry(len, 0.025, 0.025), iron);
      rail.position.set(cx, 0.42, z + (z < (row.z0 + row.z1) / 2 ? 0.02 : -0.02));
      const lamp = add(new THREE.SphereGeometry(0.05, 10, 8), lampMat, false);
      lamp.position.set(cx, 0.64, z);
      obstacles.push({ x0: cx - width / 2 - 0.1, x1: cx + width / 2 + 0.1, z0: z - 0.05, z1: z + 0.05 });
    }
  }

  // The Pond Bridge: a timber footbridge across the pond, its deck just above the water, posts and rails.
  for (const b of bridges.filter((q) => q.over === 'pond')) {
    const span = L.rect({ x: b.x, y: b.y, w: b.w, h: b.h });
    const len = span.z1 - span.z0 + 0.4, wide = Math.min(span.x1 - span.x0, 1.4);
    const deckGeo = new THREE.BoxGeometry(wide, 0.06, len);
    const uv = deckGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * wide / 0.8, uv.getX(i) * len / 0.8);
    const deck = add(deckGeo, deckMat);
    deck.position.set((span.x0 + span.x1) / 2, 0.06, (span.z0 + span.z1) / 2);
    const pcx = (span.x0 + span.x1) / 2;
    const timber = new THREE.MeshStandardMaterial({ color: 0x5a3e27, roughness: 0.85 });
    for (const side of [-1, 1]) {
      const x = pcx + side * (wide / 2 - 0.03);
      const rail = add(new THREE.BoxGeometry(0.05, 0.05, len), timber);
      rail.position.set(x, 0.45, (span.z0 + span.z1) / 2);
      const n = Math.round(len / 0.55);
      for (let i = 0; i <= n; i++) {
        const post = add(new THREE.BoxGeometry(0.06, 0.45, 0.06), timber);
        post.position.set(x, 0.24, span.z0 - 0.2 + (len * i) / n);
      }
      // The open water beside the deck is the pond, not the bridge: you can't step off it.
      const edge = pcx + side * (wide / 2);
      obstacles.push({ x0: side < 0 ? span.x0 - 0.05 : edge - 0.03, x1: side < 0 ? edge + 0.03 : span.x1 + 0.05, z0: span.z0, z1: span.z1 });
    }
  }

  // Lamps along the quays, and two narrowboats moored on the water.
  const lampPosts = [];
  const landing = (z) => [...footRows].some((y) => { const f = L.rect({ x: canal.x, y, w: 1, h: 1 }); return z > f.z0 - 0.4 && z < f.z1 + 0.4; });
  const homesAt = (x, z) => (map.places ?? []).some((p) => p.homes && L.tileX(x) >= p.area.x - 1 && L.tileX(x) <= p.area.x + p.area.w && L.tileY(z) >= p.area.y - 1 && L.tileY(z) <= p.area.y + p.area.h);
  for (const s of spans) {
    const zB = s.south ? L.bottom : s.z1;
    for (let z = s.z0 + 1.2; z < zB - 0.6; z += 5.5) lampPosts.push([x0 - 0.25, z], [x1 + 0.25, z + 2.7]);
  }
  // A soft warm pool of light on the paving under each lamp, after dark.
  const poolMat = new THREE.MeshBasicMaterial({ color: 0xffb870, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    alphaMap: canvasTexture(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }) });
  // Not under a tree either: a quay tree's trunk and crown are where a lamp would stand (glitch hunt).
  const treeAt = (x, z) => { const tx = L.tileX(x), ty = L.tileY(z); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (map.rows?.[ty + dy]?.[tx + dx] === 'T' && Math.hypot(L.x(tx + dx) - x, L.z(ty + dy) - z) < 0.85) return true; return false; };
  for (const [x, z] of lampPosts.filter(([x, z]) => z < L.bottom - 0.5 && !landing(z) && !homesAt(x, z) && !treeAt(x, z))) {
    const pole = add(new THREE.CylinderGeometry(0.03, 0.045, 1.5, 8), iron);
    pole.position.set(x, 0.75, z);
    // A lantern: a glass box that glows at night, under an iron cap.
    const cap = add(new THREE.ConeGeometry(0.12, 0.1, 4).rotateY(Math.PI / 4), iron);
    cap.position.set(x, 1.68, z);
    const glass = add(new THREE.BoxGeometry(0.11, 0.16, 0.11), lampMat, false);
    glass.position.set(x, 1.55, z);
    // (Set back from the edge, so none of it hangs out over the water.)
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20).rotateX(-Math.PI / 2), poolMat);
    pool.position.set(x + (x < cx ? -0.55 : 0.55), 0.015, z);
    group.add(pool);
    obstacles.push({ x0: x - 0.08, x1: x + 0.08, z0: z - 0.08, z1: z + 0.08 });
  }
  const boats = [];
  const HULLS = [[0x2e5b3a, 0xb8352c], [0x24456e, 0xe2b13c]];
  const moorings = [[x0 + 0.5, spans[0].z0 + (spans[0].z1 - spans[0].z0) / 2], [x1 - 0.5, spans.at(-1).z0 + 4]];
  moorings.forEach(([x, z], i) => {
    const [body, trim] = HULLS[i % HULLS.length];
    const boat = new THREE.Group();
    const hullShape = new THREE.Shape();
    const L2 = 5, Wd = 0.8;
    hullShape.moveTo(-Wd / 2, -L2 / 2 + 0.3); hullShape.quadraticCurveTo(0, -L2 / 2 - 0.15, Wd / 2, -L2 / 2 + 0.3);
    hullShape.lineTo(Wd / 2, L2 / 2 - 0.2); hullShape.quadraticCurveTo(0, L2 / 2 + 0.1, -Wd / 2, L2 / 2 - 0.2); hullShape.lineTo(-Wd / 2, -L2 / 2 + 0.3);
    // The hull from 12 cm under the water to 50 cm above it; the cabin a metre on top.
    const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape, { depth: 0.32, bevelEnabled: false }).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.6 }));
    hull.position.y = 0.2;
    const band = new THREE.Mesh(new THREE.BoxGeometry(Wd + 0.01, 0.06, L2 - 1), new THREE.MeshStandardMaterial({ color: trim, roughness: 0.5 }));
    band.position.y = 0.16;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(Wd - 0.1, 0.4, L2 * 0.62), new THREE.MeshStandardMaterial({ color: body, roughness: 0.55 }));
    cabin.position.set(0, 0.4, -0.2);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(Wd - 0.06, 0.03, L2 * 0.64), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.7 }));
    roof.position.set(0, 0.615, -0.2);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1a2a33, emissive: 0xffb860, emissiveIntensity: 0, roughness: 0.2 });
    lit.boatWindows ??= [];
    lit.boatWindows.push(winMat);
    for (let k = -3; k <= 3; k++) for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), winMat);
      w.position.set(sx * ((Wd - 0.1) / 2 + 0.002), 0.45, -0.2 + k * 0.42);
      w.rotation.y = sx * Math.PI / 2;
      boat.add(w);
    }
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6), iron);
    pipe.position.set(0.15, 0.72, 0.6);
    boat.add(hull, band, cabin, roof, pipe);
    boat.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    boat.position.set(x, CANAL_WATER, z);
    group.add(boat);
    boats.push({ boat, phase: i * 1.7 });
  });
  animated.push((t) => {
    for (const { boat, phase } of boats) {
      boat.position.y = CANAL_WATER + Math.sin(t * 0.9 + phase) * 0.012;
      boat.rotation.z = Math.sin(t * 0.7 + phase) * 0.012;
    }
    const on = lit.lightsOn ?? 0;
    lampMat.color.setRGB(0.25 + 1.75 * on, 0.2 + 1.3 * on, 0.12 + 0.7 * on);
    poolMat.opacity = 0.32 * on;
    for (const w of lit.boatWindows ?? []) w.emissiveIntensity = 0.9 * on;
  });

  return {
    /** The cut-out stretches, for the ground and the dark apron round the city. */
    holes: spans.map((s) => ({ x0, x1, z0: s.z0, z1: s.z1, south: s.south })),
    /** The water's height at a square: the canal's squares are two metres down. */
    levelAt: (gx, gy) => (Math.round(gx) >= canal.x && Math.round(gx) < canal.x + canal.w && Math.round(gy) >= canal.y0 ? CANAL_WATER + 0.02 : 0.05),
    group,
  };
}

/**
 * A ground plane (lying flat, facing up) over [left, right] × [top, bottom] with the canal's stretches cut out.
 * The south stretch runs off the edge, so it is a notch in the outline; the others are holes. UVs match a plain
 * plane of the same size, so the ground's texture lands where it did.
 */
export function cutGround(left, right, top, bottom, holes) {
  const shape = new THREE.Shape();
  const notch = holes.find((h) => h.z1 >= bottom - 1e-6);
  // Shapes are drawn in (x, -z): the plane is turned to lie flat afterwards.
  shape.moveTo(left, -top);
  shape.lineTo(left, -bottom);
  if (notch) { shape.lineTo(notch.x0, -bottom); shape.lineTo(notch.x0, -notch.z0); shape.lineTo(notch.x1, -notch.z0); shape.lineTo(notch.x1, -bottom); }
  shape.lineTo(right, -bottom);
  shape.lineTo(right, -top);
  shape.lineTo(left, -top);
  for (const h of holes) {
    if (h === notch) continue;
    const p = new THREE.Path();
    p.moveTo(h.x0, -h.z0); p.lineTo(h.x1, -h.z0); p.lineTo(h.x1, -Math.min(h.z1, bottom)); p.lineTo(h.x0, -Math.min(h.z1, bottom)); p.lineTo(h.x0, -h.z0);
    shape.holes.push(p);
  }
  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - left) / (right - left), (pos.getY(i) + bottom) / (bottom - top));
  geo.rotateX(-Math.PI / 2);
  return geo;
}
