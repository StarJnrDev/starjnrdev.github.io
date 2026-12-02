// Stalls at The Bazaar: little kiosks with a striped awning in the owner's colour and a name board.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const AWNINGS = [0xff8a3d, 0x2f9c95, 0xe07a5f, 0x9b7fd1, 0x5fa8d3, 0xffc857];

/** How many sales today make a stall glow (A9.26). */
const POPULAR = 5;

export function createStallViews({ scene, toWorld, animated = [], people = () => new Map(), onSale = () => {}, calm = () => false }) {
  const coins = [];
  const coinGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.015, 14);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc857, emissive: 0xffa400, emissiveIntensity: 0.6, metalness: 0.8, roughness: 0.3 });
  animated.push((t, dt) => {
    for (const v of views.values()) {
      if (v.bounce !== undefined) {
        v.bounce += dt;
        const k = Math.min(1, v.bounce / 0.6);
        v.awning.position.y = Math.sin(Math.PI * k) * 0.08 * (1 - k * 0.5);
        v.awning.rotation.x = Math.sin(k * Math.PI * 3) * 0.06 * (1 - k);
        if (k >= 1) { v.bounce = undefined; v.awning.position.y = 0; v.awning.rotation.x = 0; }
      }
      if (v.popular) v.glow.material.opacity = 0.22 + 0.1 * Math.sin(t * 2 + v.phase);
    }
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i];
      c.age += dt / 0.9;
      const k = Math.min(1, c.age);
      c.mesh.position.lerpVectors(c.from, c.to, k);
      c.mesh.position.y += Math.sin(Math.PI * k) * 1.2;
      c.mesh.rotation.x += dt * 12;
      if (k >= 1) { scene.remove(c.mesh); coins.splice(i, 1); }
    }
  });
  const views = new Map(); // stall id -> { group, label }
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.9 });

  function make(st, i) {
    const g = new THREE.Group();
    const p = toWorld(st.site.x, st.site.y);
    g.position.set(p.x, 0, p.z + 0.15);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 0.35), wood);
    counter.position.y = 0.225;
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.02), new THREE.MeshStandardMaterial({ color: AWNINGS[i % AWNINGS.length] }));
    front.position.set(0, 0.38, -0.18);
    g.add(counter, front);
    for (const dx of [-0.42, 0.42]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), wood);
      post.position.set(dx, 0.55, 0.12);
      g.add(post);
    }
    // A striped awning, tilted toward the shoppers (its own group, so a sale can bounce it).
    // Painted by its owner (A9.39), or the stall's own colour and the season's cloth.
    const painted = st.look?.awning;
    const awning = new THREE.Group();
    const colour = new THREE.MeshStandardMaterial({ color: painted ? painted[0] : AWNINGS[i % AWNINGS.length], roughness: 0.8 });
    const light = painted ? new THREE.MeshStandardMaterial({ color: painted[1], roughness: 0.9 }) : cloth;
    for (let s = 0; s < 5; s++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.02, 0.55), s % 2 ? light : colour);
      stripe.position.set(-0.38 + s * 0.19, 1.08, -0.05);
      stripe.rotation.x = -0.3;
      awning.add(stripe);
    }
    g.add(awning);
    // Popular stalls glow on the ground.
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 28), new THREE.MeshBasicMaterial({ color: colour.color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.03, 0.1);
    glow.visible = false;
    g.add(glow);
    // Goods on the counter: small coloured boxes.
    st.goods.slice(0, 5).forEach((_, k) => {
      const item = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: AWNINGS[(i + k + 1) % AWNINGS.length] }));
      item.position.set(-0.3 + k * 0.15, 0.49, -0.02);
      g.add(item);
    });
    for (const m of g.children) m.castShadow = true;
    const tag = document.createElement('div');
    tag.className = 'board-label stall-label';
    tag.dataset.info = `stall:${st.id}`;
    tag.textContent = `${st.name} · ${st.owner}`;
    const label = new CSS2DObject(tag);
    label.position.set(0, 1.4, 0);
    g.add(label);
    scene.add(g);
    return { group: g, label, tag, awning, glow, colour, phase: i * 1.7, popular: false };
  }

  function sync(life) {
    const seen = new Set();
    (life?.stalls ?? []).forEach((st, i) => {
      seen.add(st.id);
      const lookKey = JSON.stringify(st.look ?? {});
      const old = views.get(st.id);
      // A repaint rebuilds the stall in its new colours.
      if (old && old.lookKey !== lookKey) { scene.remove(old.group); old.tag.remove(); views.delete(st.id); }
      const fresh = !old;
      if (!views.has(st.id)) views.set(st.id, Object.assign(make(st, i), { lookKey, saleAt: old?.saleAt }));
      const v = views.get(st.id);
      // A new sale: the awning bounces, a coin arcs from the buyer to the stall, and the bell rings.
      const saleAt = st.last_sale?.at ?? '';
      if (!fresh && saleAt && saleAt !== v.saleAt && !calm()) {
        v.bounce = 0;
        const buyer = people().get(st.last_sale.buyer);
        const to = v.group.position.clone().setY(0.6);
        const from = buyer ? buyer.group.position.clone().setY(0.9) : to.clone().add(new THREE.Vector3(0, 0, 1.2));
        const mesh = new THREE.Mesh(coinGeo, gold);
        mesh.position.copy(from);
        scene.add(mesh);
        coins.push({ mesh, from, to, age: 0 });
        onSale(st);
      }
      v.saleAt = saleAt;
      v.popular = (st.sales_today ?? 0) >= POPULAR;
      v.glow.visible = v.popular;
      v.colour.emissive?.set(v.popular ? v.colour.color : 0x000000);
      v.colour.emissiveIntensity = v.popular ? 0.35 : 0;
      v.tag.textContent = `${st.look?.glyph ? `${st.look.glyph} ` : ''}${st.name} · ${st.owner}${v.popular ? ` · ★ ${st.sales_today} sales today` : ''}`;
    });
    for (const [id, v] of views) if (!seen.has(id)) { scene.remove(v.group); v.tag.remove(); views.delete(id); }
  }
  sync.cloth = cloth; // the awnings' light stripes take the season's colour
  return sync;
}
