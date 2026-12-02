// City problems in 3D: dark lamps, potholes with cones, burst pipes, buildings without power,
// a warning marker over each, and a green flash when an agent fixes one.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export const SEVERITY_COLORS = ['', '#ffc857', '#ff8a3d', '#ff4d4d'];
const ICON = { lamp: 'Lamp out', pothole: 'Pothole', pipe: 'Burst pipe', power: 'Power cut' };

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * lamps: Map "x,y" -> bulb mesh. trims: Map place id -> neon meshes.
 * Returns sync(state), to be called whenever a new city snapshot arrives.
 */
export function createProblemViews({ scene, toWorld, animated, lit, lamps, trims }) {
  const views = new Map(); // problem id -> { key, group, label, spray }
  const shownFixes = new Set();
  const deadBulb = new THREE.MeshBasicMaterial({ color: 0x2a2a2a, toneMapped: false });
  const dimTrim = new THREE.Color(0x1b252b);
  let deadLamps = new Set();
  let cutPower = new Map(); // place id -> severity
  for (const meshes of trims.values()) for (const m of meshes) m.userData.color = m.material.color.clone();

  const remove = (v) => {
    scene.remove(v.group);
    v.label.element.remove();
    scene.remove(v.label);
  };

  function makeView(p) {
    const group = new THREE.Group();
    // A dark lamp's marker hangs over the lamp itself, at the kerb (A14).
    const bulb = p.kind === 'lamp' && lamps.get(`${p.x},${p.y}`);
    const at = bulb ? bulb.position : toWorld(p.x, p.y);
    group.position.set(at.x, 0, at.z);
    const color = new THREE.Color(SEVERITY_COLORS[p.severity] ?? SEVERITY_COLORS[3]);
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    // Over a dark lamp it floats clear above the bulb (the bulb's top is at 1.75), not through it.
    const lift = bulb ? 2.1 : 1.75;
    marker.position.y = lift;
    group.add(marker);
    let spray = null;
    if (p.kind === 'pothole') {
      const geo = new THREE.CircleGeometry(0.3 + 0.12 * p.severity, 9);
      const pos = geo.attributes.position;
      for (let i = 1; i < pos.count; i++) {
        const k = 0.75 + ((i * 37) % 10) / 20;
        pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k);
      }
      const hole = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 1 }));
      hole.rotation.x = -Math.PI / 2;
      hole.position.y = 0.022;
      group.add(hole);
      const orange = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 0.25, roughness: 0.6 });
      const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 });
      for (let i = 0; i < p.severity + 1; i++) {
        const a = (i / (p.severity + 1)) * Math.PI * 2 + 0.4;
        const r = 0.42 + 0.12 * p.severity;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 10), orange);
        cone.position.set(Math.cos(a) * r, 0.12, Math.sin(a) * r);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.04, 10), white);
        band.position.set(cone.position.x, 0.13, cone.position.z);
        cone.castShadow = true;
        group.add(cone, band);
      }
    } else if (p.kind === 'pipe') {
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.3 + 0.24 * p.severity, 24),
        new THREE.MeshStandardMaterial({ color: 0x2a8cc4, transparent: true, opacity: 0.55, roughness: 0.3 }));
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.y = 0.02;
      group.add(puddle);
      const dropMat = new THREE.MeshBasicMaterial({ color: 0x9fdcff, toneMapped: false });
      spray = [];
      for (let i = 0; i < 6 + 4 * p.severity; i++) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), dropMat);
        drop.userData = { phase: (i * 0.137) % 1, angle: i * 2.39, height: 0.35 + 0.12 * p.severity };
        group.add(drop);
        spray.push(drop);
      }
    }
    // A triangle and filled pips say how bad it is, so colour is never the only clue.
    const pips = '●'.repeat(p.severity) + '○'.repeat(Math.max(0, 3 - p.severity));
    const tag = el('div', 'problem-label', `▲ ${p.id} · ${ICON[p.kind] ?? 'Problem'} · ${pips}`);
    tag.title = `Severity ${p.severity} of 3`;
    tag.dataset.info = `problem:${p.id}`;
    tag.style.setProperty('--c', SEVERITY_COLORS[p.severity] ?? SEVERITY_COLORS[3]);
    const label = new CSS2DObject(tag);
    label.position.set(at.x, lift + 0.4, at.z);
    scene.add(group, label);
    return { key: `${p.severity}`, group, label, marker, spray, lift };
  }

  /** A green ring and a "Fixed by" tag that fade away. */
  function fixEffect(f) {
    const at = toWorld(f.x, f.y);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40),
      new THREE.MeshBasicMaterial({ color: 0x00ff9d, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(at.x, 0.05, at.z);
    const tag = el('div', 'fix-label', `✓ Fixed by ${f.by}`);
    const label = new CSS2DObject(tag);
    label.position.set(at.x, 1.9, at.z);
    scene.add(ring, label);
    const born = performance.now();
    const tick = () => {
      const age = (performance.now() - born) / 1000;
      ring.scale.setScalar(1 + age * 2.2);
      ring.material.opacity = Math.max(0, 0.9 - age / 2.5);
      if (age > 8) {
        scene.remove(ring, label);
        tag.remove();
        animated.splice(animated.indexOf(tick), 1);
      }
    };
    animated.push(tick);
  }

  animated.push((t) => {
    // Broken lamps flicker now and then; buildings without power stutter back to life for an instant.
    const flash = Math.sin(t * 23) > 0.985 || Math.sin(t * 7.3 + 1) > 0.995;
    deadBulb.color.setHex(flash ? 0xffc857 : 0x2a2a2a);
    for (const [place, severity] of cutPower) {
      const on = Math.sin(t * 17 + place.length) > 0.99 - severity * 0.002;
      for (const m of trims.get(place) ?? []) m.material.color.copy(on ? m.userData.color : dimTrim);
    }
    for (const v of views.values()) {
      v.marker.rotation.y = t * 1.8;
      v.marker.position.y = v.lift + Math.sin(t * 2.6) * 0.08;
      if (v.spray) {
        for (const d of v.spray) {
          const u = (t * 1.4 + d.userData.phase) % 1;
          const r = 0.45 * u;
          d.position.set(Math.cos(d.userData.angle) * r, 0.05 + 4 * d.userData.height * u * (1 - u), Math.sin(d.userData.angle) * r);
        }
      }
    }
  });

  return function sync(state) {
    const open = state.problems ?? [];
    // Lamps: the broken one, plus more nearby as the problem gets worse.
    const nextDead = new Set();
    for (const p of open.filter((x) => x.kind === 'lamp')) {
      const byDistance = [...lamps.keys()].map((k) => k.split(',').map(Number))
        .sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.y) - Math.hypot(b[0] - p.x, b[1] - p.y));
      for (const [x, y] of byDistance.slice(0, p.severity)) nextDead.add(`${x},${y}`);
    }
    for (const [k, bulb] of lamps) bulb.material = nextDead.has(k) ? deadBulb : lit.bulbs;
    deadLamps = nextDead;
    // Power cuts: the building's neon goes dark.
    const nextCut = new Map(open.filter((p) => p.kind === 'power').map((p) => [p.target, p.severity]));
    for (const [place, meshes] of trims) if (!nextCut.has(place)) for (const m of meshes) m.material.color.copy(m.userData.color);
    cutPower = nextCut;

    const ids = new Set(open.map((p) => p.id));
    for (const [id, v] of views) if (!ids.has(id)) { remove(v); views.delete(id); }
    for (const p of open) {
      const v = views.get(p.id);
      if (v?.key === `${p.severity}`) continue;
      if (v) remove(v);
      views.set(p.id, makeView(p));
    }
    for (const f of state.problems_fixed ?? []) {
      if (shownFixes.has(f.id)) continue;
      shownFixes.add(f.id);
      if (f.at && Date.now() - Date.parse(f.at) < 60_000) fixEffect(f);
    }
    return deadLamps;
  };
}
