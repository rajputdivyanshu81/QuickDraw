import type { NextFunction, Request, Response } from 'express';
import { AccountDeletedError } from '@repo/db/user-sync';

export class HttpError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

type Handler = (req: Request, res: Response) => Promise<unknown>;

/** Express 4 ignores rejected promises. Only HttpError messages reach the caller. */
export const handle = (fn: Handler) => async (req: Request, res: Response, _next: NextFunction) => {
    try {
        res.json(await fn(req, res));
    } catch (e) {
        if (e instanceof HttpError) {
            res.status(e.status).json({ message: e.message });
            return;
        }
        if (e instanceof AccountDeletedError) {
            res.status(410).json({ message: 'This account was deleted' });
            return;
        }
        console.error('Request failed:', e);
        res.status(500).json({ message: 'Something went wrong' });
    }
};

export const userIdOf = (req: Request) => (req as Request & { userId: string }).userId;

export function parse<T>(
    schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
    input: unknown
): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpError(400, 'Incorrect inputs');
    return result.data;
}

/** A row id from the address. Anything else is treated as a row that does not exist. */
export function rowId(text: string | undefined, notFound: string): number {
    const id = Number(text);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpError(404, notFound);
    return id;
}
