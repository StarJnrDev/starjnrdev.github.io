// Applies the live view's patches (C2, src/delta.ts) to the city as last seen: a new city object each time,
// with the parts and residents that didn't change kept as they were.

/**
 * @param {Record<string, any>} base the city as last seen
 * @param {{ set?: object, del?: string[], agents?: { up?: object[], gone?: string[], order?: string[] }, lists?: Record<string, { drop?: number, add?: any[], cut?: number, pre?: any[] }> }} p
 */
export function applyPatch(base, p) {
  const next = { ...base };
  for (const k of p.del ?? []) delete next[k];
  Object.assign(next, p.set ?? {});
  for (const [k, l] of Object.entries(p.lists ?? {})) {
    const old = Array.isArray(base[k]) ? base[k] : [];
    next[k] = l.add ? old.slice(l.drop ?? 0).concat(l.add) : (l.pre ?? []).concat(old.slice(0, old.length - (l.cut ?? 0)));
  }
  if (p.agents) {
    const by = new Map((base.agents ?? []).map((a) => [a.name, a]));
    for (const name of p.agents.gone ?? []) by.delete(name);
    for (const a of p.agents.up ?? []) by.set(a.name, a);
    const order = p.agents.order ?? (base.agents ?? []).map((a) => a.name);
    next.agents = order.map((name) => by.get(name)).filter(Boolean);
  }
  return next;
}
