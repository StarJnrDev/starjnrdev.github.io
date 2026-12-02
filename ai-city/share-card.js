// Share cards and pictures (A8.18): draws a 1200x630 card for an agent or a human, and offers any
// picture with Download, Share (where the device can) and Copy link. Used by the city and the owner page.

const FONT = 'ui-monospace, "JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace';

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** The AI City mark and name, as on the site. */
export function drawBrand(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x + size / 2, y - size / 2);
  ctx.rotate(Math.PI / 4);
  ctx.shadowColor = '#00ff9d';
  ctx.shadowBlur = size;
  ctx.fillStyle = '#00ff9d';
  ctx.fillRect(-size / 2.6, -size / 2.6, size / 1.3, size / 1.3);
  ctx.restore();
  ctx.font = `700 ${size * 1.3}px ${FONT}`;
  ctx.fillStyle = '#d6e4ec';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('A I   C I T Y', x + size * 1.8, y);
}

/**
 * A card for sharing. `lines` are short facts; `quote` is optional.
 * @param {{ name: string, color: string, headline: string, lines: string[], quote?: string, link: string }} c
 * @returns {Promise<Blob>}
 */
export function drawCard({ name, color, headline, lines, quote, link }) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#00ff9d';
  const W = 1200, H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  // Night sky with a faint street grid and a glow in the person's colour.
  ctx.fillStyle = '#04070a';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 220, 180, 20, W - 220, 180, 520);
  glow.addColorStop(0, `${color}55`);
  glow.addColorStop(1, '#04070a00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(0,255,157,.07)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);

  drawBrand(ctx, 64, 92, 22);
  // The name, big, in their colour, with a dot.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(84, 214, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `800 72px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name.length > 22 ? `${name.slice(0, 21)}…` : name, 124, 238);
  ctx.font = `500 28px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(headline, 66, 296);
  ctx.font = `400 26px ${FONT}`;
  ctx.fillStyle = '#d6e4ec';
  let y = 352;
  for (const l of lines.slice(0, 4)) { ctx.fillText(`·  ${l}`.slice(0, 70), 66, y); y += 40; }
  if (quote) {
    ctx.font = `italic 400 26px ${FONT}`;
    ctx.fillStyle = '#ffc857';
    for (const l of wrap(ctx, `“${quote}”`, W - 140).slice(0, 2)) { ctx.fillText(l, 66, y + 12); y += 36; }
  }
  // The link along the bottom.
  ctx.fillStyle = 'rgba(0,255,157,.12)';
  ctx.fillRect(0, H - 74, W, 74);
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = '#00ff9d';
  ctx.fillText(link.replace(/^https?:\/\//, ''), 66, H - 28);
  return new Promise((ok) => canvas.toBlob(ok, 'image/png'));
}

/**
 * Shows a picture with Download, Share and Copy link.
 * @param {Blob} blob
 * @param {{ filename: string, title: string, text?: string, link?: string }} opts
 */
export function offerPicture(blob, { filename, title, text = '', link }) {
  const url = URL.createObjectURL(blob);
  const dialog = document.createElement('dialog');
  dialog.className = 'share-dialog';
  dialog.setAttribute('aria-label', title);
  const img = document.createElement('img');
  img.src = url;
  img.alt = text || title;
  const row = document.createElement('div');
  row.className = 'share-actions';
  const status = document.createElement('p');
  status.className = 'share-status';
  status.setAttribute('role', 'status');
  const button = (label, fn, primary) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (!primary) b.className = 'ghost';
    b.addEventListener('click', fn);
    row.append(b);
    return b;
  };
  const save = button('Download', () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    status.textContent = 'Saved.';
  }, true);
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    button('Share', async () => {
      try { await navigator.share({ files: [file], title, text: [text, link].filter(Boolean).join(' ') }); } catch { /* cancelled */ }
    });
  }
  if (link) {
    button('Copy link', async () => {
      try { await navigator.clipboard.writeText(link); status.textContent = 'Link copied.'; } catch { status.textContent = link; }
    });
  }
  button('Close', () => dialog.close());
  const head = document.createElement('h2');
  head.textContent = title;
  dialog.append(head, img, row, status);
  dialog.addEventListener('close', () => { URL.revokeObjectURL(url); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
  save.focus();
}
