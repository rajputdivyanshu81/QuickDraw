import { checkAll } from './check.ts';
import { renderPage, statusOf } from './page.ts';
import type { Env } from './parts.ts';
import { forgetOld, load, save, type History } from './store.ts';

/** Many people look when something is down. Each copy of this Worker reads the database once in this time. */
const KEEP_MS = 20_000;
const NOTHING: History = { parts: [], days: [], outages: [] };

let kept: { at: number; history: Promise<History> } | undefined;

function historyOf(env: Env, now: number): Promise<History> {
  if (!kept || now - kept.at >= KEEP_MS) {
    const history = load(env.DB, now).catch(e => {
      console.error('Could not read the history:', e instanceof Error ? e.message : e);
      kept = undefined;
      return NOTHING; // shown as "No recent checks"
    });
    kept = { at: now, history };
  }
  return kept.history;
}

const HEADERS = {
  'cache-control': 'public, max-age=20',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

export default {
  async scheduled(event, env) {
    const results = await checkAll(env);
    await save(env.DB, results, event.scheduledTime);
    const at = new Date(event.scheduledTime);
    if (at.getUTCHours() === 3 && at.getUTCMinutes() === 7) await forgetOld(env.DB, event.scheduledTime);
  },

  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    const { pathname } = new URL(request.url);
    const now = Date.now();
    if (pathname === '/') {
      const page = renderPage(env, await historyOf(env, now), now);
      return new Response(page, { headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8' } });
    }
    if (pathname === '/status.json') {
      const history = await historyOf(env, now);
      const { state, checkedAt, parts } = statusOf(history, now);
      const iso = (at: number | null) => at === null ? null : new Date(at).toISOString();
      const body = {
        state,
        checkedAt: iso(checkedAt),
        parts: parts.map(({ id, name, state, uptime }) => ({ id, name, state, uptime })),
        days: history.days,
        outages: history.outages.map(o => ({ part: o.part, startedAt: iso(o.startedAt), endedAt: iso(o.endedAt) })),
      };
      return Response.json(body, { headers: { ...HEADERS, 'access-control-allow-origin': '*' } });
    }
    return new Response('Not found', { status: 404, headers: HEADERS });
  },
} satisfies ExportedHandler<Env>;
