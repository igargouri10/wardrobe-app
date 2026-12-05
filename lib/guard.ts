/** In-memory guardrails for the eBay route. Per server instance: a backstop, not a global counter. */
export function rateLimiter(perHour: number, now = () => Date.now()) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((x) => t - x < 3_600_000);
    if (recent.length >= perHour) { hits.set(key, recent); return false; }
    recent.push(t);
    hits.set(key, recent);
    if (hits.size > 5000) hits.delete(hits.keys().next().value!);
    return true;
  };
}

/** Hard daily stop below the eBay quota. Resets at UTC midnight. */
export function dailyCap(cap: number, now = () => Date.now()) {
  let day = "", used = 0;
  const today = () => new Date(now()).toISOString().slice(0, 10);
  return {
    canSpend: (n: number) => { if (today() !== day) { day = today(); used = 0; } return used + n <= cap; },
    spend: (n: number) => { used += n; },
  };
}

/** Short-lived response cache (eBay data must stay current). */
export function ttlCache<T>(ttlMs: number, max = 500, now = () => Date.now()) {
  const m = new Map<string, { v: T; at: number }>();
  return {
    get: (k: string) => { const e = m.get(k); return e && now() - e.at < ttlMs ? e.v : undefined; },
    set: (k: string, v: T) => { m.set(k, { v, at: now() }); if (m.size > max) m.delete(m.keys().next().value!); },
  };
}
