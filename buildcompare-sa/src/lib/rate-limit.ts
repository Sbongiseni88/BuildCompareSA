/**
 * Fixed-window rate limiter.
 *
 * Protects API endpoints — especially the scraping engine — from abuse and
 * from getting our IP blocked by retailer sites.
 *
 * ── SCOPE AND ITS LIMITS (read before relying on this) ──────────────────
 * The store is process-local. On a serverless host each concurrent instance
 * keeps its own Map, so the effective ceiling is `maxRequests × live
 * instances`, and a cold start resets a caller's window. This is therefore
 * BEST-EFFORT burst control, not a quota system.
 *
 * That is an acceptable trade only because it is no longer the sole line of
 * defence: every route now calls `requireUser()` first, so a caller must hold
 * a real account, and the limiter keys on the authenticated user id rather
 * than a spoofable `x-forwarded-for` value. A hard cross-instance quota needs
 * shared state (Redis/Upstash, or a Postgres counter table) — deliberately
 * not introduced here, since it would add a network round trip to every
 * request and new infrastructure to operate.
 *
 * POPIA note: only an opaque identifier (user id) and a request count are
 * held, in memory, for at most one window. Nothing is persisted.
 */

interface RateLimitEntry {
    count: number
    resetTime: number
}

const rateLimitStore = new Map<string, RateLimitEntry>()

/**
 * Hard ceiling on tracked keys.
 *
 * The previous implementation swept the store from a module-scope
 * `setInterval`. That is unreliable in a serverless runtime (timers are not
 * guaranteed to fire between invocations, and a live handle can hold an
 * instance open), so the store could grow without bound. Expiry is now
 * enforced lazily on read plus an opportunistic sweep on insert, and this cap
 * makes unbounded growth impossible even if both are somehow starved.
 */
const MAX_TRACKED_KEYS = 10_000

/**
 * Drop expired entries. Called only when inserting a NEW key, so the cost is
 * amortised across the window rather than paid on every request.
 */
function sweepExpired(now: number): void {
    for (const [key, entry] of rateLimitStore) {
        if (now > entry.resetTime) rateLimitStore.delete(key)
    }
}

/**
 * Last-resort eviction when a sweep did not free enough room — e.g. a flood of
 * distinct identifiers inside a single window. Map iterates in insertion
 * order, so this drops the oldest-seen keys first.
 */
function evictOldest(targetSize: number): void {
    for (const key of rateLimitStore.keys()) {
        if (rateLimitStore.size <= targetSize) return
        rateLimitStore.delete(key)
    }
}

/**
 * Rate limit bands.
 *
 * There is intentionally NO `auth` band. One existed, allowing 5 attempts per
 * 15 minutes, but nothing ever referenced it: sign-in, sign-up and password
 * reset all go from the browser straight to Supabase Auth, which applies its
 * own throttling. Keeping the unused config implied brute-force protection
 * that this module was not actually providing.
 */
export const RATE_LIMIT_CONFIGS = {
    // General API endpoints.
    default: {
        windowMs: 60 * 1000,    // 1 minute
        maxRequests: 100,       // 100 requests per minute
    },
    // Scraping and AI-fanout endpoints — deliberately tight, both to control
    // spend and to avoid tripping retailer bot defences.
    scraping: {
        windowMs: 60 * 1000,    // 1 minute
        maxRequests: 10,        // 10 requests per minute (very conservative)
    },
} as const

export interface RateLimitResult {
    success: boolean
    limit: number
    remaining: number
    resetTime: number
    retryAfterMs?: number
}

/**
 * Check if a request should be rate limited
 * @param identifier - Unique identifier (usually IP address or user ID)
 * @param configType - Type of rate limit to apply
 * @returns RateLimitResult with status and headers info
 */
export function checkRateLimit(
    identifier: string,
    configType: keyof typeof RATE_LIMIT_CONFIGS = 'default'
): RateLimitResult {
    const config = RATE_LIMIT_CONFIGS[configType]
    const now = Date.now()
    const key = `${configType}:${identifier}`

    let entry = rateLimitStore.get(key)

    // If no entry exists or window has passed, create new entry
    if (!entry || now > entry.resetTime) {
        // Opportunistic housekeeping, paid only when a window opens.
        if (!entry && rateLimitStore.size >= MAX_TRACKED_KEYS) {
            sweepExpired(now)
            if (rateLimitStore.size >= MAX_TRACKED_KEYS) {
                evictOldest(Math.floor(MAX_TRACKED_KEYS * 0.9))
            }
        }

        entry = {
            count: 1,
            resetTime: now + config.windowMs,
        }
        rateLimitStore.set(key, entry)

        return {
            success: true,
            limit: config.maxRequests,
            remaining: config.maxRequests - 1,
            resetTime: entry.resetTime,
        }
    }

    // Increment count
    entry.count++

    // Check if over limit
    if (entry.count > config.maxRequests) {
        return {
            success: false,
            limit: config.maxRequests,
            remaining: 0,
            resetTime: entry.resetTime,
            retryAfterMs: entry.resetTime - now,
        }
    }

    return {
        success: true,
        limit: config.maxRequests,
        remaining: config.maxRequests - entry.count,
        resetTime: entry.resetTime,
    }
}

/**
 * Get rate limit headers for HTTP response
 */
export function getRateLimitHeaders(result: RateLimitResult): Record<string, string> {
    const headers: Record<string, string> = {
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': String(result.remaining),
        'X-RateLimit-Reset': String(Math.ceil(result.resetTime / 1000)),
    }

    if (!result.success && result.retryAfterMs) {
        headers['Retry-After'] = String(Math.ceil(result.retryAfterMs / 1000))
    }

    return headers
}

/**
 * Helper to get client IP from request headers
 */
export function getClientIP(request: Request): string {
    const forwardedFor = request.headers.get('x-forwarded-for')
    if (forwardedFor) {
        return forwardedFor.split(',')[0].trim()
    }

    const realIP = request.headers.get('x-real-ip')
    if (realIP) {
        return realIP
    }

    // Fallback for local development
    return '127.0.0.1'
}
