// Personal space: nobody walks through anybody, or through things. Run once a frame after everyone has moved,
// it keeps every person (agents, people out walking, and you) at least a shoulder's width from each other,
// out of benches, stalls, lamp posts, tree trunks and cars. People walking towards each other keep to the
// right and step round; someone walking into a bench or a parked car slides along it instead of stopping dead.
// Pushes never put anyone in a wall or the water (free()). All sizes in world units (2.5 m each).

/** A person's radius: about 25 cm, so two people's centres stay half a metre apart. */
export const BODY_R = 0.1;
const LOOK = 0.9;      // how far ahead someone walking looks for people in the way (2.25 m)
const SIDESTEP = 0.4;  // how quickly they step aside (1 m/s)

/**
 * @typedef {{ x: number, z: number, r: number, fixed?: boolean, moving?: boolean, hx?: number, hz?: number,
 *   speed?: number, noStatics?: boolean, move: (dx: number, dz: number) => void }} Body
 * @param {{ bodies: Body[], boxes: { x0: number, x1: number, z0: number, z1: number }[],
 *   circles: { x: number, z: number, r: number }[],
 *   cars: { x: number, z: number, dx: number, dz: number, length: number, width?: number }[],
 *   free: (x: number, z: number) => boolean, dt: number }} opts
 */
export function solveCrowd({ bodies, boxes, circles, cars, free, dt }) {
  const shift = (b, dx, dz) => {
    if (!dx && !dz) return true;
    if (free(b.x + dx, b.z + dz)) { b.x += dx; b.z += dz; b.move(dx, dz); return true; }
    // Against a wall: keep whichever half of the push it can take.
    if (dx && free(b.x + dx, b.z)) { b.x += dx; b.move(dx, 0); return false; }
    if (dz && free(b.x, b.z + dz)) { b.z += dz; b.move(0, dz); return false; }
    return false;
  };

  // 1. Someone in the way ahead: keep to the right and step round them (to the left if they are already on the right).
  for (const a of bodies) {
    if (a.fixed || !a.moving || !(a.hx || a.hz)) continue;
    let step = 0;
    for (const b of bodies) {
      if (b === a) continue;
      const rx = b.x - a.x, rz = b.z - a.z;
      const ahead = rx * a.hx + rz * a.hz;
      if (ahead <= 0 || ahead > LOOK) continue;
      const lateral = -rx * a.hz + rz * a.hx; // + : they are to the right
      const room = a.r + b.r + 0.06;
      if (Math.abs(lateral) >= room) continue;
      const urgency = 1 - ahead / LOOK;
      step += (lateral > 0.04 ? -1 : 1) * urgency;
    }
    if (step) {
      const s = Math.max(-1, Math.min(1, step)) * SIDESTEP * dt;
      shift(a, -a.hz * s, a.hx * s);
    }
  }

  // 2. Nobody inside anybody: push overlapping pairs apart (twice, so crowds settle).
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (a.fixed && b.fixed) continue;
        let dx = b.x - a.x, dz = b.z - a.z;
        const min = a.r + b.r;
        if (Math.abs(dx) >= min || Math.abs(dz) >= min) continue;
        let d = Math.hypot(dx, dz);
        if (d >= min) continue;
        const over = min - d;
        if (d < 1e-4) { const k = (i * 7 + j * 13) % 16; dx = Math.cos(k); dz = Math.sin(k); d = 1; } // exactly on top: any way apart
        const nx = dx / d, nz = dz / d;
        const wa = a.fixed ? 0 : b.fixed ? 1 : 0.5;
        const okA = wa ? shift(a, -nx * over * wa, -nz * over * wa) : true;
        const wb = 1 - wa + (okA ? 0 : wa); // a couldn't move (a wall behind): b takes the rest
        if (!b.fixed && wb) shift(b, nx * over * wb, nz * over * wb);
      }
    }
  }

  // 3. Out of things: benches, stalls and lamp posts (boxes), tree trunks (circles), and cars.
  for (const b of bodies) {
    if (b.fixed || b.noStatics) continue;
    const slide = (px, pz) => {
      // Walking into it head-on: slide along its face toward the nearer way round.
      if (!b.moving || !(b.hx || b.hz)) return [0, 0];
      const pl = Math.hypot(px, pz) || 1;
      if ((px * b.hx + pz * b.hz) / pl > -0.5) return [0, 0];
      const tx = -pz / pl, tz = px / pl; // along the face
      const sgn = tx * b.hx + tz * b.hz >= 0 ? 1 : -1;
      const s = Math.min(1, b.speed ?? 0.5) * 0.8 * dt * sgn;
      return [tx * s, tz * s];
    };
    for (const o of boxes) {
      if (b.x <= o.x0 - b.r || b.x >= o.x1 + b.r || b.z <= o.z0 - b.r || b.z >= o.z1 + b.r) continue;
      const exits = [[o.x0 - b.r - b.x, 0], [o.x1 + b.r - b.x, 0], [0, o.z0 - b.r - b.z], [0, o.z1 + b.r - b.z]];
      exits.sort((p, q) => Math.abs(p[0] + p[1]) - Math.abs(q[0] + q[1]));
      const [px, pz] = exits[0];
      const [sx, sz] = slide(px, pz);
      shift(b, px + sx, pz + sz);
    }
    for (const c of circles) {
      const dx = b.x - c.x, dz = b.z - c.z, min = c.r + b.r;
      if (Math.abs(dx) >= min || Math.abs(dz) >= min) continue;
      const d = Math.hypot(dx, dz);
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0;
      const [sx, sz] = slide(nx, nz);
      shift(b, nx * (min - d) + sx, nz * (min - d) + sz);
    }
    for (const car of cars) {
      const rx = b.x - car.x, rz = b.z - car.z;
      const along = rx * car.dx + rz * car.dz, side = -rx * car.dz + rz * car.dx;
      const hl = car.length / 2 + b.r, hw = (car.width ?? 0.8) / 2 + b.r;
      if (Math.abs(along) >= hl || Math.abs(side) >= hw) continue;
      // Out by the nearer side or end of the car.
      const outSide = hw - Math.abs(side), outEnd = hl - Math.abs(along);
      const [px, pz] = outSide < outEnd
        ? [-car.dz * Math.sign(side || 1) * outSide, car.dx * Math.sign(side || 1) * outSide]
        : [car.dx * Math.sign(along || 1) * outEnd, car.dz * Math.sign(along || 1) * outEnd];
      const [sx, sz] = slide(px, pz);
      shift(b, px + sx, pz + sz);
    }
  }
}

/** True if a person standing at (x, z) would be inside someone else (other than `self`), or inside a car. */
export function personBlocked(x, z, self, { bodies, cars }) {
  for (const b of bodies) {
    if (b.id === self) continue;
    const min = (b.r ?? BODY_R) + BODY_R;
    const dx = x - b.x, dz = z - b.z;
    if (dx * dx + dz * dz < min * min) return true;
  }
  for (const car of cars) {
    const rx = x - car.x, rz = z - car.z;
    if (Math.abs(rx * car.dx + rz * car.dz) < car.length / 2 + BODY_R && Math.abs(-rx * car.dz + rz * car.dx) < (car.width ?? 0.8) / 2 + BODY_R) return true;
  }
  return false;
}
