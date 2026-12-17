/**
 * Zero-dependency Upstash Redis REST client for Vercel Functions & Edge Workers.
 * Uses UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN from environment.
 * Fails open safely (returns null) if not configured or on transient network blip.
 */
export function createUpstashClient(env = process.env, fetchImpl = globalThis.fetch) {
  const url = String(env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = String(env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const enabled = Boolean(url && token && typeof fetchImpl === 'function');

  async function cmd(...args) {
    if (!enabled) return null;
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ctrl ? setTimeout(() => ctrl.abort(), 1800) : null;
      const resp = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
        signal: ctrl?.signal,
      });
      if (t) clearTimeout(t);
      if (!resp.ok) return null;
      const data = await resp.json();
      return data?.result ?? null;
    } catch {
      return null;
    }
  }

  return {
    enabled,
    cmd,
    async getJson(key) {
      const raw = await cmd('GET', key);
      if (typeof raw !== 'string' || !raw) return null;
      try { return JSON.parse(raw); } catch { return null; }
    },
    async setJson(key, value, ttlSec = 60) {
      const serialized = JSON.stringify(value);
      return ttlSec > 0 ? cmd('SET', key, serialized, 'EX', Math.max(1, Math.floor(ttlSec))) : cmd('SET', key, serialized);
    },
    async getDelJson(key) {
      const raw = await cmd('GETDEL', key);
      if (typeof raw !== 'string' || !raw) return null;
      try { return JSON.parse(raw); } catch { return null; }
    },
    async del(...keys) {
      const clean = keys.filter(Boolean);
      if (!clean.length) return 0;
      return cmd('DEL', ...clean);
    },
  };
}
