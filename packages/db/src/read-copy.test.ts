import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { getRoomAccess } from './access';
import type { loadCandidatePhase } from './interview-access';
import type { ReadCopy } from './read-copy';
import type { teamRole } from './team-access';

const database = vi.hoisted(() => () => ({ $queryRaw: vi.fn(), chat: { findMany: vi.fn() } }));
const main = vi.hoisted(database);
const copy = vi.hoisted(database);
/** The addresses that a second client was made for. */
const opened = vi.hoisted(() => [] as string[]);
vi.mock('@repo/db/client', () => ({ prismaClient: main }));
vi.mock('@prisma/client', () => ({
    PrismaClient: class {
        constructor({ datasourceUrl }: { datasourceUrl: string }) {
            opened.push(datasourceUrl);
            return copy;
        }
    }
}));

let fromCopy: typeof import('./read-copy')['fromCopy'], warn: ReturnType<typeof vi.spyOn>;
/** Which drawings came back: those of the main database are new, and those of the copy are old. */
const read = () => fromCopy(db => db.chat.findMany({}) as unknown as Promise<string>);

beforeEach(async () => {
    vi.resetModules();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.stubEnv('DATABASE_READ_URL', 'postgresql://copy.test/app');
    opened.length = 0;
    main.$queryRaw.mockReset().mockResolvedValue([{ at: '0/30' }]);
    main.chat.findMany.mockReset().mockResolvedValue('new');
    copy.$queryRaw.mockReset().mockResolvedValue([{ isThere: true }]);
    copy.chat.findMany.mockReset().mockResolvedValue('old');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {}).mockClear();
    ({ fromCopy } = await import('./read-copy.js'));
});

describe('reading from the copy', () => {
    it('does not happen without its address, and then nothing new is asked or opened', async () => {
        for (const nothing of [undefined, '']) {
            vi.stubEnv('DATABASE_READ_URL', nothing);
            expect(await read()).toBe('new');
        }
        expect([opened, main.$queryRaw.mock.calls, copy.$queryRaw.mock.calls]).toEqual([[], [], []]);
    });

    it('happens when the copy has everything that was saved before the question', async () => {
        expect([await read(), await read()]).toEqual(['old', 'old']);
        expect(opened).toEqual(['postgresql://copy.test/app']);
        expect(copy.$queryRaw.mock.calls[0]!.slice(1)).toEqual(['0/30']);
        expect(main.chat.findMany).not.toHaveBeenCalled();
    });

    it('waits a moment for a copy that is a little behind', async () => {
        copy.$queryRaw.mockResolvedValueOnce([{ isThere: false }]).mockResolvedValueOnce([{ isThere: false }]);
        expect(await read()).toBe('old');
        expect(copy.$queryRaw).toHaveBeenCalledTimes(3);
    });

    // null: PostgreSQL has no position to compare, so this is not a copy, or not any more
    it.each([[false], [null]])('takes the main database when the answer stays %s, so old data never comes out', async isThere => {
        copy.$queryRaw.mockResolvedValue([{ isThere }]);
        expect(await read()).toBe('new');
        expect(copy.chat.findMany).not.toHaveBeenCalled();
    });

    it('takes the main database when the copy does not answer, refuses, or fails halfway', async () => {
        const failures = [
            () => copy.$queryRaw.mockReturnValue(new Promise(() => {})),
            () => copy.$queryRaw.mockRejectedValue(new Error('away')),
            () => copy.chat.findMany.mockRejectedValue(new Error('canceling statement due to conflict with recovery'))
        ];
        for (const fail of failures) {
            vi.resetModules();
            ({ fromCopy } = await import('./read-copy.js'));
            copy.$queryRaw.mockReset().mockResolvedValue([{ isThere: true }]);
            fail();
            expect(await read()).toBe('new');
        }
        expect(warn).toHaveBeenCalledTimes(3);
    });

    it('leaves a copy that failed alone for a while, and then tries it again', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        copy.$queryRaw.mockRejectedValueOnce(new Error('away'));
        expect([await read(), await read()]).toEqual(['new', 'new']);
        expect(copy.$queryRaw).toHaveBeenCalledTimes(1);
        vi.setSystemTime(Date.now() + 31_000);
        expect(await read()).toBe('old');
    });

    it('hands on an error that is not the fault of the copy', async () => {
        await expect(fromCopy(async () => { throw new Error('a mistake in our code'); })).rejects.toThrow('a mistake in our code');
    });
});

describe('who may read from the copy', () => {
    const repo = join(__dirname, '../../..');
    const sources = ['apps/http-backend/src', 'apps/ws-backend/src', 'apps/worker/src', 'packages/db/src'].flatMap(folder =>
        readdirSync(join(repo, folder), { recursive: true, encoding: 'utf8' })
            .filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts')).map(file => `${folder}/${file.replaceAll('\\', '/')}`));

    // Checks of access, joining, and pages that somebody opens right after they saved something need the newest data
    it('only the download of someone\'s own data. Before you add a file here, read ADR 047', () => {
        expect(sources.length).toBeGreaterThan(50);
        const using = sources.filter(file => /read-copy|fromCopy|DATABASE_READ_URL/.test(readFileSync(join(repo, file), 'utf8')));
        expect(using.sort()).toEqual(['apps/http-backend/src/account-data.ts', 'packages/db/src/read-copy.ts']);
    }, 60_000); // it reads some hundred files

    it('no check of access, because it does not compile', () => {
        // Never called. `pnpm check-types` fails when one of these lines has no error any more.
        const wrong = (db: ReadCopy, access: typeof getRoomAccess, phase: typeof loadCandidatePhase, team: typeof teamRole) => {
            // @ts-expect-error The copy has no rooms and members
            void access(db, 'someone', '1');
            // @ts-expect-error nor interviews
            void phase(db, 'CANDIDATE', 1);
            // @ts-expect-error nor teams
            void team(db, 'someone', 1);
        };
        expect(wrong).toBeTypeOf('function');
    });
});
