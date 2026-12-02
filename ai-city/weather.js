// Weather you can feel (W1). The city decides the weather (so everyone sees the same sky); this draws it:
// - rain everywhere you look: fine streaks close round the camera and a wider, fainter curtain over everything in
//   view, so it covers the city from the street and from the sky alike; drizzle is light and slow, rain heavier,
//   a storm a slanting downpour; the graphics card moves every drop, so there can be thousands;
// - splashes on the ground and rings on the water;
// - lightning in a thunderstorm (with thunder a moment later), and the sky, the fog and the light changing with the
//   cloud (updateDaylight asks tint() how much).
// The streets getting wet, puddles, umbrellas and headlights are app.js's and life.js's (they read rain and wet).
import * as THREE from 'three';

const GREY_DAY = new THREE.Color(0x6b7782);
const GREY_NIGHT = new THREE.Color(0x111820);
const STORM_DAY = new THREE.Color(0x4a535c);
const GOLD = new THREE.Color(0xf2c27a);
const MIST = new THREE.Color(0x9fb3c2);
/** What each kind of weather does, when the city's numbers are missing (an old server, or ?weather= for pictures). */
export const WEATHER_KINDS = {
  clear: { rain: 0, cloud: 0.08, wind: 0.1 }, haze: { rain: 0, cloud: 0.15, wind: 0.05 }, mist: { rain: 0, cloud: 0.45, wind: 0.05 },
  cloudy: { rain: 0, cloud: 0.65, wind: 0.25 }, drizzle: { rain: 0.35, cloud: 0.75, wind: 0.2 }, rain: { rain: 0.7, cloud: 0.88, wind: 0.45 },
  storm: { rain: 1, cloud: 1, wind: 0.9 },
};

const VERT = /* glsl */ `
  attribute vec3 aSeed;
  attribute vec2 aCorner;
  uniform float uTime, uSpeed, uLen, uWidth, uFogNear, uFogFar;
  uniform vec3 uCentre, uSize;
  uniform vec2 uWind;
  varying float vAlpha, vAlong;
  void main() {
    float speed = uSpeed * (0.8 + 0.4 * aSeed.z);
    float fall = uTime * speed;
    vec3 vel = normalize(vec3(uWind.x, -1.0, uWind.y));
    // A drop stays put in the world as the camera moves; the box wraps round it.
    vec3 p;
    p.y = uCentre.y - uSize.y * 0.5 + mod(aSeed.y * uSize.y - fall, uSize.y);
    float drift = (uCentre.y + uSize.y * 0.5 - p.y);
    p.x = uCentre.x + mod(aSeed.x * uSize.x + vel.x * drift - uCentre.x, uSize.x) - uSize.x * 0.5;
    p.z = uCentre.z + mod(aSeed.z * 997.0 * uSize.z + vel.z * drift - uCentre.z, uSize.z) - uSize.z * 0.5;
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(vel, toCam));
    float d = distance(cameraPosition, p);
    // Close drops stay fine threads instead of growing into dashes.
    float w = uWidth * clamp(d / 7.0, 0.3, 1.0);
    vec3 pos = p + side * aCorner.x * w - vel * aCorner.y * uLen;
    float edge = 1.0 - smoothstep(0.32, 0.5, max(abs(p.x - uCentre.x) / uSize.x, abs(p.z - uCentre.z) / uSize.z));
    float fog = 1.0 - 0.85 * smoothstep(uFogNear, uFogFar, d);
    vAlpha = smoothstep(1.2, 4.5, d) * edge * fog * step(0.0, p.y);
    vAlong = aCorner.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vAlpha, vAlong;
  void main() {
    float a = uAlpha * vAlpha * (1.0 - vAlong) * smoothstep(0.0, 0.15, vAlong + 0.02);
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, a);
  }`;

/** Splashes: little rings on the ground where drops land, each one at a new spot every time it plays. */
const SPLASH_VERT = /* glsl */ `
  attribute vec3 aSeed;
  attribute vec2 aCorner;
  uniform float uTime, uRate;
  uniform vec3 uCentre;
  uniform float uSpread;
  varying float vAge;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n) * 43758.5453123); }
  void main() {
    float period = 0.55;
    float t = uTime * uRate + aSeed.x * period;
    float cycle = floor(t / period);
    vAge = fract(t / period);
    vec2 cell = floor(uCentre.xz / uSpread);
    vec2 r = vec2(hash(cycle * 13.1 + aSeed.y * 91.7), hash(cycle * 7.3 + aSeed.z * 53.9)) - 0.5;
    vec3 p = vec3(uCentre.x + r.x * uSpread, 0.025, uCentre.z + r.y * uSpread);
    float size = 0.015 + 0.06 * vAge;
    vUv = aCorner;
    gl_Position = projectionMatrix * viewMatrix * vec4(p + vec3(aCorner.x, 0.0, aCorner.y) * size, 1.0);
  }`;
const SPLASH_FRAG = /* glsl */ `
  uniform float uAlpha;
  varying float vAge;
  varying vec2 vUv;
  void main() {
    float d = length(vUv);
    float ring = smoothstep(0.62, 0.8, d) * (1.0 - smoothstep(0.8, 1.0, d));
    float a = uAlpha * ring * (1.0 - vAge);
    if (a < 0.004) discard;
    gl_FragColor = vec4(0.82, 0.9, 1.0, a);
  }`;

/** Quads for drops (or splashes): four corners each, with a random seed shared by the four. */
function quads(count, corners) {
  const seed = new Float32Array(count * 4 * 3), corner = new Float32Array(count * 4 * 2), index = new Uint32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < 4; k++) { seed.set(s, (i * 4 + k) * 3); corner.set(corners[k], (i * 4 + k) * 2); }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 4 * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  return geo;
}

/**
 * @param {{ scene: THREE.Scene, animated: Function[], toWorld: Function, water: [number, number][], camera: THREE.Camera,
 *   centre: () => THREE.Vector3, calm: () => boolean, detail: () => number, indoors?: () => boolean, onThunder?: (delay: number, loud: number) => void }} opts
 */
export function createWeather({ scene, animated, toWorld, water, levelAt = () => 0.05, camera, centre, calm, detail, indoors = () => false, onThunder = () => {} }) {
  let weather = { kind: 'clear', cloud: 0, mood: '', rain: 0, wind: 0, wet: 0 };
  let shown = 0; // the rain drawn now, easing towards the city's

  // Two curtains of rain: close round the camera, and wide over what you're looking at.
  const layer = (count, opts) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uSpeed: { value: opts.speed }, uLen: { value: opts.len }, uWidth: { value: opts.width },
        uCentre: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector3(...opts.size) }, uWind: { value: new THREE.Vector2() },
        uColor: { value: new THREE.Color(opts.color) }, uAlpha: { value: 0 }, uFogNear: { value: 60 }, uFogFar: { value: 200 },
      },
    });
    const mesh = new THREE.Mesh(quads(count, [[-1, 0], [1, 0], [-1, 1], [1, 1]]), mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    return { mesh, mat, count, ...opts };
  };
  // Sizes in world units (2.5 m each): falling at about 9 m/s, streaks the length a drop moves in a blink.
  const near = layer(6000, { size: [26, 20, 26], speed: 3.6, len: 0.3, width: 0.0055, color: 0xc8dcec, alpha: 0.42 });
  const far = layer(9000, { size: [150, 60, 150], speed: 3.6, len: 1.0, width: 0.04, color: 0xa9bfd0, alpha: 0.24 });

  const splashMat = new THREE.ShaderMaterial({
    vertexShader: SPLASH_VERT, fragmentShader: SPLASH_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uRate: { value: 1 }, uCentre: { value: new THREE.Vector3() }, uSpread: { value: 22 }, uAlpha: { value: 0 } },
  });
  const splashes = new THREE.Mesh(quads(1200, [[-1, -1], [1, -1], [-1, 1], [1, 1]]), splashMat);
  splashes.frustumCulled = false;
  splashes.visible = false;
  splashes.renderOrder = 2;
  scene.add(splashes);

  // Lightning: a cold flash over everything, then thunder.
  const flashLight = new THREE.HemisphereLight(0xe4ecff, 0x3a3f55, 0);
  scene.add(flashLight);
  let flash = 0, nextBolt = 0, bolt = null;

  // Ripples on the pond, the bay and the canal.
  const ringGeo = new THREE.RingGeometry(0.16, 0.2, 24);
  const ripples = Array.from({ length: 40 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    scene.add(m);
    return { m, age: 1 };
  });
  let nextRipple = 0;
  /** One ring spreading on the water at a tile (a raindrop, a fish, a wish coin); big makes a wider ring. */
  function ripple(wx, wy, big = false) {
    const r = ripples.find((q) => q.age >= 1);
    if (!r) return;
    r.m.position.copy(toWorld(wx, wy, levelAt(wx, wy)));
    r.age = 0;
    r.big = big;
    r.m.visible = true;
  }
  let nextIdle = 0;
  const fogOf = () => (scene.fog ? [scene.fog.near, scene.fog.far] : [60, 200]);

  animated.push((t, dt) => {
    const inside = indoors();
    const want = calm() || inside ? 0 : weather.rain ?? 0;
    shown += (want - shown) * Math.min(1, dt * 0.8);
    if (shown < 0.01 && want === 0) shown = 0;
    const raining = shown > 0.01;
    // Drizzle falls slower and finer; a storm drives the rain sideways.
    const heavy = Math.min(1, Math.max(0, (shown - 0.3) / 0.7));
    const wind = (weather.wind ?? 0) * 0.55;
    const [fogNear, fogFar] = fogOf();
    const amount = Math.max(0.25, detail());
    for (const l of [near, far]) {
      l.mesh.visible = raining;
      if (!raining) continue;
      const u = l.mat.uniforms;
      u.uTime.value = t;
      u.uSpeed.value = l.speed * (0.55 + 0.45 * heavy + 0.4 * wind);
      u.uLen.value = l.len * (0.5 + 0.7 * heavy);
      u.uWidth.value = l.width * (0.75 + 0.6 * heavy);
      u.uWind.value.set(wind * 0.55, wind * 0.25);
      u.uAlpha.value = l.alpha * Math.min(1, 0.45 + shown);
      u.uFogNear.value = fogNear;
      u.uFogFar.value = fogFar;
      // How many drops: as many as the rain is heavy, and the quality allows.
      const n = Math.round(l.count * Math.min(1, 0.18 + shown) * amount);
      l.mesh.geometry.setDrawRange(0, n * 6);
    }
    if (raining) {
      const cam = camera.position, focus = centre();
      near.mat.uniforms.uCentre.value.set(cam.x, Math.max(near.size[1] * 0.35, cam.y), cam.z);
      // The wide curtain hangs over what you're looking at, from the ground to well above the camera.
      far.mat.uniforms.uCentre.value.set(focus.x, Math.max(far.size[1] * 0.5, cam.y * 0.6), focus.z);
      const height = Math.max(8, cam.y);
      far.mat.uniforms.uSize.value.set(Math.min(260, 60 + height * 2.2), Math.max(60, height * 1.3), Math.min(260, 60 + height * 2.2));
    }
    splashes.visible = raining && camera.position.y < 40;
    if (splashes.visible) {
      splashMat.uniforms.uTime.value = t;
      splashMat.uniforms.uRate.value = 0.8 + 1.4 * shown;
      splashMat.uniforms.uCentre.value.copy(camera.position.y < 12 ? camera.position : centre());
      splashMat.uniforms.uSpread.value = 14 + camera.position.y * 0.9;
      splashMat.uniforms.uAlpha.value = 0.5 * shown;
      splashes.geometry.setDrawRange(0, Math.round(1200 * Math.min(1, 0.25 + shown) * amount) * 6);
    }
    // Rings on the water: a few in a drizzle, many in a downpour; and now and then even when it's dry.
    if (!raining && !calm() && water.length && t > nextIdle) {
      nextIdle = t + 1.5 + Math.random() * 3;
      const [wx, wy] = water[Math.floor(Math.random() * water.length)];
      ripple(wx + Math.random() - 0.5, wy + Math.random() - 0.5);
    }
    if (raining && water.length && t > nextRipple) {
      nextRipple = t + (0.16 - 0.13 * shown) * (0.6 + Math.random() * 0.8);
      const [wx, wy] = water[Math.floor(Math.random() * water.length)];
      ripple(wx + Math.random() - 0.5, wy + Math.random() - 0.5);
    }
    for (const r of ripples) {
      if (r.age >= 1) { r.m.visible = false; continue; }
      r.age += dt / 1.1;
      r.m.scale.setScalar(1 + r.age * (r.big ? 9 : 3.5));
      r.m.material.opacity = 0.5 * (1 - r.age);
    }
    // Lightning in a thunderstorm: a flash (or two), then thunder, closer or further.
    if (weather.kind === 'storm' && !calm() && !inside) {
      if (!nextBolt) nextBolt = t + 3 + Math.random() * 6;
      if (t > nextBolt) {
        nextBolt = t + 7 + Math.random() * 14;
        const close = Math.random();
        bolt = { at: t, double: Math.random() < 0.55, power: 0.6 + 0.4 * close };
        onThunder(0.6 + (1 - close) * 3, 0.5 + 0.5 * close);
      }
    } else nextBolt = 0;
    if (bolt) {
      const s = t - bolt.at;
      const pulse = (x, w) => Math.max(0, 1 - Math.abs(s - x) / w);
      flash = bolt.power * Math.max(pulse(0.05, 0.08), bolt.double ? 0.7 * pulse(0.32, 0.1) : 0, 0.35 * pulse(0.12, 0.25));
      if (s > 0.8) { bolt = null; flash = 0; }
    }
    flashLight.intensity = flash * 3.2;
  });

  return {
    ripple,
    /** The city's weather, as it comes (or the kind's usual numbers, for an old city or ?weather= pictures). */
    set(next) {
      if (!next) return;
      const usual = WEATHER_KINDS[next.kind] ?? WEATHER_KINDS.clear;
      weather = { ...usual, wet: usual.rain ? 0.8 : 0, ...next };
    },
    get current() { return weather; },
    /** The lightning's flash now (0 to 1), for the sky to light up with it. */
    get flash() { return flash; },
    /**
     * How the weather changes the sky, the fog and the light, given the daylight (0 night, 1 day).
     * Returns the colours to blend in and the factors for the lights and the fog distance.
     */
    tint(day) {
      const rain = weather.rain ?? 0;
      const overcast = Math.max(weather.cloud ?? 0, weather.kind === 'mist' ? 0.35 : 0);
      const grey = GREY_NIGHT.clone().lerp(weather.kind === 'storm' ? STORM_DAY : GREY_DAY, day);
      return {
        sky: { color: grey, amount: overcast * 0.75 },
        horizon: weather.kind === 'haze' ? { color: GOLD, amount: 0.4 * Math.max(0.3, day) } : weather.kind === 'mist' ? { color: MIST.clone().lerp(GREY_NIGHT, 1 - day), amount: 0.6 } : { color: grey, amount: overcast * 0.65 },
        // Rain closes the view in: drizzle a little, a downpour a lot.
        fog: weather.kind === 'mist' ? 0.25 : weather.kind === 'haze' ? 0.7 : (1 - overcast * 0.25) * (1 - 0.5 * rain),
        sun: 1 - 0.45 * overcast - 0.15 * rain,
        hemi: 1 - 0.15 * overcast - 0.18 * rain,
        /** Golden haze warms the light itself, so it shows from above too. */
        warm: weather.kind === 'haze' ? { color: GOLD, amount: 0.35 } : null,
      };
    },
  };
}
