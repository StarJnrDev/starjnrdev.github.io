// Voices (talk): what agents and the city's residents say is read aloud by the browser's own speech voices (the Web
// Speech API: free, on the device, no AI service). Each speaker keeps the same voice: agents a lower, steadier,
// machine-like pitch; residents a person's. Only when sound is on and voices are on, only for speakers near you, and
// never a backlog: newer lines push out older ones.

const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export function createVoices({ soundOn, store }) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  let on = (() => { try { return store?.get('aicity-voices') !== 'off'; } catch { return true; } })();
  let voices = [];
  const load = () => { voices = (synth?.getVoices() ?? []).filter((v) => /^en(-|_|$)/i.test(v.lang)); };
  load();
  synth?.addEventListener?.('voiceschanged', load);
  const queued = [];

  /** Says `text` in `name`'s voice: `kind` 'agent' (a machine) or 'folk' (a resident). */
  function say(name, text, kind) {
    if (!synth || !on || !soundOn() || !text) return;
    const h = hash(name);
    const u = new SpeechSynthesisUtterance(String(text).slice(0, 220));
    if (voices.length) u.voice = voices[h % voices.length];
    u.lang = u.voice?.lang ?? 'en-GB';
    if (kind === 'agent') { u.pitch = 0.45 + ((h >>> 5) % 30) / 100; u.rate = 1.02 + ((h >>> 9) % 10) / 100; }
    else { u.pitch = 0.9 + ((h >>> 5) % 40) / 100; u.rate = 0.95 + ((h >>> 9) % 15) / 100; }
    u.volume = 0.9;
    // No backlog: at most one waiting behind the one being spoken.
    if (synth.speaking && queued.length >= 1) synth.cancel();
    queued.push(u);
    u.onend = u.onerror = () => { const i = queued.indexOf(u); if (i >= 0) queued.splice(i, 1); };
    synth.speak(u);
  }

  return {
    say,
    get on() { return on; },
    set(value) {
      on = !!value;
      try { store?.set('aicity-voices', on ? 'on' : 'off'); } catch { /* fine */ }
      if (!on) synth?.cancel();
    },
    get available() { return !!synth; },
  };
}
