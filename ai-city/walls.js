// Real walls (A14): 60 cm of stone along the middle of the wall squares, instead of a block filling
// each square. Every doorway is two bays wide with a pillar between them (one bay for each door square,
// so people walking in pass through the middle of a bay), with the wall carried over the top.
import * as THREE from 'three';

/** Wall thickness: 60 cm. */
export const WALL = 0.24;
/** The walls' height from above; in the street, frame() raises them to full height. */
export const WALL_H = 1.3;
/** Top of a doorway: 2.6 m. */
export const DOOR_H = 1.05;
const JAMB = 0.22, PILLAR = 0.1;

/** Boxes of wall, gathered into one mesh for the faces and one for the tops, with stone colours per vertex. */
function boxBuilder() {
  const side = { p: [], n: [], uv: [], c: [] }, top = { p: [], n: [], uv: [] };
  const quad = (buf, a, b, c, d, nrm, uvs, col) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      buf.p.push(...[a, b, c, d][i]);
      buf.n.push(...nrm);
      buf.uv.push(...uvs[i]);
      if (col) buf.c.push(col.r, col.g, col.b);
    }
  };
  return {
    /** A box from (x0, y0, z0) to (x1, y1, z1); the faces' pattern lines up with the world, one bay per unit. */
    add(x0, x1, y0, y1, z0, z1, col) {
      const v0 = y0 / WALL_H, v1 = y1 / WALL_H;
      quad(side, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[x0, v0], [x1, v0], [x1, v1], [x0, v1]], col);
      quad(side, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[-x1, v0], [-x0, v0], [-x0, v1], [-x1, v1]], col);
      quad(side, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[-z1, v0], [-z0, v0], [-z0, v1], [-z1, v1]], col);
      quad(side, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[z0, v0], [z1, v0], [z1, v1], [z0, v1]], col);
      quad(top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
    },
    mesh(sideMat, topMat) {
      const geo = (b, colours) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        if (colours) g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
        g.computeBoundingSphere();
        return g;
      };
      const faces = new THREE.Mesh(geo(side, true), sideMat), tops = new THREE.Mesh(geo(top), topMat);
      faces.castShadow = tops.castShadow = faces.receiveShadow = tops.receiveShadow = true;
      return [faces, tops];
    },
  };
}

/**
 * @param {{ rows: string[], layout: any, colourOf: (x: number, y: number) => THREE.Color, sideMat: THREE.Material, topMat: THREE.Material }} opts
 * @returns {{ walls: THREE.Group, headers: THREE.Group, doors: { x: number, z: number, alongX: boolean, width: number }[], hits: (x: number, z: number, r?: number) => boolean }}
 */
export function buildWalls({ rows, layout: L, colourOf, sideMat, topMat }) {
  const tile = (x, y) => rows[y]?.[x];
  const solid = (x, y) => tile(x, y) === '#' || tile(x, y) === 'D';
  const body = boxBuilder(), over = boxBuilder();
  const boxes = [];
  const h = WALL / 2;
  /** A piece of wall standing on the ground (people and the camera bump into these). */
  const piece = (x0, x1, z0, z1, col) => { body.add(x0, x1, 0, WALL_H, z0, z1, col); boxes.push({ x0, x1, z0, z1 }); };
  const doors = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== '#' && ch !== 'D') return;
    const cx = L.x(x), cz = L.z(y), col = colourOf(x, y);
    const e = { x0: L.x(x - 0.5), x1: L.x(x + 0.5), z0: L.z(y - 0.5), z1: L.z(y + 0.5) };
    if (ch === '#') {
      // From the middle of the square to each neighbouring wall or door, overlapping at the corners.
      const links = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => solid(x + dx, y + dy));
      if (!links.length) piece(cx - h, cx + h, cz - h, cz + h, col);
      for (const [dx, dy] of links) {
        if (dx > 0) piece(cx - h, e.x1, cz - h, cz + h, col);
        if (dx < 0) piece(e.x0, cx + h, cz - h, cz + h, col);
        if (dy > 0) piece(cx - h, cx + h, cz - h, e.z1, col);
        if (dy < 0) piece(cx - h, cx + h, e.z0, cz + h, col);
      }
      return;
    }
    // A door square: one bay, with a jamb against the wall and half a pillar against the other door.
    const alongX = solid(x - 1, y) || solid(x + 1, y);
    const steps = alongX ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];
    let a = alongX ? e.x0 : e.z0, b = alongX ? e.x1 : e.z1;
    for (const [dx, dy] of steps) {
      const other = tile(x + dx, y + dy);
      if (other !== '#' && other !== 'D') continue;
      const w = other === '#' ? JAMB : PILLAR;
      const lo = dx + dy < 0;
      const [s0, s1] = lo ? [a, a + w] : [b - w, b];
      if (alongX) piece(s0, s1, cz - h, cz + h, col); else piece(cx - h, cx + h, s0, s1, col);
      if (lo) a += w; else b -= w;
    }
    // The wall over the doorway, from the top of the door to the roofline (frame() sizes it), and the opening.
    if (alongX) over.add(e.x0, e.x1, -0.5, 0.5, cz - h, cz + h, col); else over.add(cx - h, cx + h, -0.5, 0.5, e.z0, e.z1, col);
    doors.push({ x: alongX ? (a + b) / 2 : cx, z: alongX ? cz : (a + b) / 2, alongX, width: b - a, span: alongX ? e.x1 - e.x0 : e.z1 - e.z0 });
  }));
  const walls = new THREE.Group();
  walls.add(...body.mesh(sideMat, topMat));
  const headers = new THREE.Group();
  headers.add(...over.mesh(sideMat, topMat));

  // Which boxes touch which square, so a point is checked against a handful, not all of them.
  const grid = new Map();
  for (const bx of boxes) {
    for (let ty = L.tileY(bx.z0); ty <= L.tileY(bx.z1 - 1e-6); ty++) {
      for (let tx = L.tileX(bx.x0); tx <= L.tileX(bx.x1 - 1e-6); tx++) {
        const k = `${tx},${ty}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(bx);
      }
    }
  }
  /** Whether a point (with a radius) touches a wall. */
  function hits(x, z, r = 0) {
    const seen = new Set();
    for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
      const list = grid.get(`${L.tileX(x + dx)},${L.tileY(z + dz)}`);
      if (!list) continue;
      for (const bx of list) {
        if (seen.has(bx)) continue;
        seen.add(bx);
        if (x + r > bx.x0 && x - r < bx.x1 && z + r > bx.z0 && z - r < bx.z1) return true;
      }
    }
    return false;
  }
  return { walls, headers, doors, hits };
}
