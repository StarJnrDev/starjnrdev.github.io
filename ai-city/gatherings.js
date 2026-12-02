// Gatherings you can see (A9.27): a small stage with a ring of lanterns where a gathering will be,
// a sign with the time that counts down from ten minutes before, and, once it starts, how many of
// the people who signed up are there. Lanterns glow brighter as it gets close.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const ICONS = { festival: '🎪', tournament: '🏆', 'market day': '🧺', meetup: '☕' };
const AHEAD_MS = 24 * 3600_000; // stages go up a day before
const LENGTH_MS = 60 * 60_000; // and come down an hour after the start

const cityTime = (iso) => {
  const d = new Date(Date.parse(iso) + 3600_000); // city time is UTC+1
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

/**
 * @param {{ scene: THREE.Scene, toWorld: Function, animated: Function[], places: any[], calm: () => boolean }} opts
 */
export function createGatheringViews({ scene, toWorld, animated, places, calm }) {
  const views = new Map();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4b33, roughness: 0.85 });
  const post = new THREE.MeshStandardMaterial({ color: 0x2a2a2a });

  /** Where the k-th gathering at a place stands, so two at one place never share a stage. */
  function spot(g, k) {
    const p = places.find((q) => q.name === g.place);
    if (!p) return g.site ?? null;
    const { x, y, w, h } = p.area;
    // On Signal Plaza the fountain is in the middle, so stages stand in its corners.
    if (p.id === 'plaza') return [[x + w - 2, y + 1], [x + 1, y + h - 2], [x + w - 2, y + h - 2], [x + 1, y + 1]].map(([sx, sy]) => ({ x: sx, y: sy }))[k % 4];
    const c = { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) };
    const [dx, dy] = [[0, 0], [3, 0], [-3, 0], [0, 3]][k % 4];
    return { x: c.x + dx, y: c.y + dy };
  }

  function make(g, at) {
    const group = new THREE.Group();
    group.position.copy(toWorld(at.x, at.y));
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.14, 28), wood);
    stage.position.y = 0.07;
    stage.receiveShadow = true;
    group.add(stage);
    const lanterns = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 5), post);
      stick.position.set(Math.cos(a) * 1.4, 0.35, Math.sin(a) * 1.4);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.4, toneMapped: false }));
      glow.position.set(Math.cos(a) * 1.4, 0.74, Math.sin(a) * 1.4);
      group.add(stick, glow);
      lanterns.push(glow);
    }
    const tag = document.createElement('div');
    tag.className = 'gathering-label';
    const sign = new CSS2DObject(tag);
    sign.position.set(0, 1.9, 0);
    group.add(sign);
    scene.add(group);
    return { group, tag, lanterns, warmth: 0.3, phase: Math.random() * 6 };
  }

  animated.push((t) => {
    for (const v of views.values()) {
      v.lanterns.forEach((l, i) => {
        const flicker = calm() ? 0 : Math.sin(t * 7 + i * 1.3 + v.phase) * 0.08;
        l.material.opacity = Math.min(1, v.warmth + flicker);
      });
    }
  });

  return function sync(life, residents = []) {
    const now = Date.now();
    const seen = new Set();
    const perPlace = new Map();
    for (const g of life?.gatherings ?? []) {
      if (!g.when) continue;
      const start = Date.parse(g.when);
      if (start - now > AHEAD_MS || now - start > LENGTH_MS) continue;
      const k = perPlace.get(g.place) ?? 0;
      perPlace.set(g.place, k + 1);
      const at = spot(g, k);
      if (!at) continue;
      seen.add(g.id);
      let v = views.get(g.id);
      if (!v) { v = make(g, at); views.set(g.id, v); }
      const ms = start - now;
      const icon = ICONS[g.kind] ?? '✨';
      if (ms > 10 * 60_000) {
        v.tag.textContent = `${icon} ${g.title} · ${cityTime(g.when)}`;
        v.tag.title = `A ${g.kind}${g.scheduled ? ', on the schedule agents made' : ''}`;
        v.warmth = 0.3;
      } else if (ms > 0) {
        const s = Math.ceil(ms / 1000);
        v.tag.textContent = `${icon} ${g.title} · starts in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        v.warmth = 0.45 + 0.5 * (1 - ms / (10 * 60_000));
      } else {
        const here = residents.filter((r) => g.who.includes(r.name) && r.status !== 'asleep' && r.status !== 'routine' && Math.hypot(r.x - at.x, r.y - at.y) <= 4).length;
        v.tag.textContent = `${icon} ${g.title} · happening now · ${here} of ${g.who.length} here`;
        v.warmth = 1;
      }
      v.tag.classList.toggle('soon', ms <= 10 * 60_000);
    }
    for (const [id, v] of views) {
      if (seen.has(id)) continue;
      scene.remove(v.group);
      v.tag.remove();
      views.delete(id);
    }
  };
}
