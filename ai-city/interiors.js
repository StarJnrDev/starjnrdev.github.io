// Furnished interiors: the open-roofed buildings get furniture that fits what happens inside.
// Pieces sit on the rows agents don't stand on, so nobody ends up inside a table.
import * as THREE from 'three';

export function createInteriors({ scene, map, toWorld, animated, lit }) {
  const obstacles = [];
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.75 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x1d2a32, roughness: 0.5, metalness: 0.5 });
  const cushion = new THREE.MeshStandardMaterial({ color: 0xc0563b, roughness: 0.9 });
  const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const place = (id) => map.places.find((p) => p.id === id);
  // Furniture for people 1.75 m tall (A13): tables about 75 cm, stools 45 cm. Each piece shrinks where it stands.
  const F = 0.72;
  // Each group of furniture is placed by the board at a square (x, y); its pieces sit a real distance
  // (dx, dz, in world units) from there, so a table and its stools stay together however big the squares (A14).
  const add = (mesh, x, y, h, dx = 0, dz = 0) => { const p = toWorld(x, y, h * F); mesh.position.set(p.x + dx, p.y, p.z + dz); mesh.scale.multiplyScalar(F); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh); return mesh; };
  const block = (x, y, w, d, dx = 0, dz = 0) => { const c = toWorld(x, y); obstacles.push({ x0: c.x + dx - w / 2, x1: c.x + dx + w / 2, z0: c.z + dz - d / 2, z1: c.z + dz + d / 2 }); };
  const lamps = [];

  function roundTable(x, y, r = 0.32) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 20), wood), x, y, 0.42);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.4, 8), metal), x, y, 0.2);
    for (const dx of [-0.46, 0.46]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12), cushion), x, y, 0.27, dx);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.25, 6), metal), x, y, 0.125, dx);
    }
    block(x, y, 1.1, 0.7);
  }

  function pendant(x, y, color = 0xffc857) {
    const bulb = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), glow(color)), x, y, 1.15);
    lamps.push(bulb);
  }

  // Byte Cafe: tables with stools, a counter with a coffee machine, warm lights.
  const cafe = place('cafe');
  if (cafe) {
    const { x, y, w, h } = cafe.area;
    for (const tx of [x + 1.5, x + 4.5]) { roundTable(tx, y + 1); roundTable(tx, y + h - 1); pendant(tx, y + 1); pendant(tx, y + h - 1); }
    const cx = x + w - 1.1, cy = y + h - 1;
    add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.6), darkWood), cx, cy, 0.25, 0, -0.3);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.2), metal), cx, cy, 0.63, 0, -0.7);
    const steam = add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), glow(0x9fdcff)), cx, cy, 0.85, 0, -0.7);
    for (const dz of [-0.2, 0.1, 0.35]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.07, 10), new THREE.MeshStandardMaterial({ color: 0xe2ddd3 })), cx, cy, 0.535, 0, dz);
    animated.push((t) => { steam.position.y = 0.85 + (t * 0.3) % 0.25; steam.material.opacity = 1; });
    block(cx, cy, 0.5, 1.6, 0, -0.3);
  }

  // Guild Hall: a long war table glowing with the raid plan, and benches.
  const guild = place('guild-hall');
  if (guild) {
    const { x, y, w, h } = guild.area;
    const tx = x + w / 2 - 0.5, ty = y + h - 1;
    add(new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 0.7), darkWood), tx, ty, 0.45);
    for (const dx of [-1.4, 1.4]) add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.6), darkWood), tx, ty, 0.21, dx);
    const plan = add(new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.5), new THREE.MeshBasicMaterial({ color: 0x00ff9d, transparent: true, opacity: 0.25, toneMapped: false })), tx, ty, 0.485);
    plan.rotation.x = -Math.PI / 2;
    animated.push((t) => { plan.material.opacity = 0.18 + 0.1 * Math.sin(t * 1.5); });
    for (const dz of [-0.55, 0.55]) add(new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, 0.22), wood), tx, ty, 0.25, 0, dz * 0.9);
    block(tx, ty, 3.3, 1.5);
  }

  // The Arena: benches for the crowd on both sides, and two spotlights.
  const arena = place('arena');
  if (arena) {
    const { x, y, w, h } = arena.area;
    for (const bx of [x + 1, x + w - 2]) {
      for (const row of [0, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06 + row * 0.2, 0.3), wood), bx + 0.5, y + h - 0.85, 0.2 + row * 0.12, 0, -row * 0.3);
      block(bx + 0.5, y + h - 0.85, 1.7, 0.7, 0, -0.15);
    }
    for (const sx of [x + 0.2, x + w - 0.8]) {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.2, 8), metal), sx, y + 0.2, 0.6);
      lamps.push(add(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 12, 1, true), glow(0xff2e88)), sx, y + 0.2, 1.25));
    }
  }

  // The Archive: reading tables with green lamps, in front of the shelves.
  const arch = place('archive');
  if (arch) {
    const { x, y, w, h } = arch.area;
    for (const tx of [x + 1.5, x + w - 2.5]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.6), darkWood), tx, y + h - 1, 0.42);
      for (const dx of [-0.55, 0.55]) add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.5), darkWood), tx, y + h - 1, 0.2, dx);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 6), metal), tx, y + h - 1, 0.55, 0.4, -0.1);
      lamps.push(add(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.08, 12), glow(0x5eead4)), tx, y + h - 1, 0.68, 0.4, -0.1));
      add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.03, 0.18), new THREE.MeshStandardMaterial({ color: 0xe2ddd3 })), tx, y + h - 1, 0.46, -0.2);
      block(tx, y + h - 1, 1.4, 0.7);
    }
  }

  // Lamps glow brighter at night.
  animated.push(() => { for (const l of lamps) l.scale.setScalar(0.85 + 0.3 * (lit.lightsOn ?? 1)); });
  return { obstacles };
}
