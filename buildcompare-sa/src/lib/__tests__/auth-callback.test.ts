/**
 * @jest-environment node
 */
/**
 * The OAuth / magic-link callback must never redirect off-site through an
 * untrusted `next` parameter (open redirect, e.g. `next=@evil.com` turns
 * `${origin}${next}` into `https://app.example@evil.com`).
 */

const exchangeCodeForSession = jest.fn().mockResolvedValue({ error: null });
jest.mock('../../utils/supabase/server', () => ({
    createClient: async () => ({ auth: { exchangeCodeForSession } }),
}));

import { GET } from '../../app/auth/callback/route';

const ORIGIN = 'https://app.buildcompare.test';

async function redirectFor(next: string | null, headers: Record<string, string> = {}) {
    const url = new URL('/auth/callback', ORIGIN);
    url.searchParams.set('code', 'abc');
    if (next !== null) url.searchParams.set('next', next);
    const res = await GET(new Request(url, { headers }));
    return res.headers.get('location');
}

describe('GET /auth/callback — next param', () => {
    it.each([
        '@evil.com',
        '//evil.com',
        '/\\evil.com',
        'https://evil.com',
        '/%2F/evil.com',
        '.evil.com',
    ])('rejects %j and lands on the app root', async (next) => {
        const location = await redirectFor(next);
        expect(location).toBe(`${ORIGIN}/`);
        expect(new URL(location!).host).toBe('app.buildcompare.test');
    });

    it('keeps a same-origin path', async () => {
        expect(await redirectFor('/dashboard?tab=boq')).toBe(`${ORIGIN}/dashboard?tab=boq`);
    });

    it('defaults to the root when next is absent', async () => {
        expect(await redirectFor(null)).toBe(`${ORIGIN}/`);
    });

    it('cannot be combined with x-forwarded-host to leave the forwarded host', async () => {
        const location = await redirectFor('@evil.com', { 'x-forwarded-host': 'app.buildcompare.test' });
        expect(new URL(location!).host).toBe('app.buildcompare.test');
    });
});
