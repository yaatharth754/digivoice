/**
 * Small in-memory request guard for the free online voice routes. Serverless
 * instances each keep their own window, so this is a best-effort stop for a
 * single abusive client rather than a hard billing control.
 */
export function createRateLimiter(options: {
  windowMs: number
  limit: number
  maxKeys?: number
}) {
  const buckets = new Map<string, number[]>()
  const maxKeys = options.maxKeys ?? 2_000

  function take(key: string, now = Date.now()) {
    const recent = (buckets.get(key) ?? []).filter(
      (at) => at > now - options.windowMs
    )
    if (recent.length >= options.limit) {
      buckets.set(key, recent)
      return false
    }
    recent.push(now)
    buckets.set(key, recent)
    if (buckets.size > maxKeys) {
      for (const [entry, times] of buckets) {
        if (!times.some((at) => at > now - options.windowMs)) {
          buckets.delete(entry)
        }
        if (buckets.size <= maxKeys) break
      }
    }
    return true
  }
  return Object.assign(take, {
    retryAfter(key: string, now = Date.now()) {
      const first = buckets.get(key)?.[0] ?? now
      return Math.max(1, Math.ceil((first + options.windowMs - now) / 1000))
    },
  })
}

export function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local"
}
