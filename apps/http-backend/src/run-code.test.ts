import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RUN_CODE_CHARS, MAX_RUN_INPUT_CHARS, MAX_RUN_OUTPUT_CHARS, type RunCode } from '@repo/common/run';

const db = vi.hoisted(() => ({ findInterview: vi.fn() }));
vi.mock('@repo/db/client', () => ({ prismaClient: { user: { upsert: vi.fn(), findUnique: vi.fn() }, interview: { findFirst: db.findInterview } } }));
vi.mock('@clerk/backend', () => ({
    verifyToken: async (t: string) => { if (!t) throw new Error('no token'); return { sub: t, email: `${t}@mail.test`, name: `Name ${t}` }; },
    createClerkClient: () => ({ users: { getUser: async () => ({ emailAddresses: [] }) } })
}));

const URL_OF_SERVICE = 'https://wandbox.org/api/compile.json';
const NOT_ANSWERING = { status: 502, message: 'The service that runs Java and C++ is not answering. Try again in a minute.' };
const BUSY = { status: 429, message: 'Many people are running code right now. Try again in a minute.' };
const RUN: RunCode = { language: 'cpp', code: 'int main() {} // PRIVATE-code', input: '1 2\n' };

const answer = (extra: object = {}) => ({
    status: '0', signal: '', compiler_output: '', compiler_error: '', program_output: '', program_error: '', ...extra
});
const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

const realFetch = globalThis.fetch;
const service = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
/** Like the real one: it never ends by itself, and an abort stops it. */
const hang = (_url: string, { signal }: RequestInit) => new Promise<Response>((_, reject) =>
    signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));

let server: Server, base: string, runCode: typeof import('./run-code.ts').runCode;
beforeAll(async () => {
    process.env.CLERK_SECRET_KEY = 'x';
    const { app } = await import('./index.ts');
    ({ runCode } = await import('./run-code.ts'));
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(() => { vi.unstubAllGlobals(); server.close(); });

let logged: string, people = 0, user: string;
beforeEach(() => {
    // Someone new each time, so that no test uses up the runs of another
    user = `user-${++people}`;
    logged = '';
    // Most tests are about one service. Without the setting there are two.
    process.env.CODE_RUNNER_URL = URL_OF_SERVICE;
    delete process.env.CODE_RUNNER_SECRET;
    db.findInterview.mockReset().mockResolvedValue(null);
    service.mockReset().mockImplementation(async () => reply(answer()));
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => String(url).startsWith(base) ? realFetch(url, init) : service(url, init));
    vi.spyOn(console, 'error').mockImplementation((...args) => { logged += args.map(String).join(' '); });
});
afterEach(() => { vi.useRealTimers(); });

async function post(body: unknown = RUN, token = user, signal?: AbortSignal) {
    const res = await fetch(`${base}/code/run`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', authorization: token }, body: JSON.stringify(body), signal
    });
    return { status: res.status, body: await res.json() as any };
}
const run = (signal = new AbortController().signal) => runCode(RUN, signal);
/** Fails if a place was not given back: then fewer than four reach the service. */
async function expectAllPlacesFree() {
    service.mockReset().mockImplementation(hang);
    const callers = Array.from({ length: 5 }, () => new AbortController());
    const runs = callers.map(c => run(c.signal).catch(e => e));
    await vi.waitFor(() => expect(service).toHaveBeenCalledTimes(4));
    callers.reverse().forEach(c => c.abort());
    await Promise.all(runs);
    expect(service).toHaveBeenCalledTimes(4);
}

describe('who may run what', () => {
    it('needs a login', async () => {
        expect((await post(RUN, '')).status).toBe(403);
        expect(service).not.toHaveBeenCalled();
    });

    it.each([
        ['another language', { ...RUN, language: 'python' }],
        ['no code', { ...RUN, code: '' }],
        ['too much code', { ...RUN, code: 'x'.repeat(MAX_RUN_CODE_CHARS + 1) }],
        ['too much input', { ...RUN, input: 'x'.repeat(MAX_RUN_INPUT_CHARS + 1) }],
        ['no input field', { language: 'java', code: 'x' }]
    ])('refuses %s', async (_name, body) => {
        expect(await post(body)).toEqual({ status: 400, body: { message: 'Incorrect inputs' } });
        expect(service).not.toHaveBeenCalled();
    });

    it('allows 15 runs a minute for each person', async () => {
        for (let i = 0; i < 15; i++) expect((await post()).status).toBe(200);
        expect(await post()).toEqual({ status: 429, body: { message: 'You have run code many times. Wait a minute and try again.' } });
        expect((await post(RUN, `${user}-friend`)).status).toBe(200);
        expect(service).toHaveBeenCalledTimes(16);
    });

    it('runs two programs of one person at a time', async () => {
        service.mockImplementation(hang);
        const stop = new AbortController();
        const first = [post(RUN, user, stop.signal), post(RUN, user, stop.signal)].map(p => p.catch(() => 'left'));
        await vi.waitFor(() => expect(service).toHaveBeenCalledTimes(2));
        expect(await post()).toEqual({ status: 429, body: { message: 'Your other programs are still running. Stop one or wait until it ends.' } });
        stop.abort();
        expect(await Promise.all(first)).toEqual(['left', 'left']);
        service.mockImplementation(async () => reply(answer()));
        await vi.waitFor(async () => expect((await post()).status).toBe(200));
        expect((await post()).status).toBe(200);
    });

    it('can be turned off', async () => {
        process.env.CODE_RUNNER_URL = 'off';
        expect(await post()).toEqual({
            status: 501, body: { message: 'Java and C++ cannot be run on this server. Python and TypeScript still work.' }
        });
        expect(service).not.toHaveBeenCalled();
    });
});

describe('what the service gets', () => {
    it.each([
        ['cpp', { compiler: 'gcc-13.2.0', options: 'c++2a', 'compiler-option-raw': '-O2' }],
        ['java', { compiler: 'openjdk-jdk-21+35' }]
    ])('sends %s with fixed settings and nothing about the person', async (language, settings) => {
        await post({ ...RUN, language, compiler: 'bash', options: 'x', 'compiler-option-raw': '-fplugin=x' });
        const [url, init] = service.mock.calls[0]!;
        expect(url).toBe(URL_OF_SERVICE);
        expect(JSON.parse(init.body as string)).toEqual({ ...settings, code: RUN.code, stdin: RUN.input });
        expect(init.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'code-runner' });
        expect(init.redirect).toBe('error');
        expect(JSON.stringify([url, init])).not.toMatch(new RegExp(`${user}|quickdraw`, 'i'));
    });

    it('uses the address from the settings', async () => {
        process.env.CODE_RUNNER_URL = 'https://runner.test/compile';
        await post();
        expect(service.mock.calls[0]![0]).toBe('https://runner.test/compile');
    });
});

describe('what the person gets', () => {
    const WARNING = 'prog.cc:1:16: warning: unused variable';
    const ERROR = "prog.cc:1:1: error: expected ';'";
    it.each([
        ['a normal end', { program_output: '3\n' }, ['finished', '3\n', '']],
        ['a normal end with text on the error output', { program_output: '3\n', program_error: 'debug' }, ['finished', '3\n', 'debug']],
        ['warnings', { compiler_error: WARNING, program_output: '3\n' }, ['finished', '3\n', '']],
        ['a compile error', { status: '1', compiler_error: ERROR }, ['compile_error', '', ERROR]],
        ['a Java exception', { status: '1', program_output: 'a\n', program_error: 'Exception in thread "main"' }, ['crashed', 'a\n', 'Exception in thread "main"']],
        ['an exit code', { status: '3' }, ['crashed', '', 'The program ended with code 3.']],
        ['an exit code after warnings', { status: '1', compiler_error: WARNING }, ['crashed', '', 'The program ended with code 1.']],
        ['a segfault', { status: '139', program_output: 'a' }, ['crashed', 'a', 'The program touched memory it may not use.']],
        ['a segfault after other text', { status: '139', program_error: 'debug' }, ['crashed', '', 'The program touched memory it may not use.\ndebug']],
        ['an endless loop', { status: '137', program_output: 'a' }, ['stopped', 'a', '']],
        ['too much output', { status: '', program_output: 'x'.repeat(131_072) }, ['too_much_output', 'x'.repeat(MAX_RUN_OUTPUT_CHARS), '']],
        ['too much error output', { status: '', program_error: 'x'.repeat(131_072) }, ['too_much_output', '', 'x'.repeat(MAX_RUN_OUTPUT_CHARS)]],
        ['too many compile errors', { status: '', compiler_error: ERROR.repeat(5000) }, ['compile_error', '', ERROR.repeat(5000).slice(0, MAX_RUN_OUTPUT_CHARS)]]
    ])('explains %s', async (_name, sent, [outcome, output, errors]) => {
        service.mockResolvedValue(reply(answer(sent)));
        expect(await post()).toEqual({ status: 200, body: { outcome, output, errors } });
    });

    it.each<[string, () => Promise<Response>]>([
        ['cannot be reached', async () => { throw new TypeError('fetch failed PRIVATE-code'); }],
        ['is over its limit', async () => reply('slow down', 429)],
        ['has an error', async () => reply('PRIVATE-code', 500)],
        ['refuses the request', async () => reply(answer(), 400)],
        ['sends a web page', async () => reply('<html>PRIVATE-code</html>')],
        ['sends something else', async () => reply({ status: 0, program_output: 'PRIVATE-code' })],
        ['sends far too much', async () => reply(answer({ program_output: 'x'.repeat(2_000_001) }))]
    ])('says so when the service %s', async (_name, failure) => {
        service.mockImplementation(failure);
        expect(await post()).toEqual({ status: 502, body: { message: NOT_ANSWERING.message } });
        expect(logged).toContain('Code service failed');
        expect(logged).not.toContain('PRIVATE');
        await expectAllPlacesFree();
    });

    it('gives up after 45 seconds, also in the middle of an answer', async () => {
        vi.useFakeTimers();
        service.mockImplementationOnce(hang).mockImplementationOnce(async (_url, { signal }) => new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode('{"status":'));
                signal!.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')));
            }
        })));
        const ends = Promise.all([run(), run()].map(r => expect(r).rejects.toMatchObject(NOT_ANSWERING)));
        await vi.advanceTimersByTimeAsync(44_900);
        expect(service.mock.calls.map(([, init]) => init.signal!.aborted)).toEqual([false, false]);
        await vi.advanceTimersByTimeAsync(200);
        await ends;
        vi.useRealTimers();
        await expectAllPlacesFree();
    });
});

describe('without a setting', () => {
    const explored = (extra: object = {}) => ({ code: 0, didExecute: true, timedOut: false, truncated: false, stdout: [], stderr: [], buildResult: { code: 0, stderr: [] }, ...extra });
    const lines = (...all: string[]) => all.map(text => ({ text }));
    const hosts = () => service.mock.calls.map(([url]) => new URL(url).host);
    beforeEach(() => { delete process.env.CODE_RUNNER_URL; });

    it.each([
        ['cpp', 'https://godbolt.org/api/compiler/g132/compile', 'c++'],
        ['java', 'https://godbolt.org/api/compiler/java2102/compile', 'java']
    ])('asks Compiler Explorer first for %s', async (language, address, lang) => {
        service.mockResolvedValue(reply(explored({ stdout: lines('3', '', ' 4') })));
        expect(await post({ ...RUN, language })).toEqual({ status: 200, body: { outcome: 'finished', output: '3\n\n 4\n', errors: '' } });
        expect(service).toHaveBeenCalledTimes(1);
        const [url, init] = service.mock.calls[0]!;
        expect(url).toBe(address);
        expect(JSON.parse(init.body as string)).toMatchObject({
            source: RUN.code, lang, allowStoreCodeDebug: false,
            options: { executeParameters: { stdin: RUN.input }, compilerOptions: { executorRequest: true }, filters: { execute: true } }
        });
        expect(JSON.stringify([url, init])).not.toMatch(new RegExp(`${user}|quickdraw`, 'i'));
    });

    const SIGNAL = (name: string) => `Program terminated with signal ${name}`;
    it.each([
        ['a C++ compile error', 'cpp', { code: -1, didExecute: false, buildResult: { stderr: lines('two_sum.cpp:2:5: error: bad', '<source>:9:1: error: worse') } }, ['compile_error', '', 'two_sum.cpp:2:5: error: bad\nprog.cc:9:1: error: worse']],
        ['a Java compile error', 'java', { code: 1, didExecute: false, stderr: lines('<source>:3: error: bad', '1 error') }, ['compile_error', '', 'prog.java:3: error: bad\n1 error']],
        ['a Java exception', 'java', { code: 1, stdout: lines('a'), stderr: lines('Exception in thread "main"', '\tat Main.main(example.java:1)') }, ['crashed', 'a\n', 'Exception in thread "main"\n\tat Main.main(prog.java:1)']],
        ['an exit code', 'cpp', { code: 3 }, ['crashed', '', 'The program ended with code 3.']],
        ['a segfault', 'cpp', { code: 139, stderr: lines(SIGNAL('SIGSEGV (11)')) }, ['crashed', '', 'The program touched memory it may not use.']],
        ['too much memory', 'cpp', { code: 137, stderr: lines(SIGNAL('SIGKILL (9)')) }, ['stopped', '', '']],
        ['an endless loop', 'cpp', { code: 143, timedOut: true, stdout: lines('a'), stderr: lines('Killed - execution timed out after 20s', 'Program terminated with signal: SIGKILL') }, ['stopped', 'a\n', '']],
        ['too much output', 'cpp', { truncated: true, stdout: lines('a', '[Truncated]') }, ['too_much_output', 'a\n[Truncated]\n', '']],
        ['warnings', 'cpp', { stdout: lines('3'), buildResult: { stderr: lines('prog.cc:1:16: warning: unused') } }, ['finished', '3\n', '']]
    ])('explains %s', async (_name, language, sent, [outcome, output, errors]) => {
        service.mockResolvedValue(reply(explored(sent)));
        expect(await post({ ...RUN, language })).toEqual({ status: 200, body: { outcome, output, errors } });
        expect(service).toHaveBeenCalledTimes(1);
    });

    it.each<[string, () => Promise<Response>]>([
        ['cannot be reached', async () => { throw new TypeError('fetch failed PRIVATE-code'); }],
        ['is over its limit', async () => reply('slow down', 429)],
        ['sends something else', async () => reply({ message: 'PRIVATE-code' })],
        ['could not run it and gives no reason', async () => reply(explored({ code: -1, didExecute: false }))]
    ])('asks Wandbox when it %s', async (_name, failure) => {
        service.mockImplementationOnce(failure).mockResolvedValueOnce(reply(answer({ program_output: '3\n' })));
        expect(await post()).toEqual({ status: 200, body: { outcome: 'finished', output: '3\n', errors: '' } });
        expect(hosts()).toEqual(['godbolt.org', 'wandbox.org']);
        expect(logged).toContain('godbolt.org');
        expect(logged).not.toContain('PRIVATE');
        await expectAllPlacesFree();
    });

    it('asks Wandbox after 28 seconds without an answer, and then gives up', async () => {
        vi.useFakeTimers();
        service.mockImplementation(hang);
        const ends = expect(run()).rejects.toMatchObject(NOT_ANSWERING);
        await vi.advanceTimersByTimeAsync(27_900);
        expect(hosts()).toEqual(['godbolt.org']);
        await vi.advanceTimersByTimeAsync(200);
        expect(hosts()).toEqual(['godbolt.org', 'wandbox.org']);
        await vi.advanceTimersByTimeAsync(45_000);
        await ends;
        vi.useRealTimers();
        await expectAllPlacesFree();
    });

    it('does not ask the second one for someone who left', async () => {
        service.mockImplementation(hang);
        const caller = new AbortController();
        const left = expect(run(caller.signal)).rejects.toMatchObject({ status: 499 });
        await vi.waitFor(() => expect(service).toHaveBeenCalledTimes(1));
        caller.abort();
        await left;
        expect(service).toHaveBeenCalledTimes(1);
    });
});

describe('the queue', () => {
    /** Runs that end when told to. */
    function holdRuns() {
        const finish: (() => void)[] = [];
        service.mockImplementation(() => new Promise(resolve => finish.push(() => resolve(reply(answer())))));
        return finish;
    }

    it('runs 4 at once, lets 12 wait in order and refuses the next', async () => {
        const finish = holdRuns();
        const ended: number[] = [];
        const runs = Array.from({ length: 16 }, (_, i) => run().then(() => ended.push(i)));
        await expect(run()).rejects.toMatchObject(BUSY);
        expect(finish).toHaveLength(4);
        for (let i = 0; i < 16; i++) {
            finish[i]!();
            await vi.waitFor(() => expect(ended).toHaveLength(i + 1));
            expect(finish).toHaveLength(Math.min(16, i + 5));
        }
        await Promise.all(runs);
        expect(ended).toEqual(Array.from({ length: 16 }, (_, i) => i));
        await expectAllPlacesFree();
    });

    it('lets nobody wait longer than 20 seconds', async () => {
        vi.useFakeTimers();
        const finish = holdRuns();
        const first = Array.from({ length: 4 }, () => run());
        const late = expect(run()).rejects.toMatchObject(BUSY);
        await vi.advanceTimersByTimeAsync(20_000);
        await late;
        finish.forEach(end => end());
        await Promise.all(first);
        expect(service).toHaveBeenCalledTimes(4);
        vi.useRealTimers();
        await expectAllPlacesFree();
    });

    it('stops the program of someone who left and gives the place to the next', async () => {
        service.mockImplementation(hang);
        const callers = Array.from({ length: 5 }, () => new AbortController());
        const runs = callers.map((c, i) => post({ ...RUN, input: String(i) }, `${user}-${i}`, c.signal).catch(() => 'left'));
        await vi.waitFor(() => expect(service).toHaveBeenCalledTimes(4));

        const { body, signal } = service.mock.calls[0]![1];
        expect(signal!.aborted).toBe(false);
        callers[Number(JSON.parse(body as string).stdin)]!.abort();
        await vi.waitFor(() => expect(service).toHaveBeenCalledTimes(5));
        expect(service.mock.calls.map(([, init]) => init.signal!.aborted)).toEqual([true, false, false, false, false]);

        callers.forEach(c => c.abort());
        expect(await Promise.all(runs)).toEqual(Array(5).fill('left'));
        await vi.waitFor(() => expect(service.mock.calls.every(([, init]) => init.signal!.aborted)).toBe(true));
        expect(logged).toBe('');
        await expectAllPlacesFree();
    });

    it('forgets someone who left while waiting', async () => {
        const finish = holdRuns();
        const first = Array.from({ length: 4 }, () => run());
        const caller = new AbortController();
        const left = expect(run(caller.signal)).rejects.toMatchObject({ status: 499 });
        const next = run();
        caller.abort();
        await left;
        finish.splice(0).forEach(end => end());
        await Promise.all(first);
        await vi.waitFor(() => expect(finish).toHaveLength(1));
        finish[0]!();
        await next;
        expect(service).toHaveBeenCalledTimes(5);
        await expectAllPlacesFree();
    });

    it('does not start for someone who left before', async () => {
        await expect(run(AbortSignal.abort())).rejects.toMatchObject({ status: 499 });
        expect(service).not.toHaveBeenCalled();
    });
});

describe('our own service', () => {
    beforeEach(() => {
        process.env.CODE_RUNNER_URL = 'https://runner.test/run';
        process.env.CODE_RUNNER_SECRET = ' shared-secret ';
    });
    const runAs = (userId: string, signal = new AbortController().signal) => runCode(RUN, signal, userId);
    /** Programs that end when told to, by the number in which they reached the service. */
    function holdRuns() {
        const finish: (() => void)[] = [];
        service.mockImplementation(() => new Promise(resolve => finish.push(() => resolve(reply(answer())))));
        return finish;
    }
    const inInterview = (...ids: string[]) => db.findInterview.mockImplementation(async ({ where }) => ids.includes(where.room.OR[0].adminId) ? { id: 1 } : null);
    async function finishAll(finish: (() => void)[], runs: Promise<unknown>[]) {
        for (let i = 0; i < runs.length; i++) {
            await vi.waitFor(() => expect(finish.length).toBeGreaterThan(i));
            finish[i]!();
        }
        await Promise.all(runs);
    }

    it('gets the secret, and the same request as Wandbox', async () => {
        service.mockResolvedValue(reply(answer({ program_output: '3\n' })));
        expect(await post()).toEqual({ status: 200, body: { outcome: 'finished', output: '3\n', errors: '' } });
        const [url, init] = service.mock.calls[0]!;
        expect(url).toBe('https://runner.test/run');
        expect(init.headers).toMatchObject({ Authorization: 'Bearer shared-secret' });
        expect(JSON.parse(init.body as string)).toMatchObject({ compiler: 'gcc-13.2.0', code: RUN.code, stdin: RUN.input });
        expect(JSON.stringify([url, init])).not.toContain(user);
    });

    it('never passes the code on to the public ones', async () => {
        service.mockResolvedValue(reply({ message: 'Wrong secret' }, 401));
        expect((await post()).status).toBe(502);
        expect(service).toHaveBeenCalledTimes(1);
        expect(logged).toContain('runner.test 401');
        expect(logged).not.toContain('shared-secret');

        delete process.env.CODE_RUNNER_URL;
        expect(await post()).toEqual({ status: 502, body: { message: NOT_ANSWERING.message } });
        expect(service).toHaveBeenCalledTimes(1);
    });

    it('does not tell the secret to anyone else', async () => {
        delete process.env.CODE_RUNNER_SECRET;
        await post();
        expect(service.mock.calls[0]![1].headers).not.toHaveProperty('Authorization');
    });

    it('runs 20 at once, and does not look for interviews before that', async () => {
        const finish = holdRuns();
        const runs = Array.from({ length: 21 }, (_, i) => runAs(`p${i}`));
        await vi.waitFor(() => expect(db.findInterview).toHaveBeenCalledTimes(1));
        expect(finish).toHaveLength(20);
        await finishAll(finish, runs);
    });

    it('does not let an interview wait behind practice', async () => {
        inInterview('candidate', 'interviewer');
        const finish = holdRuns();
        const practice = Array.from({ length: 60 }, (_, i) => runAs(`p${i}`));
        await vi.waitFor(() => expect(db.findInterview).toHaveBeenCalledTimes(40));
        await expect(runAs('one-too-many')).rejects.toMatchObject(BUSY);
        expect(finish).toHaveLength(20);

        const interview = [runAs('candidate'), runAs('interviewer')];
        await vi.waitFor(() => expect(finish).toHaveLength(22));
        // Practice does not get the places that were kept for interviews
        finish[0]!();
        finish[1]!();
        await Promise.all(practice.slice(0, 2));
        expect(finish).toHaveLength(22);
        finish[2]!();
        await vi.waitFor(() => expect(finish).toHaveLength(23));
        finish.splice(0, 3);
        await finishAll(finish, [...practice.slice(3), ...interview]);
    });

    it('lets an interview go first when even its places are taken', async () => {
        inInterview(...Array.from({ length: 12 }, (_, i) => `i${i}`));
        const finish = holdRuns();
        const order: string[] = [];
        const first = Array.from({ length: 20 }, (_, i) => runAs(`p${i}`));
        const late = [runAs('late').then(() => order.push('late'))];
        await vi.waitFor(() => expect(db.findInterview).toHaveBeenCalledTimes(1));
        const interviews = Array.from({ length: 12 }, (_, i) => runAs(`i${i}`).then(() => order.push(`i${i}`)));
        await vi.waitFor(() => expect(finish).toHaveLength(30));
        await vi.waitFor(() => expect(db.findInterview).toHaveBeenCalledTimes(13));
        await finishAll(finish, [...first, ...interviews, ...late]);
        expect(order.at(-1)).toBe('late');
        expect(order.indexOf('i10')).toBeLessThan(order.indexOf('i11'));
    });

    it('still runs programs when the database does not answer', async () => {
        db.findInterview.mockRejectedValue(new Error('no database'));
        const finish = holdRuns();
        const runs = Array.from({ length: 21 }, (_, i) => runAs(`p${i}`));
        await finishAll(finish, runs);
        expect(logged).toContain('Could not look for an interview');
    });
});
