/**
 * Makes a database read-only for every program, or lets them write again. A server that somebody forgot to stop then
 * cannot save anything in the old place. See docs/runbooks/move-servers.md.
 *
 *   node packages/db/scripts/freeze-database.ts --database "postgresql://USER@HOST/DATABASE" --on
 *   node packages/db/scripts/freeze-database.ts --database "postgresql://USER@HOST/DATABASE" --off
 */
import type { PrismaClient } from '@prisma/client';
import { Stop, askPassword, confirmName, options, readAddress, start, withDatabase } from '#connect';

export async function isFrozen(db: Pick<PrismaClient, '$queryRawUnsafe'>): Promise<boolean> {
    const [row] = await db.$queryRawUnsafe<{ frozen: boolean }[]>(`
        SELECT EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase, unnest(s.setconfig) AS line
            WHERE d.datname = current_database() AND s.setrole = 0 AND line = 'default_transaction_read_only=on') AS "frozen"`);
    return row!.frozen;
}

/**
 * Other programs that use this database. The host has some of its own there, which are superusers and not ours. Who may
 * not see what a connection does gets an empty backend_type.
 */
export const OTHERS = `FROM pg_stat_activity s JOIN pg_roles r ON r.oid = s.usesysid
    WHERE s.datname = current_database() AND s.pid <> pg_backend_pid() AND COALESCE(s.backend_type, 'client backend') = 'client backend' AND (NOT r.rolsuper OR s.usename = current_user)`;

/** Gives back how many other programs are still connected. They can write until they leave. */
export async function freeze(db: PrismaClient, on: boolean): Promise<number> {
    const [{ name } = { name: '' }] = await db.$queryRawUnsafe<{ name: string }[]>('SELECT quote_ident(current_database())::text AS "name"');
    // Our own connection may be read-only already
    await db.$executeRawUnsafe('SET default_transaction_read_only = off');
    await db.$executeRawUnsafe(on ? `ALTER DATABASE ${name} SET default_transaction_read_only = on` : `ALTER DATABASE ${name} RESET default_transaction_read_only`);
    if (on) {
        // The setting counts only for new connections, so the open ones have to end. Servers connect again by themselves.
        await db.$queryRawUnsafe(`SELECT count(pg_terminate_backend(s.pid)) ${OTHERS} AND (pg_has_role(s.usesysid, 'USAGE') OR pg_has_role('pg_signal_backend', 'USAGE'))`);
        await new Promise(resolve => setTimeout(resolve, 1_000));
    }
    // Servers that connected again are frozen too. What is left here is what we were not allowed to end.
    const [left] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n ${OTHERS} AND NOT (pg_has_role(s.usesysid, 'USAGE') OR pg_has_role('pg_signal_backend', 'USAGE'))`);
    return on ? Number(left!.n) : 0;
}

await start(import.meta.url, async () => {
    const { values } = options({ database: { type: 'string' }, on: { type: 'boolean' }, off: { type: 'boolean' } });
    const address = readAddress(values.database);
    if (!values.on === !values.off) throw new Stop('Say --on or --off');
    await confirmName(address, values.on ? 'Nobody can save anything any more in' : 'Everybody can save again in');
    const left = await withDatabase(await askPassword(address), db => freeze(db, !!values.on));
    console.log(values.on ? '\nFrozen. Everybody can read, and nobody can write.' : '\nNot frozen any more.');
    if (left) console.log(`${left} connections could not be ended, and can still write. Stop the servers now, or do this again with the user that owns the database.`);
});
