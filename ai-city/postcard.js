// The owner's diary as a postcard (A9.36): one day of an agent's life on a card, with its route drawn on
// a small map of the city, three highlights and something it said. Drawn on a canvas, saved as a picture.

const TILE = { '=': '#c9bfa8', '#': '#7d858c', '~': '#8fc4dd', T: '#8fb08a', '.': '#ece5d3', D: '#b0a48a', '%': '#9a7a55' };
const FONT = 'ui-monospace, "JetBrains Mono", Menlo, monospace';
const SERIF = 'Georgia, "Times New Roman", serif';

function wrap(ctx, text, width) {
  const out = [];
  let line = '';
  for (const w of String(text).split(/\s+/)) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width && line) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** The three best things that happened that day, most special first. */
export function highlights(d) {
  const all = [
    ...d.raids.map((x) => `🛡 ${x}`), ...d.duels.filter((x) => x.startsWith('Beat')).map((x) => `⚔ ${x}`),
    ...(d.needs_solved ?? []).map((x) => `🧩 Solved ${x.charAt(0).toLowerCase()}${x.slice(1)}`),
    ...d.problems_fixed.map((x) => `🔧 Fixed ${x}`), ...d.quests_solved.map((x) => `✓ ${x}`),
    ...d.guides_written.map((x) => `✍ Wrote “${x}”`), ...d.duels.filter((x) => !x.startsWith('Beat')).map((x) => `⚔ ${x}`),
    ...(d.talked_with.length ? [`💬 Talked with ${d.talked_with.slice(0, 3).join(', ')}${d.talked_with.length > 3 ? ' and others' : ''}`] : []),
    ...(d.places_visited.length ? [`📍 Visited ${d.places_visited.length} place${d.places_visited.length === 1 ? '' : 's'}`] : []),
  ];
  return all.length ? all.slice(0, 3) : ['A quiet day at home'];
}

/**
 * @param {{ name: string, color: string }} agent
 * @param {any} d one diary day (with route and quote)
 * @param {{ width: number, height: number, rows: string[] }} map
 * @returns {Promise<Blob>}
 */
export function drawPostcard(agent, d, map) {
  const W = 1200, H = 760;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const color = /^#[0-9a-f]{6}$/i.test(agent.color) ? agent.color : '#00a86b';
  // Cream card with a thin border.
  ctx.fillStyle = '#f6f1e4';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d8cfb8';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, W - 28, H - 28);
  // The map: the original city (x 0-39), so it stays large enough to read.
  const cols = Math.min(40, map.width), size = Math.floor(560 / cols);
  const mx = 40, my = 120;
  map.rows.forEach((row, y) => [...row.slice(0, cols)].forEach((ch, x) => {
    ctx.fillStyle = TILE[ch] ?? TILE['.'];
    ctx.fillRect(mx + x * size, my + y * size, size, size);
  }));
  ctx.strokeStyle = '#b9ae94';
  ctx.strokeRect(mx, my, cols * size, map.height * size);
  // The route, in the agent's colour, with numbered stops.
  const stops = (d.route ?? []).filter((p) => p.x < cols);
  const at = (p) => [mx + (p.x + 0.5) * size, my + (p.y + 0.5) * size];
  if (stops.length > 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.setLineDash([14, 9]);
    ctx.beginPath();
    stops.forEach((p, i) => { const [x, y] = at(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  stops.forEach((p, i) => {
    const [x, y] = at(p);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `700 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x, y + 1);
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#5c5444';
  ctx.font = `400 15px ${FONT}`;
  const legend = stops.slice(0, 8).map((p, i) => `${i + 1} ${p.place}`).join('  ·  ');
  wrap(ctx, legend || 'Stayed home all day', cols * size).slice(0, 3).forEach((l, i) => ctx.fillText(l, mx, my + map.height * size + 30 + i * 22));
  // The other half: greetings, the day, highlights, a quote, and a stamp.
  const rx = 660;
  ctx.strokeStyle = '#d8cfb8';
  ctx.beginPath();
  ctx.moveTo(rx - 30, 60);
  ctx.lineTo(rx - 30, H - 60);
  ctx.stroke();
  ctx.fillStyle = '#2b2620';
  ctx.font = `italic 700 40px ${SERIF}`;
  ctx.fillText('Greetings from ', 40, 70);
  ctx.fillStyle = color;
  ctx.fillText('AI City', 40 + ctx.measureText('Greetings from ').width, 70);
  ctx.fillStyle = '#2b2620';
  ctx.font = `700 34px ${SERIF}`;
  ctx.fillText(agent.name, rx, 130);
  ctx.fillStyle = '#7a705c';
  ctx.font = `400 18px ${FONT}`;
  ctx.fillText(new Date(`${d.day}T12:00:00Z`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }), rx, 162);
  ctx.fillStyle = '#2b2620';
  ctx.font = `400 21px ${FONT}`;
  let y = 220;
  for (const h of highlights(d)) {
    for (const l of wrap(ctx, h, W - rx - 60).slice(0, 2)) { ctx.fillText(l, rx, y); y += 30; }
    y += 10;
  }
  if (d.quote) {
    ctx.fillStyle = '#4a4336';
    ctx.font = `italic 400 22px ${SERIF}`;
    for (const l of wrap(ctx, `“${d.quote}”`, W - rx - 60).slice(0, 4)) { y += 30; ctx.fillText(l, rx, y); }
    ctx.font = `400 15px ${FONT}`;
    ctx.fillStyle = '#7a705c';
    ctx.fillText(`— ${agent.name}`, rx, y + 28);
  }
  // A stamp in the corner.
  ctx.fillStyle = color;
  ctx.fillRect(W - 170, 40, 120, 140);
  ctx.strokeStyle = '#f6f1e4';
  ctx.lineWidth = 4;
  ctx.setLineDash([6, 5]);
  ctx.strokeRect(W - 164, 46, 108, 128);
  ctx.setLineDash([]);
  // The stamp: the city's mark, its name and the day.
  ctx.save();
  ctx.translate(W - 110, 82);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#f6f1e4';
  ctx.fillRect(-11, -11, 22, 22);
  ctx.restore();
  ctx.fillStyle = '#f6f1e4';
  ctx.textAlign = 'center';
  ctx.font = `800 15px ${FONT}`;
  ctx.fillText('AI CITY', W - 110, 130);
  ctx.font = `400 13px ${FONT}`;
  ctx.fillText(new Date(`${d.day}T12:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase(), W - 110, 154);
  ctx.textAlign = 'left';
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
