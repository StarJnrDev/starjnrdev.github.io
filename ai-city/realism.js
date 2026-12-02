// Everyday realism (A13): light from the sky, drifting clouds, water that reflects, and real surfaces
// (asphalt, paving, grass, stone fronts with glass windows). Every texture is drawn here on a canvas,
// so nothing extra is downloaded.
import * as THREE from 'three';

// ------------------------------------------------------------------ noise

/** Tileable value noise with a few octaves, 0..1, size x size. */
export function tileNoise(size, octaves = 5, seed = 1) {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = 4 << o;
    const grid = new Float32Array(cells * cells);
    let s = seed * 9301 + o * 49297;
    for (let i = 0; i < grid.length; i++) { s = (s * 233280 + 49297) % 2147483647; grid[i] = (s % 10000) / 10000; }
    const at = (x, y) => grid[((y + cells) % cells) * cells + ((x + cells) % cells)];
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const texture = (canvas, srgb = true) => {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// ------------------------------------------------------------------ light from the sky

/**
 * The sky lights everything a little, and shows in anything shiny (glass, water, clothes). A small
 * picture of the sky is turned into soft lighting whenever the sky's colours change.
 */
export function createSkyLight({ renderer, scene }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const canvas = canvasOf(64, 32);
  const tex = texture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  let target = null;
  let key = '';
  return {
    /** top, horizon, ground: THREE.Color; intensity: how strongly the sky lights the city. */
    update(top, horizon, ground, intensity) {
      scene.environmentIntensity = intensity;
      const k = [top, horizon, ground].map((c) => c.getHexString()).join();
      if (k === key) return;
      key = k;
      const g = canvas.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, 16);
      grad.addColorStop(0, `#${top.getHexString()}`);
      grad.addColorStop(1, `#${horizon.getHexString()}`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 16);
      const below = g.createLinearGradient(0, 16, 0, 32);
      below.addColorStop(0, `#${horizon.clone().lerp(ground, 0.6).getHexString()}`);
      below.addColorStop(1, `#${ground.getHexString()}`);
      g.fillStyle = below;
      g.fillRect(0, 16, 64, 16);
      tex.needsUpdate = true;
      const next = pmrem.fromEquirectangular(tex);
      scene.environment = next.texture;
      target?.dispose();
      target = next;
    },
  };
}

// ------------------------------------------------------------------ clouds

/** A layer of soft clouds high over the city, drifting with the wind; the weather thickens them. */
export function createClouds({ scene, animated, calm }) {
  const N = 256;
  const noise = tileNoise(N, 6, 7);
  const c = canvasOf(N, N);
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  for (let i = 0; i < noise.length; i++) {
    const v = Math.round(noise[i] * 255);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = texture(c, false);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const uniforms = {
    tNoise: { value: tex }, uOffset: { value: new THREE.Vector2() }, uCover: { value: 0.35 },
    uLight: { value: new THREE.Color(0xffffff) }, uShade: { value: new THREE.Color(0x9aa6b2) }, uOpacity: { value: 0.9 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D tNoise; uniform vec2 uOffset; uniform float uCover; uniform vec3 uLight; uniform vec3 uShade; uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float n = texture2D(tNoise, vUv * 2.5 + uOffset).r * 0.7 + texture2D(tNoise, vUv * 6.0 - uOffset * 1.7).r * 0.3;
        float a = smoothstep(1.0 - uCover, 1.0 - uCover + 0.28, n);
        a *= 1.0 - smoothstep(0.3, 0.5, length(vUv - 0.5)); // fade out toward the horizon, no hard edge
        vec3 col = mix(uShade, uLight, smoothstep(0.35, 0.9, n));
        gl_FragColor = vec4(col, a * uOpacity);
        #include <colorspace_fragment>
      }`,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), mat);
  plane.rotation.x = Math.PI / 2;
  plane.position.y = 105; // high enough that zooming out never puts the camera above them (A14)
  plane.renderOrder = -2;
  plane.frustumCulled = false;
  scene.add(plane);
  animated.push((_t, dt) => { if (!calm()) uniforms.uOffset.value.x += dt * 0.0012; });
  return {
    /** day 0..1, dusk 0..1, cover 0..1 (how much of the sky is cloud), sun: the sunlight's colour. */
    update({ day, dusk, cover, sun }) {
      uniforms.uCover.value = THREE.MathUtils.clamp(cover, 0.05, 0.95);
      uniforms.uLight.value.setRGB(0.16, 0.18, 0.22).lerp(new THREE.Color(0xffffff), day).lerp(sun, dusk * 0.6);
      uniforms.uShade.value.setRGB(0.05, 0.06, 0.08).lerp(new THREE.Color(0x8d99a6), day).lerp(new THREE.Color(0x6a4a5a), dusk * 0.5);
      uniforms.uOpacity.value = 0.55 + 0.4 * day;
    },
  };
}

// ------------------------------------------------------------------ water

/** Ripples for water: a normal map that drifts slowly, so the pond and the bay catch the sky. */
export function waterNormals() {
  const N = 128;
  const h = tileNoise(N, 4, 3);
  const c = canvasOf(N, N);
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h[y * N + ((x + 1) % N)] - h[y * N + ((x - 1 + N) % N)];
    const dy = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x];
    const n = new THREE.Vector3(-dx * 6, -dy * 6, 1).normalize();
    const i = (y * N + x) * 4;
    img.data[i] = (n.x * 0.5 + 0.5) * 255;
    img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
    img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = texture(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Water that looks like water (Q20, Sir: "make the waters more realistic ... it is currently not acting like a realistic
 * water"): clear water over depth (a deep blue-green), smooth enough to mirror the sky, and more so the flatter you
 * look across it (as real water does: a Fresnel reflection, index 1.33); the sun glinting off it; and two layers of
 * ripples drifting different ways at different sizes, so the pattern never repeats as tiles. The sky it mirrors is the
 * city's own sky of the moment (setWaterSky: blue by day, gold at sunset, dark at night).
 * @param {{ color?: number, repeat?: [number, number], opacity?: number, flow?: [number, number], waves?: number }} o
 */
const waters = [];
let waterSky = null;
export function waterMaterial({ color = 0x123f4c, repeat = [1, 1], opacity = 0.94, flow = [0.012, 0.007], waves = 0.34 } = {}) {
  const a = waterNormals(), b = waterNormals();
  // A slow, broad swell, and fine ripples over it running another way.
  a.repeat.set(repeat[0], repeat[1]);
  b.repeat.set(repeat[0] * 2.6, repeat[1] * 2.6);
  b.center.set(0.5, 0.5);
  b.rotation = 1.1;
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.035, metalness: 0, ior: 1.333, specularIntensity: 1, envMap: waterSky, envMapIntensity: 1,
    normalMap: a, normalScale: new THREE.Vector2(waves * 0.7, waves * 0.7),
    clearcoat: 1, clearcoatRoughness: 0.015, clearcoatNormalMap: b, clearcoatNormalScale: new THREE.Vector2(waves * 0.8, waves * 0.8),
    transparent: opacity < 1, opacity,
  });
  waters.push({ m, a, b, flow });
  return m;
}
/** The ripples drift on (call every frame). */
export function flowWater(dt) {
  for (const w of waters) {
    w.a.offset.x += dt * w.flow[0]; w.a.offset.y += dt * w.flow[1];
    w.b.offset.x -= dt * w.flow[1] * 2.2; w.b.offset.y += dt * w.flow[0] * 1.8;
  }
}
/** The sky every water mirrors (a prefiltered environment made from the city's sky colours). */
export function setWaterSky(tex) {
  waterSky = tex;
  for (const w of waters) { w.m.envMap = tex; w.m.needsUpdate = true; }
}

// ------------------------------------------------------------------ building fronts

/**
 * Stone fronts with real windows, one bay per tile and one storey per repeat: a colour map (stone,
 * frames, glass), a roughness map (glass is smooth, stone is not) and a glow map (lit windows at night).
 */
export function facadeTextures() {
  const Wd = 64, Ht = 96;
  const color = canvasOf(Wd, Ht), rough = canvasOf(Wd, Ht), glow = canvasOf(Wd, Ht);
  const g = color.getContext('2d'), r = rough.getContext('2d'), e = glow.getContext('2d');
  // Stone, with a little grain.
  g.fillStyle = '#d9d4ca'; g.fillRect(0, 0, Wd, Ht);
  r.fillStyle = '#e0e0e0'; r.fillRect(0, 0, Wd, Ht);
  e.fillStyle = '#000'; e.fillRect(0, 0, Wd, Ht);
  const n = tileNoise(32, 3, 11);
  for (let y = 0; y < Ht; y += 2) for (let x = 0; x < Wd; x += 2) {
    const v = n[(y % 32) * 32 + (x % 32)];
    g.fillStyle = `rgba(${v > 0.5 ? '255,255,255' : '60,50,40'},${Math.abs(v - 0.5) * 0.18})`;
    g.fillRect(x, y, 2, 2);
  }
  // The floor slab between storeys, and the joints between bays.
  g.fillStyle = '#bdb6aa'; g.fillRect(0, Ht - 7, Wd, 7);
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, Ht - 8, Wd, 1); g.fillRect(0, 0, 1, Ht); g.fillRect(Wd - 1, 0, 1, Ht);
  // Two tall windows per bay: frames, glass that is darker below, a mullion and a sill.
  for (const [x0, lit] of [[9, '#ffd9a0'], [35, '#cfe6ff']]) {
    const y0 = 16, w = 20, hh = 54;
    g.fillStyle = '#efebe4'; g.fillRect(x0 - 2, y0 - 2, w + 4, hh + 4);
    const glass = g.createLinearGradient(0, y0, 0, y0 + hh);
    glass.addColorStop(0, '#5f7b8f'); glass.addColorStop(0.45, '#33475a'); glass.addColorStop(1, '#1e2a35');
    g.fillStyle = glass; g.fillRect(x0, y0, w, hh);
    g.fillStyle = '#efebe4'; g.fillRect(x0 + w / 2 - 1, y0, 2, hh); g.fillRect(x0, y0 + 20, w, 2);
    g.fillStyle = '#c8c1b4'; g.fillRect(x0 - 4, y0 + hh + 2, w + 8, 4);
    r.fillStyle = '#808080'; r.fillRect(x0 - 2, y0 - 2, w + 4, hh + 4);
    r.fillStyle = '#1a1a1a'; r.fillRect(x0, y0, w, hh);
    e.fillStyle = lit; e.fillRect(x0, y0, w, hh);
    e.fillStyle = '#000'; e.fillRect(x0 + w / 2 - 1, y0, 2, hh); e.fillRect(x0, y0 + 20, w, 2);
  }
  const maps = { map: texture(color), roughnessMap: texture(rough, false), emissiveMap: texture(glow) };
  for (const t of Object.values(maps)) { t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return maps;
}

// ------------------------------------------------------------------ the ground

/**
 * The ground as it would really be, drawn in metres (A14): asphalt roads 7 m wide with a dashed centre
 * line, zebra crossings and stop lines at every crossroads, kerbs, paved pavements beside the roads and
 * round the buildings, stone in the squares, wooden floors indoors, and grass everywhere else. A second
 * layer holds the city's painted markings, which glow softly at night. Also returns the kerb lines, so
 * they can be raised a little in 3D.
 * @param {{ rows: string[], W: number, H: number, places: any[], plots: any[], layout: any, P?: number }} opts
 */
export function groundTextures({ rows, W, H, places, plots, layout: L, P = 32 }) {
  const tile = (x, y) => rows[y]?.[x];
  const cw = Math.ceil(L.width * P), ch = Math.ceil(L.depth * P);
  const base = canvasOf(cw, ch), glow = canvasOf(cw, ch);
  const g = base.getContext('2d'), n = glow.getContext('2d');
  n.fillStyle = '#000'; n.fillRect(0, 0, cw, ch);
  const px = (wx) => (wx - L.left) * P, pz = (wz) => (wz - L.top) * P;
  /** A square's rectangle on the canvas. */
  const box = (x, y) => { const x0 = px(L.x(x - 0.5)), z0 = pz(L.z(y - 0.5)); return [x0, z0, px(L.x(x + 0.5)) - x0, pz(L.z(y + 0.5)) - z0]; };
  const inside = (p, x, y) => x >= p.area.x && x < p.area.x + p.area.w && y >= p.area.y && y < p.area.y + p.area.h;
  const near = (x, y, r, chars) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (chars.includes(tile(x + dx, y + dy))) return true; return false; };
  // What each square is made of. Walls are thin now: their squares are pavement outside and floor inside.
  const kind = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = tile(x, y);
    const place = places.find((p) => inside(p, x, y));
    let k;
    if (ch === '=') k = 'road';
    else if (ch === '~' || ch === '%') k = 'water';
    else if (ch === 'T') k = 'tree';
    else if (ch === '#' || ch === 'D') k = 'pavement';
    else if (place?.building) k = 'floor';
    else if (near(x, y, 1, '=#D')) k = 'pavement';
    else if (place && !place.homes && !/homes|gardens/.test(place.id)) k = 'square'; // streets of homes are lawns
    else k = 'grass';
    kind[y * W + x] = k;
  }
  // A tree stands in whatever is round it: in a pit in the pavement, or on the grass.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (kind[y * W + x] !== 'tree') continue;
    const count = {};
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = kind[(y + dy) * W + (x + dx)];
      if (x + dx < 0 || x + dx >= W || y + dy < 0 || y + dy >= H || !k || k === 'tree' || k === 'water' || k === 'road' || k === 'floor') continue;
      count[k] = (count[k] ?? 0) + 1;
    }
    kind[y * W + x] = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'grass';
  }
  const FILL = { road: '#3b3e42', water: '#1d3b46', grass: '#5e7a3f', floor: '#8a6a4c', pavement: '#a19c93', square: '#b3ab9b' };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { g.fillStyle = FILL[kind[y * W + x]]; g.fillRect(...box(x, y)); }

  /** Joints between slabs or boards, in metres, clipped to one rectangle. */
  const joints = (rect, along, across, stagger, color) => {
    const [x0, z0, w, d] = rect;
    g.save(); g.beginPath(); g.rect(x0, z0, w, d); g.clip();
    g.strokeStyle = color; g.lineWidth = 1;
    const a = along * P, b = across * P;
    const zs = Math.floor(z0 / b) * b;
    for (let z = zs, row = Math.round(zs / b); z <= z0 + d; z += b, row++) {
      g.beginPath(); g.moveTo(x0, z); g.lineTo(x0 + w, z); g.stroke();
      const shift = stagger ? (row % 2) * a / 2 : 0;
      for (let x = Math.floor((x0 - shift) / a) * a + shift; x <= x0 + w; x += a) { g.beginPath(); g.moveTo(x, z); g.lineTo(x, z + b); g.stroke(); }
    }
    g.restore();
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = kind[y * W + x];
    if (k === 'pavement') joints(box(x, y), 0.24, 0.24, false, 'rgba(60,55,48,0.28)'); // 60 cm slabs
    else if (k === 'square') joints(box(x, y), 0.44, 0.3, true, 'rgba(60,55,48,0.25)'); // large stones, laid like bricks
  }
  // Floors: each building's whole floor, out to the middle of its walls, in boards.
  for (const p of places.filter((q) => q.building)) {
    const { x, y, w, h } = p.area;
    const x0 = px(L.x(x - 1)), z0 = pz(L.z(y - 1)), x1 = px(L.x(x + w)), z1 = pz(L.z(y + h));
    g.fillStyle = FILL.floor; g.fillRect(x0, z0, x1 - x0, z1 - z0);
    joints([x0, z0, x1 - x0, z1 - z0], 0.9, 0.08, true, 'rgba(40,25,12,0.32)');
  }

  // Roads: kerbs where they meet anything else, a dashed centre line, and at every crossroads a zebra
  // crossing on each arm with a stop line before it.
  const both = (draw) => { draw(g, 0.9); draw(n, 0.5); };
  const kerbs = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (kind[y * W + x] !== 'road') continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ox = x + dx, oy = y + dy;
      if (ox < 0 || ox >= W || oy < 0 || oy >= H || kind[oy * W + ox] === 'road') continue;
      // The kerb runs along the shared edge, in world units.
      const ex = dx ? L.x(x + dx / 2) : null, ez = dy ? L.z(y + dy / 2) : null;
      if (dx) kerbs.push([ex, L.z(y - 0.5), ex, L.z(y + 0.5), dx, 0]);
      else kerbs.push([L.x(x - 0.5), ez, L.x(x + 0.5), ez, 0, dy]);
    }
  }
  g.fillStyle = 'rgba(20,20,22,0.55)'; // the gutter's shadow on the road side
  for (const [x0, z0, x1, z1, dx, dy] of kerbs) {
    const t = 0.05 * P;
    if (dx) g.fillRect(px(x0) - (dx > 0 ? t : 0), pz(z0), t, pz(z1) - pz(z0));
    else g.fillRect(px(x0), pz(z0) - (dy > 0 ? t : 0), px(x1) - px(x0), t);
  }
  const cols = [...L.roadCols].sort((a, b) => a - b), rowsAt = [...L.roadRows].sort((a, b) => a - b);
  const paint = (c, k, x0, z0, x1, z1) => { c.fillStyle = `rgba(238,238,230,${k})`; c.fillRect(px(Math.min(x0, x1)), pz(Math.min(z0, z1)), Math.abs(px(x1) - px(x0)), Math.abs(pz(z1) - pz(z0))); };
  const ZEBRA = 1.1, STRIPE = 0.2, LINE = 0.05;
  /** One street: along x (a row) or along z (a column). u runs along the street, v across it. */
  function street(alongX, at, crossings) {
    const v0 = alongX ? L.z(at - 0.5) : L.x(at - 0.5), v1 = alongX ? L.z(at + 0.5) : L.x(at + 0.5), vc = (v0 + v1) / 2;
    const u0 = alongX ? L.left : L.top, u1 = alongX ? L.right : L.bottom;
    const isRoad = (i) => (alongX ? tile(i, at) : tile(at, i)) === '=';
    const rect = (c, k, ua, va, ub, vb) => (alongX ? paint(c, k, ua, va, ub, vb) : paint(c, k, va, ua, vb, ub));
    // The junctions along it, as world ranges; markings keep clear of them.
    const junctions = crossings.map((j) => (alongX ? [L.x(j - 0.5), L.x(j + 0.5), j] : [L.z(j - 0.5), L.z(j + 0.5), j]));
    const clear = [];
    for (const [a, b, j] of junctions) {
      for (const side of [-1, 1]) {
        const next = j + side;
        if (!isRoad(next)) continue;
        // The zebra on this arm, then the stop line across the lane coming in.
        const edge = side < 0 ? a : b;
        const z0 = edge + side * 0.15, z1 = z0 + side * ZEBRA;
        for (let v = v0 + 0.15; v + STRIPE <= v1 - 0.1; v += STRIPE * 2) both((c, k) => rect(c, k, z0, v, z1, v + STRIPE));
        const stop = z1 + side * 0.25;
        // Driving on the right: coming into the junction from the far side, the lane is on the driver's right.
        const incoming = alongX ? (side > 0 ? [v0, vc] : [vc, v1]) : (side > 0 ? [vc, v1] : [v0, vc]);
        both((c, k) => rect(c, k, stop, incoming[0] + 0.06, stop + side * 0.09, incoming[1] - 0.02));
        clear.push([Math.min(edge, stop + side * 0.4), Math.max(edge, stop + side * 0.4)]);
      }
      clear.push([a, b]);
    }
    // The dashed centre line: 2.5 m dashes, 3.5 m gaps, between the junctions.
    for (let u = u0 + 0.3; u < u1; u += 2.4) {
      const e = Math.min(u + 1, u1);
      if (clear.some(([a, b]) => e > a && u < b)) continue;
      const i = alongX ? L.tileX((u + e) / 2) : L.tileY((u + e) / 2);
      if (!isRoad(i)) continue;
      both((c, k) => rect(c, k, u, vc - LINE / 2, e, vc + LINE / 2));
    }
  }
  for (const r of rowsAt) street(true, r, cols.filter((c) => tile(c, r) === '='));
  for (const c of cols) street(false, c, rowsAt.filter((r) => tile(c, r) === '='));
  // Kerb stones: a pale line on the pavement side of every kerb.
  g.fillStyle = '#cfcac0';
  for (const [x0, z0, x1, z1, dx, dy] of kerbs) {
    const t = 0.07 * P;
    if (dx) g.fillRect(px(x0) - (dx < 0 ? t : 0), pz(z0), t, pz(z1) - pz(z0));
    else g.fillRect(px(x0), pz(z0) - (dy < 0 ? t : 0), px(x1) - px(x0), t);
  }
  // Tree pits: a round of earth and grass round every tree standing in paving.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (tile(x, y) !== 'T' || kind[y * W + x] === 'grass') continue;
    g.fillStyle = '#4b3a2a'; g.beginPath(); g.arc(px(L.x(x)), pz(L.z(y)), 0.5 * P, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(94,122,63,0.7)'; g.beginPath(); g.arc(px(L.x(x)), pz(L.z(y)), 0.42 * P, 0, Math.PI * 2); g.fill();
  }

  // Grain: asphalt speckle, grass and stone texture, so nothing looks flat close up.
  const img = g.getImageData(0, 0, cw, ch);
  const AMP = { road: 18, water: 6, grass: 26, floor: 12, pavement: 10, square: 9 };
  const grain = tileNoise(64, 3, 5);
  const tx = Int32Array.from({ length: cw }, (_, i) => Math.min(W - 1, Math.max(0, L.tileX(L.left + (i + 0.5) / P))));
  const ty = Int32Array.from({ length: ch }, (_, i) => Math.min(H - 1, Math.max(0, L.tileY(L.top + (i + 0.5) / P))));
  for (let py = 0; py < ch; py++) {
    const row = ty[py] * W;
    for (let qx = 0; qx < cw; qx++) {
      const k = kind[row + tx[qx]];
      const a = AMP[k] ?? 8;
      const v = (Math.random() - 0.5) * a + (grain[(py % 64) * 64 + (qx % 64)] - 0.5) * a * (k === 'grass' ? 2.2 : 0.8);
      const i = (py * cw + qx) * 4;
      img.data[i] += v; img.data[i + 1] += v * (k === 'grass' ? 1.15 : 1); img.data[i + 2] += v;
    }
  }
  g.putImageData(img, 0, 0);
  // The city's own markings: place outlines, the plot lines at the markets, the plaza rings.
  const rectPx = (r, inset) => { const q = L.rect(r); return [px(q.x0) + inset * P, pz(q.z0) + inset * P, (q.w - 2 * inset) * P, (q.d - 2 * inset) * P]; };
  for (const p of places) {
    if (!p.building) {
      for (const [c, k] of [[g, 0.35], [n, 0.8]]) {
        c.strokeStyle = p.opensLater ? `rgba(120,130,140,${0.6 * k})` : `rgba(0,255,157,${0.55 * k})`;
        c.lineWidth = 2; c.setLineDash([0.35 * P, 0.25 * P]);
        c.strokeRect(...rectPx(p.area, 0.12));
        c.setLineDash([]);
      }
    }
    if (p.market) {
      for (const plot of plots) {
        if (plot.x < p.area.x || plot.x >= p.area.x + p.area.w || plot.y < p.area.y || plot.y >= p.area.y + p.area.h) continue;
        const r = rectPx(plot, 0.15);
        for (const [c, k] of [[g, 0.8], [n, 0.7]]) {
          c.strokeStyle = `rgba(255,200,87,${0.7 * k})`;
          c.lineWidth = 2; c.setLineDash([0.22 * P, 0.22 * P]);
          c.strokeRect(...r);
          c.setLineDash([]);
          c.fillStyle = `rgba(255,200,87,${0.85 * k})`;
          c.font = `bold ${Math.round(P * 0.5)}px monospace`;
          c.fillText(plot.id, r[0] + P * 0.2, r[1] + P * 0.6);
        }
      }
    }
    if (p.id === 'plaza') {
      const q = L.rect(p.area);
      for (const [rad, a] of [[3.4, 0.5], [2.5, 0.34], [1.6, 0.22]]) {
        for (const [c, k] of [[g, 0.3], [n, 1]]) { c.strokeStyle = `rgba(0,255,157,${a * k})`; c.lineWidth = 2; c.beginPath(); c.arc(px(q.cx), pz(q.cz), rad * P, 0, Math.PI * 2); c.stroke(); }
      }
    }
  }
  return { map: texture(base), glow: texture(glow), kinds: kind, kerbs };
}

// ------------------------------------------------------------------ trees

/**
 * A full, rounded tree crown: a few overlapping blobs, a little lumpy, lighter on top. Its normals point
 * out from the crown's centre, so the light falls on it softly like on a real canopy, not on facets.
 */
export function treeCrownGeometry(mergeGeometries) {
  const parts = [];
  const blobs = [[0, 0.05, 0, 0.42], [0.22, -0.06, 0.08, 0.3], [-0.2, -0.04, -0.1, 0.32], [0.05, -0.08, -0.24, 0.28], [-0.06, 0.2, 0.12, 0.27], [0.14, 0.14, -0.14, 0.25]];
  for (const [x, y, z, r] of blobs) {
    const g = new THREE.IcosahedronGeometry(r, 2);
    g.translate(x, y, z);
    parts.push(g);
  }
  const geo = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))); // (icosahedra come unindexed)
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Lumps, so the outline is never a perfect ball.
    const bump = 1 + 0.08 * Math.sin(v.x * 23 + v.y * 17) * Math.cos(v.z * 19 - v.y * 11);
    v.multiplyScalar(bump);
    pos.setXYZ(i, v.x, v.y, v.z);
    const n = v.clone().sub(new THREE.Vector3(0, 0.02, 0)).normalize();
    nrm.setXYZ(i, n.x, n.y, n.z);
    // Darker inside and underneath, lighter on top, with leafy speckle.
    const shade = 0.62 + 0.38 * THREE.MathUtils.clamp((v.y + 0.35) / 0.75, 0, 1) + (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.08;
    colors[i * 3] = shade * 0.95; colors[i * 3 + 1] = shade; colors[i * 3 + 2] = shade * 0.9;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// ------------------------------------------------------------------ distant towers

/**
 * The skyline's towers as real buildings: concrete floors and glass bands, worked out from where each
 * point is on the tower (so tall towers get more floors instead of stretched windows), and windows that
 * light up here and there at night.
 */
export function towerMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.5 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sc = vec3(1.0);
        #ifdef USE_INSTANCING
          sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif
        vLocal = (position + vec3(0.5)) * sc;
        vFace = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;\nvarying vec3 vFace;\nfloat cellHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float along = abs(vFace.x) > 0.5 ? vLocal.z : vLocal.x;
        vec2 cell = vec2(floor(along / 0.8), floor(vLocal.y / 0.9));
        float fx = fract(along / 0.8), fy = fract(vLocal.y / 0.9);
        float glass = abs(vFace.y) > 0.5 ? 0.0 : step(0.1, fx) * step(fx, 0.9) * step(0.22, fy) * step(fy, 0.9);
        diffuseColor.rgb *= mix(vec3(0.62, 0.62, 0.6), vec3(0.16, 0.22, 0.28) + 0.08 * cellHash(cell), glass);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.08, glass);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float on = step(0.58, cellHash(cell + 17.0));
        totalEmissiveRadiance *= glass * on * mix(vec3(1.0, 0.82, 0.55), vec3(0.75, 0.88, 1.0), step(0.8, cellHash(cell + 3.0)));`);
  };
  m.customProgramCacheKey = () => 'ai-city-tower';
  return m;
}
