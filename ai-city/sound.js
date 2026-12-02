// Optional city sounds, made on the fly with Web Audio (no sound files): a soft hum of the city,
// birds by day and crickets at night, and small chimes when something happens. Off by default.
export function createSound() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let night = false;
  let ambientTimer = null;
  let raining = false;
  let rainNode = null;
  // Sound with a sense of place (A9.40): the place you are looking at, and how close (0-1).
  let place = null;
  let near = 0;
  let placeTimer = null;
  let water = null;

  /** A short burst of filtered noise: a page turning, a hiss of steam. */
  function noise(at, length, freq, volume, q = 1.2) {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(f).connect(g).connect(master);
    src.start(at);
  }

  /** Water you hear by the fountain and the pond: a soft, steady babble. */
  function waterLevel() {
    if (!ctx) return;
    const level = (place === 'plaza' || place === 'bazaar') && enabled ? near * 0.025 : 0;
    if (!water && level > 0) {
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900;
      f.Q.value = 0.7;
      water = ctx.createGain();
      water.gain.value = 0;
      src.connect(f).connect(water).connect(master);
      src.start();
    }
    water?.gain.setTargetAtTime(level, ctx.currentTime, 0.8);
  }

  /** Every few seconds, a small sound of the place: frogs at the pond, cups at the cafe, pages at the Archive. */
  function placeSounds() {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime, k = near;
    if (k > 0.05) {
      if (place === 'bazaar' && Math.random() < 0.7) { tone(165, t, 0.07, 'square', 0.018 * k, 0.9); tone(150, t + 0.11, 0.09, 'square', 0.016 * k, 0.9); }
      else if (place === 'cafe') { tone(2900 + Math.random() * 500, t, 0.14, 'triangle', 0.03 * k); if (Math.random() < 0.4) noise(t + 0.3, 0.6, 4500, 0.02 * k, 0.6); }
      else if (place === 'archive') noise(t, 0.22, 2600, 0.05 * k, 0.9);
      else if (place === 'arena' && Math.random() < 0.5) noise(t, 1.2, 500, 0.02 * k, 0.4);
    }
    placeTimer = setTimeout(placeSounds, 1600 + Math.random() * 2600);
  }

  /** Rain: looped noise through a filter, as loud and as bright as the rain is heavy (the master volume mutes it). */
  let rainGain = null, rainFilter = null;
  function rainOn(on) {
    if (!ctx) return;
    const level = typeof raining === 'number' ? raining : on ? 0.35 : 0;
    if (on && rainNode && rainGain) {
      rainGain.gain.setTargetAtTime(0.015 + 0.075 * level, ctx.currentTime, 1.5);
      rainFilter.frequency.setTargetAtTime(900 + 2600 * level, ctx.currentTime, 1.5);
      return;
    }
    if (on && !rainNode) {
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900 + 2600 * level;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(0.015 + 0.075 * level, ctx.currentTime, 1.5);
      src.connect(f).connect(g).connect(master);
      src.start();
      rainNode = src;
      rainGain = g;
      rainFilter = f;
    } else if (!on && rainNode) {
      rainNode.stop();
      rainNode = null;
      rainGain = null;
    }
  }

  function start() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    // The city's hum: brown noise through a low-pass filter.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.5; }
    const hum = ctx.createBufferSource();
    hum.buffer = buffer;
    hum.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.18;
    hum.connect(filter).connect(humGain).connect(master);
    hum.start();
  }

  function tone(freq, at, length, type = 'sine', volume = 0.08, glide = 0) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + length + 0.05);
  }

  function ambient() {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime;
    if (night) {
      for (let i = 0; i < 6; i++) tone(4200 + Math.random() * 300, t + i * 0.09, 0.04, 'square', 0.012);
    } else {
      const base = 2200 + Math.random() * 1400;
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) tone(base * (1 + i * 0.08), t + i * 0.13, 0.1, 'sine', 0.03, 1.35);
    }
    ambientTimer = setTimeout(ambient, 3000 + Math.random() * 6000);
  }

  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = on;
      if (on && !ctx) start();
      if (!ctx) return;
      if (on) void ctx.resume();
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(on ? 0.9 : 0.0001, ctx.currentTime, 0.3);
      clearTimeout(ambientTimer);
      if (on) ambientTimer = setTimeout(ambient, 1500);
      rainOn(on && raining);
      clearTimeout(placeTimer);
      if (on) placeTimer = setTimeout(placeSounds, 1200);
      waterLevel();
    },
    /** The place you are looking at (its id) and how close you are, 0 to 1; sounds of that place follow. */
    setPlace(id, k) { place = id; near = Math.max(0, Math.min(1, k)); waterLevel(); },
    /** Rain on the roofs while it drizzles. */
    /** How hard it rains (0 to 1, or true and false). */
    setRain(level) { raining = typeof level === 'number' ? level : level ? 0.35 : 0; if (enabled) rainOn(raining > 0.02); },
    /** Thunder after a lightning flash: a crack and a long roll, louder when it is close. */
    thunder(delay = 1, loud = 0.7) {
      if (!ctx || !enabled) return;
      const t = ctx.currentTime + delay;
      noise(t, 0.35, 900, 0.10 * loud, 0.7);
      noise(t + 0.05, 3.2, 160, 0.30 * loud, 0.5);
      noise(t + 0.6, 2.6, 90, 0.22 * loud, 0.6);
    },
    setNight(isNight) { night = isNight; },
    /**
     * A small sound for something that happened. Big moments share one family of short tunes, the same
     * three-note motif (A9.40): "success" (a need solved), "levelup", "crown", "topped" and "arrival".
     * Also "chat", "bell" and "problem".
     */
    play(kind) {
      if (!enabled || !ctx) return;
      const t = ctx.currentTime;
      const motif = (root, extra = [], gap = 0.09, volume = 0.07) => [1, 1.25, 1.5, ...extra].forEach((m, i) => tone(root * m, t + i * gap, 0.26, 'triangle', volume));
      if (kind === 'success') motif(523, [2]);
      else if (kind === 'levelup') motif(587, [2, 2.5], 0.08);
      else if (kind === 'crown') motif(392, [2, 2.5, 3], 0.11, 0.08);
      else if (kind === 'topped') motif(440, [1.5, 2], 0.1);
      else if (kind === 'arrival') motif(659, [], 0.12, 0.05);
      else if (kind === 'bell') [1568, 2093].forEach((f, i) => tone(f, t + i * 0.12, 0.5, 'sine', 0.05, 1.01));
      else if (kind === 'plop') { tone(900, t, 0.12, 'sine', 0.08, 0.35); tone(420, t + 0.05, 0.18, 'sine', 0.05, 0.6); }
      else if (kind === 'problem') { tone(196, t, 0.35, 'sine', 0.1, 0.7); tone(147, t + 0.18, 0.4, 'sine', 0.08, 0.8); }
      // At home (A15): a switch, a tap or the shower, a pan or the coffee machine, the radio.
      else if (kind === 'click') tone(2400, t, 0.025, 'square', 0.02);
      // In the street: a car's horn (two notes together), and brakes squealing then a soft thud (a bump).
      else if (kind === 'horn') { tone(392, t, 0.45, 'sawtooth', 0.035); tone(494, t, 0.45, 'sawtooth', 0.03); }
      // The police, an ambulance or a fire engine on a call (Q19): a two-tone siren, three times over.
      else if (kind === 'siren') { for (let i = 0; i < 3; i++) { tone(940, t + i, 0.48, 'triangle', 0.03); tone(740, t + i + 0.5, 0.48, 'triangle', 0.03); } }
      else if (kind === 'bump') { noise(t, 0.5, 3400, 0.09, 3); tone(1250, t, 0.4, 'sawtooth', 0.02, 0.8); tone(90, t + 0.38, 0.25, 'sine', 0.16, 0.5); }
      else if (kind === 'water') { noise(t, 1.6, 2600, 0.14, 0.5); noise(t + 0.8, 1.6, 2200, 0.1, 0.5); }
      else if (kind === 'sizzle') { noise(t, 2.2, 5200, 0.06, 0.7); noise(t + 1.2, 2.2, 4800, 0.05, 0.7); }
      else if (kind === 'tune') {
        const notes = [523, 587, 659, 784, 659, 587, 523, 440];
        const n = Math.floor(Math.random() * 4);
        notes.slice(n, n + 5).forEach((f, i) => tone(f, t + i * 0.42, 0.38, 'triangle', 0.035));
        tone(131, t, 2.1, 'sine', 0.03);
      }
      else tone(880, t, 0.12, 'sine', 0.035, 1.1);
    },
  };
}
