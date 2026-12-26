import type { Express, NextFunction, Request, Response } from 'express';
import { isMonitored, watchRequest } from '@repo/monitoring';

interface Layer {
    regexp: RegExp;
    keys: { name: string | number }[];
    handle: { stack?: Layer[] };
    route?: { path: unknown; methods: Record<string, boolean> };
}

interface Known { method: string; path: RegExp; pattern: string }

/** For addresses we do not have. One word for all of them, or a stranger could fill the metrics. */
export const OTHER = 'other';
const PLAIN = /^(?:\/:?[\w.-]+)*\/?$/;

/** Express 4 keeps only a regular expression of where a router sits. This is the pattern it was made from. */
function mountOf({ regexp, keys }: Layer): string | null {
    if ((regexp as RegExp & { fast_slash?: boolean }).fast_slash) return '';
    let key = 0;
    const pattern = regexp.source
        .replace(/^\^/, '').replace('\\/?(?=\\/|$)', '')
        .replace(/\(\?:\\\/\(\[\^\\?\/\]\+\?\)\)/g, () => `/:${keys[key++]?.name}`)
        .replaceAll('\\/', '/').replaceAll('\\.', '.').replaceAll('\\-', '-');
    return PLAIN.test(pattern) ? pattern : null;
}

function* routesIn(stack: Layer[], mount: string): Generator<Known> {
    for (const layer of stack) {
        if (layer.route) {
            const pattern = (mount + String(layer.route.path)).replace(/(?<=.)\/$/, '');
            if (!PLAIN.test(pattern)) continue;
            const path = new RegExp(`^${pattern.replaceAll('.', '\\.').replace(/:\w+/g, '[^/]+').replace(/\/$/, '')}/?$`, 'i');
            for (const method of Object.keys(layer.route.methods)) yield { method: method.toUpperCase(), path, pattern };
        } else if (layer.handle.stack) {
            const at = mountOf(layer);
            if (at !== null) yield* routesIn(layer.handle.stack, mount + at);
        }
    }
}

/** Every route of the server, in the order in which Express tries them. */
export const routesOf = (app: Express): Known[] => [...routesIn((app as unknown as { _router: { stack: Layer[] } })._router.stack, '')];

/** The pattern and not the address: that can hold ids, names of boards, and tokens. */
export function routeFor(routes: Known[], method: string, url: string): string {
    const path = url.split('?')[0]!, asked = method === 'HEAD' ? 'GET' : method;
    return routes.find(r => r.method === asked && r.path.test(path))?.pattern ?? OTHER;
}

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];
/** What is written down when the browser left before the answer. nginx calls it that too. */
const LEFT = 499;

/** Has to be the first thing the app uses. Does nothing when nobody watches. */
export function watchRequests(app: Express): void {
    if (!isMonitored()) return;
    let routes: Known[] | undefined;
    app.use((req: Request, res: Response, next: NextFunction) => {
        // Browsers ask these by themselves before a real request. They would only hide how long the real ones take.
        if (req.method === 'OPTIONS') return next();
        // Not earlier, because the routes are added after this
        routes ??= routesOf(app);
        const work = watchRequest(METHODS.includes(req.method) ? req.method : OTHER, routeFor(routes, req.method, req.url));
        res.once('close', () => work.done(res.writableFinished ? res.statusCode : LEFT));
        work.run(next);
    });
}

/**
 * Has to be the last thing the app uses. For what a route did not catch, and for requests that Express cannot read.
 * Express would write the error to the log as it is, and errors about JSON repeat a part of the body.
 */
export function answerBroken(error: unknown, _req: Request, res: Response, next: NextFunction): void {
    const { status: given } = (error ?? {}) as { status?: unknown };
    const status = typeof given === 'number' && given >= 400 && given < 600 ? given : 500;
    if (status >= 500) console.error('A route failed:', error);
    if (res.headersSent) {
        next(error);
        return;
    }
    res.status(status).json({
        message: status >= 500 ? 'Something went wrong' : status === 413 ? 'This is too large to send' : 'This request could not be read'
    });
}
