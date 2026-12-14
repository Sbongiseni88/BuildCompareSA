import { resolveSafeNextPath } from '@/lib/safe-redirect';

const ORIGIN = 'https://app.buildcompare.test';

const OFF_SITE: [string, string][] = [
    ['backslash host', '/\\evil.com'],
    ['encoded tab before second slash', '/%09/evil.com'],
    ['literal tab before second slash', '/\t/evil.com'],
    ['protocol-relative', '//evil.com'],
    ['absolute URL', 'https://evil.com'],
    ['userinfo-style', '@evil.com'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['encoded protocol-relative', '/%2F/evil.com'],
    ['dot segment then //', '/.//evil.com'],
    ['dot-dot then //', '/..//evil.com'],
    ['segment, dot-dot, //', '/x/..//evil.com'],
    ['real route, dot-dot, //', '/dashboard/..//evil.com'],
    ['double dot-dot then //', '/x/../..//evil.com'],
    ['encoded dot-dot then //', '/%2e%2e//evil.com'],
    ['mixed encoded dot-dot then //', '/x/.%2e//evil.com'],
    ['dot-dot then backslash', '/../\\evil.com'],
    ['dot-dot then double backslash', '/x/..\\\\evil.com'],
    // Normalisation turns these into an encoded //host or /\host path.
    ['dot-dot leaves encoded slash', '/x/../%2F/evil.com'],
    ['encoded dot-dot leaves encoded slash', '/%2e./%2Fevil.com'],
    ['dot leaves encoded backslash', '/./%5Cevil.com'],
];

const NOT_A_PATH: [string, unknown][] = [
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['number', 42],
    ['object with toString', { toString: () => '//evil.com' }],
    ['array', ['/dashboard']],
];

const ALLOWED: [string, string][] = [
    ['/dashboard?x=1', '/dashboard?x=1'],
    ['/projects/42#materials', '/projects/42#materials'],
];

describe('resolveSafeNextPath', () => {
    it.each(OFF_SITE)('rejects %s: %p', (_label, raw) => {
        expect(resolveSafeNextPath(raw, ORIGIN)).toBe('/');
    });

    it.each(NOT_A_PATH)('falls back for %s', (_label, raw) => {
        expect(resolveSafeNextPath(raw, ORIGIN)).toBe('/');
    });

    it.each(ALLOWED)('allows same-origin %p and keeps query and hash', (raw, expected) => {
        expect(resolveSafeNextPath(raw, ORIGIN)).toBe(expected);
    });

    it('uses a custom fallback when given', () => {
        expect(resolveSafeNextPath('//evil.com', ORIGIN, '/dashboard')).toBe('/dashboard');
    });

    it('is idempotent: feeding the output back returns it unchanged', () => {
        const inputs: unknown[] = [
            ...OFF_SITE.map(([, raw]) => raw),
            ...NOT_A_PATH.map(([, raw]) => raw),
            ...ALLOWED.map(([raw]) => raw),
        ];
        for (const raw of inputs) {
            const once = resolveSafeNextPath(raw, ORIGIN);
            expect(resolveSafeNextPath(once, ORIGIN)).toBe(once);
        }
    });
});
