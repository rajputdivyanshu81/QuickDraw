import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

/** The part of Cloudflare's D1 that we use, on a real SQLite in memory with our real tables. */
export function testDb() {
  const sqlite = new DatabaseSync(':memory:');
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(folder).sort()) sqlite.exec(readFileSync(new URL(file, folder), 'utf8'));
  const prepare = (sql: string, values: any[] = []) => ({
    bind: (...v: any[]) => prepare(sql, v),
    run: () => ({ results: sqlite.prepare(sql).all(...values) as any[] }),
  });
  // Without a pause inside, because D1 too runs one batch after the other
  const batch = async (work: { run(): unknown }[]) => {
    sqlite.exec('BEGIN');
    try {
      const out = work.map(w => w.run());
      sqlite.exec('COMMIT');
      return out;
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  };
  return { sqlite, db: { prepare, batch } as unknown as D1Database };
}
