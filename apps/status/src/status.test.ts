import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkAll, type Results } from './check.ts';
import worker from './index.ts';
import { renderPage, statusOf } from './page.ts';
import type { Env } from './parts.ts';
import { forgetOld, load, save } from './store.ts';
import { testDb } from './test-db.ts';

const MINUTE = 60_000, DAY = 86_400_000;
const NOON = Date.UTC(2027, 0, 10, 12);
const UP: Results = { website: true, api: true, drawing: true, database: true };
const site = { SITE_NAME: 'QuickDraw', SITE_URL: 'https://site.test' };

let db: D1Database, sqlite: ReturnType<typeof testDb>['sqlite'];
beforeEach(() => { ({ db, sqlite } = testDb()); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

/** One check a minute: '.' is up, 'x' is a failed check of the database. */
async function run(checks: string, start = NOON) {
  let at = start;
  for (const c of checks) { await save(db, { ...UP, database: c === '.' }, at); at += MINUTE; }
  return { last: at - MINUTE, history: await load(db, at - MINUTE) };
}
const database = (s: ReturnType<typeof statusOf>) => s.parts.find(p => p.id === 'database')!;

it('one failed check is not an outage', async () => {
  const { history, last } = await run('..x..');
  expect(history.outages).toEqual([]);
  expect(statusOf(history, last).state).toBe('up');
  expect(database(statusOf(history, last)).uptime).toBe(1);
});

it('two failed checks are an outage from the first one on, until a check works', async () => {
  const down = await run('..xx');
  expect(down.history.outages).toEqual([{ part: 'database', startedAt: NOON + 2 * MINUTE, endedAt: null }]);
  expect(statusOf(down.history, down.last).state).toBe('down');
  expect(renderPage(site, down.history, down.last)).toContain('Down: Saved work');

  const again = await run('x.', NOON + 4 * MINUTE);
  expect(again.history.outages).toEqual([{ part: 'database', startedAt: NOON + 2 * MINUTE, endedAt: NOON + 5 * MINUTE }]);
  const status = statusOf(again.history, again.last);
  expect(status.state).toBe('up');
  expect(database(status).uptime).toBe(0.5); // 3 of 6
  expect(renderPage(site, again.history, again.last)).toContain('down for 3 min');
});

it('a part that never worked is down after two checks, and only once in the list', async () => {
  const { history } = await run('xxxx');
  expect(history.outages).toHaveLength(1);
  expect(history.days.find(d => d.part === 'database')).toMatchObject({ checks: 4, down: 4 });
});

it('an outage over midnight counts each failure on its own day', async () => {
  const { history, last } = await run('.xx', Date.UTC(2027, 0, 10, 23, 58));
  expect(history.days.filter(d => d.part === 'database')).toEqual([
    { part: 'database', day: '2027-01-10', checks: 2, down: 1 },
    { part: 'database', day: '2027-01-11', checks: 1, down: 1 },
  ]);
  expect(database(statusOf(history, last)).uptime).toBeCloseTo(1 / 3);
  expect(statusOf(history, last).state).toBe('down');
});

it('old checks are not shown as up', async () => {
  const { history, last } = await run('..');
  expect(statusOf(history, last + 5 * MINUTE).state).toBe('up');
  const late = last + 5 * MINUTE + 1;
  expect(statusOf(history, late).state).toBe('unknown');
  expect(renderPage(site, history, late)).toContain('No recent checks');
  expect(renderPage(site, history, late)).not.toContain('Everything is up');
});

it('does not say that an outage goes on when nothing was checked since', async () => {
  const { history, last } = await run('xx');
  expect(renderPage(site, history, last)).toContain('still down after 1 min');
  const late = renderPage(site, history, last + 6 * MINUTE);
  expect(late).not.toContain('still down');
  expect(late).toContain('down at the last check, and not known since then');
});

it('counts every failure when two runs overlap', async () => {
  const failed = { ...UP, database: false };
  await Promise.all([save(db, failed, NOON), save(db, failed, NOON + MINUTE)]);
  expect(statusOf(await load(db, NOON + MINUTE), NOON + MINUTE).state).toBe('down');
});

it('always lists an outage that goes on, however many came and went since', async () => {
  await run('xx');
  for (let i = 1; i <= 35; i++) sqlite.prepare('INSERT INTO outage VALUES (?, ?, ?)').run('api', NOON + i * DAY / 50, NOON + i * DAY / 50 + 1);
  const { outages } = await load(db, NOON + DAY);
  expect(outages).toHaveLength(31);
  expect(outages.at(-1)).toEqual({ part: 'database', startedAt: NOON, endedAt: null });
});

it('has every day as a table too, for people who cannot see the bars', async () => {
  const { history, last } = await run('.xx.');
  const page = renderPage(site, history, last);
  expect(page).toContain('<th scope="row">2027-01-10</th><td>100%</td><td>100%</td><td>100%</td><td>50.00%</td>');
  expect(page).toContain('<th scope="row">2027-01-09</th><td>No data</td>');
});

it('without any check it says so, and days without data are not good days', async () => {
  const empty = renderPage(site, await load(db, NOON), NOON);
  expect(empty).toContain('No recent checks');
  expect(empty).not.toContain('class="good"');
  const { history, last } = await run('..');
  expect(renderPage(site, history, last).match(/class="good"/g)).toHaveLength(4); // today, for each part
});

it('never rounds a day with a failure up to 100%', () => {
  const days = [{ part: 'api' as const, day: '2027-01-10', checks: 129_600, down: 1 }];
  expect(renderPage(site, { parts: [], days, outages: [] }, NOON)).toContain('99.99% up in 1 day<');
});

it('forgets what is older than 90 days, but not an outage that goes on', async () => {
  await run('xx.', NOON - 100 * DAY);
  sqlite.prepare('INSERT INTO outage VALUES (?, ?, ?)').run('api', NOON - 95 * DAY - 1, NOON - DAY); // began long ago, ended yesterday
  await run('xx', NOON - 95 * DAY);
  await forgetOld(db, NOON);
  const history = await load(db, NOON);
  expect(history.outages).toEqual([
    { part: 'database', startedAt: NOON - 95 * DAY, endedAt: null },
    { part: 'api', startedAt: NOON - 95 * DAY - 1, endedAt: NOON - DAY },
  ]);
  expect(sqlite.prepare('SELECT COUNT(*) AS n FROM day').get()).toEqual({ n: 0 });
});

it('puts the name and the address into the page as text', () => {
  const page = renderPage({ SITE_NAME: '<script>alert(1)</script>', SITE_URL: 'https://a.test/"onclick="x' }, { parts: [], days: [], outages: [] }, NOON);
  expect(page).not.toContain('<script');
  expect(page).not.toContain('"onclick=');
});

const env = () => ({ ...site, DB: db, API_URL: 'https://api.test/', WS_URL: 'https://ws.test' }) as Env;
/** `broken` holds the addresses that do not answer as they should */
function stubFetch(broken: Record<string, number | 'lost'> = {}) {
  const fetched = vi.fn(async (url: string) => {
    if (broken[url] === 'lost') throw new TypeError('network');
    return new Response('ok', { status: broken[url] ?? 200 });
  });
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

it('checks each address, and a lost connection or an error is a failure of that part only', async () => {
  const fetched = stubFetch({ 'https://api.test/health/database': 503, 'https://ws.test/health': 'lost' });
  expect(await checkAll(env())).toEqual({ website: true, api: true, drawing: false, database: false });
  expect(fetched.mock.calls.map(c => c[0])).toEqual(['https://site.test/', 'https://api.test/health', 'https://ws.test/health', 'https://api.test/health/database']);
});

it('runs on its schedule and answers as a page and as JSON', async () => {
  vi.useFakeTimers({ now: NOON });
  stubFetch();
  await worker.scheduled({ scheduledTime: NOON, cron: '* * * * *', noRetry() {} }, env());
  const get = (path: string, method = 'GET') => worker.fetch(new Request(`https://status.test${path}`, { method }) as never, env());
  const page = await get('/');
  expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
  expect(await page.text()).toContain('Everything is up');
  expect(await (await get('/status.json')).json()).toMatchObject({ state: 'up', checkedAt: '2027-01-10T12:00:00.000Z', parts: [{ id: 'website', state: 'up', uptime: 1 }, {}, {}, {}], days: [{ day: '2027-01-10', checks: 1, down: 0 }, {}, {}, {}], outages: [] });
  expect((await get('/nothing')).status).toBe(404);
  expect((await get('/', 'POST')).status).toBe(405);
});

it('says that it does not know when its own database is away', async () => {
  vi.useFakeTimers({ now: NOON + DAY }); // later than what the test before left in memory
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const broken = { ...env(), DB: { prepare: () => ({ bind: () => ({}) }), batch: async () => { throw new Error('away'); } } } as unknown as Env;
  const page = await worker.fetch(new Request('https://status.test/') as never, broken);
  expect(page.status).toBe(200);
  expect(await page.text()).toContain('No recent checks');
});
