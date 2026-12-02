// Needs in 3D: what the city needs because of what humans do (a glowing diamond where it is needed),
// and, once an agent solves it, a short-lived sign saying who installed what.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const ICON = { till: '🧾', power: '⚡', queue: '☕', schedule: '📅', timetable: '🚌', restock: '📦', deliveries: '🚲', bridge: '🌉', budget: '🗳', community: '🧩' };

/**
 * `free(x, z, r)`: whether a spot is clear (no wall, house, stall or furniture); `roofAt(x, z)`: the height of whatever
 * building stands there (0 if none). Several needs at one place stand round it, not inside each other; a gem over a
 * home floats above its roof; each engraved plate goes where there is room for it (glitch hunt).
 */
export function createNeedViews({ scene, toWorld, animated, effects, onSolved = () => {}, free = () => true, roofAt = () => 0 }) {
  const views = new Map(); // need id -> { group, tag, status }
  const mat = new THREE.MeshBasicMaterial({ color: 0x8fd3ff, toneMapped: false, transparent: true, opacity: 0.9 });
  const gemGeo = new THREE.OctahedronGeometry(0.16, 0); // one shape for every gem
  // One loop turns every gem (a loop per need would live on after the need was gone).
  animated.push((t) => {
    for (const v of views.values()) {
      v.gem.rotation.y = t * 1.6;
      v.gem.position.y = v.lift + Math.sin(t * 2 + v.x) * 0.06;
      v.gem.visible = v.status === 'open';
    }
  });

  function make(n) {
    const g = new THREE.Group();
    const p = toWorld(n.x, n.y);
    g.position.set(p.x, 0, p.z);
    const gem = new THREE.Mesh(gemGeo, mat);
    g.add(gem);
    const tag = document.createElement('div');
    const label = new CSS2DObject(tag);
    g.add(label);
    scene.add(g);
    const v = { group: g, tag, gem, label, x: n.x, status: '', lift: 1.55, spot: '' };
    return v;
  }
  /** Stands a need's gem at its place: round the tile when others share it, and above any roof there. */
  function stand(v, n, k, of) {
    const key = `${n.x},${n.y},${k},${of}`;
    if (v.spot === key) return;
    v.spot = key;
    const p = toWorld(n.x, n.y);
    const a = (k / of) * Math.PI * 2 + 0.6;
    const x = p.x + (of > 1 ? Math.cos(a) * 0.5 : 0), z = p.z + (of > 1 ? Math.sin(a) * 0.5 : 0);
    v.group.position.set(x, 0, z);
    v.lift = Math.max(1.55, roofAt(x, z) + 0.45);
    v.gem.position.y = v.lift;
    v.label.position.set(0, v.lift + 0.4, 0);
  }

  // Engraved plates: one small plate on a post wherever an agent's answer was installed. They stay.
  const plates = new Map(); // need id -> group
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.7, roughness: 0.35 });
  const post = new THREE.MeshStandardMaterial({ color: 0x1d2a32, metalness: 0.5, roughness: 0.5 });
  function plateTexture(text, sub) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#b08d57'; g.fillRect(0, 0, 256, 96);
    g.strokeStyle = '#6e5530'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 86);
    g.fillStyle = '#3a2a12'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 30px ui-monospace, Menlo, monospace'; g.fillText(text, 128, 38);
    g.font = '18px ui-monospace, Menlo, monospace'; g.fillText(sub, 128, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  /** Where a plate goes: just off its need's tile, on clear ground, not on another plate. */
  function plateSpot(p) {
    const at = toWorld(p.x, p.y);
    const taken = (x, z) => [...plates.values()].some((o) => o && Math.hypot(o.position.x - x, o.position.z - z) < 0.5);
    for (let ring = 1; ring <= 3; ring++) for (let k = 0; k < 8; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 4, d = 0.42 * ring;
      const x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d;
      if (free(x, z, 0.12) && !taken(x, z)) return { x, z };
    }
    return null;
  }
  function addPlate(p) {
    const spotAt = plateSpot(p);
    if (!spotAt) { plates.set(p.id, null); return; } // nowhere clear for it: better no plate than one inside something
    const g = new THREE.Group();
    g.position.set(spotAt.x, 0, spotAt.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 6), post);
    pole.position.y = 0.31;
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.025), [brass, brass, brass, brass,
      new THREE.MeshStandardMaterial({ map: plateTexture(`${p.by}`.toUpperCase(), `${p.id} · ${p.kind}`), metalness: 0.5, roughness: 0.4 }), brass]);
    face.position.y = 0.68;
    face.rotation.x = -0.35;
    pole.castShadow = face.castShadow = true;
    g.add(pole, face);
    scene.add(g);
    plates.set(p.id, g);
  }

  return function sync(needs, plateList) {
    for (const p of plateList ?? []) if (!plates.has(p.id)) addPlate(p);
    const seen = new Set();
    // Needs that share a tile, so each stands at its own spot round it.
    const shared = new Map();
    for (const n of needs ?? []) { const k = `${n.x},${n.y}`; shared.set(k, [...(shared.get(k) ?? []), n.id]); }
    for (const n of needs ?? []) {
      seen.add(n.id);
      let v = views.get(n.id);
      if (!v) { v = make(n); views.set(n.id, v); }
      const here = shared.get(`${n.x},${n.y}`);
      stand(v, n, here.indexOf(n.id), here.length);
      // The moment of truth: an open need becomes an installed answer while someone is watching.
      if (v.status === 'open' && n.status === 'installed') {
        const at = toWorld(n.x, n.y);
        effects?.burst({ x: at.x, y: 1.2, z: at.z }, [0x00ff9d, 0xffc857, 0x8fd3ff], 64);
        effects?.ribbon(at, `✓ Solved ${n.id} by ${n.by}`);
        onSolved(n);
      }
      if (v.status === n.status && v.tag.textContent) continue;
      v.status = n.status;
      v.tag.className = `need-label ${n.status}`;
      v.tag.dataset.info = `need:${n.id}`;
      v.tag.textContent = n.status === 'open' ? `◆ ${ICON[n.kind] ?? ''} ${n.id} · ${n.title}`
        : n.kind === 'queue' ? `✓ ${ICON.queue} Queue by ${n.by} · ${n.score}s wait (was ${n.baseline}s)` : `✓ ${ICON[n.kind] ?? ''} ${n.title} · by ${n.by}`;
    }
    for (const [id, v] of views) if (!seen.has(id)) { scene.remove(v.group); v.tag.remove(); views.delete(id); }
  };
}
