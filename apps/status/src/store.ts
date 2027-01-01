import type { Results } from './check.ts';
import { PARTS, type PartId } from './parts.ts';

/** One lost request is not an outage. */
const FAILS_UNTIL_DOWN = 2;
export const HISTORY_DAYS = 90;
const DAY_MS = 86_400_000;
const MAX_OUTAGES = 30;

export interface PartState { id: PartId; up: boolean; checkedAt: number }
export interface Day { part: PartId; day: string; checks: number; down: number }
export interface Outage { part: PartId; startedAt: number; endedAt: number | null }
export interface History { parts: PartState[]; days: Day[]; outages: Outage[] }

interface PartRow { id: PartId; up: number; fails: number; failing_since: number | null; checked_at: number }

export const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
/** The days that the page shows, the oldest first. */
export const lastDays = (now: number) => Array.from({ length: HISTORY_DAYS }, (_, i) => dayOf(now - (HISTORY_DAYS - 1 - i) * DAY_MS));

export async function save(db: D1Database, results: Results, now: number): Promise<void> {
  const { results: rows } = await db.prepare('SELECT * FROM part').all<PartRow>();
  const before = new Map(rows.map(row => [row.id, row]));
  const work: D1PreparedStatement[] = [];

  for (const { id } of PARTS) {
    const last = before.get(id);
    const ok = results[id];
    const wasUp = last ? last.up === 1 : true;
    const fails = ok ? 0 : (last?.fails ?? 0) + 1;
    const failingSince = ok ? null : (last?.failing_since ?? now);
    const up = ok || (wasUp && fails < FAILS_UNTIL_DOWN);

    work.push(db.prepare(`INSERT INTO part (id, up, fails, failing_since, checked_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET up = excluded.up, fails = excluded.fails, failing_since = excluded.failing_since, checked_at = excluded.checked_at`)
      .bind(id, up ? 1 : 0, fails, failingSince, now));

    // The first failure counts only when a second one follows, so that the percentage and the outages say the same
    const down = up ? 0 : wasUp ? fails : 1;
    work.push(db.prepare(`INSERT INTO day (part, day, checks, down) VALUES (?, ?, 1, ?)
      ON CONFLICT (part, day) DO UPDATE SET checks = checks + 1, down = MIN(checks + 1, down + excluded.down)`)
      .bind(id, dayOf(now), Math.min(down, 1)));
    if (down > 1) {
      work.push(db.prepare('UPDATE day SET down = MIN(checks, down + ?) WHERE part = ? AND day = ?').bind(down - 1, id, dayOf(now)));
    }

    if (wasUp && !up) work.push(db.prepare('INSERT OR IGNORE INTO outage (part, started_at) VALUES (?, ?)').bind(id, failingSince));
    if (!wasUp && up) work.push(db.prepare('UPDATE outage SET ended_at = ? WHERE part = ? AND ended_at IS NULL').bind(now, id));
  }

  // All of it or nothing
  await db.batch(work);
}

/** Once a day is enough: it reads every row. */
export async function forgetOld(db: D1Database, now: number): Promise<void> {
  const oldest = now - HISTORY_DAYS * DAY_MS;
  await db.batch([
    db.prepare('DELETE FROM day WHERE day < ?').bind(dayOf(oldest)),
    db.prepare('DELETE FROM outage WHERE ended_at IS NOT NULL AND started_at < ?').bind(oldest),
  ]);
}

export async function load(db: D1Database, now: number): Promise<History> {
  const [parts, days, outages] = await db.batch([
    db.prepare('SELECT * FROM part'),
    db.prepare('SELECT part, day, checks, down FROM day WHERE day >= ?').bind(lastDays(now)[0]),
    db.prepare('SELECT part, started_at AS startedAt, ended_at AS endedAt FROM outage ORDER BY started_at DESC LIMIT ?').bind(MAX_OUTAGES),
  ]);
  return {
    parts: (parts!.results as PartRow[]).map(row => ({ id: row.id, up: row.up === 1, checkedAt: row.checked_at })),
    days: days!.results as Day[],
    outages: outages!.results as Outage[],
  };
}
