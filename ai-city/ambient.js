// Little lives in the air (A10.42): fireflies over the pond and the bay as the lights come on, and
// leaves or petals drifting down by day from the trees around where you are looking, in the season's colours.
import * as THREE from 'three';

/**
 * @param {{ scene: THREE.Scene, animated: Function[], toWorld: Function, water: [number, number][],
 *   lit: any, centre: () => THREE.Vector3, calm: () => boolean, detail: () => number,
 *   trees?: () => { x: number, z: number, y: number, r: number }[] }} opts (trees: each crown's middle, height and radius)
 * @returns {(season: any) => void} sets the leaf colour from the season's look
 */
export function createAmbientLife({ scene, animated, toWorld, water, levelAt = () => 0.05, lit, centre, calm, detail, trees = () => [] }) {
  // Fireflies: points hovering over the water, blinking slowly.
  const FLIES = 60;
  const flyPos = new Float32Array(FLIES * 3);
  const flies = Array.from({ length: FLIES }, (_, i) => {
    const [x, y] = water.length ? water[(i * 37) % water.length] : [20, 19];
    const home = toWorld(x + Math.random() - 0.5, y + Math.random() - 0.5);
    return { home, phase: Math.random() * 10, speed: 0.4 + Math.random() * 0.6 };
  });
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  const flyMat = new THREE.PointsMaterial({ color: 0xd8ff7a, size: 0.09, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const fireflies = new THREE.Points(flyGeo, flyMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // Leaves and petals (Q17): real ones, about 9 cm by 6 cm, falling from the crowns of the trees near the camera's
  // focus and lying on the ground a while; none where there are no trees. (They were half a metre across and fell
  // out of open sky anywhere, so against the sky they looked like dark squares.)
  const LEAVES = 48;
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.014);
  leafShape.quadraticCurveTo(0.025, -0.002, 0, 0.022);
  leafShape.quadraticCurveTo(-0.025, -0.002, 0, -0.014);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 3);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x8fb08a, side: THREE.DoubleSide, roughness: 0.8 });
  const leaves = Array.from({ length: LEAVES }, () => {
    const m = new THREE.Mesh(leafGeo, leafMat);
    m.visible = false;
    scene.add(m);
    return { m, x: 0, y: -1, z: 0, rest: Math.random() * 6, spin: Math.random() * 6, drift: 0.3 + Math.random() * 0.4 };
  });
  /** Puts a leaf back in the crown of a tree near the focus; false if there is none near. */
  let near = [], nearAt = -1;
  const regrow = (l, t, c) => {
    if (t - nearAt > 2) { nearAt = t; near = trees().filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < 24); }
    if (!near.length) return false;
    const q = near[Math.floor(Math.random() * near.length)];
    const a = Math.random() * Math.PI * 2, d = q.r * (0.3 + Math.random() * 0.6);
    l.x = q.x + Math.cos(a) * d; l.z = q.z + Math.sin(a) * d; l.y = q.y - q.r * (0.1 + Math.random() * 0.3);
    l.rest = 3 + Math.random() * 5;
    return true;
  };

  // Lantern light on the water (A10.44): warm glows along the edges of the pond and the bay, wobbling a little.
  const wet = new Set(water.map(([x, y]) => `${x},${y}`));
  const edge = water.filter(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !wet.has(`${x + dx},${y + dy}`)));
  const glows = edge.filter((_, i) => i % 3 === 0).slice(0, 14).map(([x, y], i) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2;
    m.position.copy(toWorld(x, y, levelAt(x, y) - 0.005)); // on the water: the canal's is two metres down
    m.scale.set(0.45, 2.2, 1);
    scene.add(m);
    return { m, phase: i * 1.3 };
  });

  animated.push((t, dt) => {
    const night = lit.lightsOn ?? 0;
    const still = calm();
    for (const g of glows) {
      g.m.material.opacity = Math.max(0, night - 0.3) * 0.16 * (still ? 1 : 0.85 + 0.15 * Math.sin(t * 2.3 + g.phase));
      if (!still) g.m.scale.x = 0.45 + 0.08 * Math.sin(t * 1.6 + g.phase);
    }
    // Fireflies come out as the lights come on.
    const shownFlies = still ? 0 : Math.round(FLIES * Math.max(0.3, detail()));
    flyMat.opacity = still ? 0 : Math.max(0, (night - 0.35) / 0.65);
    fireflies.visible = flyMat.opacity > 0.01;
    if (fireflies.visible) {
      flies.forEach((f, i) => {
        const a = t * f.speed + f.phase;
        const on = i < shownFlies && Math.sin(t * 1.7 + f.phase * 3) > -0.2;
        flyPos.set(on ? [f.home.x + Math.sin(a) * 0.8, 0.35 + Math.sin(a * 1.7) * 0.25 + 0.2, f.home.z + Math.cos(a * 0.8) * 0.8] : [0, -10, 0], i * 3);
      });
      flyGeo.attributes.position.needsUpdate = true;
    }
    // Leaves drift down from the trees by day, and lie a while where they land.
    const day = 1 - night;
    const shownLeaves = still || day < 0.4 ? 0 : Math.round(LEAVES * Math.max(0.3, detail()));
    const c = centre();
    leaves.forEach((l, i) => {
      if (i >= shownLeaves) { l.m.visible = false; return; }
      if (l.y < 0) { l.m.visible = regrow(l, t, c); if (!l.m.visible) return; }
      if (l.y > 0.004) {
        l.y = Math.max(0.004, l.y - dt * 0.3);
        l.x += Math.sin(t * l.drift + l.spin) * dt * 0.25 + dt * 0.08;
        l.z += Math.cos(t * l.drift * 0.7 + l.spin) * dt * 0.12;
        l.m.rotation.set(t * l.drift * 2 + l.spin, t * 0.7 + l.spin, Math.sin(t + l.spin));
      } else {
        l.m.rotation.set(-Math.PI / 2, 0, l.spin); // flat on the ground
        l.rest -= dt;
        if (l.rest < 0) l.y = -1;
      }
      l.m.position.set(l.x, l.y, l.z);
    });
  });

  return function setSeason(season) {
    const look = season?.look;
    if (!look) return;
    // Blossom months drift pink petals; the rest, the season's own leaves.
    leafMat.color.set(look.title === 'Blossomtide' ? '#ffc0dc' : look.foliage);
  };
}
