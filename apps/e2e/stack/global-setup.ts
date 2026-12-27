import { checkLocalDatabase, checkLocalRedis } from './local-only.mjs';
import { freshDatabase } from './database';
import { checkRedis, startServers } from './servers';

/** Runs once before the tests. What it gives back runs after them. */
export default async function globalSetup() {
    // Names of their own, so that nobody gives these tests the address of a database that is in use
    const database = checkLocalDatabase(process.env.E2E_DATABASE_URL);
    const redis = checkLocalRedis(process.env.E2E_REDIS_URL);
    await checkRedis(redis);
    freshDatabase(database);
    const { stack, stop } = await startServers({ database, redis });
    // The tests run in other processes, and get this from us
    process.env.E2E_STACK = JSON.stringify(stack);
    return stop;
}
