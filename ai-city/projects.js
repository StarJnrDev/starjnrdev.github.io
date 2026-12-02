// City projects in 3D: what the citizens voted for, funded and built together.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SITES = { fountain: [19, 12], park: [16, 17], streetlights: [9, 9], bus_stop: [19, 16], statue: [21, 13] };
const NAMES = { fountain: 'Fountain', park: 'Park', streetlights: 'Street lights', bus_stop: 'Bus stop', statue: 'Statue' };

/**
 * Where each city project stands once built (world circles): kept clear by anything placed for good before then (a
 * plate, a scenario's props), so a fountain or a bus stop never goes up through something (glitch hunt).
 */
export function projectFootprints(toWorld) {
  const c = (x, y, r, dx = 0, dz = 0) => { const p = toWorld(x, y); return { x: p.x + dx, z: p.z + dz, r }; };
  return [
    c(19.5, 12.5, 1.2),
    ...[[15.2, 17.4], [20.6, 17.4], [14.3, 19.5], [22.4, 19.3], [18, 21.6]].map(([x, y]) => c(x, y, 0.45)),
    ...[[3, 9], [7, 9], [10, 9], [29, 9], [33, 9], [36, 9], [3, 14], [7, 14], [10, 14], [30, 14], [34, 14], [37, 14]].map(([x, y]) => c(x, y, 0.15)),
    c(19.5, 16.2, 0.85), c(19.5, 16.2, 0.2, -1.05, -0.2),
    c(21.4, 13.2, 0.5),
  ];
}

export function createProjectViews({ scene, toWorld, animated, lit }) {
  const built = new Map(); // kind -> group
  const pending = new Map(); // proposal id -> { key, label }
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2a32, roughness: 0.6, metalness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa400, emissiveIntensity: 0.25, metalness: 0.85, roughness: 0.25 });

  const at = (x, y, h = 0) => toWorld(x, y, h);
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };

  const makers = {
    fountain() {
      const g = new THREE.Group();
      const c = at(19.5, 12.5);
      g.add(mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.3, 32), stone, c.x, 0.15, c.z));
      const water = new THREE.MeshStandardMaterial({ color: 0x1f6ea3, emissive: 0x00e1ff, emissiveIntensity: 0.25, roughness: 0.3 });
      g.add(mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.04, 32), water, c.x, 0.3, c.z));
      g.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 12), stone, c.x, 0.65, c.z));
      g.add(mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.1, 20), stone, c.x, 0.85, c.z));
      g.add(mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.08, 16), stone, c.x, 1.15, c.z));
      const dropMat = new THREE.MeshBasicMaterial({ color: 0x9fdcff, toneMapped: false });
      const drops = [];
      for (let i = 0; i < 36; i++) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), dropMat);
        d.userData = { phase: (i * 0.173) % 1, angle: i * 0.7 };
        g.add(d);
        drops.push(d);
      }
      animated.push((t) => {
        water.emissiveIntensity = 0.2 + 0.08 * Math.sin(t * 1.7);
        for (const d of drops) {
          const u = (t * 0.8 + d.userData.phase) % 1;
          const r = 0.85 * u;
          d.position.set(c.x + Math.cos(d.userData.angle) * r, 1.2 + 1.6 * u * (1 - u) * 2 - u * 0.85, c.z + Math.sin(d.userData.angle) * r);
        }
      });
      return g;
    },
    park() {
      const g = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.8 });
      for (const [x, y, rot] of [[15.2, 17.4, 0], [20.6, 17.4, 0], [14.3, 19.5, Math.PI / 2], [22.4, 19.3, Math.PI / 2], [18, 21.6, 0]]) {
        const p = at(x, y);
        const bench = new THREE.Group();
        bench.add(mesh(new THREE.BoxGeometry(0.8, 0.05, 0.25), wood, 0, 0.25, 0));
        bench.add(mesh(new THREE.BoxGeometry(0.8, 0.22, 0.04), wood, 0, 0.38, -0.12));
        for (const dx of [-0.34, 0.34]) bench.add(mesh(new THREE.BoxGeometry(0.05, 0.25, 0.22), dark, dx, 0.12, 0));
        bench.position.set(p.x, 0, p.z);
        bench.rotation.y = rot;
        g.add(bench);
      }
      const colors = [0xff2e88, 0xffc857, 0xa78bfa, 0xff8a3d, 0xffffff];
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const p = at(18 + Math.cos(a) * 4.6, 19 + Math.sin(a) * 2.6);
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: colors[i % colors.length], emissive: colors[i % colors.length], emissiveIntensity: 0.15 }));
        flower.position.set(p.x, 0.08, p.z);
        g.add(flower);
      }
      return g;
    },
    streetlights() {
      const g = new THREE.Group();
      for (const [x, y] of [[3, 9], [7, 9], [10, 9], [29, 9], [33, 9], [36, 9], [3, 14], [7, 14], [10, 14], [30, 14], [34, 14], [37, 14]]) {
        const p = at(x, y);
        g.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.6, 6), dark, p.x, 0.8, p.z));
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), lit.bulbs);
        bulb.position.set(p.x, 1.65, p.z);
        g.add(bulb);
      }
      return g;
    },
    bus_stop() {
      const g = new THREE.Group();
      const p = at(19.5, 16.2);
      const glass = new THREE.MeshStandardMaterial({ color: 0x5fb3d9, transparent: true, opacity: 0.35, roughness: 0.1 });
      g.add(mesh(new THREE.BoxGeometry(1.6, 0.06, 0.7), new THREE.MeshStandardMaterial({ color: 0x2f9c95, roughness: 0.5 }), p.x, 1.15, p.z));
      g.add(mesh(new THREE.BoxGeometry(1.5, 0.9, 0.04), glass, p.x, 0.62, p.z + 0.3));
      for (const dx of [-0.75, 0.75]) g.add(mesh(new THREE.BoxGeometry(0.05, 1.15, 0.05), dark, p.x + dx, 0.58, p.z + 0.3));
      g.add(mesh(new THREE.BoxGeometry(1.2, 0.05, 0.25), new THREE.MeshStandardMaterial({ color: 0x7a5a3a }), p.x, 0.32, p.z + 0.15));
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6), dark, p.x - 1.05, 0.8, p.z - 0.2));
      const sign = mesh(new THREE.BoxGeometry(0.42, 0.24, 0.03), new THREE.MeshBasicMaterial({ color: 0x2f9c95, toneMapped: false }), p.x - 1.05, 1.55, p.z - 0.2);
      g.add(sign);
      const tag = el('div', 'board-label', 'BUS STOP');
      const label = new CSS2DObject(tag);
      label.position.set(p.x - 1.05, 1.95, p.z - 0.2);
      g.add(label);
      return g;
    },
    statue(project) {
      const g = new THREE.Group();
      const p = at(21.4, 13.2);
      g.add(mesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), stone, p.x, 0.3, p.z));
      g.add(mesh(new THREE.BoxGeometry(0.8, 0.08, 0.8), stone, p.x, 0.64, p.z));
      g.add(mesh(new THREE.CapsuleGeometry(0.22, 0.45, 6, 14), gold, p.x, 1.15, p.z));
      g.add(mesh(new THREE.SphereGeometry(0.2, 20, 16), gold, p.x, 1.65, p.z));
      const tag = el('div', 'board-label statue-label', project.honoree ? `In honour of ${project.honoree}` : 'Statue');
      const label = new CSS2DObject(tag);
      label.position.set(p.x, 2.1, p.z);
      g.add(label);
      return g;
    },
  };

  return function sync(state) {
    const town = state.town ?? { built: [], active: [] };
    for (const p of town.built) {
      if (built.has(p.kind) || !makers[p.kind]) continue;
      const g = makers[p.kind](p);
      scene.add(g);
      built.set(p.kind, g);
    }
    const seen = new Set();
    for (const p of town.active) {
      seen.add(p.id);
      const text = p.status === 'building' ? `🚧 ${NAMES[p.kind]} · ${p.stage}/${p.stages}`
        : p.status === 'funding' ? `🗳 ${NAMES[p.kind]} · funding ◈${p.funded} of ◈${p.cost}`
        : `🗳 ${NAMES[p.kind]} · vote ${p.yes}–${p.no}`;
      const v = pending.get(p.id);
      if (v) { v.tag.textContent = text; continue; }
      const [x, y] = SITES[p.kind] ?? [p.site.x, p.site.y];
      const tag = el('div', 'board-label project-label', text);
      const label = new CSS2DObject(tag);
      const w = at(x, y);
      label.position.set(w.x, 1.3, w.z);
      scene.add(label);
      pending.set(p.id, { tag, label });
    }
    for (const [id, v] of pending) if (!seen.has(id)) { scene.remove(v.label); v.tag.remove(); pending.delete(id); }
  };
}
