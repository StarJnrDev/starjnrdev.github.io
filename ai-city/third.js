// Play mode: your own person in a third-person view, like an adventure game.
// - Playing as yourself: W / ↑ walk forward, S / ↓ step back, A D / ← → turn, Shift run, Space jump.
//   On a phone the joystick walks you (push it to the edge to run). The camera stays behind you.
//   Drag to look around; walk on and you turn to where you looked, or let go and it settles back
//   behind you. Scroll or pinch to come closer or move back.
// - Watching: the camera rides behind whoever you follow.
// The camera never goes through walls: it pulls in closer, then eases back out.
import * as THREE from 'three';

const KEYMAP = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump',
};
// Sizes and speeds for a person 1.2 units tall; createThirdPerson's `scale` shrinks them to the city's.
// A person's walk (about 1.9 m/s) and run (about 4.4 m/s), in the body's own units (1.2 tall, 1.75 m) a second (L1).
const WALK = 1.3, RUN = 3.0, BACK = 0.9;
const TURN = 2.7;                        // radians per second, turning on the spot
const HEAD = 1.0;                        // the eyes, a little above the shoulders
const PITCH = 0.3;                       // the camera looks down at about 17 degrees
const DIST = 3.8, MIN_DIST = 1.5, MAX_DIST = 10;
const FOV = 52, FOV_RUN = 58;            // a touch wider while running, for a sense of speed
const ROOFS = 3.4;                       // above this the camera is clear of walls and trees
const SEND_MS = 450;                     // how often the city hears where you are while walking
const JUMP = 3.7, GRAVITY = 12;

const AVOID = [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8]; // turns to try when a wall is right behind
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** The direction of the camera arm, from the head out to the camera. */
const arm3 = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/**
 * @param {{
 *   camera: THREE.PerspectiveCamera, surface: HTMLElement, joystick: { x: number, y: number },
 *   wall: (x: number, z: number, y?: number) => boolean,
 *   ceiling?: (x: number, z: number, y: number) => number,
 *   standable: (x: number, z: number, r?: number, y?: number) => boolean,
 *   ground?: (x: number, z: number, y: number) => number,
 *   target: () => { view: any, controllable: boolean } | null,
 *   hold: () => boolean,
 *   report: (x: number, z: number, stop: boolean) => void,
 *   onExit: () => void, calm: () => boolean,
 * }} opts
 */
export function createThirdPerson({ camera, surface, joystick, wall, standable, target, hold, report, onExit, calm, scale = 1, ground = () => 0, ceiling = () => Infinity, boost = () => 1, solid = () => false }) {
  // Everything about the body and the camera arm follows the person's size.
  const S = scale;
  const WALK_S = WALK * S, RUN_S = RUN * S, BACK_S = BACK * S, HEAD_S = HEAD * S;
  const DIST_S = DIST * S, MIN_S = MIN_DIST * S, MAX_S = Math.max(8, MAX_DIST * S), JUMP_S = JUMP * Math.sqrt(S);
  const held = new Set();
  let active = false;
  let lookYaw = 0, lookPitch = 0, zoom = DIST_S; // what the viewer chose: a turn away from behind, a tilt, a distance
  let camYaw = 0, arm = DIST_S;                  // where the camera actually is, eased
  let rise = 0;                                // the camera lifts over your head when a wall is close behind
  let avoid = 0, avoidWant = 0, avoidAt = 0;   // and swings round to a side with room
  let lookedAt = 0;                            // when the viewer last turned the camera by hand
  let drag = null;
  const pinch = new Map();
  const focus = new THREE.Vector3();           // the point the camera looks at, eased
  let savedFov = camera.fov;
  let sentAt = 0, sentTile = '', wasMoving = false;
  let jumpY = 0, jumpV = 0;
  let base = 0;                                // the floor under you: stairs and upstairs at home (A15 step 3)
  let controlled = null;                       // the person we are walking by hand, if any
  let indoor = 0, indoorWant = 0;              // at home (A15): the camera stays in the room, under the ceiling
  let snapNext = false;                        // a jump to somewhere else (through a front door): no swoop
  let stickWalk = null;                        // walking on the joystick this frame: { toward: the camera? }
  let showcase = false;                        // choosing a look: the camera comes round in front of you

  const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

  window.addEventListener('keydown', (e) => {
    if (!active || typing() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Escape') {
      if (e.defaultPrevented) return; // it closed a card, the emote wheel or the welcome first
      exit();
      onExit();
      return;
    }
    const k = KEYMAP[e.code];
    if (!k) return;
    held.add(k);
    e.preventDefault(); // keep arrows and space from scrolling the page
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) held.delete(k); });
  window.addEventListener('blur', () => held.clear());

  surface.addEventListener('pointerdown', (e) => {
    if (!active || e.button > 0) return;
    pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.size === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { surface.setPointerCapture?.(e.pointerId); } catch { /* the pointer is already gone */ }
  });
  surface.addEventListener('pointermove', (e) => {
    if (!active) return;
    if (pinch.has(e.pointerId) && pinch.size === 2) {
      // Two fingers: pinch to zoom.
      const [a, b] = [...pinch.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...pinch.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 0 && after > 0) zoom = THREE.MathUtils.clamp(zoom * (before / after), MIN_S, MAX_S);
      return;
    }
    if (pinch.has(e.pointerId)) pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag || e.pointerId !== drag.id) return;
    lookYaw = wrap(lookYaw - (e.clientX - drag.x) * 0.006);
    lookPitch = THREE.MathUtils.clamp(lookPitch + (e.clientY - drag.y) * 0.004, -0.5, 0.95);
    drag.x = e.clientX;
    drag.y = e.clientY;
    lookedAt = performance.now();
  });
  const end = (e) => { pinch.delete(e.pointerId); if (drag && e.pointerId === drag.id) drag = null; };
  surface.addEventListener('pointerup', end);
  surface.addEventListener('pointercancel', end);
  surface.addEventListener('wheel', (e) => {
    if (!active) return;
    e.preventDefault();
    zoom = THREE.MathUtils.clamp(zoom * (1 + e.deltaY * 0.0012), MIN_S, MAX_S);
  }, { passive: false });

  function enter() {
    const t = target();
    if (!t) return false;
    active = true;
    held.clear();
    lookYaw = 0;
    lookPitch = 0;
    zoom = DIST_S;
    arm = DIST_S;
    rise = avoid = avoidWant = avoidAt = 0;
    camYaw = (t.view.yaw ?? 0) + Math.PI;
    focus.copy(t.view.group.position).setY(t.view.group.position.y + HEAD_S);
    lookedAt = 0;
    sentAt = 0;
    sentTile = '';
    wasMoving = false;
    jumpY = jumpV = 0;
    savedFov = camera.fov;
    return true;
  }

  function release() {
    if (!controlled) return;
    controlled.manual = null;
    controlled.group.position.y = 0;
    controlled.target.copy(controlled.group.position);
    controlled = null;
  }

  function exit() {
    if (!active) return;
    active = false;
    held.clear();
    if (controlled) {
      // Hand the person back to the city, standing where we left them.
      const p = controlled.group.position;
      report(p.x, p.z, true);
      release();
    }
    camera.fov = savedFov;
    camera.updateProjectionMatrix();
  }

  /**
   * How far the camera can sit back along the arm before it would be inside a wall. (Trees, stalls and benches
   * are low or leafy: it looks past them.) Indoors it may come right up behind you: a room is small.
   */
  function clearLength(from, dir, want) {
    const step = 0.1 * Math.max(0.5, S);
    const inside = indoorWant > 0;
    for (let d = (inside ? 0.12 : 0.3) * S; d <= want; d += step) {
      const x = from.x + dir.x * d, y = from.y + dir.y * d, z = from.z + dir.z * d;
      if (y < ROOFS && wall(x, z, y)) return inside ? Math.max(0.15 * S, d - step) : Math.max(0.9 * S, d - 0.3 * S);
      // A tall solid thing (a newsstand, a kiosk): close in behind you, never behind it.
      if (solid(x, z, y)) return Math.max(0.2 * S, d - step);
    }
    return want;
  }

  /**
   * Walks your own person by hand; returns whether they are moving.
   * Keys: forward and back along the way you face, left and right turn you (the camera turns with you).
   * Joystick: you walk the way you push it, seen from the camera, and the camera drifts round behind you.
   */
  /** The nearest spot you can stand on, within about 2 m (null if there is none: then you walk as you are). */
  function nearestFree(x, z) {
    for (let r = 0.04; r <= 0.8; r += 0.04) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r;
        if (standable(fx, fz, undefined, base)) return { x: fx, z: fz };
      }
    }
    return null;
  }

  function walk(v, dt, now) {
    const pos = v.group.position;
    // Knocked back by a car: no steering till you are steady again (the page moves you).
    // (Or in a cab, or held at the Watch House: Q19.)
    if (v.stumble || v.frozen) { v.manual.moving = false; v.manual.speed = 0; return false; }
    const stick = Math.hypot(joystick.x, joystick.y);
    const keys = held.has('f') || held.has('b') || held.has('l') || held.has('r');
    let sx = 0, sz = 0, running = false, back = false;
    stickWalk = null;
    if (keys) {
      const f = (held.has('f') ? 1 : 0) - (held.has('b') ? 1 : 0);
      const turn = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0);
      running = held.has('run') && f > 0;
      back = f < 0;
      if (turn) v.yaw = wrap(v.yaw - turn * TURN * dt * (back ? 0.7 : 1));
      // Walking on after looking around: turn to face where the camera looks (it stays put).
      if (f > 0 && Math.abs(lookYaw) > 0.01 && !drag) {
        const d = lookYaw * ease(5, dt);
        v.yaw = wrap(v.yaw + d);
        lookYaw -= d;
      }
      const speed = (f > 0 ? (running ? RUN_S : WALK_S) : f < 0 ? -BACK_S : 0) * boost();
      sx = Math.sin(v.yaw) * speed * dt;
      sz = Math.cos(v.yaw) * speed * dt;
    } else if (stick > 0.12) {
      const m = Math.min(1, stick);
      // The camera's forward and right on the ground.
      const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      const mx = fx * -joystick.y + rx * joystick.x, mz = fz * -joystick.y + rz * joystick.x;
      const len = Math.hypot(mx, mz) || 1;
      // Turn the body toward the push; the camera stays put this frame and catches up gently below.
      const before = v.yaw;
      v.yaw = wrap(v.yaw + wrap(Math.atan2(mx, mz) - v.yaw) * ease(12, dt));
      lookYaw = wrap(lookYaw - wrap(v.yaw - before));
      running = m > 0.92;
      const speed = (running ? RUN_S : WALK_S * Math.min(1, m * 1.25)) * boost();
      sx = (mx / len) * speed * dt;
      sz = (mz / len) * speed * dt;
      // Pushing down walks you toward the camera: it holds still rather than spin round.
      stickWalk = { toward: (mx * fx + mz * fz) / len < -0.2 };
    }
    const moving = Math.hypot(sx, sz) > 0.0005;
    // Inside something (just up from a bench, or set down by the city where something stands): every step from there
    // would be refused and you would be stuck for good. Step out to the nearest free spot instead, then walk on.
    const inside = !standable(pos.x, pos.z, undefined, base);
    if (!inside) v.stepOut = null;
    // (Up from a bench: out at its front, where you sat down from, not out the back.)
    const free = inside ? (v.stepOut && standable(v.stepOut.x, v.stepOut.z, undefined, base) ? v.stepOut : nearestFree(pos.x, pos.z)) : null;
    if (free) {
      const k = Math.min(1, dt * 9);
      pos.x += (free.x - pos.x) * k;
      pos.z += (free.z - pos.z) * k;
    } else if (moving) {
      // Slide along walls instead of stopping dead.
      if (standable(pos.x + sx, pos.z, undefined, base)) pos.x += sx;
      if (standable(pos.x, pos.z + sz, undefined, base)) pos.z += sz;
    }
    v.group.rotation.y = v.yaw;
    // A jump: up and back down, legs tucked.
    if (held.has('jump') && jumpY === 0 && jumpV === 0) { jumpV = JUMP_S; held.delete('jump'); }
    if (jumpV || jumpY) {
      jumpV -= GRAVITY * dt;
      jumpY = Math.max(0, jumpY + jumpV * dt);
      if (jumpY === 0 && jumpV < 0) jumpV = 0;
    }
    base = ground(pos.x, pos.z, base);
    pos.y = base + jumpY;
    v.manual.moving = moving;
    v.manual.speed = dt > 0 ? Math.hypot(sx, sz) / dt : 0;
    v.manual.running = moving && running;
    v.manual.back = moving && back;
    v.manual.air = jumpY > 0.02;
    v.target.copy(pos).setY(0);
    // Tell the city where you are: when you reach a new tile (a couple of times a second at most), and when you stop.
    const tile = `${Math.floor(pos.x)},${Math.floor(pos.z)}`;
    if ((moving && tile !== sentTile && now - sentAt > SEND_MS) || (!moving && wasMoving)) {
      sentAt = now;
      sentTile = tile;
      report(pos.x, pos.z, !moving);
    }
    wasMoving = moving;
    return moving || jumpY > 0;
  }

  function update(dt) {
    if (!active) return;
    const t = target();
    if (!t) { exit(); onExit(); return; }
    const v = t.view;
    const now = performance.now();
    const stick = Math.hypot(joystick.x, joystick.y) > 0.12;
    const input = stick || held.has('f') || held.has('b') || held.has('l') || held.has('r') || held.has('jump');

    let moving = false;
    if (t.controllable) {
      // The city is walking you somewhere (Walk to…) or you are sitting: let it, until you take over.
      const cityHasYou = !input && jumpY === 0 && hold() && now - sentAt > 1500;
      if (cityHasYou) release();
      else {
        if (controlled !== v) { release(); controlled = v; v.manual = { moving: false }; v.seat = null; }
        moving = walk(v, dt, now);
      }
    } else release();
    if (!controlled) { moving = v.moving; stickWalk = null; }

    if (showcase) {
      // Choosing a look: swing round to face them, a little closer (a drag still turns the view for a moment).
      if (!drag && now - lookedAt > 1200) {
        lookYaw = wrap(lookYaw + wrap(Math.PI - lookYaw) * ease(3, dt));
        lookPitch += (-0.12 - lookPitch) * ease(3, dt);
        zoom += (2.7 * S - zoom) * ease(3, dt);
      }
    } else if (!drag && now - lookedAt > (t.controllable ? 1400 : 2600)) {
      // Let go of the view for a moment and it settles back behind the person.
      const rate = stickWalk ? (stickWalk.toward ? 0 : 0.9) : moving ? 3 : 1.6;
      lookYaw -= lookYaw * ease(rate, dt);
      lookPitch -= lookPitch * ease(1.2, dt);
    }
    const want = v.yaw + Math.PI + lookYaw;
    const running = !!v.manual?.running;
    const length = zoom + (running ? 0.5 * S : 0);

    // A wall right behind them: swing round to whichever side has room (looked for a few times a second).
    if (now - avoidAt > 250 && !drag) {
      avoidAt = now;
      const enough = Math.min(length, 2.4 * S);
      const roomAt = (off) => clearLength(focus, arm3(want + off, PITCH + lookPitch), length);
      if (roomAt(avoidWant) < enough) {
        let best = avoidWant, bestRoom = roomAt(avoidWant);
        for (const off of AVOID) {
          const r = roomAt(off);
          if (r > bestRoom + 0.3) { best = off; bestRoom = r; }
          if (bestRoom >= enough) break;
        }
        avoidWant = best;
      } else if (avoidWant !== 0 && roomAt(0) >= enough) avoidWant = 0;
    }
    avoid = wrap(avoid + wrap(avoidWant - avoid) * (calm() ? 1 : ease(2.5, dt)));
    camYaw = wrap(camYaw + wrap(want + avoid - camYaw) * (calm() ? 1 : ease(t.controllable ? 9 : 3.5, dt)));
    if (snapNext) camYaw = wrap(want + avoid);
    indoor += (indoorWant - indoor) * (calm() ? 1 : ease(3, dt));
    const pitch = THREE.MathUtils.clamp(PITCH + lookPitch + rise - indoor * 0.08, -0.2, 1.25);

    // The point we look at: the head, eased (so jumps and steps feel weighty), a little ahead of the person.
    const pos = v.group.position;
    const head = new THREE.Vector3(pos.x, pos.y + HEAD_S, pos.z);
    if (calm() || snapNext) focus.copy(head);
    else {
      focus.x += (head.x - focus.x) * ease(18, dt);
      focus.z += (head.z - focus.z) * ease(18, dt);
      focus.y += (head.y - focus.y) * ease(7, dt);
    }
    const ahead = (moving ? 0.9 : 0.4) * S;
    const aim = new THREE.Vector3(focus.x + Math.sin(v.yaw) * ahead, focus.y + 0.05 * S, focus.z + Math.cos(v.yaw) * ahead);

    // The arm from the head back to the camera; it pulls in at walls and eases back out.
    const dir = arm3(camYaw, pitch);
    let room = clearLength(focus, dir, length);
    // Indoors the ceiling is a limit too: the camera stays under it, so you never see over the walls.
    const top = ceiling(focus.x, focus.z, focus.y);
    if (Number.isFinite(top) && dir.y > 0.01) room = Math.min(room, Math.max(0.15 * S, (top - focus.y) / dir.y));
    arm = room < arm ? arm + (room - arm) * ease(25, dt) : arm + (room - arm) * ease(2.5, dt);
    if (snapNext) { arm = room; snapNext = false; }
    // A wall close behind: rather than end up in the back of your head, the camera lifts and looks down over you.
    const lift = room < Math.min(2 * S, length - 0.1 * S) ? 0.6 - indoor * 0.48 : 0;
    rise += (lift - rise) * (calm() ? 1 : ease(lift > rise ? 5 : 1.4, dt));
    const spot = focus.clone().addScaledVector(dir, arm);
    spot.y = Math.max(0.3 * S, spot.y);
    if (Number.isFinite(top)) spot.y = Math.min(spot.y, top);
    camera.position.copy(spot);
    camera.lookAt(aim);

    const fov = (running ? FOV_RUN : FOV) + indoor * 12; // wider indoors, to take in the room
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (calm() ? 1 : ease(4, dt));
      camera.updateProjectionMatrix();
    }
  }

  return {
    enter, exit, update,
    /** Choosing a look: the camera comes round to show the person from the front (and goes back after). */
    showcase(on) { showcase = on; if (!on) { zoom = DIST_S; lookedAt = 0; } },
    /** At home (A15): the camera stays inside, under the ceiling, and looks a little wider. */
    indoors(on) { indoorWant = on ? 1 : 0; },
    /** The person was moved somewhere else at once (through a front door): the camera jumps with them. */
    snap() { snapNext = true; base = 0; },
    /** The Jump button on phones. */
    jump() { if (active) held.add('jump'); },
    get active() { return active; },
    get controlling() { return !!controlled; },
  };
}
