/**
 * Turn an untrusted `?next=` value into a same-origin path, or the fallback.
 *
 * String-prefix checks ("starts with / but not //") are not enough: the URL
 * parser treats `\` as `/` and strips tabs/newlines, so values such as
 * `/\evil.com` or `/<TAB>/evil.com` pass a prefix check and still navigate
 * off-site. Instead we let the real URL parser resolve the value against our
 * own origin and accept it only if the result is still on that origin.
 *
 * The parser's normalised path is checked again before it is returned:
 * removing `.`/`..` segments can produce a `//host` path from a same-origin
 * input.
 *
 * The value is also checked once percent-decoded, so an encoded variant
 * (`/%09/evil.com`) cannot turn into an off-site URL if something downstream
 * decodes it again.
 *
 * Pure (origin is injected) so it can be unit-tested without a browser.
 */
export function resolveSafeNextPath(
    raw: string | null | undefined,
    origin: string,
    fallback = '/',
): string {
    if (!raw || !raw.startsWith('/')) return fallback;

    const resolved = sameOriginUrl(raw, origin);
    if (!resolved) return fallback;

    const decoded = safeDecode(raw);
    if (decoded !== raw && !sameOriginUrl(decoded, origin)) return fallback;

    const result = `${resolved.pathname}${resolved.search}${resolved.hash}`;

    // Dot-segment removal can turn a same-origin input into a path that
    // starts with `//` (e.g. `/x/..//evil.com` -> `//evil.com`), which the
    // browser then reads as protocol-relative. Reject those, and as defence
    // in depth re-resolve the string we hand back and require our origin.
    if (result.startsWith('//') || result.startsWith('/\\')) return fallback;
    if (!sameOriginUrl(result, origin)) return fallback;

    return result;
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
