import type { Env } from "./env";

export async function kvGet(env: Env, key: string): Promise<string | null> {
  if (!env.CACHE) return null;
  try {
    return await env.CACHE.get(key);
  } catch {
    return null;
  }
}

export async function kvPut(env: Env, key: string, value: string, ttlSeconds?: number): Promise<void> {
  if (!env.CACHE) return;
  try {
    await env.CACHE.put(key, value, ttlSeconds ? { expirationTtl: Math.max(60, ttlSeconds) } : undefined);
  } catch {
    /* la caché es opcional */
  }
}

const localBuckets = new Map<string, { count: number; reset: number }>();

/**
 * Rate limiting por IP (ventana fija de 60 s). Con KV es aproximado (consistencia eventual);
 * además se aplica un límite por instancia en memoria.
 */
export async function rateLimit(env: Env, ip: string): Promise<boolean> {
  const limit = Number(env.RATE_LIMIT_PER_MINUTE ?? "10") || 10;
  const window = Math.floor(Date.now() / 60_000);
  const key = `rl:${ip}:${window}`;
  const local = localBuckets.get(key) ?? { count: 0, reset: (window + 1) * 60_000 };
  local.count++;
  localBuckets.set(key, local);
  if (localBuckets.size > 5000) for (const [k, v] of localBuckets) if (v.reset < Date.now()) localBuckets.delete(k);
  if (local.count > limit) return false;
  if (env.CACHE) {
    const current = Number((await kvGet(env, key)) ?? "0");
    if (current >= limit) return false;
    await kvPut(env, key, String(current + 1), 120);
  }
  return true;
}
