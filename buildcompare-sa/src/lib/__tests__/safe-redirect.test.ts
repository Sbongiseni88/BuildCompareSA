import { resolveSafeNextPath } from '@/lib/safe-redirect';

const ORIGIN = 'https://app.buildcompare.test';

describe('resolveSafeNextPath', () => {
    describe('rejects off-site targets (falls back to /)', () => {
        it.each([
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
        ])('%s: %p', (_label, raw) => {
            expect(resolveSafeNextPath(raw, ORIGIN)).toBe('/');
        });
    });

    it.each([
        ['empty string', ''],
        ['null', null],
        ['undefined', undefined],
    ])('falls back for %s', (_label, raw) => {
        expect(resolveSafeNextPath(raw, ORIGIN)).toBe('/');
    });

    it('allows a same-origin path and keeps query and hash', () => {
        expect(resolveSafeNextPath('/dashboard?x=1', ORIGIN)).toBe('/dashboard?x=1');
        expect(resolveSafeNextPath('/projects/42#materials', ORIGIN)).toBe('/projects/42#materials');
    });

    it('uses a custom fallback when given', () => {
        expect(resolveSafeNextPath('//evil.com', ORIGIN, '/dashboard')).toBe('/dashboard');
    });
});
