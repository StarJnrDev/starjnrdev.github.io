// The markets' price boards (S5): a chalkboard at each market with today's prices, and an arrow for what went up or
// down since yesterday. Redrawn only when the prices change (once a city day).
import * as THREE from 'three';

const M = 1 / 2.5; // world units in a metre
const MARKETS = ['West Market', 'East Market', 'The Bazaar', 'Lumen Market'];

function boardTexture(rows) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#7a5532'; g.fillRect(0, 0, 384, 512);
  g.fillStyle = '#1f2a24'; g.fillRect(14, 14, 356, 484);
  g.fillStyle = '#f4f1e6'; g.textBaseline = 'middle';
  g.font = 'bold 34px "Segoe Print", "Comic Sans MS", cursive'; g.textAlign = 'center';
  g.fillText("Today's prices", 192, 52);
  g.font = '26px "Segoe Print", "Comic Sans MS", cursive';
  rows.slice(0, 11).forEach((r, i) => {
    const y = 104 + i * 36;
    const up = r.change.startsWith('+') && r.change !== '+0%', down = r.change.startsWith('-');
    g.textAlign = 'left'; g.fillStyle = '#f4f1e6'; g.fillText(r.item, 34, y);
    g.textAlign = 'right'; g.fillText(`${r.price}`, 300, y);
    g.fillStyle = up ? '#ff8a7a' : down ? '#7fe0a0' : '#c9c4b4';
    g.fillText(up ? '▲' : down ? '▼' : '·', 346, y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPriceBoards({ scene, toWorld, places, tileAt, standable = () => true, closed = () => false }) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4b33, roughness: 0.85 });
  const boards = new Map(); // place name -> { group, face, key }

  function make(place) {
    const p = places.find((q) => q.name === place);
    if (!p) return null;
    const { x, y, w, h } = p.area;
    const cx = x + (w - 1) / 2, cy = y + (h - 1) / 2;
    // On the market's edge, by the street, facing it: shoppers passing see it (the middle of a side first).
    const spots = [];
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) {
      if (i !== x && i !== x + w - 1 && j !== y && j !== y + h - 1) continue;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = i + dx, ny = j + dy;
        if (nx >= x && nx < x + w && ny >= y && ny < y + h) continue;
        // Right by the road, or on the pavement between the market and the road (against the market's side of it).
        if (tileAt(nx, ny) === '=') spots.push({ i, j, dx, dy, px: i + dx * 0.32, py: j + dy * 0.32, d: Math.hypot(i - cx, j - cy) });
        else if (tileAt(nx, ny) === '.' && tileAt(nx + dx, ny + dy) === '=') spots.push({ i: nx, j: ny, dx, dy, px: nx - dx * 0.3, py: ny - dy * 0.3, d: Math.hypot(i - cx, j - cy) + 0.5 });
      }
    }
    spots.sort((a, b) => a.d - b.d);
    for (const s of spots) {
      if (closed(s.i, s.j)) return null;
      const at = toWorld(s.px, s.py);
      if (!standable(at.x, at.z, 0.5 * M)) continue;
      const group = new THREE.Group();
      group.position.set(at.x, 0, at.z);
      group.rotation.y = Math.atan2(s.dx, s.dy);
      for (const k of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06 * M, 1.7 * M, 0.06 * M), wood);
        leg.position.set(k * 0.42 * M, 0.85 * M, 0);
        leg.castShadow = true;
        group.add(leg);
      }
      const face = new THREE.MeshStandardMaterial({ roughness: 0.85 });
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.8 * M, 1.05 * M, 0.04 * M), [wood, wood, wood, wood, face, wood]);
      board.position.set(0, 1.15 * M, 0.04 * M);
      board.castShadow = true;
      group.add(board);
      scene.add(group);
      return { group, face, key: '' };
    }
    return null;
  }

  return function sync(market) {
    if (!market?.length) return;
    const key = JSON.stringify(market.map((r) => [r.item, r.price, r.change]));
    for (const place of MARKETS) {
      let b = boards.get(place);
      // (A market in a district not open yet, or with no free corner now, is tried again later.)
      if (!b) { b = make(place); if (b) boards.set(place, b); }
      if (!b || b.key === key) continue;
      b.face.map?.dispose();
      b.face.map = boardTexture(market);
      b.face.needsUpdate = true;
      b.key = key;
    }
  };
}
