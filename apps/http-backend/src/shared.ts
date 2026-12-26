/**
 * SERVER ONLY. What all copies of this server have to agree on, kept in Redis. Without REDIS_URL there is one
 * copy, and it keeps the same things in its own memory. The same happens while Redis does not answer: a limit
 * for each copy is better than none, and better than turning everybody away.
 */
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { MemoryStore, rateLimit, type Options, type Store } from 'express-rate-limit';

const PREFIX = 'quickdraw:';
const ANSWER_MS = 1_000;

let redis: Redis | null | undefined;
/** Made when it is first needed: the settings from .env are not there yet while the files load. */
function connection(): Redis | null {
    if (redis !== undefined) return redis;
    const url = process.env.REDIS_URL?.trim();
    if (!url) return redis = null;
    redis = new Redis(url, {
        commandTimeout: ANSWER_MS,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 0,
        retryStrategy: times => Math.min(200 * times, 3_000)
    });
    // Without a listener, one failure would end the whole process
    redis.on('error', () => {});
    let told = false;
    redis.on('close', () => {
        if (!told) console.warn('No connection to Redis. This server counts for itself until it is back.');
        told = true;
    });
    redis.on('ready', () => { told = false; });
    return redis;
}

/** For the metrics. Only asked when there is a REDIS_URL. */
export const redisUp = () => connection()?.status === 'ready';

/** null when there is no Redis, or no answer. */
async function ask<T>(work: (redis: Redis) => Promise<T>): Promise<T | null> {
    const r = connection();
    if (r?.status !== 'ready') return null;
    try {
        return await work(r);
    } catch (e) {
        console.warn('Redis did not do what was asked:', e instanceof Error ? e.message : e);
        return null;
    }
}

/** Counts and starts the time in one step, so that a count can never stay forever. */
const COUNT = `
local hits = redis.call('INCR', KEYS[1])
local left = redis.call('PTTL', KEYS[1])
if left < 0 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
    left = tonumber(ARGV[1])
end
return {hits, left}`;

class SharedStore implements Store {
    private readonly memory = new MemoryStore();
    private windowMs = 60_000;
    private readonly name: string;

    constructor(name: string) {
        this.name = name;
    }

    init(options: Options) {
        this.windowMs = options.windowMs;
        this.memory.init(options);
        connection(); // so that it is there for the first request
    }

    private key(key: string) {
        return `${PREFIX}limit:${this.name}:${key}`;
    }

    async increment(key: string) {
        const answer = await ask(r => r.eval(COUNT, 1, this.key(key), this.windowMs) as Promise<[number, number]>);
        if (!answer) return this.memory.increment(key);
        return { totalHits: answer[0], resetTime: new Date(Date.now() + answer[1]) };
    }

    async decrement(key: string) {
        if (await ask(r => r.decr(this.key(key))) === null) await this.memory.decrement(key);
    }

    async resetKey(key: string) {
        await ask(r => r.del(this.key(key)));
        await this.memory.resetKey(key);
    }
}

const names = new Set<string>();

/** A limit that counts over all copies of this server. `name` keeps it apart from the other limits. */
export function limitOf(name: string, options: Partial<Options>) {
    if (names.has(name) && process.env.NODE_ENV !== 'test') throw new Error(`Two limits are called ${name}`);
    names.add(name);
    return rateLimit({ standardHeaders: 'draft-7', legacyHeaders: false, store: new SharedStore(name), ...options });
}

/**
 * Does something that only one copy may do at a time. null when another copy is doing it now. The time is for a
 * copy that stopped in the middle, so it has to be longer than the work can take.
 */
export async function oneAtATime<T>(name: string, longestMs: number, work: () => Promise<T>): Promise<T | null> {
    const key = `${PREFIX}busy:${name}`, mine = randomUUID();
    const taken = await ask(async r => ({ ok: await r.set(key, mine, 'PX', longestMs, 'NX') === 'OK' }));
    if (taken && !taken.ok) return null;
    try {
        return await work();
    } finally {
        // Only our own mark: ours may have run out, and then it is somebody else's
        if (taken) await ask(r => r.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('DEL', KEYS[1]) end return 1", 1, key, mine));
    }
}

/** A list of words that all copies add to. It is forgotten after an hour. */
export async function remember(name: string, words: string[]): Promise<string[]> {
    const key = `${PREFIX}words:${name}`;
    const all = await ask(async r => {
        if (words.length) await r.multi().sadd(key, ...words).expire(key, 60 * 60).exec();
        return r.smembers(key);
    });
    return all ?? words;
}

export const forget = async (name: string) => { await ask(r => r.del(`${PREFIX}words:${name}`)); };
