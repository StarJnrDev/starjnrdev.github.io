// The city's pulse (A8.10): a thin line along the bottom of the 3D view with the latest big moments
// in plain words. It drifts slowly; hovering or focusing pauses it. Click a moment to fly there.
// In calm mode (or with reduced motion) it stays still and scrolls by hand instead.

const ago = (iso, now) => {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

/**
 * @param {{ root: HTMLElement, flyTo: (x: number, y: number) => void, calm: () => boolean }} opts
 * @returns {{ update: (history: { at: string, text: string, where?: { x: number, y: number } }[]) => void }}
 */
export function createPulse({ root, flyTo, calm }) {
  const track = root.querySelector('.pulse-track');
  const list = root.querySelector('.pulse-list');
  let key = '';
  let newest = '';

  function item(h, now, copy) {
    const li = document.createElement('li');
    const fresh = Date.now() - Date.parse(h.at) < 120_000;
    const label = `${h.crier ? `${h.crier}, the town crier: ` : ''}${h.text}${h.where ? '. Fly there' : ''}`;
    const node = document.createElement(h.where ? 'button' : 'span');
    node.className = `pulse-item${fresh ? ' fresh' : ''}`;
    if (h.where) {
      node.type = 'button';
      node.title = 'Fly there';
      node.addEventListener('click', () => flyTo(h.where.x, h.where.y));
    }
    const when = document.createElement('time');
    when.dateTime = h.at;
    when.textContent = ago(h.at, now);
    const text = document.createElement('span');
    text.textContent = h.text;
    node.append(when);
    if (h.crier) {
      node.classList.add('crier');
      const who = document.createElement('b');
      who.textContent = `📣 ${h.crier}:`;
      node.append(who);
    }
    node.append(text);
    if (copy) { li.setAttribute('aria-hidden', 'true'); node.tabIndex = -1; } else node.setAttribute('aria-label', label);
    li.append(node);
    return li;
  }

  /** The city's big moments, with the town crier's lines mixed in (A9.30), newest first. */
  function update(history = [], crier = null) {
    const lines = (crier?.lines ?? []).map((c) => ({ ...c, crier: crier.name }));
    const items = [...history, ...lines].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 8);
    const now = Date.now();
    // Redraw only when the moments change, or once a minute for the times.
    const next = `${items.map((h) => h.at + h.text).join('|')}#${Math.floor(now / 60_000)}#${calm()}`;
    if (next === key) return;
    key = next;
    root.hidden = !items.length;
    if (!items.length) return;
    const still = calm();
    const nodes = items.map((h) => item(h, now, false));
    // A drifting line needs a second copy to loop without a gap.
    if (!still) nodes.push(...items.map((h) => item(h, now, true)));
    list.replaceChildren(...nodes);
    root.classList.toggle('still', still);
    // The same reading speed however many moments there are (about 40 pixels a second).
    if (!still) requestAnimationFrame(() => { list.style.animationDuration = `${Math.max(20, list.scrollWidth / 2 / 40)}s`; });
    else track.scrollLeft = 0;
    // A new moment makes the dot beat once.
    const top = items[0].at + items[0].text;
    if (newest && top !== newest) {
      root.classList.remove('beat');
      void root.offsetWidth;
      root.classList.add('beat');
    }
    newest = top;
  }

  return { update };
}
