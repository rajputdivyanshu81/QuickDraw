// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { reportErrors } from './error-reports';

const send = vi.fn(async (..._args: [string, RequestInit]) => new Response('{}'));
let stop = () => {};
beforeEach(() => { send.mockClear(); vi.stubGlobal('fetch', send); stop = reportErrors('https://public@sentry.example/1'); });
afterEach(() => { stop(); vi.unstubAllGlobals(); });

const fail = (error: unknown) => window.dispatchEvent(new ErrorEvent('error', { error }));
const at = (error: Error, file: string) => Object.assign(error, { stack: `${error.name}: ${error.message}\n    at draw (${file}:1:2)` });
const reports = () => send.mock.calls.map(([, init]) => String(init.body));
const pause = () => new Promise(done => setTimeout(done, 300));

it('sends an error without what somebody typed, and without the address of the page', async () => {
    history.pushState(null, '', '/canvas/ZQX7-board?key=ZQX7#ZQX7');
    localStorage.setItem('ai', 'ZQX7');
    fail(at(new Error('no "ZQX7"'), 'https://quick-draw-ai.vercel.app/_next/static/chunks/app/canvas/page-1a.js'));
    await vi.waitFor(() => expect(reports()).toHaveLength(1), 10_000);
    const report = JSON.parse(reports()[0]!.split('\n')[2]!);
    expect(report).toMatchObject({ message: 'Error: no …', tags: { service: 'quickdraw-site', page: 'canvas' }, sdk: { settings: { infer_ip: 'never' } } });
    expect(report.exception.values[0].stacktrace.frames[0].filename).toBe('_next/static/chunks/app/canvas/page-1a.js');
    expect(reports()[0]).not.toContain('ZQX7');
    expect(send.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
}, 15_000);

it('leaves out errors of extensions, things that are no error, and more than five in an hour', async () => {
    fail(at(new Error('a'), 'chrome-extension://abc/x.js'));
    fail(null);
    await pause();
    expect(reports()).toEqual([]);
    for (let i = 0; i < 20; i++) fail(at(new Error('x'.repeat(i + 1)), 'https://site.example/_next/static/chunks/a.js'));
    await vi.waitFor(() => expect(reports()).toHaveLength(5));
    await pause();
    expect(reports()).toHaveLength(5);
});
