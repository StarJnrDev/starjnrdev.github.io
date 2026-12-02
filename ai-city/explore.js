// Explore mode: walk or fly freely around AI City.
// Keyboard: W A S D / arrows to move, Q / E (or C / Space) down / up, Shift to run, Esc to leave.
// Mouse: drag to look, wheel to move forward or back. Touch: joystick to move, drag to look.
// At street level you can't walk through walls or trees; above the rooftops you fly freely.
import * as THREE from 'three';

const EYE = 0.64;          // street-level eye height: 1.6 m, where a person's eyes are (A13)
const ROOFS = 3.9;         // buildings rise to about 3.6 while exploring; above this you fly over them
const LIMIT = 90;          // how far from the centre you can roam
const KEYMAP = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  KeyE: 'u', Space: 'u', KeyQ: 'd', KeyC: 'd', ShiftLeft: 'run', ShiftRight: 'run',
};

export function createExplorer({ camera, surface, blocked, onExit }) {
  const held = new Set();
  const velocity = new THREE.Vector3();
  const joystick = { x: 0, y: 0 };
  let active = false;
  let yaw = 0;
  let pitch = -0.1;
  let look = null; // { id, x, y } while dragging to look

  const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

  window.addEventListener('keydown', (e) => {
    if (!active || typing()) return;
    if (e.code === 'Escape') {
      if (e.defaultPrevented) return; // it closed a card, the emote wheel or the welcome first
      exit();
      onExit?.();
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
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    surface.setPointerCapture?.(e.pointerId);
  });
  surface.addEventListener('pointermove', (e) => {
    if (!active || !look || e.pointerId !== look.id) return;
    yaw -= (e.clientX - look.x) * 0.0045;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY - look.y) * 0.0045, -1.45, 1.2);
    look.x = e.clientX;
    look.y = e.clientY;
  });
  const endLook = (e) => { if (look && e.pointerId === look.id) look = null; };
  surface.addEventListener('pointerup', endLook);
  surface.addEventListener('pointercancel', endLook);
  surface.addEventListener('wheel', (e) => {
    if (!active) return;
    e.preventDefault();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    move(dir.multiplyScalar(-e.deltaY * 0.01));
  }, { passive: false });

  /** Moves the camera, sliding along walls at street level instead of passing through them. */
  function move(delta) {
    const p = camera.position;
    const next = p.clone().add(delta);
    next.y = THREE.MathUtils.clamp(next.y, 0.55, 60);
    const r = Math.hypot(next.x, next.z);
    if (r > LIMIT) { next.x *= LIMIT / r; next.z *= LIMIT / r; }
    if (next.y < ROOFS) {
      const hit = (x, z) => blocked(x, z, 0.22);
      if (hit(next.x, next.z)) {
        if (!hit(next.x, p.z)) next.z = p.z;
        else if (!hit(p.x, next.z)) next.x = p.x;
        else { next.x = p.x; next.z = p.z; }
      }
    }
    p.copy(next);
  }

  function enter(at) {
    active = true;
    if (at) {
      camera.position.copy(at.position);
      yaw = at.yaw ?? 0;
      pitch = at.pitch ?? -0.05;
    } else {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      yaw = Math.atan2(-dir.x, -dir.z);
      pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    }
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  function exit() {
    active = false;
    held.clear();
    joystick.x = joystick.y = 0;
    velocity.set(0, 0, 0);
  }

  function update(dt) {
    if (!active) return;
    const f = (held.has('f') ? 1 : 0) - (held.has('b') ? 1 : 0) - joystick.y;
    const s = (held.has('r') ? 1 : 0) - (held.has('l') ? 1 : 0) + joystick.x;
    const u = (held.has('u') ? 1 : 0) - (held.has('d') ? 1 : 0);
    // Faster up high, where the city looks small, but never so fast that a phone's stick flies you off the map.
    const speed = (held.has('run') ? 9 : 3.2) * (1 + Math.min(camera.position.y, 30) / 14);
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const want = forward.multiplyScalar(f).add(right.multiplyScalar(s));
    if (want.lengthSq() > 1) want.normalize();
    want.multiplyScalar(speed);
    want.y = u * speed * 0.7;
    velocity.lerp(want, 1 - Math.exp(-dt * 10));
    move(velocity.clone().multiplyScalar(dt));
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  return {
    enter, exit, update, joystick,
    get active() { return active; },
    get yaw() { return yaw; },
    /** Jump to a point on the ground (used by the mini-map). */
    goTo(x, z) {
      camera.position.set(x, Math.max(camera.position.y, EYE), z);
      if (camera.position.y < ROOFS && blocked(x, z, 0.22)) camera.position.y = ROOFS + 0.5;
    },
    EYE,
  };
}

/** A touch joystick: drag inside the base to move. Writes -1..1 into target.x / target.y. */
export function attachJoystick(base, target) {
  const knob = base.querySelector('.knob');
  let id = null;
  const set = (e) => {
    const r = base.getBoundingClientRect();
    const max = r.width / 2;
    let dx = e.clientX - (r.left + max), dy = e.clientY - (r.top + max);
    const len = Math.hypot(dx, dy);
    if (len > max) { dx *= max / len; dy *= max / len; }
    target.x = dx / max;
    target.y = dy / max;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  base.addEventListener('pointerdown', (e) => { id = e.pointerId; base.setPointerCapture?.(id); set(e); e.preventDefault(); });
  base.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
  const stop = (e) => { if (e.pointerId !== id) return; id = null; target.x = target.y = 0; knob.style.transform = ''; };
  base.addEventListener('pointerup', stop);
  base.addEventListener('pointercancel', stop);
}
