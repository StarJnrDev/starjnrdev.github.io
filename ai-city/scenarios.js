// The Storyteller's scenarios in 3D (S2): what is happening, at the real place it happens. Each scenario has a
// look (from its storylet) built from real things at a real scale: puddles and soaked crates in the rain, a power
// pole down with its cable sparking, a cooling stand on a hot afternoon, queue barriers at a busy cafe, bunting for
// a crowded gathering, paper lanterns over the homes, works barriers by the canal, a quiet-hours sign, deals at a
// market. A sign above says what is happening; once an agent answers it, a burst, a tick, and the trouble eases.
// Props that stand up are solid (the scene scan picks them up); flat ones and overhead ones are not in the way.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildThing, disposeThing } from './things.js';

const M = 1 / 2.5; // world units in a metre
const ICON = { flooded: '🌧', dark: '⚡', heat: '☀', crowd: '☕', festival: '🎪', lanterns: '🏮', repair: '🚧', quiet: '🌙', market: '🧺', bus: '🚌', parcels: '📦', bridge: '🌉', budget: '🗳' };

const mat = {
  wood: new THREE.MeshStandardMaterial({ color: 0x8a6542, roughness: 0.85 }),
  wetWood: new THREE.MeshStandardMaterial({ color: 0x5d4330, roughness: 0.35 }),
  pole: new THREE.MeshStandardMaterial({ color: 0x5a4a3c, roughness: 0.9 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb9c2c8, metalness: 0.85, roughness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1d2328, roughness: 0.6 }),
  cable: new THREE.MeshStandardMaterial({ color: 0x111416, roughness: 0.5 }),
  cone: new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.55 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }),
  belt: new THREE.MeshStandardMaterial({ color: 0xb0213a, roughness: 0.6 }),
  canvas: new THREE.MeshStandardMaterial({ color: 0xf3e6c8, roughness: 0.9, side: THREE.DoubleSide }),
  water: new THREE.MeshStandardMaterial({ color: 0x2b4657, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  ripple: new THREE.MeshBasicMaterial({ color: 0xcfe6f5, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
  spark: new THREE.MeshBasicMaterial({ color: 0xbfe4ff, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  amber: new THREE.MeshBasicMaterial({ color: 0xffa31a, toneMapped: false }),
  haze: new THREE.MeshBasicMaterial({ color: 0xfff0d8, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
};
const FLAGS = [0xff5d5d, 0xffc857, 0x5ad1a0, 0x5aa9ff, 0xc77dff, 0xff8a3d];

/** A chalkboard (or a painted sign) with words on it, as a texture. */
function boardTexture(lines, { bg = '#1f2a24', fg = '#f4f1e6', frame = '#8a6542' } = {}) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = frame; g.fillRect(0, 0, 256, 320);
  g.fillStyle = bg; g.fillRect(14, 14, 228, 292);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = `${i ? '' : 'bold '}${i ? 30 : 40}px "Segoe Print", "Comic Sans MS", cursive`; g.fillText(l, 128, 70 + i * 62, 210); });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** How far the windows go dark round a power scenario (world units: about 20 m, a street of homes). */
const DARK_R = 8;

/**
 * `standable(x, z, r)`: clear ground; `overhead(x, z, y)`: nothing standing there reaches up to height y (for what is
 * strung or held up: bunting, a parasol, a leaning pole, lanterns); `refresh()`: rescan what stands in the city;
 * `roofAt(x, z)`: the height of a building there. Every prop keeps its own room: from the city's things, from the
 * other props of its scenario, and from another scenario's at the same place (glitch hunt).
 */
export function createScenarioViews({ scene, toWorld, animated, effects, standable = () => true, overhead = () => true, refresh = () => {}, roofAt = () => 0, calm = () => false, onDark = () => {} }) {
  const views = new Map(); // scenario id -> view
  /** Every prop's spot, by scenario: { id, x, z, r } (world units). */
  let taken = [];
  let building = null; // the scenario being built
  const roomAt = (x, z, r) => standable(x, z, r) && !taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r);
  const keep = (x, z, r) => taken.push({ id: building, x, z, r });

  /** A free spot near the middle (never on it: the need stands there), for a prop of radius r metres. */
  function spot(c, angle, dist, r = 0.3, hold = true) {
    for (let k = 0; k < 10; k++) {
      const a = angle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55, d = dist * (k > 5 ? 0.75 : 1);
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      if (roomAt(x, z, r * M)) { if (hold) keep(x, z, r * M); return { x, z, a }; }
    }
    return null;
  }
  /** Whether a line strung between a and b at about `y` (sagging `sag`) runs clear of everything standing. */
  function clearLine(a, b, y, sag) {
    // Every 5 cm: a board is only a few centimetres thick.
    const n = Math.max(12, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05));
    for (let i = 1; i < n; i++) {
      const u = i / n, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u;
      if (!overhead(x, z, y - Math.sin(u * Math.PI) * sag - 0.02)) return false;
    }
    return true;
  }
  /** Two posts across the middle with a clear line between them for bunting `height` up, trying round from `angle`. */
  function postsFor(c, angle, dist, height) {
    for (let k = 0; k < 8; k++) {
      const a0 = angle + k * 0.4;
      const a = spot(c, a0, dist, 0.2, false), b = a && spot(c, a0 + Math.PI, dist, 0.2, false);
      if (!a || !b) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (!clearLine(a, b, height - 0.05 - 0.3 * M, len * 0.12)) continue; // the line sags 12% of its length; flags hang 30 cm
      keep(a.x, a.z, 0.2 * M); keep(b.x, b.z, 0.2 * M);
      return [a, b];
    }
    return null;
  }

  // ------------------------------------------------------------------ the looks, each built from real things

  function cone(g, x, z) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.38 * M, 0.03 * M, 0.38 * M), mat.cone);
    base.position.set(x, 0.015 * M, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * M, 0.15 * M, 0.7 * M, 14), mat.cone);
    body.position.set(x, 0.38 * M, z);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * M, 0.1 * M, 0.12 * M, 14), mat.white);
    band.position.set(x, 0.45 * M, z);
    g.add(base, body, band);
  }

  function aFrame(g, x, z, yaw, lines, style) {
    const sign = new THREE.Group();
    const face = new THREE.MeshStandardMaterial({ map: boardTexture(lines, style), roughness: 0.8 });
    for (const s of [1, -1]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.55 * M, 0.85 * M, 0.025 * M), [mat.wood, mat.wood, mat.wood, mat.wood, face, mat.wood]);
      board.position.set(0, 0.42 * M, s * 0.13 * M);
      board.rotation.x = s * 0.3;
      if (s < 0) board.rotation.y = Math.PI;
      sign.add(board);
    }
    sign.position.set(x, 0, z);
    sign.rotation.y = yaw;
    g.add(sign);
    return face;
  }

  function bunting(g, a, b, height, colors = FLAGS) {
    for (const p of [a, b]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * M, 0.05 * M, height, 8), mat.pole);
      pole.position.set(p.x, height / 2, p.z);
      g.add(pole);
    }
    const from = new THREE.Vector3(a.x, height - 0.05, a.z), to = new THREE.Vector3(b.x, height - 0.05, b.z);
    const mid = from.clone().lerp(to, 0.5);
    mid.y -= from.distanceTo(to) * 0.12;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.008 * M, 4), mat.cable));
    const flag = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.13 * M, 0, 0), new THREE.Vector3(0.13 * M, 0, 0), new THREE.Vector3(0, -0.3 * M, 0)]);
    flag.computeVertexNormals();
    const n = Math.max(6, Math.round(from.distanceTo(to) / (0.42 * M)));
    const flags = [];
    for (let i = 1; i < n; i++) {
      const p = curve.getPoint(i / n);
      const f = new THREE.Mesh(flag, new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.8, side: THREE.DoubleSide }));
      f.position.copy(p);
      f.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
      g.add(f);
      flags.push(f);
    }
    return flags;
  }

  const LOOKS = {
    /** Rain: puddles across the square with rain rings on them, and the stallholders' soaked crates. */
    flooded(g, c, v) {
      v.ripples = [];
      for (let i = 0; i < 7; i++) {
        const s = spot(c, i * 0.9 + 0.3, (1.4 + (i % 3) * 1.1) * 4 * M * 0.5, 0.5);
        if (!s) continue;
        const r = (0.9 + ((i * 37) % 10) / 10) * M;
        const pool = new THREE.Mesh(new THREE.CircleGeometry(r, 28), mat.water);
        pool.rotation.x = -Math.PI / 2;
        pool.scale.set(1, 0.55 + ((i * 13) % 5) / 10, 1);
        pool.position.set(s.x, 0.012, s.z);
        pool.userData.noCollide = true;
        g.add(pool);
        for (let k = 0; k < 2; k++) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 24), mat.ripple.clone());
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(s.x + (k - 0.5) * r * 0.5, 0.018, s.z);
          ring.userData.noCollide = true;
          g.add(ring);
          v.ripples.push({ ring, r: r * 0.6, phase: (i * 0.37 + k * 0.5) % 1 });
        }
      }
      const s = spot(c, 2.2, 2.4 * M * 4 * 0.45, 0.6);
      if (s) for (const [dx, dy, dz, rot] of [[0, 0, 0, 0.1], [0.5, 0, 0.05, -0.2], [0.22, 0.42, 0.02, 0.35]]) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.48 * M, 0.4 * M, 0.36 * M), mat.wetWood);
        crate.position.set(s.x + dx * M, (0.2 + dy) * M, s.z + dz * M);
        crate.rotation.y = rot;
        crate.castShadow = true;
        g.add(crate);
      }
    },
    /** Lines down: a pole leaning over, its cable on the ground and sparking, cones round it. */
    dark(g, c, v) {
      const h = 7.5 * M, lean = 0.32;
      // Somewhere its leaning top (2.4 m over) and its cable (3.2 m out) are clear of everything.
      let s = null;
      for (let k = 0; k < 6 && !s; k++) {
        const t = spot(c, 0.8 + k * 1.05, 2.2 * 4 * M * 0.5, 0.4, false);
        if (!t) continue;
        const out = Math.atan2(t.z - c.z, t.x - c.x);
        const tip = { x: t.x - Math.sin(lean) * h, z: t.z };
        const end = { x: t.x + Math.cos(out) * 3.2 * M, z: t.z + Math.sin(out) * 3.2 * M };
        if (clearLine(t, tip, h * 0.6, 0) && overhead(tip.x, tip.z, h * Math.cos(lean) - 0.6 * M) && standable(end.x, end.z, 0.1)) s = t;
      }
      if (!s) return;
      keep(s.x, s.z, 0.4 * M);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * M, 0.14 * M, h, 10), mat.pole);
      const tilt = new THREE.Group();
      tilt.position.set(s.x, 0, s.z);
      pole.position.set(0, h / 2, 0);
      tilt.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4 * M, 0.1 * M, 0.1 * M), mat.pole);
      arm.position.set(0, h - 0.4 * M, 0);
      tilt.add(arm);
      tilt.rotation.z = lean;
      g.add(tilt);
      // Where the cable leaves the arm, and where it lies on the ground (away from the middle).
      tilt.updateMatrixWorld(true);
      const top = new THREE.Vector3(0.6 * M, h - 0.45 * M, 0).applyMatrix4(tilt.matrix);
      const out = Math.atan2(s.z - c.z, s.x - c.x);
      const end = new THREE.Vector3(s.x + Math.cos(out) * 3.2 * M, 0.03, s.z + Math.sin(out) * 3.2 * M);
      const sag = top.clone().lerp(end, 0.55); sag.y = 0.2 * M;
      const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top, sag, end, end.clone().add(new THREE.Vector3(0.5 * M, 0, -0.4 * M))]), 32, 0.02 * M, 5), mat.cable);
      cable.userData.noCollide = true;
      g.add(cable);
      v.spark = new THREE.Mesh(new THREE.SphereGeometry(0.12 * M, 10, 8), mat.spark.clone());
      v.spark.position.copy(end).setY(0.08 * M);
      v.spark.userData.noCollide = true;
      v.light = new THREE.PointLight(0x9fd4ff, 0, 3.5, 2);
      v.light.position.copy(v.spark.position).setY(0.3);
      g.add(v.spark, v.light);
      for (let i = 0; i < 4; i++) cone(g, end.x + Math.cos(i * 1.57 + 0.4) * 1.3 * M, end.z + Math.sin(i * 1.57 + 0.4) * 1.3 * M);
    },
    /** Heat: a cooling stand (a fan, a water dispenser, a parasol) and the air shimmering over the ground. */
    heat(g, c, v) {
      let s = null;
      for (let k = 0; k < 6 && !s; k++) {
        const t = spot(c, -0.6 + k * 1.05, 2.2 * 4 * M * 0.5, 0.6, false);
        if (t && [0, 1, 2, 3, 4, 5].every((i) => overhead(t.x + Math.cos(i * 1.05) * 1.25 * M, t.z - 0.5 * M + Math.sin(i * 1.05) * 1.25 * M, 2.0 * M))) s = t;
      }
      if (s) keep(s.x, s.z, 1.25 * M);
      if (s) {
        for (const [key, dx, dz] of [['standFan', -0.5, 0], ['waterDispenser', 0.45, 0.1]]) {
          const thing = buildThing(key);
          if (!thing) continue;
          thing.scale.setScalar(M); // things are made in metres
          thing.position.set(s.x + dx * M, 0, s.z + dz * M);
          thing.rotation.y = Math.PI - s.a;
          g.add(thing);
          v.things.push(thing);
        }
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * M, 0.03 * M, 2.3 * M, 8), mat.steel);
        pole.position.set(s.x, 1.15 * M, s.z - 0.5 * M);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(1.25 * M, 0.45 * M, 12, 1, true), mat.canvas);
        shade.position.set(s.x, 2.25 * M, s.z - 0.5 * M);
        g.add(pole, shade);
      }
      v.haze = [];
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6 * M, 0.9 * M), mat.haze.clone());
        p.position.set(c.x + Math.cos(i * 1.05) * 1.4, 0.3, c.z + Math.sin(i * 1.05) * 1.4);
        p.userData.noCollide = true;
        g.add(p);
        v.haze.push({ p, phase: i / 6 });
      }
    },
    /** A rush: queue barriers in a line by the door, and a sign saying where to wait. */
    crowd(g, c) {
      const s = spot(c, 1.6, 2.6 * 4 * M * 0.5, 0.5);
      if (!s) return;
      const dir = s.a + Math.PI / 2, posts = [];
      for (let i = 0; i < 4; i++) {
        const x = s.x + Math.cos(dir) * (i - 1.5) * 1.1 * M, z = s.z + Math.sin(dir) * (i - 1.5) * 1.1 * M;
        if (!roomAt(x, z, 0.17 * M)) continue;
        keep(x, z, 0.17 * M);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * M, 0.03 * M, 0.95 * M, 10), mat.steel);
        post.position.set(x, 0.475 * M, z);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * M, 0.17 * M, 0.04 * M, 16), mat.steel);
        foot.position.set(x, 0.02 * M, z);
        g.add(post, foot);
        posts.push(new THREE.Vector3(x, 0.88 * M, z));
      }
      for (let i = 1; i < posts.length; i++) {
        const a = posts[i - 1], b = posts[i], len = a.distanceTo(b);
        const belt = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05 * M, 0.01 * M), mat.belt);
        belt.position.copy(a).lerp(b, 0.5).setY(0.86 * M);
        belt.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        g.add(belt);
      }
      const t = spot(c, s.a + 0.9, 1.7 * 4 * M * 0.5, 0.35);
      if (t) aFrame(g, t.x, t.z, Math.PI / 2 - t.a, ['Queue here', 'Thank you', 'for waiting']);
    },
    /** A crowded gathering: bunting overhead and confetti now and then. */
    festival(g, c, v) {
      const one = postsFor(c, 0.4, 3 * 4 * M * 0.5, 3.4 * M);
      if (one) v.flags = bunting(g, one[0], one[1], 3.4 * M);
      const two = postsFor(c, 0.4 + Math.PI / 2, 2.4 * 4 * M * 0.5, 3.1 * M);
      if (two) v.flags = [...(v.flags ?? []), ...bunting(g, two[0], two[1], 3.1 * M, [0xffc857, 0xffffff, 0x5ad1a0])];
      v.confetti = true;
    },
    /** Lantern Night: paper lanterns drifting over the homes. */
    lanterns(g, c, v) {
      v.floaters = [];
      for (let i = 0; i < 12; i++) {
        const col = [0xffb347, 0xff7a5c, 0xffd27a][i % 3];
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * M, 0.2 * M, 0.42 * M, 12), new THREE.MeshBasicMaterial({ color: col, toneMapped: false, transparent: true, opacity: 0.92 }));
        const r = 0.8 + (i % 4) * 0.55, a = i * 2.4;
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        // Over the roofs and the trees, never in them.
        let y = Math.max(2.6 + (i % 5) * 0.45, roofAt(x, z) + 0.6);
        for (let k = 0; k < 4 && !overhead(x, z, y - 0.25); k++) y += 0.6;
        lantern.position.set(x, y, z);
        g.add(lantern);
        v.floaters.push({ o: lantern, y: lantern.position.y, phase: i * 0.7, a, r });
      }
    },
    /** Works: barriers, cones, a flashing work lamp, the crew's toolbox and generator. */
    repair(g, c, v) {
      const s = spot(c, 2.6, 2.4 * 4 * M * 0.5, 0.7);
      if (!s) return;
      const stripes = document.createElement('canvas');
      stripes.width = 128; stripes.height = 16;
      const sg = stripes.getContext('2d');
      for (let i = -2; i < 18; i++) { sg.fillStyle = i % 2 ? '#d81e1e' : '#f4f4f0'; sg.beginPath(); sg.moveTo(i * 10, 16); sg.lineTo(i * 10 + 10, 16); sg.lineTo(i * 10 + 18, 0); sg.lineTo(i * 10 + 8, 0); sg.fill(); }
      const tex = new THREE.CanvasTexture(stripes);
      tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
      for (const k of [-1, 1]) {
        const b = new THREE.Group();
        const plank = new THREE.Mesh(new THREE.BoxGeometry(1.5 * M, 0.2 * M, 0.03 * M), board);
        plank.position.y = 0.85 * M;
        for (const sx of [-0.62, 0.62]) for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05 * M, 0.95 * M, 0.05 * M), mat.white);
          leg.position.set(sx * M, 0.45 * M, sz * 0.14 * M);
          leg.rotation.x = sz * 0.18;
          b.add(leg);
        }
        b.add(plank);
        b.position.set(s.x + Math.cos(s.a + Math.PI / 2) * k * 0.9 * M, 0, s.z + Math.sin(s.a + Math.PI / 2) * k * 0.9 * M);
        b.rotation.y = -s.a;
        g.add(b);
      }
      v.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08 * M, 10, 8), mat.amber.clone());
      v.beacon.position.set(s.x, 1.02 * M, s.z);
      g.add(v.beacon);
      for (const [key, d, a] of [['toolbox', 1.1, 0.9], ['generator', 1.4, -0.7]]) {
        const thing = buildThing(key);
        if (!thing) continue;
        thing.scale.setScalar(M); // things are made in metres
        const x = s.x + Math.cos(s.a + a) * d * M, z = s.z + Math.sin(s.a + a) * d * M;
        if (!standable(x, z, 0.3 * M)) continue;
        thing.position.set(x, 0, z);
        thing.rotation.y = -s.a;
        g.add(thing);
        v.things.push(thing);
      }
      for (let i = 0; i < 3; i++) cone(g, s.x + Math.cos(s.a - 0.5 + i * 0.5) * 2.2 * M, s.z + Math.sin(s.a - 0.5 + i * 0.5) * 2.2 * M);
    },
    /** Quiet hours: a sign, and soft blue lights low on the ground. */
    quiet(g, c, v) {
      const s = spot(c, -1.2, 1.9 * 4 * M * 0.5, 0.35);
      if (s) aFrame(g, s.x, s.z, Math.PI / 2 - s.a, ['Quiet hours', 'after ten', 'thank you'], { bg: '#18233a', fg: '#cfe0ff' });
      v.glows = [];
      for (let i = 0; i < 6; i++) {
        const glow = new THREE.Mesh(new THREE.SphereGeometry(0.07 * M, 10, 8), new THREE.MeshBasicMaterial({ color: 0x8fb8ff, toneMapped: false, transparent: true, opacity: 0.7 }));
        glow.position.set(c.x + Math.cos(i * 1.05) * 1.6, 0.25 * M, c.z + Math.sin(i * 1.05) * 1.6);
        glow.userData.noCollide = true;
        g.add(glow);
        v.glows.push({ glow, phase: i });
      }
    },
    /** The buses: a stop with its flag and a timetable board, a bench, and people's luggage waiting by it. */
    bus(g, c) {
      const s = spot(c, 0.5, 2.2 * 4 * M * 0.5, 0.5);
      if (!s) return;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * M, 0.04 * M, 2.6 * M, 10), mat.steel);
      pole.position.set(s.x, 1.3 * M, s.z);
      const flagTex = boardTexture(['BUS', 'stop'], { bg: '#e8f3ff', fg: '#0b4a8f', frame: '#0b4a8f' });
      const flag = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * M, 0.28 * M, 0.04 * M, 28), [new THREE.MeshStandardMaterial({ color: 0x0b4a8f }), new THREE.MeshStandardMaterial({ map: flagTex }), new THREE.MeshStandardMaterial({ map: flagTex })]);
      flag.rotation.x = Math.PI / 2;
      flag.rotation.z = -s.a;
      flag.position.set(s.x, 2.45 * M, s.z);
      g.add(pole, flag);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.5 * M, 0.7 * M, 0.03 * M), [mat.dark, mat.dark, mat.dark, mat.dark,
        new THREE.MeshStandardMaterial({ map: boardTexture(['Timetable', 'new times', 'today'], { bg: '#f7f4ea', fg: '#1b2a3a', frame: '#2a3a4a' }) }), mat.dark]);
      board.position.set(s.x, 1.35 * M, s.z);
      board.rotation.y = Math.PI / 2 - s.a;
      board.translateZ(0.05 * M);
      g.add(board);
      const b = spot(c, s.a + 0.7, 2.2 * 4 * M * 0.5, 0.8);
      const bench = b && buildThing('solarBench');
      if (bench) {
        bench.scale.setScalar(M);
        bench.position.set(b.x, 0, b.z);
        bench.rotation.y = Math.PI / 2 - b.a;
        g.add(bench);
      }
      for (const [i, col] of [0x6b4b9a, 0x2f7a5a].entries()) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.4 * M, 0.55 * M, 0.22 * M), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }));
        bag.position.set(s.x + Math.cos(s.a + 1.6) * (0.5 + i * 0.45) * M, 0.275 * M, s.z + Math.sin(s.a + 1.6) * (0.5 + i * 0.45) * M);
        bag.rotation.y = i * 0.6;
        g.add(bag);
      }
    },
    /** Parcels: the courier's e-bike by a bank of parcel lockers, and a stack of boxes waiting to go. */
    parcels(g, c, v) {
      const s = spot(c, -0.9, 2.2 * 4 * M * 0.5, 0.7);
      if (!s) return;
      for (const [key, d, a] of [['parcelLockers', 0, 0], ['eBike', 1.2, 1.2]]) {
        const thing = buildThing(key);
        if (!thing) continue;
        const x = s.x + Math.cos(s.a + a) * d * M, z = s.z + Math.sin(s.a + a) * d * M;
        if (d && !standable(x, z, 0.4 * M)) continue;
        thing.scale.setScalar(M);
        thing.position.set(x, 0, z);
        thing.rotation.y = Math.PI / 2 - s.a + (d ? Math.PI / 2 : 0);
        g.add(thing);
        v.things.push(thing);
      }
      const card = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.9 });
      const tape = new THREE.MeshStandardMaterial({ color: 0xe9d9b0, roughness: 0.7 });
      const at = { x: s.x + Math.cos(s.a - 1.1) * 1.1 * M, z: s.z + Math.sin(s.a - 1.1) * 1.1 * M };
      for (const [w, h, d, x, y, z, rot] of [[0.5, 0.36, 0.4, 0, 0, 0, 0.1], [0.42, 0.3, 0.34, 0.02, 0.36, 0.01, -0.25], [0.3, 0.22, 0.26, 0.45, 0, 0.1, 0.4], [0.24, 0.18, 0.2, 0.05, 0.66, 0, 0.6]]) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(w * M, h * M, d * M), card);
        box.position.set(at.x + x * M, (y + h / 2) * M, at.z + z * M);
        box.rotation.y = rot;
        const band = new THREE.Mesh(new THREE.BoxGeometry(w * M * 1.002, h * M * 1.002, 0.05 * M), tape);
        band.position.copy(box.position);
        band.rotation.y = rot;
        g.add(box, band);
      }
    },
    /** A busy bridge: the weight-limit sign, cones lining the queue, and a marshal's board. */
    bridge(g, c) {
      const s = spot(c, 0, 2.2 * 4 * M * 0.5, 0.4);
      if (!s) return;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * M, 0.04 * M, 2.3 * M, 10), mat.steel);
      pole.position.set(s.x, 1.15 * M, s.z);
      const c2 = document.createElement('canvas');
      c2.width = c2.height = 128;
      const x = c2.getContext('2d');
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(64, 64, 62, 0, Math.PI * 2); x.fill();
      x.strokeStyle = '#d4202a'; x.lineWidth = 16; x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.stroke();
      x.fillStyle = '#111'; x.font = 'bold 44px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('18t', 64, 68);
      const tex = new THREE.CanvasTexture(c2);
      tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
      const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * M, 0.32 * M, 0.03 * M, 28), [mat.steel, face, face]);
      sign.rotation.x = Math.PI / 2;
      sign.rotation.z = -s.a + Math.PI / 2;
      sign.position.set(s.x, 2.1 * M, s.z);
      g.add(pole, sign);
      for (let i = 0; i < 4; i++) cone(g, s.x + Math.cos(s.a + 1.57) * (i - 1.5) * 0.9 * M, s.z + Math.sin(s.a + 1.57) * (i - 1.5) * 0.9 * M);
      const t = spot(c, s.a + 1.1, 1.8 * 4 * M * 0.5, 0.35);
      if (t) aFrame(g, t.x, t.z, Math.PI / 2 - t.a, ['Bridge', 'one load', 'at a time'], { bg: '#f7e04b', fg: '#1a1a1a', frame: '#1a1a1a' });
    },
    /** The budget: a board of residents' proposals with cards pinned on, and a ballot box on a little table. */
    budget(g, c) {
      const s = spot(c, 2.0, 2.0 * 4 * M * 0.5, 0.6);
      if (!s) return;
      const cv = document.createElement('canvas');
      cv.width = 320; cv.height = 220;
      const x = cv.getContext('2d');
      x.fillStyle = '#b9926a'; x.fillRect(0, 0, 320, 220);
      x.fillStyle = '#2a1d10'; x.font = 'bold 26px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('Your ideas', 160, 34);
      const cards = ['#fff7c2', '#d8f1ff', '#ffe0e6', '#e3ffd9', '#f1e3ff', '#fff'];
      for (let i = 0; i < 6; i++) {
        const cx = 22 + (i % 3) * 98, cy = 54 + Math.floor(i / 3) * 80;
        x.save(); x.translate(cx + 40, cy + 30); x.rotate(((i * 37) % 9 - 4) * 0.02);
        x.fillStyle = cards[i]; x.fillRect(-40, -28, 80, 60);
        x.fillStyle = '#555'; for (let l = 0; l < 3; l++) x.fillRect(-30, -14 + l * 13, 50 - l * 10, 3);
        x.fillStyle = '#d4202a'; x.beginPath(); x.arc(0, -24, 4, 0, Math.PI * 2); x.fill();
        x.restore();
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.3 * M, 0.9 * M, 0.04 * M), [mat.wood, mat.wood, mat.wood, mat.wood, face, mat.wood]);
      board.position.set(s.x, 1.45 * M, s.z);
      board.rotation.y = Math.PI / 2 - s.a;
      g.add(board);
      for (const k of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06 * M, 1.9 * M, 0.06 * M), mat.wood);
        leg.position.set(s.x + Math.cos(s.a + Math.PI / 2) * k * 0.6 * M, 0.95 * M, s.z + Math.sin(s.a + Math.PI / 2) * k * 0.6 * M);
        g.add(leg);
      }
      const t = spot(c, s.a + 0.9, 1.7 * 4 * M * 0.5, 0.45);
      if (!t) return;
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.8 * M, 0.04 * M, 0.5 * M), mat.wood);
      top.position.set(t.x, 0.74 * M, t.z);
      top.rotation.y = -t.a;
      g.add(top);
      for (const [dx, dz] of [[-0.35, -0.2], [0.35, -0.2], [-0.35, 0.2], [0.35, 0.2]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04 * M, 0.72 * M, 0.04 * M), mat.dark);
        const ca = Math.cos(-t.a), sa = Math.sin(-t.a);
        leg.position.set(t.x + (dx * ca + dz * sa) * M, 0.36 * M, t.z + (-dx * sa + dz * ca) * M);
        g.add(leg);
      }
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.34 * M, 0.3 * M, 0.26 * M), new THREE.MeshStandardMaterial({ color: 0x2f5f9e, roughness: 0.4 }));
      box.position.set(t.x, 0.91 * M, t.z);
      box.rotation.y = -t.a;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.16 * M, 0.01 * M, 0.02 * M), mat.dark);
      slot.position.set(t.x, 1.065 * M, t.z);
      slot.rotation.y = -t.a;
      g.add(box, slot);
    },
    /** Market day: warm bunting, a deals board, balloons on strings. */
    market(g, c, v) {
      const ab = postsFor(c, -0.3, 2.8 * 4 * M * 0.5, 3.2 * M);
      if (ab) v.flags = bunting(g, ab[0], ab[1], 3.2 * M, [0xff8a3d, 0xffc857, 0xff5d5d]);
      const s = spot(c, 1.3, 1.8 * 4 * M * 0.5, 0.35);
      if (s) {
        aFrame(g, s.x, s.z, Math.PI / 2 - s.a, ['Deals today', 'two for one', 'members save']);
        v.floaters = [];
        for (let i = 0; i < 3; i++) {
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16 * M, 14, 12), new THREE.MeshStandardMaterial({ color: FLAGS[i * 2], roughness: 0.3 }));
          ball.scale.y = 1.18;
          ball.position.set(s.x + (i - 1) * 0.2 * M, 1.55 * M + i * 0.12 * M, s.z);
          const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004 * M, 0.004 * M, 0.7 * M, 3), mat.white);
          string.position.set(ball.position.x, 0.95 * M + i * 0.12 * M, s.z);
          g.add(ball, string);
          v.floaters.push({ o: ball, y: ball.position.y, phase: i * 1.3, sway: true });
        }
      }
    },
  };

  function make(s) {
    const g = new THREE.Group();
    g.name = `scenario:${s.id}`;
    const c = toWorld(s.x, s.y);
    const v = { id: s.id, group: g, status: '', things: [], look: s.look, born: performance.now(), tile: `${s.x},${s.y}` };
    refresh(); // what stands here now, so nothing is built into it
    building = s.id;
    (LOOKS[s.look] ?? (() => {}))(g, c, v);
    building = null;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow || o.position.y > 0.05; o.receiveShadow = true; } });
    const tag = document.createElement('div');
    const label = new CSS2DObject(tag);
    // Two scenarios at one place: their signs one above the other, not on top of each other.
    const below = [...views.values()].filter((o) => o.tile === v.tile).length;
    label.position.set(c.x, 2.35 + below * 0.5, c.z);
    g.add(label);
    v.tag = tag;
    v.at = c;
    // Left unanswered it gets worse (R3): a warning ring on the ground, wider and redder at each stage.
    const warn = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffa31a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    warn.rotation.x = -Math.PI / 2;
    warn.position.set(c.x, 0.04, c.z);
    warn.visible = false;
    g.add(warn);
    v.warn = warn;
    scene.add(g);
    return v;
  }

  function dispose(v) {
    taken = taken.filter((t) => t.id !== v.id);
    scene.remove(v.group);
    v.tag.remove();
    for (const t of v.things) disposeThing(t);
    v.group.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry?.dispose();
      for (const m of [o.material].flat()) if (m && !Object.values(mat).includes(m)) { m.map?.dispose(); m.dispose(); }
    });
  }

  // One loop moves every scenario (rain rings, sparks, haze, lanterns, a beacon, bunting in the wind).
  let lastConfetti = 0;
  animated.push((t) => {
    const still = calm();
    for (const v of views.values()) {
      const done = v.status === 'resolved';
      for (const r of v.ripples ?? []) {
        const k = still || done ? 0.6 : (t * 0.8 + r.phase) % 1;
        r.ring.scale.setScalar(0.05 + k * r.r);
        r.ring.material.opacity = done ? 0 : 0.5 * (1 - k);
      }
      if (v.spark) {
        const on = !done && !still && Math.sin(t * 9) * Math.sin(t * 2.3 + 1) > 0.55;
        v.spark.visible = on;
        v.spark.scale.setScalar(0.6 + Math.random() * 0.8);
        v.light.intensity = on ? 2.5 + Math.random() * 2 : 0;
      }
      for (const h of v.haze ?? []) {
        const k = still ? 0.5 : (t * 0.25 + h.phase) % 1;
        h.p.position.y = 0.15 + k * 1.4;
        h.p.material.opacity = done ? 0 : 0.14 * Math.sin(k * Math.PI);
        h.p.rotation.y = t * 0.1 + h.phase * 6;
      }
      for (const f of v.floaters ?? []) {
        if (still) continue;
        f.o.position.y = f.y + Math.sin(t * 0.9 + f.phase) * (f.sway ? 0.04 : 0.12);
        if (f.sway) f.o.rotation.z = Math.sin(t * 1.3 + f.phase) * 0.12;
        else { f.o.position.x = v.at.x + Math.cos(f.a + t * 0.05) * f.r; f.o.position.z = v.at.z + Math.sin(f.a + t * 0.05) * f.r; }
      }
      if (v.beacon) v.beacon.material.color.setHex(!still && Math.sin(t * 6) > 0 ? 0xffa31a : 0x3a2405);
      if (v.warn?.visible) v.warn.material.opacity = done ? 0 : (still ? 0.45 : 0.3 + 0.25 * Math.sin(t * (1.5 + v.stage)));
      for (const [i, f] of (v.flags ?? []).entries()) if (!still) f.rotation.x = Math.sin(t * 2.2 + i * 0.6) * 0.25;
      for (const gl of v.glows ?? []) gl.glow.material.opacity = still ? 0.6 : 0.45 + 0.3 * Math.sin(t * 1.2 + gl.phase);
      if (v.confetti && !still && !done && t - lastConfetti > 7) {
        lastConfetti = t;
        effects?.burst({ x: v.at.x, y: 2.2, z: v.at.z }, [0xff5d5d, 0xffc857, 0x5ad1a0, 0x5aa9ff], 36);
      }
    }
  });

  /** The scenarios from the snapshot: happening now, or answered within the hour. */
  return function sync(list) {
    const seen = new Set();
    for (const s of list ?? []) {
      seen.add(s.id);
      let v = views.get(s.id);
      if (!v) { v = make(s); views.set(s.id, v); }
      if (v.status === 'active' && s.status === 'resolved') {
        effects?.burst({ x: v.at.x, y: 1.6, z: v.at.z }, [0x00ff9d, 0xffc857, 0x8fd3ff], 72);
        effects?.ribbon(v.at, `✓ ${s.title}: answered`);
      }
      const key = `${s.status}|${s.stage ?? 0}|${s.twist ? 1 : 0}`;
      if (v.key === key) continue;
      v.key = key;
      v.status = s.status;
      v.stage = s.status === 'active' ? s.stage ?? 0 : 0;
      v.tag.className = `scenario-label ${s.status}${v.stage ? ` stage-${v.stage}` : ''}`;
      if (s.need) v.tag.dataset.info = `need:${s.need}`;
      v.tag.textContent = s.status === 'resolved' ? `✓ ${ICON[s.look] ?? ''} ${s.title} · answered` : `${ICON[s.look] ?? '✦'} ${s.title}${s.need ? ` · ${s.need}` : ''}${s.twist ? ' · 🔀 twist' : ''}`;
      // What leaving it is doing, and why (R3).
      if (v.stage && s.consequence) {
        const line = document.createElement('span');
        line.className = 'scenario-worse';
        line.textContent = `⚠ ${s.consequence}, ${s.cause}`;
        v.tag.append(line);
      }
      v.warn.visible = v.stage > 0;
      v.warn.scale.setScalar(1.6 + v.stage * 1.1);
      v.warn.material.color.setHex([0xffa31a, 0xffa31a, 0xff6a2a, 0xff3b3b][v.stage]);
    }
    for (const [id, v] of views) if (!seen.has(id)) { dispose(v); views.delete(id); }
    // Lines down, an outage: the homes round it go dark until it is answered, more of them the longer it lasts (R3).
    onDark((list ?? []).filter((s) => s.look === 'dark' && s.status === 'active').map((s) => { const c = toWorld(s.x, s.y); return { x: c.x, z: c.z, r: DARK_R * (1 + 0.35 * (s.stage ?? 0)) }; }));
  };
}
