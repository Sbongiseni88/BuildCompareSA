import { type NextRequest } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'

export async function middleware(request: NextRequest) {
    return await updateSession(request)
}

export const config = {
    matcher: [
        /*
         * Match every request path EXCEPT the exclusions below.
         *
         * This list matters more than it looks: `updateSession` now redirects
         * unauthenticated requests to /login, so anything reachable from here
         * that a signed-out browser must still fetch has to be excluded — or it
         * silently receives a 307 to an HTML login page instead of its content.
         *
         * Exclusions and why:
         *  - _next/static, _next/image  build output and the image optimizer
         *  - api                        route handlers gate themselves via
         *                               requireUser() (src/lib/api-auth.ts);
         *                               running middleware here would add
         *                               latency and can time out the 120s
         *                               streaming BoQ processor
         *  - favicon.ico, manifest.json, sw.js, offline.html
         *                               PWA surface. The browser fetches the
         *                               manifest and registers the service
         *                               worker with no credentials and refuses
         *                               a redirected script, so gating these
         *                               broke "Add to home screen" and offline
         *                               support with a bare JSON syntax error.
         *  - robots.txt, sitemap.xml    crawlers are anonymous by definition;
         *                               redirecting them to /login delists the
         *                               marketing surface
         *  - static file extensions     public/ assets, fonts, sourcemaps
         */
        '/((?!_next/static|_next/image|api|favicon\\.ico|manifest\\.json|sw\\.js|offline\\.html|robots\\.txt|sitemap\\.xml|images/|documents/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|json|txt|xml|webmanifest|css|map|woff|woff2|ttf|eot)$).*)',
    ],
}
