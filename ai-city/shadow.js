// Soft contact shadows (A10.45): a blurred dark patch under people and things, so they sit on the
// ground. One small shared texture, flat planes, no lighting: no cost on phones, even with real
// shadows turned off on low quality.
import * as THREE from 'three';

let material = null;
function shadowMaterial() {
  if (material) return material;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.25)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  material = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return material;
}

/** A soft round shadow, w wide and d deep, lying on the ground. */
export function contactShadow(w = 0.7, d = w) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shadowMaterial());
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.012;
  m.renderOrder = -1;
  m.userData.shared = true; // its paint is everyone's: never disposed with one person
  return m;
}
