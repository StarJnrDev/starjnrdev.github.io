// Byte Cafe you can see (A9.25): an order slip on the counter for every drink being made, a live
// queue board above it (and the plan agents installed for the queue), and a cup in the hand of
// everyone who has just been served.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const DRINK_COLORS = { Coffee: 0x6f4a2f, Tea: 0xc98a2b, Juice: 0xff9a2e, Smoothie: 0xe36a9b };

/**
 * @param {{ scene: THREE.Scene, toWorld: Function, area: { x: number, y: number, w: number, h: number },
 *   people: () => Map<string, any> }} opts
 */
export function createCafeViews({ scene, toWorld, area, people }) {
  // The counter, as interiors.js builds it: along the east wall, from cy - 1.1 to cy + 0.5.
  const cx = area.x + area.w - 1.1, cy = area.y + area.h - 1;
  const slipGeo = new THREE.PlaneGeometry(0.12, 0.16);
  const paper = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 1, side: THREE.DoubleSide });
  const slips = Array.from({ length: 8 }, (_, i) => {
    const g = new THREE.Group();
    const slip = new THREE.Mesh(slipGeo, paper);
    slip.rotation.x = -Math.PI / 2;
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.035), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(0, 0.001, -0.06);
    g.add(slip, stripe);
    const at = toWorld(cx, cy, 0.506);
    g.position.set(at.x - 0.17, at.y, at.z - 1.0 + i * 0.19); // on the counter (A14: a real distance from it, not squares)
    g.rotation.y = (((i * 37) % 11) - 5) * 0.03;
    g.visible = false;
    scene.add(g);
    return { g, stripe };
  });

  const board = document.createElement('div');
  board.className = 'board-label cafe-board';
  const boardObj = new CSS2DObject(board);
  boardObj.position.copy(toWorld(cx, cy, 1.75)).add(new THREE.Vector3(0, 0, -0.3));
  scene.add(boardObj);

  const cupGeo = new THREE.CylinderGeometry(0.035, 0.028, 0.08, 10);
  const lid = new THREE.MeshStandardMaterial({ color: 0xf4f1e8 });

  return function sync(cafe) {
    if (!cafe) return;
    const pending = cafe.pending ?? [];
    slips.forEach((s, i) => {
      const o = pending[i];
      s.g.visible = !!o;
      if (o) s.stripe.material.color.setHex(DRINK_COLORS[o.drink] ?? 0x8fd3ff);
    });
    const lines = [];
    lines.push(pending.length ? `${pending.length} order${pending.length === 1 ? '' : 's'} · next in ${Math.max(1, Math.min(...pending.map((o) => o.ready_in)))}s` : 'No queue: order a drink');
    if (cafe.plan) lines.push(`Plan by ${cafe.plan.by}: ${cafe.plan.average_wait}s average wait (first-come ${cafe.plan.first_come}s)`);
    else lines.push('First come, first served');
    board.replaceChildren(...['BYTE CAFE', ...lines].map((text, i) => {
      const row = document.createElement('div');
      row.className = i === 0 ? 'cafe-title' : i === 2 && cafe.plan ? 'cafe-plan' : 'cafe-line';
      row.textContent = text;
      return row;
    }));
    // A cup in the right hand of whoever has just been served.
    const holding = new Map((cafe.holding ?? []).map((h) => [h.name, h.drink]));
    for (const [name, v] of people()) {
      const drink = holding.get(name);
      if (drink && !v.cup && v.arms?.[1]) {
        v.cup = new THREE.Group();
        const body = new THREE.Mesh(cupGeo, new THREE.MeshStandardMaterial({ color: DRINK_COLORS[drink] ?? 0xe2ddd3 }));
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.012, 10), lid);
        body.userData.shared = top.userData.shared = true; // the cup shape and lid paint are shared by every cup
        top.position.y = 0.045;
        v.cup.add(body, top);
        v.cup.position.set(0, -0.36, 0.05);
        v.cupBody = body;
        v.arms[1].add(v.cup);
      }
      if (v.cup) {
        v.cup.visible = !!drink && !v.asleep;
        if (drink) v.cupBody.material.color.setHex(DRINK_COLORS[drink] ?? 0xe2ddd3);
      }
    }
  };
}
