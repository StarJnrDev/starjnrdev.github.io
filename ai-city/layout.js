// The city at its real size (A14). The game board stays the same squares (agents, paths and homes are
// unchanged), but on screen every square is laid out in metres: a square of ground is 4 m across and a
// road is a 7 m two-lane street, so people, cars and buses have room. One world unit is 2.5 m, which
// keeps a person 1.75 m tall (0.7 units).

/** Metres in one world unit. */
export const METRE = 1 / 2.5;
/** World units across one square of ground: 4 m. */
export const GROUND = 1.6;
/** World units across a road: 7 m, two lanes of 3.5 m. The squares beside it are the pavements. */
export const ROAD = 2.8;
/** The centre of a lane, from the middle of the road: 1.75 m. */
export const LANE = 0.7;

/**
 * Maps the board's squares (x across, y down) to the world (x, z), and back.
 * Square coordinates are continuous: square 5 runs from 4.5 to 5.5 and its centre is 5.
 * @param {{ width: number, height: number, origin?: { x: number, y: number }, streets?: { axis: 'row' | 'column', at: number }[] }} map
 */
export function createLayout(map) {
  const W = map.width, H = map.height;
  const origin = map.origin ?? { x: W / 2, y: H / 2 };
  const streets = map.streets ?? [];
  const roadCols = new Set(streets.filter((s) => s.axis === 'column').map((s) => s.at));
  const roadRows = new Set(streets.filter((s) => s.axis === 'row').map((s) => s.at));

  /** One axis: the start of every square, so a coordinate maps to the world by its square and the way across it. */
  function axis(n, roads) {
    const size = (i) => (roads.has(i) ? ROAD : GROUND);
    const start = [0];
    for (let i = 0; i < n; i++) start.push(start[i] + size(i));
    const total = start[n];
    // Edge coordinate e (square i spans e = i .. i + 1) to world; beyond the board, plain ground.
    const to = (e) => {
      if (e <= 0) return e * GROUND;
      if (e >= n) return total + (e - n) * GROUND;
      const i = Math.floor(e);
      return start[i] + (e - i) * size(i);
    };
    const from = (w) => {
      if (w <= 0) return w / GROUND;
      if (w >= total) return n + (w - total) / GROUND;
      let lo = 0, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (start[mid] <= w) lo = mid; else hi = mid - 1; }
      return lo + (w - start[lo]) / size(lo);
    };
    return { to, from, size, total };
  }
  const X = axis(W, roadCols), Z = axis(H, roadRows);
  const ox = X.to(origin.x + 0.5), oz = Z.to(origin.y + 0.5);

  const L = {
    /** World x of a square coordinate (the centre of square 5 is 5). */
    x: (gx) => X.to(gx + 0.5) - ox,
    /** World z of a square coordinate. */
    z: (gy) => Z.to(gy + 0.5) - oz,
    /** Square coordinate of a world x (continuous: the centre of a square is a whole number). */
    gx: (wx) => X.from(wx + ox) - 0.5,
    gy: (wz) => Z.from(wz + oz) - 0.5,
    /** The square a world point is in. */
    tileX: (wx) => Math.floor(X.from(wx + ox)),
    tileY: (wz) => Math.floor(Z.from(wz + oz)),
    /** How wide a column, or how deep a row, is in the world. */
    spanX: (x) => (x >= 0 && x < W ? X.size(x) : GROUND),
    spanZ: (y) => (y >= 0 && y < H ? Z.size(y) : GROUND),
    roadCols, roadRows,
    /** The board's edges in the world. */
    left: -ox, right: X.total - ox, top: -oz, bottom: Z.total - oz,
    width: X.total, depth: Z.total,
    /** A rectangle of squares (x, y, w, h) in the world: its edges and centre. */
    rect(r) {
      const x0 = L.x(r.x - 0.5), x1 = L.x(r.x + r.w - 0.5), z0 = L.z(r.y - 0.5), z1 = L.z(r.y + r.h - 0.5);
      return { x0, x1, z0, z1, w: x1 - x0, d: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    },
  };
  return L;
}
