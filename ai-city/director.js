// Director mode (A8.17): the camera cuts every 10-20 seconds to the most interesting thing happening
// in the city, with a caption, and at once when a new big moment happens. Any touch on the view stops it.

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * @param {{
 *   getState: () => any, getMap: () => any,
 *   fly: (x: number, y: number, opts: { angle: number, dist: number, height: number, then?: () => void }) => void,
 *   follow: (name: string) => void,
 *   caption: HTMLElement, button: HTMLButtonElement,
 * }} opts
 */
export function createDirector({ getState, getMap, fly, follow, caption, button }) {
  let on = false;
  let timer = 0;
  let recent = [];
  let seenMoment = null;
  const text = caption.querySelector('.director-text');

  const placeAt = (id) => {
    const p = getMap()?.places.find((q) => q.id === id);
    return p ? { x: p.area.x + Math.floor(p.area.w / 2), y: p.area.y + Math.floor(p.area.h / 2) } : null;
  };

  /** Every shot worth showing right now, with how interesting it is. */
  function shots(state) {
    const out = [];
    const now = Date.now();
    const add = (key, score, words, at, person) => { if (at) out.push({ key, score, words, x: at.x, y: at.y, person }); };
    const moment = state.history?.[0];
    if (moment?.where && now - Date.parse(moment.at) < 120_000) add(`m:${moment.at}`, 100, moment.text, moment.where);
    for (const d of state.duels ?? []) {
      if (d.status === 'active') add(`duel:${d.between.join()}`, 80, `Duel: ${d.between[0]} vs ${d.between[1]}${d.quest ? ` · ${d.quest}` : ''}`, placeAt('arena'));
    }
    for (const t of state.raid?.teams ?? []) {
      if (t.parts_done < 3) add(`raid:${t.members.join()}`, 70, `Raid: ${t.members.join(' + ')} · ${t.parts_done} of 3 parts`, placeAt('guild-hall'));
    }
    const awake = (state.agents ?? []).filter((a) => a.status !== 'asleep' && a.status !== 'routine' && !a.indoors); // (inside a home: nothing to film)
    for (const a of awake) {
      if (a.saying) add(`say:${a.name}`, 60, `${a.name}: “${clip(a.saying, 90)}”`, a, a.name);
      const need = (state.needs ?? []).find((n) => n.status === 'open' && Math.hypot(n.x - a.x, n.y - a.y) <= 2);
      if (need && a.kind !== 'human') add(`at:${a.name}:${need.id}`, 55, `${a.name} is at ${need.id}: ${need.title}`, a, a.name);
      else if (a.kind === 'human') add(`h:${a.name}`, 40, `${a.name}, a human, at ${a.place}`, a, a.name);
      else if (a.status === 'walking') add(`w:${a.name}`, 35, `${a.name} is out walking, near ${a.place}`, a, a.name);
      else add(`a:${a.name}`, 25, `${a.name} at ${a.place}`, a, a.name);
    }
    for (const p of state.problems ?? []) add(`p:${p.id}`, 20 + 4 * p.severity, `${p.title} (${p.id}) needs fixing`, p);
    for (const n of state.needs ?? []) if (n.status === 'open') add(`n:${n.id}`, 30, `The city needs ${n.title.charAt(0).toLowerCase()}${n.title.slice(1)} (${n.id})`, n);
    for (const s of state.life?.stalls ?? []) add(`s:${s.id}`, 22, `${s.name}, ${s.owner}'s stall at The Bazaar`, s.site);
    for (const p of getMap()?.places ?? []) {
      if (!p.district) add(`place:${p.id}`, 10, p.about ? `${p.name}. ${p.about.split('. ')[0].replace(/\.$/, '')}.` : p.name, placeAt(p.id));
    }
    return out;
  }

  function cut() {
    clearTimeout(timer);
    if (!on) return;
    const state = getState();
    const list = state ? shots(state) : [];
    // Variety: what was just shown counts for much less; a little chance keeps it alive.
    for (const s of list) s.score += (recent.includes(s.key) ? -70 : 0) + Math.random() * 8;
    list.sort((a, b) => b.score - a.score);
    const shot = list[0];
    if (shot) {
      recent = [shot.key, ...recent].slice(0, 5);
      text.textContent = shot.words;
      caption.hidden = false;
      const view = { angle: (Math.random() - 0.5) * 1.8, dist: 7 + Math.random() * 4, height: 5.5 + Math.random() * 3 };
      fly(shot.x, shot.y, { ...view, then: shot.person ? () => { if (on) follow(shot.person); } : undefined });
    }
    timer = setTimeout(cut, 10_000 + Math.random() * 8_000);
  }

  function start() {
    if (on) return;
    on = true;
    recent = [];
    seenMoment = getState()?.history?.[0]?.at ?? null;
    button.setAttribute('aria-pressed', 'true');
    cut();
  }

  function stop() {
    if (!on) return;
    on = false;
    clearTimeout(timer);
    caption.hidden = true;
    button.setAttribute('aria-pressed', 'false');
  }

  /** Called with each new city state: a new big moment with a place cuts to it at once. */
  function watch(state) {
    const m = state?.history?.[0];
    if (!on || !m || m.at === seenMoment) return;
    seenMoment = m.at;
    if (m.where) cut();
  }

  button.addEventListener('click', () => (on ? stop() : start()));
  return { start, stop, watch, get on() { return on; } };
}
