interface RateLimitBucket {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __essentialRateLimits?: Map<string, RateLimitBucket>;
};

const buckets =
  globalForRateLimit.__essentialRateLimits ||
  (globalForRateLimit.__essentialRateLimits = new Map<string, RateLimitBucket>());

/**
 * Sliding-window in-memory rate limiter for protecting auth/OTP routes from brute-force bursts.
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  now = Date.now()
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= maxAttempts) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);

  // Prune stale buckets occasionally to keep memory bounded
  if (buckets.size > 500) {
    for (const [bKey, bVal] of buckets.entries()) {
      if (bVal.timestamps.every((ts) => ts <= cutoff)) {
        buckets.delete(bKey);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}
