/**
 * Turn an untrusted `?next=` value into a same-origin path, or the fallback.
 *
 * String-prefix checks ("starts with / but not //") are not enough: the URL
 * parser treats `\` as `/`, strips tabs/newlines and removes `.`/`..`
 * segments, so values such as `/\evil.com`, `/<TAB>/evil.com` or
 * `/x/..//evil.com` pass a prefix check and still navigate off-site. Instead
 * we let the real URL parser resolve the value against our own origin.
 *
 * A value is accepted only if the path we would return:
 *   - is still on our origin and does not start with `//` or `/\`, and
 *   - stays on our origin when percent-decoded once (so `/%2F/evil.com`
 *     cannot become `//evil.com` if something downstream decodes it), and
 *   - is a fixed point: validating the returned path again yields the same
 *     path. Without this, normalisation can manufacture an unsafe string from
 *     a safe-looking input (`/x/../%2F/evil.com` -> `/%2F/evil.com`).
 *
 * Pure (origin is injected) so it can be unit-tested without a browser.
 */
export function resolveSafeNextPath(
    raw: unknown,
    origin: string,
    fallback = '/',
): string {
    const candidate = validate(raw, origin);
    if (candidate === null) return fallback;
    if (validate(candidate, origin) !== candidate) return fallback;
    return candidate;
}

/** The normalised same-origin path for `value`, or null if it is unsafe. */
function validate(value: unknown, origin: string): string | null {
    if (typeof value !== 'string' || !value.startsWith('/')) return null;
    if (!isSafeOnce(value, origin)) return null;

    const resolved = sameOriginUrl(value, origin);
    if (!resolved) return null;

    const result = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    if (!isSafeOnce(result, origin)) return null;

    return result;
}

/** Same-origin both as given and after one percent-decode, with no `//host` path. */
function isSafeOnce(value: string, origin: string): boolean {
    if (value.startsWith('//') || value.startsWith('/\\')) return false;

    const url = sameOriginUrl(value, origin);
    if (!url || url.pathname.startsWith('//')) return false;

    const decoded = safeDecode(value);
    if (decoded === value) return true;
    if (decoded.startsWith('//') || decoded.startsWith('/\\')) return false;

    const decodedUrl = sameOriginUrl(decoded, origin);
    return decodedUrl !== null && !decodedUrl.pathname.startsWith('//');
}

function sameOriginUrl(value: string, origin: string): URL | null {
    try {
        const base = new URL(origin);
        const url = new URL(value, base);
        return url.origin === base.origin ? url : null;
    } catch {
        return null;
    }
}

function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}
