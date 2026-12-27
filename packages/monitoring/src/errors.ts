/**
 * Error reports for Sentry, for the servers and for the site. The library is only used to build and send the
 * envelope. Its clients would collect requests, headers, addresses and variables by themselves, and from version 11 they
 * do so unless each is turned off. So a report has what is written here, and nothing else.
 */
import { createEventEnvelope, createTransport, getEnvelopeEndpointWithUrlEncodedAuth, makeDsn, SDK_VERSION, uuid4 } from '@sentry/core';
import type { CleanLog } from '@repo/common/clean';

export interface Reporter {
    /** `tags` must be words of ours. `text`: what our code wrote about it. */
    send(log: CleanLog, tags: Record<string, string>): void;
    flush(ms: number): Promise<void>;
}

/** The free plan has a few thousand reports a month, and one broken thing can fail thousands of times an hour. */
const AGAIN_MS = 10 * 60_000;
const PER_HOUR = 30;

export function createReporter(address: string, { platform, environment, release, perHour = PER_HOUR, now = Date.now }: {
    platform: 'node' | 'javascript';
    environment?: string;
    release?: string;
    perHour?: number;
    now?: () => number;
}): Reporter | null {
    const dsn = makeDsn(address);
    if (!dsn) return null;
    const url = getEnvelopeEndpointWithUrlEncodedAuth(dsn);
    const transport = createTransport({ recordDroppedEvent() {} }, async request => {
        const answer = await fetch(url, {
            method: 'POST', body: request.body as BodyInit, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000)
        });
        // So that it can wait when Sentry asks for that
        return { statusCode: answer.status, headers: { 'x-sentry-rate-limits': answer.headers.get('x-sentry-rate-limits'), 'retry-after': answer.headers.get('retry-after') } };
    });

    const sentAt = new Map<string, number>();
    const lastHour: number[] = [];
    function isTooMuch(kind: string): boolean {
        const time = now();
        for (const [key, at] of sentAt) if (time - at >= AGAIN_MS) sentAt.delete(key);
        while (lastHour.length && time - lastHour[0]! >= 60 * 60_000) lastHour.shift();
        if (sentAt.has(kind) || lastHour.length >= perHour) return true;
        sentAt.set(kind, time);
        lastHour.push(time);
        return false;
    }

    return {
        send({ text, error }, tags) {
            const place = error?.frames.find(f => !f.file.startsWith('node') && f.file !== 'elsewhere') ?? error?.frames[0];
            // What is the same problem. Numbers in a text change from one time to the next.
            const kind = [error?.name ?? 'log', error?.code ?? '', place ? `${place.file}:${place.line}` : '', text.replace(/\d+/g, '0').slice(0, 120)];
            if (isTooMuch(kind.join('|'))) return;
            void transport.send(createEventEnvelope({
                event_id: uuid4(), timestamp: now() / 1000, platform, level: 'error', environment, release, tags,
                fingerprint: kind,
                // Sentry would keep the address the report came from, which on the site is that of a person
                sdk: { name: 'quickdraw', version: SDK_VERSION, settings: { infer_ip: 'never' } },
                ...(error ? {
                    message: text,
                    exception: {
                        values: [{
                            type: error.name, value: error.message,
                            // Sentry wants the last call at the end
                            stacktrace: { frames: error.frames.map(f => ({ filename: f.file, function: f.fn ?? '?', lineno: f.line, colno: f.column, in_app: !f.file.startsWith('node') && f.file !== 'elsewhere' })).reverse() }
                        }]
                    }
                } : { message: text })
            }, dsn)).then(undefined, () => {});
        },
        flush: async ms => { await transport.flush(ms); }
    };
}
