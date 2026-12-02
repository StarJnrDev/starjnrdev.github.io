// Seasons you can see (A9.22): the month's colours on the trees, the awnings' cloth, and strings of
// bunting around Signal Plaza. The city sends the season's look; this only paints it.
import * as THREE from 'three';

/**
 * @param {{ scene: THREE.Scene, animated: Function[], toWorld: Function, plaza: { x: number, y: number, w: number, h: number },
 *   foliage: THREE.Material, cloth: THREE.Material, calm: () => boolean }} opts
 */
export function createSeasons({ scene, animated, toWorld, plaza, foliage, cloth, calm, camera }) {
  let shown = '';
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, 0, 0.09, 0, 0, 0, -0.2, 0], 3));
  flagGeo.computeVertexNormals();
  const mats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.7, emissive: 0x111111 }));
  const flags = [];
  const lineMat = new THREE.LineBasicMaterial({ color: 0x3a3f44 });

  // Four sagging strings along the plaza's edges, a little above head height.
  const corners = [[plaza.x, plaza.y], [plaza.x + plaza.w, plaza.y], [plaza.x + plaza.w, plaza.y + plaza.h], [plaza.x, plaza.y + plaza.h]];
  for (let side = 0; side < 4; side++) {
    const [ax, ay] = corners[side], [bx, by] = corners[(side + 1) % 4];
    const a = toWorld(ax - 0.5, ay - 0.5, 1.9), b = toWorld(bx - 0.5, by - 0.5, 1.9);
    const points = [];
    const n = Math.max(6, Math.round(a.distanceTo(b) / 0.42));
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const p = a.clone().lerp(b, f);
      p.y -= Math.sin(Math.PI * f) * 0.35; // the sag
      points.push(p);
      if (i > 0 && i < n) {
        const flag = new THREE.Mesh(flagGeo, mats[i % 3]);
        flag.position.copy(p);
        flag.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
        flags.push({ flag, phase: i * 0.7 + side });
        scene.add(flag);
      }
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMat));
  }
  animated.push((t) => {
    // A flag right in front of the lens (walking under the strings) steps aside rather than fill the view.
    if (camera) for (const f of flags) f.flag.visible = f.flag.position.distanceToSquared(camera.position) > 2.9;
    if (calm()) return;
    for (const f of flags) f.flag.rotation.x = Math.sin(t * 2.2 + f.phase) * 0.25;
  });

  return function sync(season) {
    const look = season?.look;
    if (!look || look.title === shown) return;
    shown = look.title;
    foliage.color.set(look.foliage);
    cloth.color.set(look.awning);
    look.bunting.forEach((c, i) => mats[i % 3].color.set(c));
  };
}
