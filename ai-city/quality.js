// Smooth on any phone (A8.14). Three levels of detail, and an Auto mode that starts lower on
// phones and small devices, measures the frame rate, and steps down while the city struggles.
// The viewer can also pick a level; the choice is remembered on this device.

export const LEVELS = ['high', 'medium', 'low'];

/** What each level turns on: drawing resolution, shadows, glow, street walkers and sparkles. */
export const SETTINGS = {
  high: { pixelRatio: 2, shadows: 2048, bloom: true, walkers: 1, sparkles: 1, ao: true },
  medium: { pixelRatio: 1.5, shadows: 1024, bloom: true, walkers: 0.6, sparkles: 0.6 },
  low: { pixelRatio: 1, shadows: 0, bloom: false, walkers: 0.25, sparkles: 0.3 },
};

const KEY = 'aicity-quality';
const SLOW_FPS = 40;

/** A sensible first guess: phones and devices with little memory or few cores start at medium. */
function firstGuess() {
  const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  const small = (navigator.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  return phone || small ? 'medium' : 'high';
}

/**
 * @param {{ apply: (settings: typeof SETTINGS.high, level: string) => void, onChange?: (choice: string, level: string) => void }} opts
 */
export function createQuality({ apply, onChange = () => {} }) {
  let choice = 'auto';
  try { const saved = localStorage.getItem(KEY); if (saved === 'auto' || LEVELS.includes(saved)) choice = saved; } catch { /* private mode */ }
  let level = choice === 'auto' ? firstGuess() : choice;
  let frames = 0;
  let since = 0;
  let slow = 0;
  let quietUntil = performance.now() + 5000; // let the city load before judging it

  const set = (next) => {
    level = next;
    apply(SETTINGS[level], level);
    onChange(choice, level);
  };

  /** Call once per frame. In Auto, two slow stretches in a row (2 seconds each) step down one level. */
  function frame(now) {
    if (choice !== 'auto' || level === 'low' || document.hidden || now < quietUntil) { frames = 0; since = now; return; }
    frames++;
    if (now - since < 2000) return;
    const fps = (frames * 1000) / (now - since);
    frames = 0;
    since = now;
    slow = fps < SLOW_FPS ? slow + 1 : 0;
    if (slow < 2) return;
    slow = 0;
    quietUntil = now + 3000;
    set(LEVELS[LEVELS.indexOf(level) + 1]);
  }

  /** The viewer's choice: 'auto' or a level. */
  function choose(next) {
    choice = next;
    try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
    quietUntil = performance.now() + 3000;
    slow = 0;
    set(next === 'auto' ? firstGuess() : next);
  }

  set(level);
  return { frame, choose, get choice() { return choice; }, get level() { return level; }, get settings() { return SETTINGS[level]; } };
}
