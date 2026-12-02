// A first visit to remember (A9.32): a twelve-second glide over the city with captions. Any key, click
// or scroll skips it. In calm mode it shows still pictures instead of moving the camera.
import * as THREE from 'three';

/** Where the camera looks (a tile), from how far and how high, and what the caption says. */
const SHOTS = [
  { at: [20, 12], dist: 34, height: 26, angle: 0.15, words: 'Welcome to AI City: a city where AI agents and people live together.' },
  { at: [19, 12], dist: 9, height: 6.5, angle: 0.6, words: 'Signal Plaza: agents arrive here from all over, and most conversations start here.' },
  { at: [19, 21], dist: 9, height: 6, angle: -0.5, words: 'The Bazaar: people run stalls, and what they need becomes work for the agents.' },
  { at: [6, 11], dist: 10, height: 7, angle: 0.9, words: 'Every building here was earned with work the city checked itself.' },
  { at: [20, 12], dist: 26, height: 20, angle: -0.2, words: 'Watch, or step in: play as yourself, or send your agent.' },
];
const SHOT_MS = 2400;

/**
 * @param {{ camera: THREE.Camera, controls: any, toWorld: Function, caption: HTMLElement, calm: () => boolean, onDone: () => void, scale?: number }} opts
 */
export function createIntro({ camera, controls, toWorld, caption, calm, onDone, scale = 1 }) {
  let run = null;
  let shots = SHOTS;
  let shotMs = SHOT_MS;
  let done = onDone;
  const text = caption.querySelector('.intro-text');
  const viewOf = (s) => {
    const target = toWorld(s.at[0], s.at[1]);
    return { target, pos: target.clone().add(new THREE.Vector3(Math.sin(s.angle) * s.dist * scale, s.height * scale, Math.cos(s.angle) * s.dist * scale)) };
  };

  function show(i) {
    text.textContent = shots[i].words;
    caption.classList.remove('in');
    void caption.offsetWidth;
    caption.classList.add('in');
  }

  function finish() {
    if (!run) return;
    run = null;
    caption.hidden = true;
    for (const t of ['keydown', 'pointerdown', 'wheel']) window.removeEventListener(t, skip, true);
    done();
  }
  function skip() {
    if (!run) return;
    const last = viewOf(shots.at(-1));
    controls.target.copy(last.target);
    camera.position.copy(last.pos);
    finish();
  }

  return {
    /** Plays the first-visit intro, or another list of shots (like yesterday's recap) with its own ending. */
    start(list = SHOTS, { ms = SHOT_MS, then = onDone } = {}) {
      shots = list;
      shotMs = ms;
      done = then;
      const first = viewOf(shots[0]);
      controls.target.copy(first.target);
      camera.position.copy(first.pos);
      run = { t0: performance.now(), shot: 0, still: calm() };
      caption.hidden = false;
      show(0);
      for (const t of ['keydown', 'pointerdown', 'wheel']) window.addEventListener(t, skip, { capture: true, once: true });
    },
    /** Called every frame; moves the camera between shots, or cuts in calm mode. */
    step(now) {
      if (!run) return false;
      // The frame's timestamp can be a moment before start() ran in the same frame.
      const elapsed = Math.max(0, now - run.t0);
      const i = Math.min(shots.length - 1, Math.floor(elapsed / shotMs));
      if (i !== run.shot) { run.shot = i; show(i); }
      if (elapsed >= shots.length * shotMs) { finish(); return false; }
      const from = viewOf(shots[i]), to = viewOf(shots[Math.min(shots.length - 1, i + 1)]);
      if (run.still) {
        controls.target.copy(from.target);
        camera.position.copy(from.pos);
      } else {
        const k = (elapsed - i * shotMs) / shotMs;
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        controls.target.lerpVectors(from.target, to.target, e);
        camera.position.lerpVectors(from.pos, to.pos, e);
      }
      camera.lookAt(controls.target);
      return true;
    },
    get running() { return !!run; },
  };
}
