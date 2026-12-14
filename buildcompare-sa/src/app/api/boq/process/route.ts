/**
 * Streaming BOQ Processor
 *
 * Accepts a file upload, processes it in stages, and streams
 * progress events back to the client as NDJSON.
 *
 * Stages:
 *   1. upload        — File received
 *   2. extract       — Data extraction from PDF/Excel
 *   3. analyze       — AI analysis of document content
 *   4. deduplicate   — Normalize + merge duplicate items
 *   5. pricing       — Batch price lookups (parallel)
 *   6. labour        — Labour cost estimation
 *   7. complete      — Final results
 */

import { NextRequest } from 'next/server';
import { requireUser } from '@/lib/api-auth';
import { checkRateLimit, getRateLimitHeaders } from '@/lib/rate-limit';

export const maxDuration = 120; // Allow 2 min for large BOQs

export async function POST(req: NextRequest) {
    // This handler holds a connection for up to 2 minutes and spends the
    // server's DeepSeek credit. Both make it a resource-exhaustion lever, so
    // it is gated and rate limited before any body parsing happens.
    const auth = await requireUser();
    if (!auth.ok) return auth.response;

    const rateLimitResult = checkRateLimit(auth.user.id, 'scraping');
    if (!rateLimitResult.success) {
        return new Response(
            JSON.stringify({ stage: 'error', progress: 0, message: 'Rate limit exceeded. Please wait before retrying.' }),
            { status: 429, headers: { 'Content-Type': 'application/x-ndjson', ...getRateLimitHeaders(rateLimitResult) } }
        );
    }

    const formData = await req.formData();

    // The parser credential is server-owned. A client-supplied `deepseek_key`
    // is stripped unconditionally: honouring it would let a caller choose
    // which key the downstream parser bills, and let them probe our config.
    formData.delete('deepseek_key');
    const key = process.env.deepseek_api || process.env.DEEPSEEK_API_KEY || '';
    if (key) {
        formData.append('deepseek_key', key);
    }

    // boq_parser.py only ships with the scraper microservice — the remote ECS
    // image does not include it yet, so SCRAPER_URL is deliberately NOT used
    // here. Point BOQ_PARSER_URL at a deployed parser when one exists.
    const scraperUrl =
        process.env.BOQ_PARSER_URL ||
        process.env.LOCAL_SCRAPER_URL ||
        'http://127.0.0.1:8001';
    
    try {
        console.log("⚡ Proxying BOQ extraction to high-speed Python scraper pipeline...");
        const res = await fetch(`${scraperUrl}/boq/extract`, {
            method: 'POST',
            body: formData,
        });

        if (!res.ok) {
            // Log the full downstream body server-side, but never relay it:
            // it can carry the parser's internal paths, host, and stack trace.
            const errBody = await res.text();
            console.error(`BOQ parser returned ${res.status}: ${errBody}`);
            throw new Error(`The BoQ parser rejected this document (upstream status ${res.status}).`);
        }

        return new Response(res.body, {
            headers: {
                'Content-Type': 'application/x-ndjson',
                'Cache-Control': 'no-cache',
                'X-Content-Type-Options': 'nosniff',
            },
        });
    } catch (error: unknown) {
        // `scraperUrl` and any fetch/DNS detail stay server-side. The client
        // gets a stable, non-revealing message.
        console.error('BOQ Extraction Proxy Error:', error, `(target: ${scraperUrl})`);
        const message = error instanceof Error && error.message.startsWith('The BoQ parser')
            ? error.message
            : 'The BoQ parsing service is unavailable. Please try again shortly.';
        return new Response(
            JSON.stringify({ stage: 'error', progress: 0, message }), {
            status: 502,
            headers: { 'Content-Type': 'application/x-ndjson' }
        });
    }
}
