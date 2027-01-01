import { PARTS, type Env, type PartId } from './parts.ts';
import { lastDays, type Day, type History, type Outage } from './store.ts';

/** Without a check for this long we do not know how things are, and say so. */
const STALE_MS = 5 * 60_000;
/** From this part of a day on, it is shown as a bad day and not only as a day with a problem. */
const BAD_DAY = 0.05;

export type State = 'up' | 'down' | 'unknown';
export interface Status {
  state: State;
  checkedAt: number | null;
  parts: { id: PartId; name: string; about: string; state: State; uptime: number | null; days: number }[];
}

export function statusOf(history: History, now: number): Status {
  const parts = PARTS.map(({ id, name, about }) => {
    const part = history.parts.find(p => p.id === id);
    const state: State = !part || now - part.checkedAt > STALE_MS ? 'unknown' : part.up ? 'up' : 'down';
    const days = history.days.filter(d => d.part === id);
    const checks = days.reduce((sum, d) => sum + d.checks, 0);
    const down = days.reduce((sum, d) => sum + d.down, 0);
    return { id, name, about, state, uptime: checks ? 1 - down / checks : null, days: days.length };
  });
  const state = (['down', 'unknown'] as const).find(s => parts.some(p => p.state === s)) ?? 'up';
  return { state, checkedAt: history.parts.length ? Math.min(...history.parts.map(p => p.checkedAt)) : null, parts };
}

export const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Rounded down, so that 100% really means no failed check. */
const percent = (part: number) => `${(Math.floor(part * 10_000 + 1e-6) / 100).toFixed(part === 1 ? 0 : 2)}%`;
const time = (at: number) => {
  const iso = new Date(at).toISOString();
  return `<time datetime="${iso}">${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC</time>`;
};
function lasting(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

const WORD: Record<State, string> = { up: 'Up', down: 'Down', unknown: 'Not known' };
const ICON: Record<State, string> = {
  up: '<path d="M4 10.5 8.5 15 16 5.5"/>',
  down: '<path d="M5 5l10 10M15 5 5 15"/>',
  unknown: '<path d="M5 10h10"/>',
};
const icon = (state: State) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICON[state]}</svg>`;

function bar(day: string, data: Day | undefined): string {
  if (!data) return `<i title="${day}: no data"></i>`;
  const failed = data.down / data.checks;
  const kind = !data.down ? 'good' : failed < BAD_DAY ? 'some' : 'bad';
  return `<i class="${kind}" title="${day}: ${percent(1 - failed)} up"></i>`;
}

const OTHERS = [
  ['Signing in (Clerk)', 'https://status.clerk.com'],
  ['Video calls (Stream)', 'https://status.getstream.io'],
  ['AI voice (LiveKit)', 'https://status.livekit.io'],
] as const;

export function renderPage(env: Pick<Env, 'SITE_NAME' | 'SITE_URL'>, history: History, now: number): string {
  const { state, checkedAt, parts } = statusOf(history, now);
  const site = escape(env.SITE_NAME);
  const broken = parts.filter(p => p.state === 'down').map(p => p.name);
  const headline = state === 'up' ? 'Everything is up'
    : state === 'unknown' ? 'No recent checks'
    : broken.length === PARTS.length ? 'Everything is down' : `Down: ${broken.join(', ')}`;
  const days = lastDays(now);
  const nameOf = (id: PartId) => PARTS.find(p => p.id === id)?.name ?? id;
  const byDay = new Map(history.days.map(d => [`${d.part} ${d.day}`, d]));

  const stillDown = (o: Outage) => parts.find(p => p.id === o.part)?.state === 'down'
    ? `still down after ${lasting(now - o.startedAt)}` : 'down at the last check, and not known since then';
  const cell = (d: Day | undefined) => d ? percent(1 - d.down / d.checks) : 'No data';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="60">
<meta name="color-scheme" content="dark light">
<meta name="description" content="Is ${site} up? Checked every minute.">
<title>${state === 'up' ? '' : `${escape(headline)} · `}${site} status</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Ccircle cx='10' cy='10' r='9' fill='%23${state === 'up' ? '2f9e94' : state === 'down' ? 'f0492e' : '8aa09c'}'/%3E%3C/svg%3E">
<style>
:root{--board:#0e2a2f;--card:#14343a;--rule:#2b525a;--paper:#e6ede4;--muted:#9db5b1;--up:#8fd0cb;--some:#f2b134;--down:#ff8368;--none:#35575d}
@media(prefers-color-scheme:light){:root{--board:#e6ede4;--card:#f1f5ef;--rule:#b7c7bc;--paper:#0e2a2f;--muted:#45605f;--up:#0b6469;--some:#a86f00;--down:#ad2a13;--none:#c3d0c6}}
*{box-sizing:border-box}
body{margin:0;background:var(--board);color:var(--paper);font:16px/1.5 Archivo,system-ui,sans-serif}
main,header,footer{max-width:760px;margin:0 auto;padding:0 20px}
header{display:flex;justify-content:space-between;gap:16px;padding-top:28px;color:var(--muted)}
header b{color:var(--paper)}
a{color:inherit;text-underline-offset:3px}
a:focus-visible{outline:2px solid var(--some);outline-offset:3px}
svg{width:1em;height:1em;flex:none;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.up{color:var(--up)}.down{color:var(--down)}.unknown{color:var(--muted)}
h1{display:flex;align-items:center;gap:.35em;margin:56px 0 6px;font-size:clamp(1.9rem,6.5vw,3rem);line-height:1.1;letter-spacing:-.02em;text-wrap:balance}
.when{margin:0 0 40px;color:var(--muted)}
h2{margin:48px 0 12px;font-size:1.15rem}
ul{list-style:none;margin:0;padding:0}
.parts{background:var(--card);border:1px solid var(--rule);border-radius:10px}
.parts li{padding:18px 20px}.parts li+li{border-top:1px solid var(--rule)}
.row{display:flex;justify-content:space-between;gap:16px}
.row strong{display:block}.row small,.foot{color:var(--muted);font-size:.875rem}
.state{display:flex;align-items:center;gap:6px;font-weight:600;white-space:nowrap}
.bars{display:flex;gap:2px;height:30px;margin:12px 0 6px}
.bars i{flex:1;border-radius:2px;background:var(--none)}
.bars .good{background:var(--up)}.bars .some{background:var(--some)}.bars .bad{background:var(--down)}
.foot{display:flex;justify-content:space-between;gap:12px;font-variant-numeric:tabular-nums}
.short{display:none}
.outages li{padding:12px 0;border-top:1px solid var(--rule)}
.outages span{display:block;color:var(--muted);font-size:.9375rem;font-variant-numeric:tabular-nums}
details{margin-top:28px}summary{cursor:pointer}summary:focus-visible{outline:2px solid var(--some);outline-offset:3px}
.table{overflow-x:auto;margin-top:12px}table{width:100%;border-collapse:collapse;font-size:.875rem;font-variant-numeric:tabular-nums}
th,td{padding:6px 12px 6px 0;text-align:left;border-top:1px solid var(--rule);white-space:nowrap}th{font-weight:600}
.others{display:flex;flex-wrap:wrap;gap:8px 24px}
footer{padding-top:48px;padding-bottom:40px;color:var(--muted);font-size:.875rem}
@media(max-width:560px){.bars i:nth-child(-n+60){display:none}.long{display:none}.short{display:inline}h1{margin-top:40px}}
</style>
</head>
<body>
<header><b>${site} status</b><a href="${escape(env.SITE_URL)}">Open ${site}</a></header>
<main>
<h1><span class="${state}" style="display:flex">${icon(state)}</span>${escape(headline)}</h1>
<p class="when">${checkedAt === null ? 'The first check has not run yet.' : `Last checked ${time(checkedAt)}. We check every minute.`}</p>
<ul class="parts">
${parts.map(p => `<li>
<div class="row"><div><strong>${p.name}</strong><small>${p.about}</small></div><span class="state ${p.state}">${icon(p.state)}${WORD[p.state]}</span></div>
<div class="bars" aria-hidden="true">${days.map(day => bar(day, byDay.get(`${p.id} ${day}`))).join('')}</div>
<div class="foot"><span aria-hidden="true"><span class="long">90 days ago</span><span class="short">30 days ago</span></span><span>${p.uptime === null ? 'No data yet' : `${percent(p.uptime)} up in ${p.days === 1 ? '1 day' : `${p.days} days`}`}</span><span aria-hidden="true">Today</span></div>
</li>`).join('\n')}
</ul>
<h2>Problems</h2>
${history.outages.length ? `<ul class="outages">
${history.outages.map(o => `<li><strong>${escape(nameOf(o.part))}</strong><span>${time(o.startedAt)}, ${o.endedAt === null ? stillDown(o) : `down for ${lasting(o.endedAt - o.startedAt)}`}</span></li>`).join('\n')}
</ul>` : '<p class="when">None so far.</p>'}
<details>
<summary>Every day as a table</summary>
<div class="table"><table>
<thead><tr><th scope="col">Day</th>${parts.map(p => `<th scope="col">${p.name}</th>`).join('')}</tr></thead>
<tbody>
${days.toReversed().map(day => `<tr><th scope="row">${day}</th>${parts.map(p => `<td>${cell(byDay.get(`${p.id} ${day}`))}</td>`).join('')}</tr>`).join('\n')}
</tbody>
</table></div>
</details>
<h2>Services we use</h2>
<div class="others">${OTHERS.map(([name, url]) => `<a href="${url}">${name}</a>`).join('')}</div>
</main>
<footer>This page runs apart from ${site}, so it stays up when ${site} does not. Grey days have no data. Days are in UTC.</footer>
</body>
</html>`;
}
