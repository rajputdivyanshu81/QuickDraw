import type { Results } from './check.ts';
import { PARTS, type PartId } from './parts.ts';

export const HISTORY_DAYS = 90;
const DAY_MS = 86_400_000;
/** Of those that are over. One that goes on is always shown. */
const MAX_OUTAGES = 30;

export interface PartState { id: PartId; up: boolean; checkedAt: number }
export interface Day { part: PartId; day: string; checks: number; down: number }
export interface Outage { part: PartId; startedAt: number; endedAt: number | null }
export interface History { parts: PartState[]; days: Day[]; outages: Outage[] }

interface PartRow { id: PartId; up: number; fails: number; failing_since: number | null; checked_at: number }

export const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
/** The days that the page shows, the oldest first. */
export const lastDays = (now: number) => Array.from({ length: HISTORY_DAYS }, (_, i) => dayOf(now - (HISTORY_DAYS - 1 - i) * DAY_MS));

/** The database does the counting, so a run that is late cannot undo what the next one wrote. */
export async function save(db: D1Database, results: Results, now: number): Promise<void> {
  const today = dayOf(now);
  const work = PARTS.flatMap(({ id }) => {
    const count = db.prepare(`INSERT INTO day (part, day, checks, down) VALUES (?, ?, 1, 0)
      ON CONFLICT (part, day) DO UPDATE SET checks = checks + 1`).bind(id, today);
    if (results[id]) {
      return [
        count,
        db.prepare(`INSERT INTO part (id, up, fails, failing_since, checked_at) VALUES (?1, 1, 0, NULL, ?2)
          ON CONFLICT (id) DO UPDATE SET up = 1, fails = 0, failing_since = NULL, checked_at = MAX(checked_at, ?2)`).bind(id, now),
        db.prepare('UPDATE outage SET ended_at = ? WHERE part = ? AND ended_at IS NULL').bind(now, id),
      ];
    }
    return [
      count,
      // Down from the second failed check in a row on: one lost request is not an outage
      db.prepare(`INSERT INTO part (id, up, fails, failing_since, checked_at) VALUES (?1, 1, 1, ?2, ?2)
        ON CONFLICT (id) DO UPDATE SET up = (fails = 0), fails = fails + 1, failing_since = COALESCE(failing_since, ?2), checked_at = MAX(checked_at, ?2)`).bind(id, now),
      db.prepare('UPDATE day SET down = down + 1 WHERE part = ?1 AND day = ?2 AND EXISTS (SELECT 1 FROM part WHERE id = ?1 AND up = 0)').bind(id, today),
      // The first failure counts only now that a second one followed, and on its own day
      db.prepare(`UPDATE day SET down = down + 1 WHERE part = ?1
        AND day = (SELECT date(failing_since / 1000, 'unixepoch') FROM part WHERE id = ?1 AND fails = 2)`).bind(id),
      db.prepare('INSERT OR IGNORE INTO outage (part, started_at) SELECT id, failing_since FROM part WHERE id = ? AND up = 0').bind(id),
    ];
  });
  // All of it or nothing
  await db.batch(work);
}

/** Once a day is enough: it reads every row. */
export async function forgetOld(db: D1Database, now: number): Promise<void> {
  const oldest = now - HISTORY_DAYS * DAY_MS;
  await db.batch([
    db.prepare('DELETE FROM day WHERE day < ?').bind(dayOf(oldest)),
    db.prepare('DELETE FROM outage WHERE ended_at < ?').bind(oldest),
  ]);
}

export async function load(db: D1Database, now: number): Promise<History> {
  const [parts, days, outages] = await db.batch([
    db.prepare('SELECT * FROM part'),
    db.prepare('SELECT part, day, checks, down FROM day WHERE day >= ?').bind(lastDays(now)[0]),
    db.prepare(`SELECT part, started_at AS startedAt, ended_at AS endedAt FROM outage WHERE ended_at IS NULL
      UNION ALL SELECT * FROM (SELECT part, started_at, ended_at FROM outage WHERE ended_at IS NOT NULL ORDER BY started_at DESC LIMIT ?)
      ORDER BY startedAt DESC`).bind(MAX_OUTAGES),
  ]);
  return {
    parts: (parts!.results as PartRow[]).map(row => ({ id: row.id, up: row.up === 1, checkedAt: row.checked_at })),
    days: days!.results as Day[],
    outages: outages!.results as Outage[],
  };
}
