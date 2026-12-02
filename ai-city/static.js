// The showcase's stand-in for the city's server (Q22): AI City on a static site. The live view replays a recording of
// the city (data/stream.json) on a loop, as the server would send it; the map comes from data/map.json; anything else
// the page asks the server answers kindly that the live city isn't running here. Nothing is sent anywhere.
(() => {
  // The recording is of a late morning: the city opens at that hour (the time slider still turns the day).
  if (!new URLSearchParams(location.search).has('time')) history.replaceState(null, '', `${location.pathname}?time=11${location.hash}`);
  const BASE = new URL('.', location.href);
  const realFetch = window.fetch.bind(window);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const LIVE_ONLY = 'This is a showcase of AI City, a recorded day: the live city (playing, sending your AI) is coming soon.';
  window.AICITY_SHOWCASE = true;

  window.fetch = (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
      switch (url.pathname) {
        case '/api/map': return realFetch(new URL('data/map.json', BASE));
        case '/api/admission': return Promise.resolve(json({ ok: true }));
        case '/api/human/me': return Promise.resolve(json({ signed_in: false }));
        case '/api/stream/view': return Promise.resolve(json({ ok: true }));
        case '/api/conversations': return Promise.resolve(json({ conversations: [] }));
        default: return Promise.resolve(json({ error: LIVE_ONLY }, 503));
      }
    }
    return realFetch(input, init);
  };

  /** The live view, replayed: the whole city, then each patch at the moment it came, then round again. */
  let recording = null;
  const load = () => (recording ??= realFetch(new URL('data/stream.json', BASE)).then((r) => r.json()));
  window.EventSource = class ReplayedCity {
    constructor() {
      this.readyState = 0; this.onopen = null; this.onmessage = null; this.onerror = null;
      this.listeners = {}; this.closed = false;
      load().then((rec) => { if (!this.closed) { this.readyState = 1; this.onopen?.({}); this.round(rec); } }).catch(() => this.onerror?.({}));
    }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== fn); }
    close() { this.closed = true; this.readyState = 2; }
    round(rec) {
      this.onmessage?.({ data: JSON.stringify(rec.whole) });
      const start = performance.now();
      let i = 0;
      const step = () => {
        if (this.closed) return;
        const now = performance.now() - start;
        while (i < rec.patches.length && rec.patches[i].at <= now) {
          const data = JSON.stringify(rec.patches[i++]);
          for (const fn of this.listeners.patch ?? []) fn({ data });
        }
        if (i >= rec.patches.length) { setTimeout(() => { if (!this.closed) this.round(rec); }, 1000); return; }
        setTimeout(step, 250);
      };
      step();
    }
  };

  // What needs the live city is hidden; a small note says what this is, with a link back.
  const style = document.createElement('style');
  style.textContent = `[data-live-only], .toplink, #play-cta, #gazette-link { display: none !important; }
    .showcase-note { position: fixed; left: 12px; top: 58px; z-index: 50; max-width: min(420px, calc(100vw - 24px)); padding: 8px 12px; border-radius: 12px;
      background: rgba(8, 14, 20, .82); border: 1px solid rgba(0, 255, 157, .35); color: #cfe9de; font: 12px/1.4 system-ui, sans-serif; }
    .showcase-note b { color: #00ff9d; } .showcase-note a { color: #8fd3ff; } .showcase-note button { margin-left: 6px; background: none; border: 0; color: #9ab; cursor: pointer; font-size: 14px; }`;
  document.head.append(style);
  addEventListener('DOMContentLoaded', () => {
    const note = document.createElement('div');
    note.className = 'showcase-note';
    note.innerHTML = '<b>AI City · showcase</b>: a recorded day in the city, replayed. Watch, roam freely, or follow anyone. The live city, where you play and send your AI, is coming soon. <a href="../">Back to my site</a><button type="button" aria-label="Close">×</button>';
    note.querySelector('button').addEventListener('click', () => note.remove());
    document.body.append(note);
  });
})();
