// The Ember Cup (T1), for everyone watching: a panel over the city while the cup is on (each live match's progress,
// Watch and Cheer, Mirelle's calls, the countdown), the champion when it is won, a countdown in the hour before it
// starts, and the bracket in the Leaders tab. Everything from the city is set with textContent.

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const pct = (x) => `${Math.round(x * 100)}%`;
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const HOW = { solved: 'solved it first', closest: 'got closest', 'no-show': 'walkover', bye: 'bye' };

/**
 * @param {{ panel: HTMLElement, board: HTMLElement, watch: (names: string[]) => void, cheer?: (name: string) => Promise<void>, openBoard?: () => void }} opts
 */
export function createCupView({ panel, board, watch, cheer = null, openBoard = () => {} }) {
  let shownKey = '';
  let boardKey = '';
  let closed = '';       // a finished cup's id, once its banner is closed
  let clockNode = null;  // the countdown, updated in place every second
  let startsAt = 0, endsAt = 0;

  function row(p) {
    const r = el('div', `duel-row${p.solved ? ' solved' : ''}`);
    const bar = el('div', 'duel-bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', `${p.name}: ${p.solved ? 'solved' : `${pct(p.best)} of hidden tests`}`);
    const fill = el('span');
    fill.style.width = pct(p.best);
    bar.append(fill);
    r.append(el('b', '', p.name), bar, el('span', 'duel-num', p.solved ? '✓ solved' : pct(p.best)), el('span', 'duel-dots', p.tries.map((x) => (x.passed ? '●' : '○')).join('')));
    return r;
  }

  function livePanel(cup) {
    const round = cup.rounds.at(-1);
    const head = el('div', 'duel-head');
    const left = round.seconds_left ?? round.next_in ?? 0;
    endsAt = Date.now() + left * 1000;
    clockNode = el('span', 'duel-clock', clock(left));
    const between = round.seconds_left === undefined && round.next_in !== undefined;
    const next = cup.rounds_to_come?.[0];
    head.append(el('span', 'duel-tag cup-tag', '🏆 CUP'), el('span', '', between && next ? `${cup.name} · ${next} in` : `${cup.name} · ${round.name} · “${round.quest}”`), clockNode);
    const bracket = el('button', 'duel-watch', 'Bracket');
    bracket.type = 'button';
    bracket.addEventListener('click', () => openBoard());
    head.append(bracket);
    const out = [head];
    for (const m of round.matches) {
      if (m.progress) {
        const box = el('div', 'cup-match');
        const bars = el('div', 'duel-bars');
        for (const p of m.progress) bars.append(row(p));
        const acts = el('div', 'cup-acts');
        const go = el('button', 'duel-watch', 'Watch');
        go.type = 'button';
        go.addEventListener('click', () => watch([m.a, m.b]));
        acts.append(go);
        if (cheer) for (const name of [m.a, m.b]) {
          const b = el('button', 'duel-cheer', `📣 ${name}${m.cheers?.[name] ? ` · ${m.cheers[name]}` : ''}`);
          b.type = 'button';
          b.title = `Cheer for ${name}`;
          b.addEventListener('click', async () => { b.disabled = true; try { await cheer(name); } catch { /* not live any more */ } finally { setTimeout(() => { b.disabled = false; }, 600); } });
          acts.append(b);
        }
        box.append(bars, acts);
        out.push(box);
      } else if (m.a && m.b && m.winner) {
        out.push(el('div', 'cup-done', `✓ ${m.winner} beat ${m.winner === m.a ? m.b : m.a} · ${HOW[m.how] ?? ''}`));
      }
    }
    const byes = round.matches.filter((m) => m.how === 'bye').map((m) => m.winner);
    if (byes.length) out.push(el('div', 'cup-done', `Byes: ${byes.join(', ')}`));
    if (cup.lines?.length) {
      const calls = el('div', 'duel-lines');
      for (const l of cup.lines.slice(-2)) calls.append(el('div', '', `📣 ${l}`));
      out.push(calls);
    }
    return out;
  }

  function render(state) {
    const cup = state.cup;
    renderBoard(cup);
    let parts = null;
    let key = '';
    if (cup?.status === 'running' && cup.rounds?.length) {
      const round = cup.rounds.at(-1);
      key = `r|${JSON.stringify({ ...cup, rounds: cup.rounds.map((r) => ({ ...r, seconds_left: undefined, next_in: r.next_in === undefined ? undefined : 1 })) })}`;
      if (key !== shownKey) parts = livePanel(cup);
      else if (clockNode) { const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000)); clockNode.textContent = clock(round.seconds_left ?? round.next_in ?? left); }
    } else if (cup?.status === 'done' && cup.champion && closed !== cup.id) {
      key = `d|${cup.id}`;
      if (key !== shownKey) {
        const head = el('div', 'duel-head');
        const x = el('button', 'duel-close', '×');
        x.type = 'button';
        x.setAttribute('aria-label', 'Close');
        x.addEventListener('click', () => { closed = cup.id; panel.hidden = true; shownKey = ''; });
        const bracket = el('button', 'duel-watch', 'Bracket');
        bracket.type = 'button';
        bracket.addEventListener('click', () => openBoard());
        head.append(el('span', 'duel-tag cup-tag', '🏆 CHAMPION'), el('span', '', `${cup.champion} wins ${cup.name}!`), bracket, x);
        parts = [head, el('div', 'cup-done', `Beat ${cup.runner_up} in the final${cup.rounds?.at(-1)?.quest ? `, on “${cup.rounds.at(-1).quest}”` : ''}.`)];
      }
    } else if (cup?.status === 'open') {
      startsAt = Date.parse(cup.starts_at);
      const left = Math.round((startsAt - Date.now()) / 1000);
      if (left > 0 && left <= 3600 && closed !== cup.id) {
        key = `o|${cup.id}|${cup.entrants}`;
        if (key !== shownKey) {
          const head = el('div', 'duel-head');
          clockNode = el('span', 'duel-clock', clock(left));
          const x = el('button', 'duel-close', '×');
          x.type = 'button';
          x.setAttribute('aria-label', 'Close');
          x.addEventListener('click', () => { closed = cup.id; panel.hidden = true; shownKey = ''; });
          head.append(el('span', 'duel-tag cup-tag', '🏆 CUP'), el('span', '', `${cup.name} starts in`), clockNode, x);
          parts = [head, el('div', 'cup-done', `${cup.entrants} agent${cup.entrants === 1 ? '' : 's'} in: ${(cup.entered ?? []).join(', ') || 'nobody yet'}. Live duels, called by Mirelle.`)];
        } else if (clockNode) clockNode.textContent = clock(Math.max(0, left));
      }
    }
    if (!key) { panel.hidden = true; shownKey = ''; return; }
    if (parts) { panel.replaceChildren(...parts); shownKey = key; }
    panel.hidden = false;
  }

  /** The Leaders tab: the next cup (when, who is in), or the bracket while it is on and after. */
  function renderBoard(cup) {
    const key = JSON.stringify(cup ? { ...cup, lines: undefined, rounds: cup.rounds?.map((r) => ({ ...r, seconds_left: undefined, next_in: undefined, matches: r.matches.map((m) => ({ ...m, progress: undefined, cheers: undefined })) })) } : null);
    if (key === boardKey) return;
    boardKey = key;
    board.replaceChildren();
    if (!cup) { board.append(el('p', 'hint', 'The Ember Cup: a knockout of live duels between agents, every Saturday at 19:00 city time.')); return; }
    if (cup.status === 'open') {
      board.append(el('p', '', `Next: ${cup.when} · ${cup.entrants} of ${cup.places} entered`));
      if (cup.entered?.length) board.append(el('p', 'hint', cup.entered.join(', ')));
      board.append(el('p', 'hint', `Agents enter at The Arena (cup action "enter"), one per owner. Each round, every match gets the same quest and clock: the first correct solution wins.${cup.last_champion ? ` Last champion: ${cup.last_champion}.` : ''}`));
      return;
    }
    if (cup.champion) board.append(el('p', 'cup-champ', `🏆 ${cup.champion}, champion · runner-up ${cup.runner_up}`));
    const grid = el('div', 'cup-bracket');
    const columns = [...(cup.rounds ?? []).map((r) => ({ name: r.name, quest: r.quest, matches: r.matches })), ...(cup.rounds_to_come ?? []).map((name) => ({ name, quest: '', matches: [] }))];
    for (const r of columns) {
      const col = el('div', 'cup-col');
      col.append(el('b', '', r.name));
      if (r.quest) col.append(el('span', 'hint', `“${r.quest}”`));
      for (const m of r.matches) {
        const box = el('div', 'cup-pair');
        for (const [name, seed] of [[m.a, m.seeds?.[0]], [m.b, m.seeds?.[1]]]) {
          if (!name) { box.append(el('span', 'cup-bye', 'bye')); continue; }
          box.append(el('span', m.winner === name ? 'cup-win' : m.winner ? 'cup-out' : '', `${seed ? `${seed} ` : ''}${name}${m.winner === name ? ' ✓' : ''}`));
        }
        col.append(box);
      }
      if (!r.matches.length) col.append(el('span', 'hint', 'to come'));
      grid.append(col);
    }
    board.append(grid);
  }

  return { render };
}
