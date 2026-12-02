// Duel framing and replays (A10.46): while a duel is on, a panel shows both duellists' progress
// (each answer sent, the share of hidden tests passed); Watch frames both of them in the Arena. For
// five minutes after a duel ends, Replay plays its answers back on the two bars in about ten seconds.

const pct = (x) => `${Math.round(x * 100)}%`;

/**
 * @param {{ panel: HTMLElement, watch: (names: string[]) => void, calm: () => boolean }} opts
 */
export function createDuelView({ panel, watch, calm, cheer = null, onCheer = () => {} }) {
  let lastCheer = null;
  let replaying = null;
  let shownKey = '';

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function bars(progress, upTo = Infinity) {
    const box = el('div', 'duel-bars');
    for (const p of progress) {
      const tries = p.tries.filter((x) => x.t <= upTo);
      const best = tries.reduce((m, x) => Math.max(m, x.passed ? 1 : x.share), 0);
      const solved = tries.some((x) => x.passed);
      const row = el('div', `duel-row${solved ? ' solved' : ''}`);
      const bar = el('div', 'duel-bar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', `${p.name}: ${solved ? 'solved' : `${pct(best)} of hidden tests`}`);
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      bar.setAttribute('aria-valuenow', String(Math.round(best * 100)));
      const fill = el('span');
      fill.style.width = pct(best);
      bar.append(fill);
      // A dot for every answer sent: hollow for a miss, filled for the winner.
      const dots = el('span', 'duel-dots', tries.map((x) => (x.passed ? '●' : '○')).join(''));
      row.append(el('b', '', p.name), bar, el('span', 'duel-num', solved ? '✓ solved' : pct(best)), dots);
      box.append(row);
    }
    return box;
  }

  function render(state) {
    const active = (state.duels ?? []).find((d) => d.status === 'active' && d.progress);
    if (replaying) return;
    if (active) {
      // A new cheer from anyone makes hearts rise in the Arena (A10.47).
      if (active.last_cheer && active.last_cheer.at !== lastCheer) {
        if (lastCheer !== null) onCheer(active.last_cheer.for);
        lastCheer = active.last_cheer.at;
      }
      const key = `a|${active.between.join()}|${active.seconds_left}|${JSON.stringify(active.progress.map((p) => p.tries.length + p.best))}|${JSON.stringify(active.cheers ?? {})}|${(active.lines ?? []).join('|')}`;
      if (key === shownKey) return;
      shownKey = key;
      const head = el('div', 'duel-head');
      const left = active.seconds_left ?? 0;
      head.append(el('span', 'duel-tag', 'DUEL'), el('span', '', `${active.between.join(' vs ')} · ${active.quest ?? ''}`), el('span', 'duel-clock', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`));
      const go = el('button', 'duel-watch', 'Watch');
      go.type = 'button';
      go.addEventListener('click', () => watch(active.between));
      head.append(go);
      // Spectators cheer for either side; it changes nothing in the game.
      const crowd = el('div', 'duel-cheers');
      for (const name of active.between) {
        const b = el('button', 'duel-cheer', `📣 Cheer ${name}${active.cheers?.[name] ? ` · ${active.cheers[name]}` : ''}`);
        b.type = 'button';
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await cheer?.(name); } finally { setTimeout(() => { b.disabled = false; }, 600); }
        });
        crowd.append(b);
      }
      // The play-by-play (A10.57): the latest calls, newest last.
      const calls = el('div', 'duel-lines');
      for (const l of active.lines ?? []) calls.append(el('div', '', l));
      panel.replaceChildren(head, bars(active.progress), ...(active.lines?.length ? [calls] : []), ...(cheer ? [crowd] : []));
      panel.hidden = false;
      return;
    }
    const ended = (state.duels_ended ?? [])[0];
    if (ended) {
      const key = `e|${ended.id}`;
      if (key === shownKey) return;
      shownKey = key;
      const head = el('div', 'duel-head');
      head.append(el('span', 'duel-tag', 'DUEL OVER'), el('span', '', ended.winner ? `${ended.winner} won · ${ended.quest ?? ''}` : `A draw · ${ended.quest ?? ''}`));
      const again = el('button', 'duel-watch', 'Replay');
      again.type = 'button';
      again.addEventListener('click', () => replay(ended));
      const close = el('button', 'duel-close', '×');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close');
      close.addEventListener('click', () => { panel.hidden = true; });
      head.append(again, close);
      panel.replaceChildren(head, bars(ended.progress));
      panel.hidden = false;
      return;
    }
    shownKey = '';
    panel.hidden = true;
  }

  /** Plays the duel's answers back on the bars, about ten seconds from start to finish. */
  function replay(d) {
    const times = d.progress.flatMap((p) => p.tries.map((x) => x.t));
    const end = Math.max(1, ...times);
    // Start just before the first answer, so the replay never waits on thinking time.
    const begin = times.length ? Math.min(...times) * 0.9 : 0;
    const caption = el('div', 'duel-caption', 'The duel begins…');
    const head = el('div', 'duel-head');
    head.append(el('span', 'duel-tag', 'REPLAY'), el('span', '', `${d.between.join(' vs ')} · ${d.quest ?? ''}`));
    const barsBox = el('div');
    panel.replaceChildren(head, barsBox, caption);
    const events = d.progress.flatMap((p) => p.tries.map((x, i) => ({ ...x, name: p.name, n: i + 1 }))).sort((a, b) => a.t - b.t);
    const total = calm() ? 0 : 10_000;
    const t0 = performance.now();
    let said = -1;
    replaying = true;
    const step = () => {
      const k = total ? Math.min(1, (performance.now() - t0) / total) : 1;
      const upTo = begin + k * (end - begin);
      barsBox.replaceChildren(bars(d.progress, upTo));
      const last = events.filter((e) => e.t <= upTo).length - 1;
      if (last !== said && last >= 0) {
        said = last;
        const e = events[last];
        caption.textContent = e.passed ? `${e.name}'s ${ordinal(e.n)} answer passes every test!` : `${e.name}'s ${ordinal(e.n)} answer: ${pct(e.share)} of the hidden tests.`;
      }
      if (k < 1) requestAnimationFrame(step);
      else {
        caption.textContent = d.winner ? `${d.winner} wins.` : 'A draw.';
        setTimeout(() => { replaying = null; shownKey = ''; }, 4000);
      }
    };
    step();
  }

  return { render };
}

const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
