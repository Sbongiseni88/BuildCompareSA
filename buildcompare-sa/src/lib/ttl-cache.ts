/**
 * Bounded in-memory TTL cache for route-level response memoisation.
 *
 * THE BUG THIS REPLACES
 * The price routes each kept a bare object cache:
 *
 *     const COMPARE_CACHE: Record<string, { timestamp, data }> = {};
 *
 * TTL was checked on read, but a stale entry was never deleted and nothing
 * capped the key count. Every distinct query (and for /compare, every distinct
 * coordinate + radius combination) added a permanent entry, so a long-lived
 * `next start` process leaked memory for the life of the server.
 *
 * This cache expires on read AND bounds its size, evicting in insertion order
 * once full. Deliberately process-local: it memoises expensive scrape/AI work
 * per instance and is not a correctness-bearing store, so a cold start losing
 * it is harmless.
 */

interface Entry<T> {
    value: T
    /** Epoch ms after which this entry is dead. */
    expiresAt: number
}

export interface TtlCacheOptions {
    /** How long an entry stays fresh, in ms. */
    ttlMs: number
    /** Hard cap on entries. Oldest-inserted are evicted past this. */
    maxEntries?: number
}

export class TtlCache<T> {
    private readonly store = new Map<string, Entry<T>>()
    private readonly ttlMs: number
    private readonly maxEntries: number

    constructor(options: TtlCacheOptions) {
        this.ttlMs = options.ttlMs
        this.maxEntries = options.maxEntries ?? 500
    }

    /** Fresh value, or undefined when absent or expired. Expired keys are dropped. */
    get(key: string, now: number = Date.now()): T | undefined {
        const entry = this.store.get(key)
        if (!entry) return undefined

        if (now >= entry.expiresAt) {
            this.store.delete(key)
            return undefined
        }

        return entry.value
    }

    set(key: string, value: T, now: number = Date.now()): void {
        // Refresh position so a repeatedly-read key is not evicted as "oldest".
        this.store.delete(key)
        this.store.set(key, { value, expiresAt: now + this.ttlMs })

        if (this.store.size > this.maxEntries) {
            this.pruneExpired(now)
            // Map iterates in insertion order, so this drops oldest first.
            for (const oldest of this.store.keys()) {
                if (this.store.size <= this.maxEntries) break
                this.store.delete(oldest)
            }
        }
    }

    private pruneExpired(now: number): void {
        for (const [key, entry] of this.store) {
            if (now >= entry.expiresAt) this.store.delete(key)
        }
    }

    /** Current entry count, including any not-yet-swept expired keys. Tests/diagnostics. */
    get size(): number {
        return this.store.size
    }

    clear(): void {
        this.store.clear()
    }
}
