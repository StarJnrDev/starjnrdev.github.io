// Street names and signs (A9.28): a name plate every dozen tiles along each road, and a signpost
// with two crossed plates at every corner. The names are the ones agents read in look and city_map.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

/**
 * @param {{ scene: THREE.Scene, toWorld: Function, map: any, closed: (x: number, y: number) => boolean }} opts
 * @returns {() => void} redraw (after a district opens)
 */
export function createStreetSigns({ scene, toWorld, map, closed, free = () => true, refresh = () => {} }) {
  const group = new THREE.Group();
  scene.add(group);
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x1f4e79, emissive: 0x0b2440, emissiveIntensity: 0.6, roughness: 0.6 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a6570, metalness: 0.5, roughness: 0.5 });
  const labels = [];

  function draw() {
    group.clear();
    for (const l of labels.splice(0)) l.remove();
    const streets = map.streets ?? [];
    const cornerAt = new Set((map.corners ?? []).map((c) => `${c.x},${c.y}`));
    for (const s of streets) {
      const len = s.axis === 'row' ? map.width : map.height;
      for (let i = 6; i < len - 3; i += 12) {
        const [x, y] = s.axis === 'row' ? [i, s.at] : [s.at, i];
        if (cornerAt.has(`${x},${y}`) || closed(x, y)) continue;
        const tag = document.createElement('div');
        tag.className = 'street-label';
        tag.textContent = s.name;
        const o = new CSS2DObject(tag);
        o.position.copy(toWorld(x, y, 0.15));
        group.add(o);
        labels.push(tag);
      }
    }
    // A signpost on the corner of every crossroads, with a plate pointing down each street.
    refresh(); // what stands in the street now (lamps, benches, street tech), without the signposts just cleared
    for (const c of map.corners ?? []) {
      if (closed(c.x, c.y)) continue;
      // On the pavement at one of the crossroads' corners, just back from both kerbs (A14): the north-east one,
      // or the next that is clear (a lamp post or a bench may already stand there; never two things in one spot).
      let at = null;
      for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
        const p = toWorld(c.x + sx * 0.5, c.y + sy * 0.5);
        p.x += sx * 0.3; p.z += sy * 0.3;
        if (free(p.x, p.z, 0.1)) { at = p; break; }
      }
      if (!at) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.3, 6), poleMat);
      pole.position.set(at.x, 0.65, at.z);
      const along = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.11, 0.02), plateMat);
      along.position.set(at.x, 1.2, at.z);
      const across = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.55), plateMat);
      across.position.set(at.x, 1.06, at.z);
      group.add(pole, along, across);
    }
  }
  draw();
  return draw;
}
