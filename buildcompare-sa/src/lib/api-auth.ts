/**
 * API route authentication guard.
 *
 * Every route under `src/app/api` handles either paid AI inference, live
 * retailer scraping, or tenant BoQ data. All three are privileged: an
 * unauthenticated caller could previously burn DeepSeek/Groq credits, drive
 * traffic at retailer sites under our IP reputation, and hold a 120s
 * connection open per request.
 *
 * The page middleware deliberately does NOT match `/api` (it would add
 * latency to streaming responses and time out on long BoQ runs), so route
 * handlers MUST gate themselves. This module is that gate.
 *
 * Usage — the first lines of every handler:
 *
 *     const auth = await requireUser();
 *     if (!auth.ok) return auth.response;
 *     // auth.user.id is now a verified caller
 *
 * `getUser()` is used rather than `getSession()` on purpose: getSession
 * trusts the cookie payload as-is, while getUser revalidates the JWT against
 * the Supabase auth server, so a forged or expired cookie is rejected.
 */

import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/utils/supabase/server';

export type AuthResult =
    | { ok: true; user: User }
    | { ok: false; response: NextResponse };

/** 401 body shape, kept identical across routes so the client can branch on it. */
function unauthorized(reason: string): NextResponse {
    return NextResponse.json(
        { error: 'Authentication required.', reason },
        { status: 401 },
    );
}

/**
 * Resolve the calling user from the request cookies, or return a ready-made
 * 401 response. Never throws — a misconfigured environment fails closed.
 */
export async function requireUser(): Promise<AuthResult> {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
        // Fail CLOSED. An unconfigured deployment must not become an open
        // proxy to the paid AI providers.
        console.error('[api-auth] Supabase env missing — refusing request.');
        return { ok: false, response: unauthorized('auth_unavailable') };
    }

    try {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.getUser();

        if (error || !data?.user) {
            return { ok: false, response: unauthorized('no_valid_session') };
        }

        return { ok: true, user: data.user };
    } catch (err) {
        console.error('[api-auth] getUser threw — refusing request:', err);
        return { ok: false, response: unauthorized('auth_error') };
    }
}
