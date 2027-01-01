import { randomBytes } from 'node:crypto';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { COOKIE, personOf } from '../pretend-clerk/person.mjs';
import type { Stack } from '../stack/servers';

/** The addresses that the servers have too. global-setup.ts checked them. */
export const addresses = () => ({ database: process.env.E2E_DATABASE_URL!, redis: process.env.E2E_REDIS_URL! });
export const stack = () => JSON.parse(process.env.E2E_STACK!) as Stack;

/** The messages of the drawing server that this page got, and which server it is. */
export interface Socket { url: string; got: { type: string; [key: string]: unknown }[] }
const sockets = new WeakMap<Page, Socket[]>();
/** The newest connection to a drawing server. */
export const socketOf = (page: Page) => sockets.get(page)!.at(-1);

const errors = new WeakMap<Page, string[]>();
/** What the page wrote in the console as an error. A refused request is one too, so only some tests want none. */
export const consoleErrors = (page: Page) => errors.get(page)!;

export interface Fixtures {
    /**
     * Opens a browser for somebody who is logged in. The first person gets the first copy of the servers, the second
     * the second, and so on. `ws` is another drawing server for them.
     */
    person: (name: string, ws?: string) => Promise<Page>;
    /** Opens a browser for somebody who is not logged in. */
    visitor: (ws?: string) => Promise<Page>;
    /** The id that somebody logs in with. New for each test, so no test meets the limits or teams of another. */
    idOf: (name: string) => string;
}

export const test = base.extend<Fixtures>({
    idOf: async ({}, use) => {
        const run = randomBytes(4).toString('hex');
        await use(name => `e2e_${name}_${run}`);
    },
    visitor: async ({ browser }, use) => {
        const { site, http, ws } = stack();
        const crashes: string[] = [], contexts: BrowserContext[] = [];
        let opened = 0;
        await use(async drawing => {
            const copy = opened++;
            const context = await browser.newContext({ baseURL: site }), drawingServer = drawing ?? ws[copy % ws.length]!;
            contexts.push(context);
            await context.addInitScript(servers => Object.assign(globalThis, { E2E_SERVERS: servers }), { http: http[copy % http.length], ws: drawingServer });
            const page = await context.newPage();
            const own: Socket[] = [], written: string[] = [];
            sockets.set(page, own);
            errors.set(page, written);
            page.on('websocket', socket => {
                // A call with the AI interviewer has one too
                if (!socket.url().startsWith(drawingServer)) return;
                const known: Socket = { url: socket.url(), got: [] };
                own.push(known);
                socket.on('framereceived', ({ payload }) => known.got.push(JSON.parse(String(payload))));
            });
            page.on('console', message => { if (message.type() === 'error') written.push(`${message.text()} (${message.location().url})`); });
            page.on('pageerror', error => { crashes.push(String(error.stack)); });
            return page;
        });
        // Otherwise they stay open and connected during all the other tests
        await Promise.all(contexts.map(context => context.close()));
        expect(crashes, 'errors in the code of the pages').toEqual([]);
    },
    person: async ({ visitor, idOf }, use) => {
        await use(async (name, ws) => {
            const page = await visitor(ws);
            await page.context().addCookies([{ name: COOKIE, value: idOf(name), url: stack().site }]);
            return page;
        });
    }
});

/** What the others see. */
export const nameOf = (id: string) => personOf(id).fullName;

export { expect };
