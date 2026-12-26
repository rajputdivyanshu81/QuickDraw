import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { Span } from '@opentelemetry/api';

/** Something the server is doing for someone: one request, or one message on a WebSocket. */
export interface Work {
    /** Ours, never one that came with the request: a stranger can write anything there. */
    id: string;
    /** The pattern of the route or the kind of message. Never what somebody typed. */
    name: string | null;
    failed: boolean;
    span: Span | null;
}

const current = new AsyncLocalStorage<Work>();

export const currentWork = () => current.getStore() ?? null;
export const newWork = (): Work => ({ id: randomUUID(), name: null, failed: false, span: null });
export const during = <T>(work: Work, run: () => T): T => current.run(work, run);
