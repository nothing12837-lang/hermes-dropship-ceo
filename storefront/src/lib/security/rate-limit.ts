/**
 * Minimal in-memory sliding-window rate limiter for API routes.
 * Best-effort on serverless (per-instance memory); still stops casual
 * abuse and is dependency-free. For multi-instance guarantees, swap the
 * Map for Upstash/Vercel KV behind the same interface.
 */

interface Bucket {
  hits: number[];
  windowMs: number;
}

const buckets = new Map<string, Bucket>();

function prune(now: number, bucket: Bucket, windowMs = bucket.windowMs): void {
  while (bucket.hits.length > 0 && bucket.hits[0] <= now - windowMs) {
    bucket.hits.shift();
  }
}

export interface RateLimit {
  allowed: boolean;
  remaining: number;
  resetAfterMs: number;
}

export function checkRateLimit(
  key: string,
  limit = 30,
  windowMs = 60_000,
  now = Date.now()
): RateLimit {
  // Drop only fully-expired buckets using each bucket's OWN windowMs.
  if (buckets.size > 1000) {
    for (const [k, b] of buckets) {
      prune(now, b);
      if (b.hits.length === 0) buckets.delete(k);
    }
  }
  let bucket = buckets.get(key);
  if (!bucket) {
    // Cap the map: purge expired buckets first before falling back to FIFO eviction.
    if (buckets.size > 5000) {
      for (const [k, b] of buckets) {
        prune(now, b);
        if (b.hits.length === 0) buckets.delete(k);
      }
    }
    if (buckets.size > 5000) {
      const oldest = buckets.keys().next().value;
      if (oldest) buckets.delete(oldest);
    }
    bucket = { hits: [], windowMs };
    buckets.set(key, bucket);
  } else {
    bucket.windowMs = Math.max(bucket.windowMs, windowMs);
  }
  prune(now, bucket, windowMs);
  if (bucket.hits.length >= limit) {
    return { allowed: false, remaining: 0, resetAfterMs: bucket.hits[0] + windowMs - now };
  }
  bucket.hits.push(now);
  return { allowed: true, remaining: limit - bucket.hits.length, resetAfterMs: windowMs };
}

/** Test/maintenance hook — not used in production code paths. */
export function clearRateLimits(): void {
  buckets.clear();
}

/**
 * Distributed atomic rate limiter backed by Postgres `check_rate_limit_atomic` RPC
 * (migration 20261226_pqc_security_and_hardening.sql). Falls back cleanly to the
 * in-memory sliding window if Supabase or the RPC is unavailable.
 */
export async function checkRateLimitPersistent(
  supabase: { rpc?: (fn: string, params: Record<string, unknown>) => Promise<{ data?: unknown; error?: unknown }> } | null,
  key: string,
  limit = 30,
  windowMs = 60_000
): Promise<RateLimit> {
  if (supabase && typeof supabase.rpc === 'function') {
    try {
      const { data, error } = await supabase.rpc('check_rate_limit_atomic', {
        p_key: key.slice(0, 200),
        p_limit: limit,
        p_window_seconds: Math.max(1, Math.ceil(windowMs / 1000)),
      });
      if (!error && typeof data === 'boolean') {
        return {
          allowed: data,
          remaining: data ? Math.max(0, limit - 1) : 0,
          resetAfterMs: windowMs,
        };
      }
    } catch {
      // Fallback to in-memory limiter until SQL migration is applied
    }
  }
  return checkRateLimit(key, limit, windowMs);
}
