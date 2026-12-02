// Small celebrations used across the city: a burst of sparkles and a ribbon of text that rises and fades.
// Particles are pooled and short-lived, and everything is skipped in calm mode (reduced motion).
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export function createEffects({ scene, animated, calm = () => false, detail = () => 1 }) {
  const live = [];
  const geo = new THREE.SphereGeometry(0.045, 6, 4);
  animated.push((_t, dt) => {
    for (let i = live.length - 1; i >= 0; i--) {
      const fx = live[i];
      fx.age += dt;
      const k = fx.age / fx.life;
      if (k >= 1) { fx.dispose(); live.splice(i, 1); continue; }
      fx.update(k, dt);
    }
  });

  /** A burst of sparkles from a point in the city, in up to two colours. */
  function burst(pos, colors = [0xffc857, 0x8fd3ff], count = 48) {
    if (calm()) return;
    count = Math.max(6, Math.round(count * detail())); // fewer sparkles on a struggling device
    const mats = colors.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, toneMapped: false }));
    const group = new THREE.Group();
    const parts = Array.from({ length: count }, (_, i) => {
      const m = new THREE.Mesh(geo, mats[i % mats.length]);
      const a = Math.random() * Math.PI * 2, up = 1.6 + Math.random() * 2.2, out = 0.6 + Math.random() * 1.3;
      m.userData.v = new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out);
      m.position.set(pos.x, pos.y ?? 0.6, pos.z);
      group.add(m);
      return m;
    });
    scene.add(group);
    live.push({
      age: 0, life: 1.6,
      update(k, dt) {
        for (const p of parts) { p.userData.v.y -= 3.2 * dt; p.position.addScaledVector(p.userData.v, dt); p.scale.setScalar(1 - k * 0.6); }
        for (const m of mats) m.opacity = 1 - k * k;
      },
      dispose() { scene.remove(group); for (const m of mats) m.dispose(); },
    });
  }

  /** A ribbon of text that rises from a point and fades out. */
  function ribbon(pos, text, cls = 'fx-ribbon') {
    const tag = document.createElement('div');
    tag.className = cls;
    tag.textContent = text;
    const label = new CSS2DObject(tag);
    label.position.set(pos.x, 1.8, pos.z);
    scene.add(label);
    const still = calm();
    live.push({
      age: 0, life: still ? 4 : 3.2,
      update(k) { if (!still) label.position.y = 1.8 + k * 1.2; tag.style.opacity = String(k < 0.75 ? 1 : 1 - (k - 0.75) * 4); },
      dispose() { scene.remove(label); tag.remove(); },
    });
  }

  return { burst, ribbon };
}
