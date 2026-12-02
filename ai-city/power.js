// Power you can see: two stations, lines to every lantern-lit home, light pulsing along the lines
// once an agent's power plan holds (and lanterns that flicker until one does), warm glow on the
// ground under lit homes, and strings of lights between neighbouring lit homes.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,190,110,0.95)');
  r.addColorStop(0.45, 'rgba(255,150,70,0.35)');
  r.addColorStop(1, 'rgba(255,140,60,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * `facing(home)`: +1 when a home's house fronts south (+z), -1 north. Houses stand behind their front door, so the
 * lanterns hang on the front wall (on little brackets, either side of the porch and clear of the door), and the
 * lines and strings of lights end at the front corners, out past the eaves: never inside a house (glitch hunt).
 * `blocked(x, y, z, r, wallZ)`: whether a lantern there (or its bracket back to the wall) would touch the house: a bay
 * window, a porch, a sill; `version()` changes when houses are rebuilt, so the lanterns are hung again.
 */
export function createPowerViews({ scene, toWorld, animated, lit, calm = () => false, facing = () => 1, blocked = () => false, version = () => 0 }) {
  const root = new THREE.Group();
  scene.add(root);
  const glowTex = glowTexture();
  const warm = new THREE.MeshBasicMaterial({ color: 0xffb35c, toneMapped: false, transparent: true });
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfff1b0, toneMapped: false });
  const steel = new THREE.MeshStandardMaterial({ color: 0x2a3a46, metalness: 0.6, roughness: 0.4 });
  const coil = new THREE.MeshBasicMaterial({ color: 0x8fd3ff, toneMapped: false, transparent: true });
  let key = '';
  let pulses = [];
  let lanterns = [];
  let glows = [];
  let lines = [];
  let lightsOn = true;

  // The stations are always there.
  let stationsBuilt = false;
  function buildStations(stations) {
    for (const st of stations) {
      const at = toWorld(st.x, st.y);
      const g = new THREE.Group();
      g.position.set(at.x, 0, at.z);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.5), steel);
      base.position.y = 0.25;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 10), coil);
      top.position.y = 0.75;
      base.castShadow = true;
      g.add(base, top);
      const tag = document.createElement('div');
      tag.className = 'board-label power-label';
      tag.textContent = `⚡ ${st.id} Station`;
      const label = new CSS2DObject(tag);
      label.position.y = 1.35;
      g.add(label);
      scene.add(g);
      animated.push((t) => { coil.opacity = 0.55 + 0.35 * Math.abs(Math.sin(t * 2.2)); });
    }
    stationsBuilt = true;
  }

  function clear() {
    for (const o of [...root.children]) { root.remove(o); o.traverse((x) => x.geometry?.dispose?.()); }
    pulses = []; lanterns = []; glows = []; lines = [];
  }

  /** Where a line or a string of lights meets a house: its front corner on the `side` given (-1 west, +1 east), out past the eaves. */
  function cornerOf(h, side) { const c = toWorld(h.x, h.y), f = facing(h); return new THREE.Vector3(c.x + side * 0.98, 1.17, c.z + f * 0.26); }

  function build(power) {
    clear();
    lightsOn = power.lights === 'on';
    for (const h of power.homes) {
      const at = toWorld(h.x, h.y);
      // Warm glow on the ground, stronger with more lanterns.
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + h.demand * 0.25, 1.6 + h.demand * 0.25),
        new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      glow.rotation.x = -Math.PI / 2;
      const f = facing(h);
      glow.position.set(at.x, 0.03, at.z + f * 0.45);
      root.add(glow);
      glows.push({ mesh: glow, seed: h.x * 7 + h.y });
      // Lanterns on brackets on the front wall, about 2.3 m up: either side of the porch, clear of the door and windows' frames.
      const wall = at.z - f * 0.04; // the front wall's face
      const want = Math.max(0, Math.min(4, h.demand - 1));
      let hung = 0;
      for (const dx of [-0.74, 0.74, -0.98, 0.98, -0.5, 0.5]) {
        if (hung >= want) break;
        const z = wall + f * 0.13;
        const y = [0.9, 0.78].find((yy) => !blocked(at.x + dx, yy, z, 0.06, wall));
        if (y === undefined) continue;
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), warm);
        l.position.set(at.x + dx, y, z);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.13), steel);
        arm.position.set(at.x + dx, y + 0.06, wall + f * 0.065);
        root.add(l, arm);
        lanterns.push({ mesh: l, seed: hung + h.x });
        hung++;
      }
      // Lines from both stations, arcing over the street.
      for (const st of power.stations) {
        const a = toWorld(st.x, st.y, 1.0), b = cornerOf(h, Math.sign(a.x - at.x) || 1);
        const mid = a.clone().lerp(b, 0.5);
        mid.y += 1.2;
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(24)),
          new THREE.LineBasicMaterial({ color: lightsOn ? 0xffd27a : 0x5a6470, transparent: true, opacity: lightsOn ? 0.55 : 0.25 }));
        root.add(line);
        lines.push(line);
        if (lightsOn) {
          for (let k = 0; k < 2; k++) {
            const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), pulseMat);
            root.add(p);
            pulses.push({ mesh: p, curve, offset: k / 2 + (h.x % 3) * 0.13 });
          }
        }
      }
    }
    // Strings of lights between neighbouring lit homes: next door in the same row (both fronts the same way), corner to
    // corner along their fronts. Never back to back or across the road (it would run through the houses, or the buses).
    const homes = power.homes;
    for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) {
      const a = homes[i], b = homes[j];
      if (Math.abs(a.x - b.x) > 3.6 || Math.abs(a.y - b.y) > 0.5 || facing(a) !== facing(b)) continue;
      const [w, e] = a.x < b.x ? [a, b] : [b, a];
      const pa = cornerOf(w, 1), pb = cornerOf(e, -1);
      if (pb.x - pa.x < 0.3) continue;
      for (let k = 1; k < 9; k++) {
        const u = k / 9;
        const p = pa.clone().lerp(pb, u);
        p.y -= Math.sin(u * Math.PI) * 0.3;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), warm);
        bulb.position.copy(p);
        root.add(bulb);
        lanterns.push({ mesh: bulb, seed: k * 3 + i });
      }
      const sag = new THREE.QuadraticBezierCurve3(pa, pa.clone().lerp(pb, 0.5).add(new THREE.Vector3(0, -0.3, 0)), pb);
      root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(sag.getPoints(16)), new THREE.LineBasicMaterial({ color: 0x3a2a1a })));
    }
  }

  animated.push((t) => {
    const night = lit.lightsOn ?? 1;
    const still = calm();
    for (const p of pulses) {
      const u = (t * 0.35 + p.offset) % 1;
      p.mesh.position.copy(p.curve.getPoint(still ? p.offset % 1 : u));
      p.mesh.visible = night > 0.15;
    }
    // Until a plan holds, lanterns flicker; with one, they glow steadily.
    const flicker = (seed) => (lightsOn || still ? 1 : 0.35 + 0.65 * Math.max(0, Math.sin(t * 9 + seed * 2.7) * Math.sin(t * 3.1 + seed)));
    for (const l of lanterns) l.mesh.scale.setScalar(0.6 + 0.4 * night * flicker(l.seed));
    warm.opacity = 0.5 + 0.5 * night;
    for (const g of glows) g.mesh.material.opacity = night * 0.85 * flicker(g.seed);
  });

  return function sync(power) {
    if (!power) return;
    if (!stationsBuilt) buildStations(power.stations);
    const next = JSON.stringify([power.homes, power.lights, version()]);
    if (next === key) return;
    key = next;
    build(power);
  };
}
