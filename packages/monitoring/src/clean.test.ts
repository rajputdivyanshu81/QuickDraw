import { inspect } from 'node:util';
import { cleanError, cleanLog, cleanText } from '@repo/common/clean';
import { describe, expect, it } from 'vitest';

/** Repeats itself, because errors often show only a piece of what they were given. */
const CANARY = 'ZQX7ZQX7ZQX7ZQX7';
const thrown = (work: () => unknown): Error => {
    try {
        work();
    } catch (e) {
        return e as Error;
    }
    throw new Error('It did not throw');
};

describe('what leaves nothing private in a text', () => {
    it.each([
        ['a key with a known start', `wrong key sk-ant-${CANARY}`],
        ['a short key', 'wrong key gsk_ZQX7ZQX7'],
        ['a key without a known start, in quotes', `refused "${CANARY}!$%"`],
        ['one quote alone', `refused "${CANARY} and more`],
        ['quotes in quotes', `bad value "{"apiKey":"${CANARY}","x":1" here`],
        ['a login', `Bearer ${CANARY}`],
        ['a login token', `jwt eyJhbGciOi.eyJzdWIi.${CANARY}`],
        ['an address with a token', `GET wss://x.example/ws?token=${CANARY}`],
        ['a relative address with a token', `GET /ws?token=${CANARY}&a=1`],
        ['an invitation in an address', `opened https://quick-draw-ai.vercel.app/invite#${CANARY}`],
        ['a password for the database', `cannot reach postgresql://user:${CANARY}@db.example:5432/x`],
        ['a password for Redis', `cannot reach rediss://default:${CANARY}@redis.example:6379`],
        ['an email address', 'sent to ZQX7.ann@example.com'],
        ['a row that is there already', 'Key (email)=(ZQX7 Miller) already exists.'],
        ['a named secret', `apiKey: ${CANARY}`],
        ['a secret link', `room 5 Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5${CANARY}`],
        ['several lines of code', `failed: "class ZQX7 {\n  int zqx = ZQX7;\n}"`]
    ])('%s', (_what, text) => {
        expect(cleanText(text)).not.toMatch(/ZQX7/i);
    });

    it('people\'s network addresses go, and those of our servers stay', () => {
        expect(cleanText('from 203.0.113.9 and 2001:db8::ff00:42:8329')).toBe('from … and …');
        expect(cleanText('connect ECONNREFUSED 127.0.0.1:5432')).toBe('connect ECONNREFUSED 127.0.0.1:5432');
        expect(cleanText('connect ECONNREFUSED 10.1.2.3:6379')).toBe('connect ECONNREFUSED 10.1.2.3:6379');
    });

    it('what we need to find the problem stays', () => {
        for (const text of [
            'Server is running on port 3001', 'CLERK_SECRET_KEY present: true', 'Refused code_update in room 12: too_large',
            "Cannot read properties of undefined (reading 'roomId')", 'Brevo answered 401 unauthorized',
            'No connection to Redis. This server counts for itself until it is back.', "It didn't work and can't be done"
        ]) expect(cleanText(text)).toBe(text);
    });

    it('keeps the code of PostgreSQL, but not its words', () => {
        expect(cleanText('QueryError(PostgresError { code: "22P02", message: "invalid input: \\"ZQX7\\"", severity: "ERROR" })')).toBe('QueryError(PostgresError 22P02 {, message: … })');
    });

    it('is quick with a long text that was made to be slow', () => {
        const from = performance.now();
        for (const text of ['a'.repeat(1e6), '"'.repeat(1e5), '=('.repeat(1e5), 'a:'.repeat(1e5), 'x://'.repeat(1e5), '1.'.repeat(1e5), ' at '.repeat(1e5), `    at ${'a.'.repeat(1e5)}`, 'a@'.repeat(1e5), 'eyJ-'.repeat(1e5)]) cleanText(text);
        // Under a second here, a few on a slow machine. An expression that goes back and forth would need minutes.
        expect(performance.now() - from).toBeLessThan(10_000);
    }, 60_000);
});

describe('errors', () => {
    it('broken JSON does not show a piece of the body', () => {
        for (const body of ['ZQX7 abc\nfoo', '{"k": ZQX7ZQX7\n}', '"x\n    at ZQX7 (/a.ts:1:2)\n" y', `{"ai":{"apiKey":${CANARY}"}}`, `{"a":"${CANARY}`, `{"message":"int x;\n${CANARY}"}`, CANARY, `{"${CANARY}" 1}`]) {
            const error = thrown(() => JSON.parse(body));
            Object.assign(error, { body, status: 400 }); // as the reader of requests does it
            const log = cleanLog(['Failed:', error]);
            expect(JSON.stringify(log)).not.toContain('ZQX7');
            expect(log.text).toMatch(/^Failed: SyntaxError/);
            expect(cleanText(String(error.stack))).not.toContain('ZQX7');
        }
    });

    it('Prisma: says what is wrong, without what it was given', () => {
        const error = Object.assign(new Error(`\nInvalid \`prisma.room.update()\` invocation:\n\n{\n  data: {\n    document: "${CANARY}",\n    nope: 5,\n    ~~~~\n?   slug?: String\n  }\n}\n\nUnknown argument \`nope\`. Available options are marked with ?.`), { name: 'PrismaClientValidationError', clientVersion: '6.3.0' });
        const log = cleanLog(['Request failed:', error]);
        expect(JSON.stringify(log)).not.toContain('ZQX7');
        expect(log.text).toMatch(/^Request failed: PrismaClientValidationError: .*Available options are marked with \?\.$/);
        const taken = Object.assign(new Error('\nInvalid `prisma.user.create()` invocation:\n\n\nUnique constraint failed on the fields: (`email`)'), { name: 'PrismaClientKnownRequestError', code: 'P2002' });
        expect(cleanLog([taken]).text).toBe('PrismaClientKnownRequestError P2002: Unique constraint failed on the fields: (…)');
    });

    it('a long text with quotes and lines in it, wherever it is cut', () => {
        const long = '<p class="x">ZQX7 secret</p>\nand "more" ZQX7 '.repeat(2_000);
        const prisma = (end: string) => Object.assign(new Error(`\nInvalid \`prisma.room.update()\` invocation:\n\n${JSON.stringify({ data: { document: long } }, null, 2)}\n\n${end}`), { name: 'PrismaClientValidationError' });
        for (const arg of [
            prisma('Unknown argument `x`.'), prisma(`Raw query failed. Message: \`invalid input: "a\nZQX7 code"\``), `Failed: "${long}`, `Failed: "${long}"`,
            `Failed: "${long.slice(0, 7_990)}`, `Failed: "${long.slice(0, 8_010)}"`, new Error(`refused "${long}`), new Error(`refused "${long}" now`)
        ]) expect(JSON.stringify(cleanLog(['Failed:', arg]))).not.toContain('ZQX7');
    });

    it('keeps the places in the code, without the name of the user of the computer', () => {
        const { frames } = cleanError(thrown(() => { throw new TypeError(`"${CANARY}"`); }));
        expect(frames[0]).toMatchObject({ file: 'packages/monitoring/src/clean.test.ts' });
        expect(JSON.stringify(frames)).not.toMatch(/Users|home\//i);
    });

    it('a message cannot pass as a place in the code', () => {
        const error = new Error(`first\n    at ${CANARY} (/x/apps/${CANARY}.ts:1:2)\n    at y (${CANARY} z:1:2)`);
        const clean = cleanError(error);
        expect(clean.message).toBe('first');
        expect(JSON.stringify(clean)).not.toContain('ZQX7');
    });

    it('nothing else that hangs on an error is kept', () => {
        const error = Object.assign(new Error('refused', { cause: new Error(CANARY) }), { config: { headers: { authorization: CANARY } }, meta: { target: CANARY }, code: `${CANARY}${CANARY}` });
        expect(inspect(cleanLog(['Failed', error]), { depth: 9 })).not.toContain('ZQX7');
    });

    it('takes whatever is thrown', () => {
        const trap = { get message() { throw new Error(CANARY); } };
        expect(cleanLog([null, undefined, 5, true, Symbol(CANARY), () => CANARY, trap, 5n]).text).toBe('null undefined 5 true … … {…} 5');
    });
});

it('an object in the log is left out, because it can be a login or a request', () => {
    const log = cleanLog(['Decoded object:', { email: 'a@b.c', name: CANARY }, [CANARY], new Map([[CANARY, 1]])]);
    expect(log.text).toBe('Decoded object: {…} [1] {…}');
    // One that describes an error is read as one
    expect(cleanLog(['Auth error details:', { message: 'JWT is expired. Expiry date: "Mon"', stack: '', reason: 'token-expired' }]).text)
        .toBe('Auth error details: Error token-expired: JWT is expired. Expiry date: …');
});
