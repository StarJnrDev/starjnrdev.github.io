// Decorating your home (A15 step 2): the panel and the pointer. The walls come down and the camera looks down on
// the whole house. Click (or tap) a piece to choose it, drag it to move it, R to turn it, Delete to store it.
// The shop sells more (for City Credits), the paint tab colours each room's walls and lays its floor, and
// stored pieces wait in Your things. The city checks and keeps every change; home.js says what fits where.
// "Made here" (M1) is the Makers' Market: furniture and paintings the city's agents designed, bought from their
// makers and put straight into a room (paintings hang on a wall).
import { madeIcon, pictureOf, starLine } from './made.js';
import { thingPicture } from './things.js';

const ICONS = [
  [/Sofa|Ottoman/, '🛋️'], [/bed/i, '🛏️'], [/television/, '📺'], [/radio/, '📻'], [/speaker/, '🔊'], [/Fridge/, '🧊'], [/Coffee(Machine)?$|CoffeeMachine/, '☕'],
  [/Microwave/, '📦'], [/toaster/, '🍞'], [/Blender/, '🥤'], [/washer|dryer/i, '🧺'], [/trashcan/, '🗑️'], [/computer|laptop/i, '💻'],
  [/lamp/i, '💡'], [/plant|Plant/, '🪴'], [/rug/, '🟫'], [/books/, '📚'], [/bear/, '🧸'], [/pillow/, '🟦'], [/coatRack/, '🧥'],
  [/bookcaseClosedDoors/, '🚪'], [/bookcase/, '📚'], [/desk/, '🗄️'], [/stool|chair|Chair|bench/i, '🪑'], [/table|Table/, '🍽️'], [/kitchen/, '🗄️'], [/cabinet/i, '🗄️'],
];
const iconFor = (m) => ICONS.find(([re]) => re.test(m))?.[1] ?? '📦';
// The things of daily life (O1) have shops of their own: appliances, tech, wellbeing, hobbies and power.
const SHOPS = ['Made here', 'Appliances', 'Tech', 'Wellbeing', 'Hobbies', 'Power', 'Living', 'Dining', 'Kitchen', 'Bedroom', 'Study', 'Lights', 'Decor'];
const SORTS = [['new', 'New'], ['best', 'Best rated'], ['popular', 'Popular'], ['price', 'Cheapest']];
const FLOOR_NAMES = { oak: 'Oak', walnut: 'Walnut', tiles: 'Tiles', aqua: 'Blue tiles', slate: 'Slate', carpet: 'Carpet', marble: 'Marble' };
const FLOOR_SWATCH = { oak: '#b98a5a', walnut: '#6b4a32', tiles: '#e7e2da', aqua: '#a9c3c8', slate: '#4a5054', carpet: '#b3a896', marble: '#ece9e4' };
const STEP = 0.05; // metres: pieces snap to a 5 cm grid
const STYLE_ABOUT = {
  cottage: 'A cottage: weatherboard walls, a steep roof, shutters, window boxes and a little porch.',
  bungalow: 'A bungalow: a low hipped roof and a veranda the width of the house.',
  modern: 'A modern house: a flat roof, big windows, timber cladding and a canopy over the door.',
  townhouse: 'A townhouse: brick, its gable to the street, a bay window and stone sills.',
  villa: 'A villa: arched windows, wide eaves and a portico on two columns.',
};

/**
 * @param {{ home: any, host: HTMLElement, surface: HTMLElement, camera: any, api: (body: object) => Promise<{ home: any, credits: number }>,
 *   money: (n: number) => string, sound: any, onClose: () => void, onChange?: () => void, roomOf: () => string, person: () => any }} opts
 */
export function createDecorator({ home, host, surface, camera, api, money, sound, onClose, onChange, roomOf, person }) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  let open = false;
  let tab = 'shop';
  let shop = 'Made here';
  let market = null;       // the Makers' Market, as last loaded
  let marketSort = 'new';
  let room = 'living room';
  let credits = 0;
  let selected = null;     // an item id
  let drag = null;         // { id, offX, offZ, x, z, r, ok, moved }
  let buying = null;       // { m } or { id } (a stored piece going back out)
  let busy = false;
  let lastHomes = null, lastLikes = null; // the city's homes board, kept while the panel changes

  // ------------------------------------------------------------------ the panel

  const panel = el('div', 'decor');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Decorate your home');
  panel.hidden = true;
  const head = el('div', 'decor-head');
  const title = el('b', '', 'Your home');
  const wallet = el('span', 'decor-credits');
  const turnL = el('button', 'decor-icon', '⟲'); turnL.type = 'button'; turnL.title = 'Turn the view (Q)'; turnL.setAttribute('aria-label', 'Turn the view left');
  const turnR = el('button', 'decor-icon', '⟳'); turnR.type = 'button'; turnR.title = 'Turn the view (E)'; turnR.setAttribute('aria-label', 'Turn the view right');
  const floorBtn = el('button', 'decor-floor', 'Upstairs'); floorBtn.type = 'button'; floorBtn.hidden = true;
  floorBtn.addEventListener('click', () => { home.setEditLevel(home.editLevel ? 0 : 1); select(null); stopBuying(); render(); });
  const done = el('button', 'decor-done', 'Done'); done.type = 'button';
  head.append(title, wallet, floorBtn, turnL, turnR, done);
  const tabs = el('div', 'decor-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabBtn = {};
  for (const [k, label] of [['shop', 'Shop'], ['build', 'Build'], ['paint', 'Paint'], ['stored', 'Things'], ['guests', 'Visitors']]) {
    const b = el('button', '', label);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => { tab = k; render(); });
    tabBtn[k] = b;
    tabs.append(b);
  }
  const body = el('div', 'decor-body');
  const status = el('div', 'decor-status');
  status.setAttribute('aria-live', 'polite');
  const help = el('div', 'decor-help', 'Click a piece to choose it · drag to move · R turn · Delete store · Q E turn the view · wheel to zoom');
  panel.append(head, tabs, body, status, help);
  // The chosen piece's own buttons.
  const bar = el('div', 'decor-bar');
  bar.hidden = true;
  host.append(panel, bar);

  done.addEventListener('click', () => close());
  turnL.addEventListener('click', () => home.turnView(-1));
  turnR.addEventListener('click', () => home.turnView(1));

  function say(text, bad = false) {
    status.textContent = text;
    status.classList.toggle('bad', bad);
  }

  function render() {
    const view = home.view;
    if (!view) return;
    wallet.textContent = money(credits);
    for (const [k, b] of Object.entries(tabBtn)) b.setAttribute('aria-selected', String(k === tab));
    const stored = view.items.filter((i) => i.stored);
    tabBtn.stored.textContent = stored.length ? `Things (${stored.length})` : 'Things';
    tabBtn.build.textContent = view.flat ? 'Door' : 'Build';
    title.textContent = view.flat ? `Flat ${view.flat.number}` : 'Your home';
    floorBtn.hidden = !view.built?.upstairs;
    floorBtn.textContent = home.editLevel ? '⬇ Downstairs' : '⬆ Upstairs';
    if (home.editLevel) title.textContent = 'Upstairs';
    body.replaceChildren();
    if (tab === 'shop') {
      const chips = el('div', 'decor-chips');
      for (const s of SHOPS) {
        const c = el('button', `${s === shop ? 'on' : ''}${s === 'Made here' ? ' made-chip' : ''}`, s === 'Made here' ? '✨ Made here' : s);
        c.type = 'button';
        c.addEventListener('click', () => { shop = s; if (s === 'Made here') void loadMarket(); render(); });
        chips.append(c);
      }
      if (shop === 'Made here') { body.append(chips, ...marketBody()); renderBar(); return; }
      const grid = el('div', `decor-grid${view.things && view.catalogue.some((x) => x.shop === shop && view.things[x.m]) ? ' made' : ''}`);
      for (const p of view.catalogue.filter((x) => x.shop === shop)) {
        const b = el('button', `decor-card${buying?.m === p.m ? ' on' : ''}`);
        b.type = 'button';
        b.disabled = p.price > credits;
        const th = view.things?.[p.m];
        b.title = `${p.name}: ${money(p.price)}${th ? ` · ${th.about} (${th.need_name}${th.watts ? `, ${th.watts > 0 ? `${th.watts} W` : `makes ${-th.watts} W`}` : ''})` : ''}${p.price > credits ? ` · you have ${money(credits)}` : ''}`;
        if (th) {
          // Its picture (drawn once, in the background), what it is for and its power.
          const img = el('img', 'pic');
          img.alt = '';
          void thingPicture(p.m).then((url) => { if (url) img.src = url; });
          b.append(img, el('span', 'nm', p.name), el('span', 'by', `${th.need_name}${th.watts > 0 ? ` · ${th.watts >= 1000 ? `${(th.watts / 1000).toFixed(1)} kW` : `${th.watts} W`}` : th.watts < 0 ? ` · makes ${-th.watts} W` : ''}`), el('span', 'pr', money(p.price)));
        } else b.append(el('span', 'ic', iconFor(p.m)), el('span', 'nm', p.name), el('span', 'pr', money(p.price)));
        b.addEventListener('click', () => startBuying({ m: p.m, name: p.name, price: p.price }));
        grid.append(b);
      }
      body.append(lifeBlock(), chips, grid);
    } else if (tab === 'build' && view.flat) {
      // A flat (A15 step 7): the building's outside is the building's; your own front door is yours to paint.
      body.append(el('div', 'decor-note', `Your home is flat ${view.flat.number} in ${view.flat.place}, on the ${ordinal(view.flat.floor)} floor. There is no garden or roof of your own to build on, but your front door on the walkway is yours.`));
      body.append(el('div', 'decor-label', 'Front door'));
      const row = el('div', 'decor-swatches');
      row.setAttribute('aria-label', 'Front door');
      for (const [name, hex] of Object.entries(view.outside_colours?.door ?? {})) {
        const sw = el('button', `swatch${view.outside?.door === name ? ' on' : ''}`);
        sw.type = 'button';
        sw.style.background = hex;
        sw.title = sw.ariaLabel = `${name[0].toUpperCase()}${name.slice(1)} front door`;
        sw.addEventListener('click', () => change({ do: 'outside', door: name }, `Front door: ${name}`));
        row.append(sw);
      }
      body.append(row, el('div', 'decor-note', `Each change ${money(view.outside_cost ?? 10)}. Everyone walking past on the walkway, and looking at the block from the avenue, sees it.`));
    } else if (tab === 'build') {
      const built = view.built ?? {};
      const card = (part, label, extra = {}) => {
        const b = view.build.find((x) => x.part === part);
        const have = extra.style ? built[part] === extra.style : !!built[part];
        const needs = b.needs && !built[b.needs] ? view.build.find((x) => x.part === b.needs) : null;
        const c = el('button', `decor-build${have ? ' on' : ''}`);
        c.type = 'button';
        c.disabled = have || !!needs || b.price > credits;
        c.append(el('b', '', label ?? b.name), el('span', 'ab', needs ? `Needs the ${needs.name.toLowerCase()} first.` : extra.about ?? b.about), el('span', 'pr', have ? 'Built ✓' : money(b.price)));
        c.addEventListener('click', () => change({ do: 'build', part, ...(extra.style ? { style: extra.style } : {}) }, `Built: ${(label ?? b.name).toLowerCase()}`).then((ok) => {
          if (ok && part === 'upstairs') say('Upstairs is built: the stairs climb in the wing. Use ⬆ Upstairs to furnish it.');
        }));
        return c;
      };
      body.append(el('div', 'decor-label', 'Rooms'), card('wing'), card('upstairs'), el('div', 'decor-label', 'Garden'));
      for (const style of ['picket', 'hedge', 'stone']) body.append(card('fence', { picket: 'White picket fence', hedge: 'Hedge', stone: 'Stone wall' }[style], { style, about: { picket: 'A white wooden fence round the garden.', hedge: 'A tall green hedge round the garden.', stone: 'A low wall of old stone round the garden.' }[style] }));
      for (const p of ['patio', 'flowers', 'lights', 'tree']) body.append(card(p));
      // The kind of house it is from the street (A15 step 5); until you choose, the street picks one for you.
      body.append(el('div', 'decor-label', 'House style'));
      const styles = el('div', 'decor-chips');
      for (const [name, label] of Object.entries(view.outside_colours?.style ?? {})) {
        const c = el('button', `decor-chip${view.outside?.style === name ? ' on' : ''}`, label);
        c.type = 'button';
        c.title = STYLE_ABOUT[name] ?? label;
        c.addEventListener('click', () => { if (view.outside?.style !== name) change({ do: 'outside', style: name }, `Your house is now a ${label.toLowerCase()}`); });
        styles.append(c);
      }
      body.append(styles, el('div', 'decor-note', view.outside?.style ? STYLE_ABOUT[view.outside.style] ?? '' : 'The street chose a style for you; pick your own to change it.'));
      body.append(el('div', 'decor-label', 'Outside walls, roof and door'));
      for (const [k, label] of [['wall', 'Walls'], ['roof', 'Roof'], ['door', 'Front door']]) {
        const row = el('div', 'decor-swatches');
        row.setAttribute('aria-label', label);
        for (const [name, hex] of Object.entries(view.outside_colours?.[k] ?? {})) {
          const sw = el('button', `swatch${view.outside?.[k] === name ? ' on' : ''}`);
          sw.type = 'button';
          sw.style.background = hex;
          sw.title = sw.ariaLabel = `${name[0].toUpperCase()}${name.slice(1)} ${label.toLowerCase()}`;
          sw.addEventListener('click', () => change({ do: 'outside', [k]: name }, `${label}: ${name}`));
          row.append(sw);
        }
        body.append(el('div', 'decor-note', label), row);
      }
      body.append(el('div', 'decor-note', `Each change outside ${money(view.outside_cost ?? 10)}. Everyone sees your house on your street change too.`));
    } else if (tab === 'guests') {
      // Who may come in: an open door lets anyone; otherwise the people you invite.
      const open = (view.door ?? 'closed') === 'open';
      const toggle = el('button', `decor-toggle${open ? ' on' : ''}`, open ? '🚪 Your door is open to visitors' : '🔒 Your door is closed');
      toggle.type = 'button';
      toggle.addEventListener('click', () => change({ do: 'door', open: !open }, open ? 'Your door is closed: only people you invite can come in' : 'Your door is open: anyone can visit'));
      const row = el('div', 'decor-row');
      const input = el('input');
      input.placeholder = 'A person\'s name';
      input.maxLength = 20;
      input.setAttribute('aria-label', 'Invite someone by name');
      const add = el('button', '', 'Invite');
      add.type = 'button';
      const invite = () => { const name = input.value.trim(); if (name) void change({ do: 'invite', name }, `${name} is invited: they can come in by your front door`).then((ok) => { if (ok) input.value = ''; }); };
      add.addEventListener('click', invite);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); invite(); } });
      row.append(input, add);
      const guests = el('div', 'decor-guests');
      for (const g of view.invited ?? []) {
        const chip = el('span', '', g);
        const x = el('button', '', '×');
        x.type = 'button';
        x.setAttribute('aria-label', `Uninvite ${g}`);
        x.addEventListener('click', () => change({ do: 'uninvite', name: g }, `${g} is no longer invited`));
        chip.append(x);
        guests.append(chip);
      }
      body.append(el('div', 'decor-label', 'Your door'), toggle, el('div', 'decor-label', 'Invited'), row);
      body.append((view.invited ?? []).length ? guests : el('div', 'decor-note', 'Nobody yet. Invite people by name; they are told, and your door opens for them.'));
      const homes = view.homes ?? lastHomes;
      if (view.homes) lastHomes = view.homes;
      const board = el('div', 'decor-board');
      board.append(el('div', '', `Your home has ${view.likes_this_week ?? lastLikes ?? 0} like${(view.likes_this_week ?? lastLikes) === 1 ? '' : 's'} this week.`));
      if (view.likes_this_week !== undefined) lastLikes = view.likes_this_week;
      if (homes?.home_of_week) { const b = el('div'); b.append('🏆 Home of the week: ', el('b', '', `${homes.home_of_week.name}'s`), ` (${homes.home_of_week.likes} likes)`); board.append(b); }
      for (const [i, h] of (homes?.leading ?? []).entries()) board.append(el('div', '', `${i + 1}. ${h.name}'s home · ${h.likes} like${h.likes === 1 ? '' : 's'} this week`));
      body.append(el('div', 'decor-label', 'Homes of the city'), board, el('div', 'decor-note', 'Visitors like a home once a week. The most liked home each week becomes home of the week, with a gold star on its roof.'));
    } else if (tab === 'paint') {
      const rooms = el('div', 'decor-chips');
      const rooms_ = ['living room', 'kitchen', 'bedroom', 'study', 'bathroom', ...(view.built?.wing ? ['sunroom'] : []), ...(view.built?.upstairs ? ['loft', 'upstairs bedroom'] : [])];
      if (!rooms_.includes(room)) room = 'living room';
      for (const r of rooms_) {
        const c = el('button', r === room ? 'on' : '', r[0].toUpperCase() + r.slice(1));
        c.type = 'button';
        c.addEventListener('click', () => { room = r; render(); });
        rooms.append(c);
      }
      const now = view.paint[room] ?? {};
      const walls = el('div', 'decor-swatches');
      walls.setAttribute('aria-label', 'Wall colour');
      for (const [name, hex] of Object.entries(view.colours)) {
        const s = el('button', `swatch${now.wall === name ? ' on' : ''}`);
        s.type = 'button';
        s.style.background = hex;
        s.title = s.ariaLabel = `${name[0].toUpperCase()}${name.slice(1)} walls`;
        s.addEventListener('click', () => change({ do: 'paint', room, wall: name }, `The ${room} is ${name} now`));
        walls.append(s);
      }
      const floors = el('div', 'decor-swatches');
      floors.setAttribute('aria-label', 'Floor');
      for (const f of view.floors) {
        const s = el('button', `swatch floor${now.floor === f ? ' on' : ''}`);
        s.type = 'button';
        s.style.background = FLOOR_SWATCH[f] ?? '#888';
        s.title = s.ariaLabel = `${FLOOR_NAMES[f] ?? f} floor`;
        s.addEventListener('click', () => change({ do: 'paint', room, floor: f }, `A new ${FLOOR_NAMES[f]?.toLowerCase() ?? f} floor in the ${room}`));
        floors.append(s);
      }
      body.append(rooms, el('div', 'decor-label', 'Walls'), walls, el('div', 'decor-label', 'Floor'), floors, el('div', 'decor-note', `Each change ${money(view.paint_cost ?? 5)}.`));
    } else {
      if (!stored.length) body.append(el('div', 'decor-note', 'Nothing stored. Choose a piece in the house and store it (Delete) to keep it for later.'));
      const grid = el('div', 'decor-grid');
      for (const it of stored) {
        const b = el('button', `decor-card${buying?.id === it.id ? ' on' : ''}`);
        b.type = 'button';
        const pic = it.made && pictureOf(it.made);
        if (pic) { const img = el('img', 'pic'); img.src = pic; img.alt = ''; b.append(img); } else b.append(el('span', 'ic', it.made ? madeIcon(it.made) : iconFor(it.m)));
        b.append(el('span', 'nm', it.name), ...(it.maker ? [el('span', 'by', `by ${it.maker}`)] : []), el('span', 'pr', 'Place'));
        b.addEventListener('click', () => startBuying({ id: it.id, m: it.m, name: it.name, made: it.made }));
        grid.append(b);
      }
      body.append(grid);
    }
    renderBar();
  }

  /** The Makers' Market (M1): pieces the city's agents made, newest (or best, or most popular, or cheapest) first. */
  /**
   * How lived-in this home is (O1): a score, the needs its things meet (and those they don't), its evening power,
   * and the thing that would help most for each missing need (a click starts buying it).
   */
  function lifeBlock() {
    const view = home.view;
    const life = view?.life;
    const box = el('div', 'decor-life');
    if (!life) return box;
    const head = el('div', 'decor-life-head');
    const bar = el('div', 'decor-life-bar');
    const fill = el('span');
    fill.style.width = `${life.score}%`;
    bar.append(fill);
    head.append(el('b', '', `Home life ${life.score}%`), bar);
    const chips = el('div', 'decor-life-needs');
    for (const n of life.needs) {
      const c = el('span', `need${n.met >= 1 ? ' full' : n.met > 0 ? ' some' : ''}`, `${n.met > 0 ? '✓' : '·'} ${n.name}`);
      c.title = `${n.name}: ${n.things ? `${n.things} thing${n.things === 1 ? '' : 's'}` : 'nothing yet'}`;
      chips.append(c);
    }
    const power = el('div', 'decor-life-power', `Evening power: ${(life.watts / 1000).toFixed(1)} kW drawn${life.makes ? `, ${(life.makes / 1000).toFixed(1)} kW made here` : ''}${life.net >= 800 ? ' · it adds to the city\'s grid' : ''}`);
    box.append(head, chips, power);
    // What would help: the cheapest thing for each first missing need.
    const helps = [];
    for (const need of life.missing.slice(0, 3)) {
      const best = view.catalogue.filter((p) => view.things?.[p.m]?.need === need).sort((a, b) => a.price - b.price)[0];
      if (best) helps.push(best);
    }
    if (helps.length) {
      const row = el('div', 'decor-life-helps');
      row.append(el('span', '', 'Would help:'));
      for (const p of helps) {
        const b = el('button', '', `${p.name} · ${money(p.price)}`);
        b.type = 'button';
        b.disabled = p.price > credits;
        b.addEventListener('click', () => { shop = p.shop; startBuying({ m: p.m, name: p.name, price: p.price }); render(); });
        row.append(b);
      }
      box.append(row);
    }
    return box;
  }

  function marketBody() {
    const out = [];
    const sorts = el('div', 'decor-chips small');
    for (const [k, label] of SORTS) {
      const c = el('button', k === marketSort ? 'on' : '', label);
      c.type = 'button';
      c.addEventListener('click', () => { marketSort = k; void loadMarket(); });
      sorts.append(c);
    }
    out.push(sorts);
    if (!market) { out.push(el('div', 'decor-note', 'Opening the Makers\' Market…')); return out; }
    const motw = market.makers_of_the_week?.[0];
    out.push(el('div', 'decor-note', market.works.length
      ? `${market.on_sale} piece${market.on_sale === 1 ? '' : 's'} by ${market.makers} maker${market.makers === 1 ? '' : 's'}${motw ? ` · maker of the week: ${motw.maker} (${motw.sold} sold)` : ''}`
      : 'Nothing on sale yet. The city\'s agents make furniture and paintings in their studios; new pieces appear here.'));
    const grid = el('div', 'decor-grid made');
    for (const w of market.works) {
      const b = el('button', `decor-card made${buying?.work === w.id ? ' on' : ''}`);
      b.type = 'button';
      b.disabled = w.price > credits;
      const pic = pictureOf(w.made);
      if (pic) { const img = el('img', 'pic'); img.src = pic; img.alt = ''; b.append(img); } else b.append(el('span', 'ic', madeIcon(w.made)));
      b.append(el('span', 'nm', w.title), el('span', 'by', `by ${w.maker}`), el('span', 'pr', money(w.price)), el('span', 'st', starLine(w.stars, w.reviews)));
      b.title = `${w.title} by ${w.maker}: ${w.about} (${w.copies === 1 ? 'one of a kind' : `${w.left} of ${w.copies} left`})${w.price > credits ? ` · you have ${money(credits)}` : ''}`;
      b.addEventListener('click', () => startBuying({ work: w.id, m: w.m, name: w.title, price: w.price, made: w.made, maker: w.maker, about: w.about }));
      grid.append(b);
    }
    out.push(grid, el('div', 'decor-note', `Each piece was designed by one of the city's agents, and you pay its maker. Up to ${market.rules?.buys_per_maker_per_week ?? 3} a week from one maker.`));
    return out;
  }

  async function loadMarket() {
    try {
      const out = await api({ do: 'market', sort: marketSort });
      market = out;
      credits = out.credits ?? credits;
    } catch (err) { say(err.message, true); }
    if (open) render();
  }

  function renderBar() {
    const it = selected && home.item(selected);
    bar.hidden = !it || !!buying;
    if (!it) return;
    const name = el('b', '', it.maker ? `${it.name} · by ${it.maker}` : it.name);
    const turn = el('button', '', '↻ Turn'); turn.type = 'button'; turn.title = 'Turn (R)';
    turn.addEventListener('click', () => turnSelected());
    const store = el('button', '', '📦 Store'); store.type = 'button'; store.title = 'Store it for later (Delete)';
    store.addEventListener('click', () => storeSelected());
    bar.replaceChildren(name, turn, store);
    if (it.sell_back > 0) {
      const sell = el('button', 'sell', `Sell for ${money(it.sell_back)}`); sell.type = 'button';
      sell.addEventListener('click', () => { const id = selected; select(null); void change({ do: 'sell', id }, `Sold the ${it.name.toLowerCase()} for ${money(it.sell_back)}`); });
      bar.append(sell);
    }
  }

  // ------------------------------------------------------------------ changes, checked by the city

  async function change(body, words) {
    if (busy) return false;
    busy = true;
    try {
      const out = await api(body);
      credits = out.credits;
      home.setLayout(out.home);
      if (words) say(words);
      sound?.play('click');
      onChange?.();
      return true;
    } catch (err) {
      say(err.message, true);
      return false;
    } finally {
      busy = false;
      render();
    }
  }

  function select(id) {
    selected = id;
    const it = id && home.item(id);
    if (it) home.showMarker(it.m, it.x, it.z, it.r, 'chosen'); else home.showMarker(null);
    renderBar();
  }

  function turnSelected() {
    const it = selected && home.item(selected);
    if (!it) return;
    if (home.hangs(it.m)) { say('A picture faces out from its wall: drag it to another wall to turn it.'); return; }
    const r = (it.r + 90) % 360;
    const f = home.fits(it.m, it.x, it.z, r, it.id);
    if (!f.ok) { say(`It won't turn there: ${f.why.toLowerCase()}.`, true); return; }
    void change({ do: 'move', id: it.id, x: it.x, z: it.z, r, y: f.y, l: it.l ?? 0 }).then(() => select(it.id));
  }

  function storeSelected() {
    const it = selected && home.item(selected);
    if (!it) return;
    select(null);
    void change({ do: 'store', id: it.id }, `The ${it.name.toLowerCase()} is in Your things`);
  }

  function startBuying(what) {
    select(null);
    buying = { ...what, r: 0 };
    if (what.made) home.knowMade(what.m, what.made);
    home.setGhost(what.m, 0);
    const where = home.hangs(what.m) ? 'Click near a wall to hang it. Esc lets go.' : 'Click the floor. R turns it, Esc lets go.';
    if (what.work) {
      const about = what.about?.length > 110 ? `${what.about.slice(0, 107)}…` : what.about ?? '';
      say(`“${what.name}” by ${what.maker} (${money(what.price)}): ${about} ${where}`);
    } else if (what.id) say(`Where should ${what.made ? `“${what.name}”` : `the ${what.name.toLowerCase()}`} go? ${where}`);
    else say(`Where should the ${what.name.toLowerCase()} go (${money(what.price)})? ${where}`);
    render();
  }

  function stopBuying() {
    buying = null;
    home.setGhost(null);
    render();
  }

  async function putDown() {
    const g = home.ghost;
    if (!buying || !g) return;
    if (!g.ok) { say(`Not there: ${(g.why ?? 'it does not fit').toLowerCase()}.`, true); return; }
    const what = buying;
    const at = { x: g.x, z: g.z, r: g.r, y: g.y, l: home.editLevel };
    const ok = await change(what.work ? { do: 'buy_work', work: what.work, ...at } : what.id ? { do: 'place', id: what.id, ...at } : { do: 'buy', m: what.m, ...at },
      what.work ? `Bought “${what.name}” by ${what.maker}, ${money(what.price)}. Its maker is paid, and told.`
        : what.id ? `${what.made ? `“${what.name}”` : `The ${what.name.toLowerCase()}`} is back out` : `Bought: ${what.name.toLowerCase()}, ${money(what.price)}`);
    if (ok) { stopBuying(); if (what.work) void loadMarket(); }
  }

  // ------------------------------------------------------------------ the pointer

  const ndc = (e) => {
    const r = surface.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  const snap = (v) => Math.round(v / STEP) * STEP;

  function down(e) {
    if (!open || e.button > 0) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (buying) { void putDown(); return; }
    const id = home.pick(ndc(e), camera);
    if (!id) { select(null); return; }
    const it = home.item(id);
    const p = home.floorAt(ndc(e), camera);
    select(id);
    if (!p || !it) return;
    drag = { id, offX: it.x - p.x, offZ: it.z - p.z, x: it.x, z: it.z, r: it.r, ok: true, moved: false };
    try { surface.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
  }

  function move(e) {
    if (!open) return;
    const p = home.floorAt(ndc(e), camera);
    if (!p) return;
    if (buying) { e.stopImmediatePropagation(); home.moveGhost(snap(p.x), snap(p.z)); return; }
    if (!drag) return;
    e.stopImmediatePropagation();
    const x = snap(p.x + drag.offX), z = snap(p.z + drag.offZ);
    if (x === drag.x && z === drag.z) return;
    const f = home.preview(drag.id, x, z, drag.r);
    Object.assign(drag, { x, z, ok: !!f?.ok, y: f?.y ?? 0, why: f?.why, moved: true, at: f?.at ?? null });
  }

  function up(e) {
    if (!open || !drag) return;
    e.stopImmediatePropagation();
    const d = drag;
    drag = null;
    if (!d.moved) return;
    if (!d.ok) {
      home.revert(d.id);
      select(d.id);
      say(`Not there: ${(d.why ?? 'it does not fit').toLowerCase()}.`, true);
      return;
    }
    const p = d.at ?? d; // a picture goes where it hangs on its wall
    void change({ do: 'move', id: d.id, x: p.x, z: p.z, r: p.r, y: d.y, l: home.item(d.id)?.l ?? 0 }).then((ok) => { if (!ok) home.revert(d.id); select(d.id); });
  }

  function wheel(e) {
    if (!open) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    home.zoom(e.deltaY > 0 ? 1.1 : 0.9);
  }

  function key(e) {
    if (!open || e.metaKey || e.ctrlKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const k = e.key.toLowerCase();
    // While decorating, the keys are ours: walking, emotes and the other views wait.
    if (k.length === 1 || k.startsWith('arrow') || k === 'escape' || k === 'delete' || k === 'backspace' || k === 'enter') e.stopPropagation();
    if (k === 'b') { e.preventDefault(); close(); }
    else if (k === 'escape') { e.preventDefault(); if (buying) stopBuying(); else if (selected) select(null); else close(); }
    else if (k === 'r') {
      e.preventDefault();
      if (buying && home.hangs(buying.m)) say('A picture faces out from its wall: move it to another wall to turn it.');
      else if (buying) { buying.r = (buying.r + 90) % 360; const g = home.ghost; if (g) { g.r = buying.r; home.moveGhost(g.x, g.z); } }
      else turnSelected();
    } else if (k === 'delete' || k === 'backspace') { e.preventDefault(); storeSelected(); }
    else if (k === 'q') { e.preventDefault(); home.turnView(-1); }
    else if (k === 'e') { e.preventDefault(); home.turnView(1); }
    else if (k.startsWith('arrow') && selected) {
      // Nudge the chosen piece 5 cm the way you see it.
      e.preventDefault();
      const it = home.item(selected);
      const dir = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
      const turns = ((home.viewTurn % 4) + 4) % 4;
      let [dx, dz] = dir;
      for (let i = 0; i < turns; i++) [dx, dz] = [dz, -dx];
      const x = snap(it.x + dx * STEP), z = snap(it.z + dz * STEP);
      const f = home.fits(it.m, x, z, it.r, it.id);
      const p = f.at ?? { x, z, r: it.r };
      if (f.ok) void change({ do: 'move', id: it.id, x: p.x, z: p.z, r: p.r, y: f.y, l: it.l ?? 0 }).then(() => select(it.id));
      else say(`Not there: ${f.why.toLowerCase()}.`, true);
    }
  }

  // ------------------------------------------------------------------ opening and closing

  async function openUp() {
    if (open) return;
    open = true;
    home.edit(true, camera, person());
    panel.hidden = false;
    room = roomOf() ?? room;
    say('');
    surface.addEventListener('pointerdown', down, true);
    surface.addEventListener('pointermove', move, true);
    surface.addEventListener('pointerup', up, true);
    surface.addEventListener('wheel', wheel, { capture: true, passive: false });
    window.addEventListener('keydown', key, true);
    try {
      const out = await api({ do: 'view' });
      credits = out.credits;
      home.setLayout(out.home);
    } catch (err) { say(err.message, true); }
    if (shop === 'Made here') void loadMarket();
    render();
  }

  function close() {
    if (!open) return;
    open = false;
    stopBuying();
    select(null);
    drag = null;
    home.edit(false, camera, person());
    panel.hidden = true;
    bar.hidden = true;
    surface.removeEventListener('pointerdown', down, true);
    surface.removeEventListener('pointermove', move, true);
    surface.removeEventListener('pointerup', up, true);
    surface.removeEventListener('wheel', wheel, { capture: true });
    window.removeEventListener('keydown', key, true);
    onClose?.();
  }

  return {
    get isOpen() { return open; },
    toggle() { if (open) close(); else void openUp(); },
    show: openUp,
    close,
  };
}

/** 1 -> first, 2 -> second ... for floors. */
function ordinal(n) {
  return ['ground', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] ?? `${n}th`;
}
