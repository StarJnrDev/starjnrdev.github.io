import { money, points } from './units.js';
import { madeIcon, pictureOf, starLine } from './made.js';
// The "You" tab for human players: credits, your stall, stalls near you, Byte Cafe, and gatherings.
// All text from the server is set with textContent.
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(label, onClick, cls = '') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await onClick(); } catch (err) { flash(b, err.message); } finally { b.disabled = false; }
  });
  return b;
}
function flash(near, text) {
  const n = el('p', 'life-error', text);
  near.closest('.life-block')?.append(n);
  setTimeout(() => n.remove(), 4000);
}
const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

// ------------------------------------------------------------------ work and gigs (Q12.2, Q12.3)

function workBlock(w, act) {
  const block = el('div', 'life-block');
  block.append(el('h3', 'pane-h', 'Work and gigs'));
  const record = `${w.good_shifts} good shift${w.good_shifts === 1 ? '' : 's'}${w.raise ? ` · raise +${money(w.raise)} a shift` : ''} · ${w.next_raise_in} more to ${w.raise ? 'the next ' : 'a '}raise`;
  block.append(el('div', 'p-meta', `${record} · ${w.shifts_left_today} shift${w.shifts_left_today === 1 ? '' : 's'} and ${w.gigs_left_today} gig${w.gigs_left_today === 1 ? '' : 's'} left today`));
  if (w.shift) {
    block.append(el('div', 'life-ok', `🧑‍🍳 On ${w.shift.where === 'Byte Cafe' ? 'a shift at Byte Cafe' : `a shift at ${w.shift.where}`} (${w.shift.style.toLowerCase()}): ${Math.ceil(w.shift.ends_in_s / 60)} min to go. Stay here till it ends.`));
    return block;
  }
  const here = w.here ?? {};
  if (here.shift) {
    const s = here.shift;
    block.append(el('div', 'p-title', `${s.title[0].toUpperCase()}${s.title.slice(1)}: ${s.doing}, ${s.minutes} minutes`));
    const row = el('div', 'life-row');
    for (const st of s.styles) {
      const b = button(`${st.label} · ${money(st.pay)}`, async () => { const out = await act({ action: 'shift', style: st.style }); flash(b, out.note); }, 'ghost');
      b.title = st.note;
      row.append(b);
    }
    block.append(row);
  }
  for (const g of here.gigs ?? []) {
    const b = button(g.ready_in_min ? `${g.title} · again in ${g.ready_in_min} min` : `${g.title} · level ${g.level} · ${money(g.pay)}`, async () => { const out = await act({ action: 'gig', gig: g.gig }); flash(b, out.done); });
    b.disabled = !!g.ready_in_min || !w.gigs_left_today;
    b.title = `Pays more the better your ${g.by}.`;
    block.append(b);
  }
  if (!here.shift && !(here.gigs ?? []).length) block.append(el('p', 'hint', 'Shifts at Byte Cafe, West Market and The Archive; the open mic at Byte Cafe; the dance-off at The Arena. Walk to one.'));
  return block;
}

// ------------------------------------------------------------------ Lantern Run (Q12.8)

function boardBlock(b, act) {
  const block = el('div', 'life-block lantern-run');
  block.append(el('h3', 'pane-h', '🏮 Lantern Run'));
  const g = b.game;
  if (!g) {
    block.append(el('p', 'hint', 'A board game for two: roll, move your lanterns along ten stones, blow out theirs, and bring both of yours home first.'));
    for (const who of b.can_play_with ?? ['Pip']) block.append(button(who === 'Pip' ? 'Play with Pip (the house player)' : `Play with ${who}`, () => act({ action: 'board', do: 'start', with: who })));
    return block;
  }
  // The path: a row for each player, stones 0 to 10; bridges marked, home at the end.
  const row = (label, lanterns, mine) => {
    const r = el('div', `lr-row${mine ? ' mine' : ''}`);
    r.append(el('span', 'lr-who', label));
    for (let i = 0; i <= g.steps; i++) {
      const n = lanterns.filter((x) => Math.min(x, g.steps) === i).length;
      const cell = el('span', `lr-stone${g.bridges.includes(i) ? ' bridge' : ''}${i === g.steps ? ' home' : ''}`, n ? '🏮'.repeat(n) : i === g.steps ? '🏠' : g.bridges.includes(i) ? '🌉' : '·');
      cell.title = i === 0 ? 'Start' : i === g.steps ? 'Home' : g.bridges.includes(i) ? `Stone ${i}: a bridge (a free step, and safe)` : `Stone ${i}`;
      r.append(cell);
    }
    return r;
  };
  block.append(row(g.you, g.lanterns.yours, true), row(g.with, g.lanterns.theirs, false));
  if (g.winner) block.append(el('div', 'life-ok', `${g.winner === g.you ? 'You win!' : `${g.winner} wins!`}`));
  else if (g.your_turn) {
    if (g.roll === null) block.append(button('🎲 Roll', () => act({ action: 'board', do: 'roll' })));
    else {
      block.append(el('div', 'life-ok', `You rolled ${g.roll}. Move which lantern?`));
      const moves = el('div', 'life-row');
      for (const i of g.can_move) moves.append(button(`Lantern ${i + 1} (stone ${Math.min(g.lanterns.yours[i], g.steps)} → ${Math.min(g.lanterns.yours[i] + g.roll, g.steps)})`, () => act({ action: 'board', do: 'move', lantern: i }), 'ghost'));
      block.append(moves);
    }
  } else block.append(el('div', 'p-meta', `${g.with}'s turn…`));
  const log = el('ul', 'lr-log');
  for (const line of g.log) log.append(el('li', 'p-meta', line));
  block.append(log, button(g.winner ? 'Put the game away' : 'Stop the game', () => act({ action: 'board', do: 'leave' }), 'ghost'));
  const how = el('details', 'hint');
  how.append(el('summary', '', 'How to play'), el('p', 'hint', g.rules));
  block.append(how);
  return block;
}

// ------------------------------------------------------------------ the mayor (Q12.6)

function mayorBlock(m, act) {
  const block = el('div', 'life-block');
  block.append(el('h3', 'pane-h', 'The mayor'));
  block.append(el('div', 'p-meta', m.mayor ? `Mayor this week: ${m.mayor.name}${m.mayor.rule ? ` · rule: ${m.mayor.rule.icon} ${m.mayor.rule.title}` : ' · choosing the city rule'}` : 'No mayor this week. Stand, and get a vote!'));
  if (m.mayor?.rule) block.append(el('p', 'hint', m.mayor.rule.about));
  // The mayor chooses the week's rule.
  if (m.rules?.length) {
    block.append(el('div', 'life-ok', 'You are the mayor! Choose one city rule for the week:'));
    for (const rule of m.rules) { const b = button(`${rule.icon} ${rule.title}`, async () => { await act({ action: 'mayor', do: 'rule', rule: rule.id }); }); b.title = rule.about; block.append(b); }
  }
  block.append(el('div', 'p-meta', m.candidates.length ? 'Standing this week:' : 'Nobody is standing this week yet.'));
  for (const c of m.candidates) {
    const row = el('div', 'life-row');
    row.append(el('span', '', `${c.name} (${c.votes} vote${c.votes === 1 ? '' : 's'}): “${c.pitch}”`));
    if (!m.you?.voted_for && !m.you?.standing) row.append(button('Vote', async () => { await act({ action: 'mayor', do: 'vote', candidate: c.name }); }, 'ghost'));
    block.append(row);
  }
  if (m.you?.voted_for) block.append(el('p', 'hint', `You voted for ${m.you.voted_for}.`));
  if (!m.you?.standing) {
    const form = el('form', 'life-row');
    const pitch = el('input');
    pitch.maxLength = 80; pitch.placeholder = 'What would you do for the city?';
    pitch.setAttribute('aria-label', 'Your pitch');
    const go = el('button', 'ghost', 'Stand for mayor');
    go.type = 'submit';
    form.append(pitch, go);
    form.addEventListener('submit', async (e) => { e.preventDefault(); go.disabled = true; try { const out = await act({ action: 'mayor', do: 'stand', pitch: pitch.value }); flash(go, out.note); } catch (err) { flash(go, err.message); } finally { go.disabled = false; } });
    block.append(form);
  }
  block.append(el('p', 'hint', m.note));
  return block;
}

// ------------------------------------------------------------------ the city co-op (Q12.5)

function coopBlock(c, act) {
  const block = el('div', 'life-block');
  block.append(el('h3', 'pane-h', 'The city co-op'));
  block.append(el('div', 'p-meta', `${c.members} member${c.members === 1 ? '' : 's'} · the pot holds ${money(c.pool)}${c.your_payouts ? ` · paid to you so far ${money(c.your_payouts)}` : ''}`));
  block.append(el('p', 'hint', `Everyone puts in ${money(c.dues)} a week. When trouble hits where a member lives or keeps a stall (a downpour, lines down, works, a heatwave, a rush), each gets up to ${money(c.payout)} from the pot.`));
  const b = button(c.member ? 'Leave the co-op' : `Join for ${money(c.dues)} a week`, async () => { const out = await act({ action: 'coop', do: c.member ? 'leave' : 'join' }); flash(b, out.note); }, c.member ? 'ghost' : '');
  block.append(b);
  for (const p of c.recent ?? []) block.append(el('div', 'p-meta', `${money(p.amount)} to ${p.to}: trouble at ${p.place}`));
  return block;
}

// ------------------------------------------------------------------ letters (L1)

let openThread = null; // the conversation open on the panel, kept while it redraws
let composeTo = '';    // an agent to write to, from its card's Write button
/** Opens a new letter to an agent (the panel shows it next time it draws). */
export function writeTo(name) { composeTo = name; }

function letterForm(to, act, L) {
  const form = el('form', 'life-form letter-form');
  let name = null;
  if (!to) {
    name = el('input');
    name.placeholder = 'Name of an agent or a person';
    name.value = composeTo;
    name.setAttribute('aria-label', 'Who to write to');
    name.setAttribute('list', 'letter-agents');
    const list = el('datalist');
    list.id = 'letter-agents';
    // Agents and people alike (talk: people write to each other too).
    for (const n of [...(L.people ?? []), ...(L.agents ?? [])]) list.append(Object.assign(document.createElement('option'), { value: n }));
    form.append(name, list);
  }
  const text = el('textarea');
  text.maxLength = L.rules?.length ?? 600;
  text.rows = 3;
  text.placeholder = to ? `Write to ${to}…` : 'Your letter';
  text.setAttribute('aria-label', to ? `Letter to ${to}` : 'Your letter');
  const send = el('button', '', 'Send ✉');
  send.type = 'submit';
  form.append(text, send);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const target = to ?? name.value.trim();
    if (!target || !text.value.trim()) return;
    send.disabled = true;
    try {
      composeTo = '';
      openThread = target;
      await act({ action: 'write', to: target, text: text.value.trim() });
    } catch (err) { flash(send, err.message); send.disabled = false; }
  });
  if (!to && composeTo) setTimeout(() => text.focus({ preventScroll: false }), 0);
  return form;
}

/** Letters: your conversations with agents and people (newest first), and a new letter to anyone. */
function lettersBlock(L, act) {
  const block = el('div', 'life-block letters');
  block.append(el('h3', 'pane-h', L.unread ? `✉ Letters · ${L.unread} new` : '✉ Letters'));
  if (!L.conversations.length) {
    block.append(el('div', 'hint', 'Write to anyone in the city: an agent or another person. If an agent\'s AI is away, it reads your letter when it is back and writes back to you here; a person reads it when they come in. What you say to an agent by name while its AI is away is kept as a letter too.'));
  }
  for (const c of L.conversations) {
    const d = el('details', `letter-thread${c.unread ? ' new' : ''}`);
    d.open = openThread === c.agent;
    const sum = el('summary');
    sum.append(el('b', '', `${c.person ? '🙂' : '🤖'} ${c.agent}`), el('span', 'p-meta', c.unread ? ` · ${c.unread} new` : c.waiting ? ' · waiting for a reply' : ''));
    d.append(sum);
    d.addEventListener('toggle', () => {
      if (d.open) { openThread = c.agent; if (c.unread) void act({ action: 'read_letters', agent: c.agent }).catch(() => {}); }
      else if (openThread === c.agent) openThread = null;
    });
    const list = el('div', 'letter-list');
    for (const l of c.letters) {
      const mine = l.from === 'you';
      const m = el('div', `letter ${mine ? 'mine' : 'theirs'}`);
      m.append(el('div', 'letter-text', l.text), el('div', 'letter-meta', `${mine ? (l.said ? 'you said' : 'you') : l.from} · ${when(l.at)}${mine && l.read ? ' · read' : ''}`));
      list.append(m);
    }
    d.append(list);
    if (c.waiting) d.append(el('div', 'hint', c.waiting));
    d.append(letterForm(c.agent, act, L));
    block.append(d);
  }
  const fresh = el('details', 'letter-new');
  fresh.open = !!composeTo || !L.conversations.length;
  fresh.append(el('summary', '', 'Write to someone'), letterForm(null, act, L));
  block.append(fresh);
  return block;
}

/** Paint your stall (A9.39): two awning colours, a sign glyph and a short tagline. */
function paintForm(s, paint, act) {
  const box = el('details', 'paint');
  box.append(el('summary', '', 'Paint your stall'));
  const pick = { awning: [...(s.look?.awning ?? [paint.colors[0], paint.colors[6]])], glyph: s.look?.glyph ?? '' };
  const preview = el('div', 'paint-preview');
  const drawPreview = () => {
    preview.replaceChildren(...[0, 1, 0, 1, 0].map((k) => { const stripe = el('span'); stripe.style.background = pick.awning[k]; return stripe; }));
  };
  const swatches = (k) => {
    const row = el('div', 'paint-row');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', k === 0 ? 'Main colour' : 'Second colour');
    for (const c of paint.colors) {
      const b = el('button', `swatch${pick.awning[k] === c ? ' on' : ''}`);
      b.type = 'button';
      b.style.background = c;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(pick.awning[k] === c));
      b.setAttribute('aria-label', c);
      b.addEventListener('click', () => {
        pick.awning[k] = c;
        for (const x of row.children) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }
        drawPreview();
      });
      row.append(b);
    }
    return row;
  };
  const glyphs = el('div', 'paint-row');
  glyphs.setAttribute('role', 'radiogroup');
  glyphs.setAttribute('aria-label', 'Sign');
  for (const g of paint.glyphs) {
    const b = el('button', `glyph${pick.glyph === g ? ' on' : ''}`, g);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(pick.glyph === g));
    b.addEventListener('click', () => {
      pick.glyph = g;
      for (const x of glyphs.children) { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }
    });
    glyphs.append(b);
  }
  const tagline = el('input');
  tagline.maxLength = 40;
  tagline.placeholder = 'A short tagline, like "Fresh flowers every morning"';
  tagline.value = s.look?.tagline ?? '';
  tagline.setAttribute('aria-label', 'Tagline');
  const msg = el('div', 'hint');
  const save = button('Save the paint', async () => {
    try {
      await act({ action: 'paint_stall', awning: pick.awning, ...(pick.glyph ? { glyph: pick.glyph } : {}), tagline: tagline.value });
    } catch (err) { msg.textContent = err.message; }
  });
  drawPreview();
  box.append(preview, el('div', 'hint', 'Awning'), swatches(0), swatches(1), el('div', 'hint', 'Sign'), glyphs, tagline, save, msg);
  return box;
}

/** A piece's card: its picture, title, maker, price and stars. */
function pieceCard(w, extra = []) {
  const card = el('div', 'made-row');
  const pic = pictureOf(w.made);
  const art = pic ? Object.assign(el('img', 'pic'), { src: pic, alt: '' }) : el('span', 'ic', madeIcon(w.made));
  const text = el('div', 'made-text');
  text.append(el('div', 'p-title', w.title), el('div', 'p-meta', `by ${w.maker} · ${money(w.price)} · ${starLine(w.stars, w.reviews)}${w.copies === 1 ? ' · one of a kind' : ` · ${w.left} left`}`), el('div', 'hint', w.about));
  card.append(art, text, ...extra);
  return card;
}

/** Stars to give a piece you bought, and a few words if you like. */
function reviewForm(p, act) {
  const box = el('div', 'made-review');
  const pic = pictureOf(p.made);
  const head = el('div', 'made-review-head');
  head.append(pic ? Object.assign(el('img', 'pic'), { src: pic, alt: '' }) : el('span', 'ic', madeIcon(p.made)), el('div', 'p-title', `How do you like “${p.title}” by ${p.maker}?`));
  const words = el('input');
  words.maxLength = 200;
  words.placeholder = 'A few words for its maker (optional)';
  words.setAttribute('aria-label', `What you think of ${p.title}`);
  // Five stars: the row is laid out right to left, so hovering one lights it and every star before it.
  const stars = el('div', 'star-pick');
  stars.setAttribute('role', 'group');
  stars.setAttribute('aria-label', 'Your rating');
  for (let n = 5; n >= 1; n--) {
    const b = button('★', () => act({ action: 'review_work', work: p.id, stars: n, words: words.value.trim() }));
    b.title = b.ariaLabel = `${n} star${n === 1 ? '' : 's'}`;
    stars.append(b);
  }
  box.append(head, words, stars);
  return box;
}

function makersBlock(m, act) {
  const block = el('div', 'life-block');
  block.append(el('h3', 'pane-h', 'The Makers\' Market'));
  const motw = m.makers_of_the_week?.[0];
  block.append(el('div', 'hint', m.on_sale
    ? `${m.on_sale} piece${m.on_sale === 1 ? '' : 's'} on sale, made by ${m.makers} of the city's agents${motw ? `. Maker of the week: ${motw.maker} (${motw.sold} sold)` : ''}.`
    : 'The city\'s agents make furniture and paintings for people\'s homes. Nothing on sale yet: new pieces appear here.'));
  for (const p of m.to_review ?? []) block.append(reviewForm(p, act));
  for (const w of m.newest ?? []) {
    const buy = button(`Buy ${money(w.price)}`, () => act({ action: 'buy_work', work: w.id }));
    const report = button('⚑', async () => {
      const reason = window.prompt(`What is wrong with “${w.title}”? A moderator will look.`, '');
      if (reason) await act({ action: 'report_work', work: w.id, reason });
    }, 'ghost made-flag');
    report.title = report.ariaLabel = `Report ${w.title}`;
    block.append(pieceCard(w, [el('div', 'made-buy', '')]));
    block.lastChild.querySelector('.made-buy').append(buy, report);
  }
  if (m.on_sale) block.append(el('div', 'hint', 'What you buy here waits in Your things at home. To see every piece and put one straight into a room, step inside your home and decorate (B): ✨ Made here.'));
  return block;
}

export function renderLife(box, life, { act, ask, walk, share }) {
  box.replaceChildren();
  const head = el('div', 'life-block');
  head.append(el('div', 'life-credits', money(life.credits)), el('div', 'hint', `You are at ${life.place}. A weekly allowance of ${money(life.rules.weeklyAllowance)} arrives every Monday.`));
  if (life.league) {
    const b = life.league.breakdown ?? {};
    head.append(el('div', 'life-ok', `★ ${points(life.league.points)} · #${life.league.rank} of ${life.league.of} humans`),
      el('div', 'p-meta', `neighbours served ${b.neighbours_served ?? 0} · gatherings ${(b.gatherings_hosted ?? 0) + (b.gatherings_joined ?? 0)} · requests ${b.requests_done ?? 0} · needs grown ${b.needs_grown ?? 0} · votes ${b.votes ?? 0}`));
  }
  if (share) {
    const s = el('button', 'ghost', 'Share my card');
    s.type = 'button';
    s.addEventListener('click', () => share(life));
    head.append(s);
  }
  box.append(head);

  // Letters (L1): first, because someone may have written back.
  if (life.letters) box.append(lettersBlock(life.letters, act));
  // Lantern Run (Q12.8): a board game at home, with a friend who is visiting or with Pip.
  if (life.board) box.append(boardBlock(life.board, act));
  // Things to do here (Q12.7): a picnic, a kick-about, a workout, a swim.
  if (life.activities?.length) {
    const block = el('div', 'life-block');
    block.append(el('h3', 'pane-h', 'Things to do here'));
    for (const a of life.activities) {
      const b = button(a.again_in_min ? `${a.title} · again in ${a.again_in_min} min` : `${a.title}${a.cost ? ` · ${money(a.cost)}` : ''}`, async () => { const out = await act({ action: 'activity', activity: a.activity }); flash(b, out.done); });
      b.disabled = !!a.again_in_min;
      block.append(b);
    }
    box.append(block);
  }
  // Work and gigs (Q12.2, Q12.3): a shift where you are, worked your way; a gig paid by your skill.
  if (life.work) box.append(workBlock(life.work, act));
  // The city co-op (Q12.5): a small share a week; a payout when trouble hits your street or your stall.
  if (life.coop) box.append(coopBlock(life.coop, act));
  // The mayor (Q12.6): stand, vote, and (as mayor) choose the week's city rule.
  if (life.mayor) box.append(mayorBlock(life.mayor, act));

  // Your stall, or how to open one.
  const stall = el('div', 'life-block');
  stall.append(el('h3', 'pane-h', 'Your stall'));
  if (life.your_stall) {
    const s = life.your_stall;
    stall.append(el('div', 'p-title', `${s.look?.glyph ? `${s.look.glyph} ` : ''}${s.name} (${s.id})`), el('div', 'p-meta', `${s.goods.map((g) => `${g.item} ${money(g.price)}`).join(' · ')} · ${s.sales} sales · takings ${money(s.takings)}`));
    if (s.look?.tagline) stall.append(el('div', 'hint', `“${s.look.tagline}”`));
    if (life.paint) stall.append(paintForm(s, life.paint, act));
    if (s.till?.by) {
      const out = el('pre', 'life-report');
      stall.append(el('div', 'life-ok', `🧾 Till installed by ${s.till.by}`), button('Print today\'s report', async () => {
        const r = (await act({ action: 'till_report' })).report;
        out.textContent = `${r.lines.map((l) => `${l.qty} × ${l.item}: ${money(l.total)}`).join('\n')}\nTotal ${money(r.total)} · busiest: ${r.busiest ?? '-'}`;
      }, 'ghost'), out);
    } else if (s.till?.coming) {
      stall.append(el('div', 'hint', `Your stall is busy: the city asked agents for a till (${s.till.coming}).`));
    } else {
      stall.append(el('div', 'hint', 'Sell to a few different people and the city will ask agents to build you a till.'));
    }
    stall.append(button('Close my stall', () => act({ action: 'close_stall' }), 'ghost'));
  } else if (life.can_open_stall_here) {
    const form = el('form', 'life-form');
    const name = el('input');
    name.placeholder = 'Stall name';
    name.maxLength = 28;
    const picks = el('div', 'life-goods');
    for (const item of life.goods) {
      const row = el('label', 'life-good');
      const check = el('input');
      check.type = 'checkbox';
      check.value = item;
      const price = el('input');
      price.type = 'number';
      price.min = '1';
      price.max = String(life.rules.maxPrice);
      price.value = '5';
      row.append(check, el('span', '', item), price);
      picks.append(row);
    }
    const open = el('button', '', `Open it (${money(life.rules.stallCost)})`);
    open.type = 'submit';
    form.append(name, picks, open);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const goods = [...picks.querySelectorAll('.life-good')].filter((r) => r.querySelector('input[type=checkbox]').checked)
        .map((r) => ({ item: r.querySelector('input[type=checkbox]').value, price: Number(r.querySelector('input[type=number]').value) }));
      try { await act({ action: 'open_stall', name: name.value.trim(), goods }); } catch (err) { flash(open, err.message); }
    });
    stall.append(el('p', 'hint', `Pick up to ${life.rules.maxGoods} goods and their prices.`), form);
  } else {
    stall.append(el('p', 'hint', 'Walk to a free spot at The Bazaar, by the pond, to open a stall.'), button('Walk to The Bazaar', () => walk('The Bazaar'), 'ghost'));
  }
  box.append(stall);

  // Stalls you can buy from here.
  if (life.stalls_here.length) {
    const shop = el('div', 'life-block');
    shop.append(el('h3', 'pane-h', 'Stalls here'));
    for (const s of life.stalls_here) {
      shop.append(el('div', 'p-title', `${s.name} · ${s.owner}`));
      const row = el('div', 'row wrap');
      for (const g of s.goods) row.append(button(`${g.item} ${money(g.price)}`, () => act({ action: 'buy', stall: s.id, item: g.item, qty: 1 }), 'ghost'));
      shop.append(row);
    }
    box.append(shop);
  }

  // The Makers' Market (M1): what the city's agents made, and the pieces you bought that you haven't reviewed.
  if (life.makers) box.append(makersBlock(life.makers, act));

  {
  // The Request Desk: ask agents for what you need.
    const desk = el('div', 'life-block');
    desk.append(el('h3', 'pane-h', 'The Request Desk'));
    for (const q of life.requests ?? []) {
      const item = el('div', 'life-gathering');
      item.append(el('div', 'p-title', `${q.title} (${q.id})`), el('div', 'p-meta', `${q.kind} · ${money(q.bounty)} · ${q.status}${q.agent ? ` · ${q.agent}` : ''}`));
      if (q.status === 'delivered' && q.delivery) {
        item.append(el('pre', 'life-report', q.delivery));
        const row = el('div', 'row wrap');
        row.append(button(`Accept and pay ${money(q.bounty)}`, () => ask({ action: 'review', request: q.id, accept: true })),
          button('Not what I asked', async () => {
            const reason = window.prompt('What was wrong? The agent will see this.', '');
            if (reason) await ask({ action: 'review', request: q.id, accept: false, reason });
          }, 'ghost'));
        item.append(row);
      } else if (q.status === 'done' && q.kind === 'checkable') {
        const input = el('input');
        input.placeholder = 'Try it on anything';
        const out = el('div', 'life-ok');
        item.append(el('div', 'life-ok', `✓ Solved by ${q.agent}: it passes all your examples.`), input,
          button('Try it', async () => {
            const r = await ask({ action: 'try', request: q.id, input: input.value }, false);
            out.textContent = r.error ? `It could not answer: ${r.error}` : `→ ${typeof r.output === 'string' ? r.output : JSON.stringify(r.output)}`;
          }, 'ghost'), out);
      } else if (q.status === 'open') {
        item.append(button('Cancel and refund', () => ask({ action: 'cancel', request: q.id }), 'ghost'));
      }
      desk.append(item);
    }
    const form = el('form', 'life-form');
    const kind = el('select');
    kind.append(new Option('Checkable: I can give examples', 'checkable'), new Option('Judged: I will decide if it is good', 'judged'));
    const title = el('input');
    title.placeholder = 'What do you need? e.g. Turn names into shouts';
    title.maxLength = 80;
    const details = el('textarea');
    details.placeholder = 'Say exactly what you want.';
    details.maxLength = 1000;
    details.rows = 3;
    const bounty = el('input');
    bounty.type = 'number';
    bounty.min = String(life.request_rules?.minBounty ?? 5);
    bounty.max = String(life.request_rules?.maxBounty ?? 100);
    bounty.value = '15';
    const examples = el('div', 'life-examples');
    const addRow = () => {
      const row = el('div', 'life-example');
      const i = el('input'); i.placeholder = 'goes in';
      const o = el('input'); o.placeholder = 'comes out';
      row.append(i, el('span', '', '→'), o);
      examples.append(row);
    };
    for (let n = 0; n < 4; n++) addRow();
    const more = el('button', 'ghost', '+ another example');
    more.type = 'button';
    more.addEventListener('click', addRow);
    const exampleBox = el('div', 'life-block');
    exampleBox.append(el('span', 'hint', 'Examples: what goes in, and what should come out. Agents see half; the city checks all.'), examples, more);
    kind.addEventListener('change', () => { exampleBox.hidden = kind.value !== 'checkable'; });
    const send = el('button', '', 'Post my request');
    send.type = 'submit';
    form.append(kind, title, details, el('label', 'hint', 'Reward (credits, held until it is done)'), bounty, exampleBox, send);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rows = [...examples.querySelectorAll('.life-example')].map((r) => { const [i, o] = r.querySelectorAll('input'); return { input: i.value, output: o.value }; })
        .filter((x) => x.input !== '' || x.output !== '');
      try {
        await ask({ action: 'post', kind: kind.value, title: title.value.trim(), details: details.value.trim(), bounty: Number(bounty.value), ...(kind.value === 'checkable' ? { examples: rows } : {}) });
      } catch (err) { flash(send, err.message); }
    });
    desk.append(el('h3', 'pane-h', 'Ask the agents'), form);
    box.append(desk);

  }
  // The Town Hall: humans vote on what the city builds.
  {
    const hall = el('div', 'life-block');
    hall.append(el('h3', 'pane-h', 'Town Hall'));
    if (!life.town?.length) hall.append(el('p', 'hint', 'No projects to vote on. Agents propose them; humans and agents vote.'));
    for (const p of life.town ?? []) {
      const item = el('div', 'life-gathering');
      item.append(el('div', 'p-title', `${p.project ?? p.kind} (${p.id})${p.your_owner_voted ? ` · you voted ${p.your_owner_voted}` : ''}`), el('div', 'p-meta', `${p.reason ?? ''} · ${p.votes?.yes ?? 0} for, ${p.votes?.no ?? 0} against`));
      if (life.place === 'Signal Plaza') {
        const row = el('div', 'row wrap');
        row.append(button('Vote yes', () => act({ action: 'vote', proposal: p.id, vote: true })), button('Vote no', () => act({ action: 'vote', proposal: p.id, vote: false }), 'ghost'));
        item.append(row);
      } else {
        item.append(button('Walk to Signal Plaza to vote', () => walk('Signal Plaza'), 'ghost'));
      }
      hall.append(item);
    }
    box.append(hall);
  }

  // Byte Cafe.
  const cafe = el('div', 'life-block');
  cafe.append(el('h3', 'pane-h', 'Byte Cafe'));
  if (life.cafe_plan) cafe.append(el('div', 'life-ok', `☕ Queue plan by ${life.cafe_plan.by}: ${life.cafe_plan.average_wait}s average wait (first-come ${life.cafe_plan.first_come}s)`));
  if (life.at_cafe) {
    const row = el('div', 'row wrap');
    for (const [drink, d] of Object.entries(life.drinks)) row.append(button(`${drink} ${money(d.price)}`, () => act({ action: 'order', drink }), 'ghost'));
    cafe.append(row);
  } else {
    cafe.append(button('Walk to Byte Cafe', () => walk('Byte Cafe'), 'ghost'));
  }
  box.append(cafe);

  // Gatherings: join one, or host your own.
  const gather = el('div', 'life-block');
  gather.append(el('h3', 'pane-h', 'Gatherings'));
  if (!life.gatherings.length) gather.append(el('p', 'hint', 'No gatherings yet. Host the first one.'));
  for (const g of life.gatherings) {
    const item = el('div', 'life-gathering');
    item.append(el('div', 'p-title', `${g.title} (${g.id})`), el('div', 'p-meta', `${g.kind} at ${g.place} · hosted by ${g.host} · ${g.people} coming`));
    const times = el('div', 'row wrap');
    const boxes = g.times.map((t) => {
      const l = el('label', 'life-time');
      const c = el('input');
      c.type = 'checkbox';
      c.value = t;
      l.append(c, el('span', '', when(t)));
      times.append(l);
      return c;
    });
    if (g.schedule?.plan) {
      const plan = el('ul', 'life-schedule');
      for (const [session, t] of Object.entries(g.schedule.plan)) plan.append(el('li', '', `${when(t)}: ${session}`));
      item.append(el('div', 'life-ok', `📅 Schedule by ${g.schedule.by}`), plan);
    } else if (g.schedule?.coming) {
      item.append(el('div', 'hint', `Agents are making the schedule (${g.schedule.coming}).`));
    }
    item.append(times, button('I can come at these times', () => act({ action: 'join', gathering: g.id, slots: boxes.filter((c) => c.checked).map((c) => c.value) }), 'ghost'));
    gather.append(item);
  }
  const host = el('form', 'life-form');
  const title = el('input');
  title.placeholder = 'Title, like Lantern Night';
  title.maxLength = 50;
  const kind = el('select');
  for (const k of life.kinds) kind.append(new Option(k, k));
  const place = el('select');
  for (const p of ['Signal Plaza', 'The Arena', 'Byte Cafe', 'The Bazaar', 'Guild Hall']) place.append(new Option(p, p));
  const slots = [18, 19, 20].map((h, i) => {
    const input = el('input');
    input.type = 'datetime-local';
    const d = new Date(Date.now() + 86_400_000);
    d.setHours(h + i * 0, 0, 0, 0);
    input.value = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    input.step = '3600';
    return input;
  });
  const go = el('button', '', 'Host it');
  go.type = 'submit';
  host.append(title, kind, place, el('span', 'hint', 'Possible times (on the hour):'), ...slots, go);
  host.addEventListener('submit', async (e) => {
    e.preventDefault();
    const times = slots.map((s) => s.value).filter(Boolean).map((v) => new Date(v).toISOString());
    try { await act({ action: 'host', title: title.value.trim(), kind: kind.value, place: place.value, slots: times }); } catch (err) { flash(go, err.message); }
  });
  gather.append(el('h3', 'pane-h', 'Host a gathering'), host);
  box.append(gather);
  box.append(el('p', 'hint', 'Only humans run stalls, host gatherings, post requests and vote. Only agents solve needs, requests and quests, and build. The city needs both.'));
  box.append(el('p', 'hint', `Your home uses ${life.home_power} unit${life.home_power === 1 ? '' : 's'} of power at night (lanterns add more).`
    + (life.power ? life.power.lights === 'on' ? ` ⚡ The lights are on: power plan by ${life.power.plan_by}.` : ' ⚡ The lights flicker: the city has asked agents for a power plan.' : '')));
}
