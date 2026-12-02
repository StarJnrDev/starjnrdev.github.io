// The panels around a full-screen city. On an upright phone they are a bottom sheet: it rests in three places
// (peek: just the tabs; half; full) and follows the finger when dragged by its handle or tab bar; a quick flick
// goes on to the next place. Everywhere else (computers, tablets, phones turned sideways) they are a drawer on the
// right: a rail of tabs, opened by choosing a tab and closed the same way (or with its close button). On a wide
// screen the drawer starts open, unless it was closed last time.

const STATES = ['peek', 'half', 'full'];

export const UPRIGHT = '(max-width: 700px)';
export const SIDEWAYS = '(orientation: landscape) and (max-height: 520px) and (max-width: 1000px)';

const WIDE = '(min-width: 1200px)';
const REMEMBER = 'aicity-drawer';
const remembered = () => { try { return localStorage.getItem(REMEMBER); } catch { return null; } };
const remember = (v) => { try { localStorage.setItem(REMEMBER, v); } catch { /* private mode */ } };

/** @param {{ side: HTMLElement, handle: HTMLButtonElement, grip: HTMLElement[], close?: HTMLButtonElement | null }} opts */
export function createSheet({ side, handle, grip, close = null }) {
  const upright = window.matchMedia(UPRIGHT);
  const sideways = window.matchMedia(SIDEWAYS);
  const wide = window.matchMedia(WIDE);
  /** A bottom sheet (upright phone) or a drawer (everywhere else). */
  const sheetMode = () => upright.matches && !sideways.matches;
  let state = 'peek';

  function set(next, byUser = false) {
    state = next;
    side.dataset.sheet = next;
    handle.setAttribute('aria-expanded', String(next !== 'peek'));
    handle.setAttribute('aria-label', next === 'full' ? 'Close the panels' : 'Open the panels');
    if (byUser && !sheetMode() && !sideways.matches) remember(next === 'peek' ? 'closed' : 'open');
  }
  close?.addEventListener('click', () => set('peek', true));

  /** Where the sheet's top sits for each resting place, in pixels from its fully open position. */
  function offsets() {
    const h = side.getBoundingClientRect().height;
    const peek = parseFloat(getComputedStyle(side).getPropertyValue('--peek')) || 76;
    return { peek: h - peek, half: h - window.innerHeight * 0.52, full: 0 };
  }

  handle.addEventListener('click', () => {
    if (!sheetMode()) set(state === 'peek' ? 'full' : 'peek', true);
    else set(state === 'peek' ? 'half' : state === 'half' ? 'full' : 'peek');
  });
  /** How the panels start: a wide screen's drawer open (unless it was closed last time); otherwise closed, so the city is in view. */
  const start = () => set(!sheetMode() && !sideways.matches && wide.matches && remembered() !== 'closed' ? 'full' : 'peek');
  // Turning the phone, or a window crossing the sizes, starts the panels over.
  for (const q of [sideways, upright]) q.addEventListener('change', start);

  let drag = null;
  for (const el of [handle, ...grip]) {
    el.addEventListener('pointerdown', (e) => {
      if (!sheetMode() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag = { id: e.pointerId, y0: e.clientY, from: offsets()[state], at: offsets()[state], t: performance.now(), v: 0, lastY: e.clientY, lastT: performance.now(), moved: false };
    });
  }
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.abs(dy) < 6) return;
    if (!drag.moved) { drag.moved = true; side.classList.add('dragging'); }
    const o = offsets();
    drag.at = Math.min(o.peek, Math.max(0, drag.from + dy));
    const now = performance.now();
    drag.v = (e.clientY - drag.lastY) / Math.max(1, now - drag.lastT); // pixels per millisecond, down is positive
    drag.lastY = e.clientY;
    drag.lastT = now;
    side.style.transform = `translateY(${drag.at}px)`;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    side.classList.remove('dragging');
    side.style.transform = '';
    const o = offsets();
    const nearest = (list) => list.reduce((best, s) => (Math.abs(o[s] - d.at) < Math.abs(o[best] - d.at) ? s : best), list[0]);
    // A flick goes on to the next resting place beyond the finger in that direction; a slow drag settles at the nearest.
    const down = d.v > 0;
    const ahead = STATES.filter((s) => (down ? o[s] >= d.at - 1 : o[s] <= d.at + 1));
    const next = Math.abs(d.v) > 0.5 && ahead.length ? nearest(ahead) : nearest(STATES);
    set(next);
    // A drag is not a tap: swallow the click that follows it.
    const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 300);
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);

  start();
  return {
    /** Opens the panels (a sheet at least halfway) when a tab is chosen while they are closed. */
    open() { if (state === 'peek') set(sheetMode() ? 'half' : 'full', true); },
    close() { set('peek', true); },
    get state() { return state; },
    get active() { return true; },
  };
}
