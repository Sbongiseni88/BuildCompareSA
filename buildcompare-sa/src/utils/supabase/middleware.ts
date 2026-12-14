import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    })

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

    if (!supabaseUrl || !supabaseAnonKey) {
        console.error('❌ Supabase environment variables are missing in middleware!')
        return supabaseResponse
    }

    const supabase = createServerClient(
        supabaseUrl,
        supabaseAnonKey,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    )
                    supabaseResponse = NextResponse.next({
                        request,
                    })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    // IMPORTANT: Avoid writing any logic between createServerClient and
    // supabase.auth.getUser(). A simple mistake could make it very hard to debug
    // issues with users being randomly logged out.

    const {
        data: { user },
    } = await supabase.auth.getUser()

    // Route protection. Every page in this app renders tenant data that RLS
    // scopes to auth.uid(), so an anonymous visitor previously got the full
    // dashboard chrome populated with nothing — and now that the API routes
    // are gated, would get a wall of 401s instead. Send them to /login.
    if (!user && !isPublicPath(request.nextUrl.pathname)) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        // Preserve where they were headed so login can bounce them back.
        url.searchParams.set('next', request.nextUrl.pathname)
        return NextResponse.redirect(url)
    }

    return supabaseResponse
}

/**
 * Paths reachable without a session: the auth flow itself, plus anything a
 * signed-out user needs to get in. Note `/api` never reaches this middleware
 * (see the matcher in src/middleware.ts) — those routes gate themselves via
 * `requireUser()` in src/lib/api-auth.ts.
 */
const PUBLIC_PATH_PREFIXES = [
    '/login',
    '/signup',
    '/forgot-password',
    '/auth',
] as const

function isPublicPath(pathname: string): boolean {
    return PUBLIC_PATH_PREFIXES.some(
        (p) => pathname === p || pathname.startsWith(`${p}/`),
    )
}
