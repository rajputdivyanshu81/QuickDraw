import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as common from '@repo/common/run';
import { COMPILE, MAX_CODE_CHARS, MAX_INPUT_CHARS, MAX_OUTPUT_BYTES, MAX_SHOWN_CHARS, RUN } from './limits.ts';
import type { Answer, Program } from './run.ts';
import { readProgram } from './run.ts';
import { commandOf } from './sandbox.ts';
import { seccompFilter } from './seccomp.ts';
import { createHooks, createRunner } from './server.ts';

const CPP = { compiler: 'gcc-13.2.0', code: 'int main() {}', stdin: '1' };
const ANSWER: Answer = { status: '0', compiler_error: '', program_output: 'é\n', program_error: '' };

let open: Server[] = [];
afterEach(() => {
    open.forEach((server) => { server.closeAllConnections(); server.close(); });
    open = [];
    vi.restoreAllMocks();
});
async function start(server: Server) {
    open.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const send = (url: string, body: unknown = CPP, secret = 'right', signal?: AbortSignal) => fetch(`${url}/run`, {
    method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: typeof body === 'string' ? body : JSON.stringify(body), signal
});

it('has the same limits as the site', () => {
    expect([MAX_CODE_CHARS, MAX_INPUT_CHARS, MAX_SHOWN_CHARS]).toEqual([common.MAX_RUN_CODE_CHARS, common.MAX_RUN_INPUT_CHARS, common.MAX_RUN_OUTPUT_CHARS]);
    // Both outputs, each byte as \u0000 in JSON, in the 2 MB that run-code.ts reads
    expect(MAX_OUTPUT_BYTES * 2 * 6).toBeLessThan(1_900_000);
    // run-code.ts waits 45 seconds, and the machine has to start as well
    expect(COMPILE.seconds + RUN.seconds).toBeLessThanOrEqual(35);
});

describe('a request', () => {
    it('is only the two compilers, the code and the input', () => {
        expect(readProgram({ ...CPP, options: 'x', 'compiler-option-raw': '-fplugin=x' })).toEqual({ language: 'cpp', code: CPP.code, input: '1' });
        expect(readProgram({ compiler: 'openjdk-jdk-21+35', code: 'x' })).toEqual({ language: 'java', code: 'x', input: '' });
        for (const wrong of [null, 'x', [], {}, { ...CPP, compiler: 'gcc-head' }, { ...CPP, compiler: '__proto__' }, { ...CPP, compiler: ['gcc-13.2.0'] },
            { ...CPP, code: '' }, { ...CPP, code: 1 }, { ...CPP, code: 'x'.repeat(150_001) }, { ...CPP, stdin: 'x'.repeat(10_001) }]) expect(readProgram(wrong)).toBeNull();
    });
});

describe('the sandbox', () => {
    const step = { command: ['program', '--cap-add', 'ALL'], folder: '/tmp/run-1', input: '', limits: RUN };

    it('gives up every right before the program starts', () => {
        const command = commandOf({ ...step, canWrite: false }).join(' ');
        for (const wall of ['unshare --net', '--unshare-pid', '--unshare-ipc', '--clearenv', '--die-with-parent', '--new-session', '--cap-drop ALL', '--seccomp 3']) expect(command).toContain(wall);
        expect(command).toContain('--ro-bind /tmp/run-1 /work');
        // Its own words come last, where they are not options of anything
        expect(command).toMatch(/--reuid=10001 --regid=10001 --clear-groups --bounding-set=-all --inh-caps=-all --no-new-privs prlimit [^/]* -- program --cap-add ALL$/);
    });

    it('lets only the compiler write to its folder', () => {
        expect(commandOf({ ...step, canWrite: true }).join(' ')).toContain(' --bind /tmp/run-1 /work');
        expect(commandOf({ ...step, canWrite: false }).join(' ')).not.toContain(' --bind ');
    });

    /** Does what the kernel does with the list. */
    function ask(filter: Buffer, arch: number, call: number, first = 0): number {
        const data = new Map([[0, call], [4, arch], [16, first]]);
        let loaded = 0;
        for (let at = 0; at < filter.length / 8; at++) {
            const [code, yes, no, value] = [filter.readUInt16LE(at * 8), filter[at * 8 + 2]!, filter[at * 8 + 3]!, filter.readUInt32LE(at * 8 + 4)];
            if (code === 0x06) return value;
            if (code === 0x20) loaded = data.get(value)!;
            else at += { 0x15: loaded === value, 0x35: loaded >= value, 0x45: (loaded & value) !== 0 }[code] ? yes : no;
        }
        throw new Error('It has no end');
    }
    const ALLOWED = 0x7fff0000, KILLED = 0x80000000, REFUSED = 0x00050001;

    it.each([
        ['x64', 0xc000003e, { read: 0, mount: 165, unshare: 272, clone: 56, socket: 41, memfd: 319 }],
        ['arm64', 0xc00000b7, { read: 63, mount: 40, unshare: 97, clone: 220, socket: 198, memfd: 279 }]
    ])('refuses the ways out on %s', (machine, arch, call) => {
        const filter = seccompFilter(machine);
        expect(filter.length % 8).toBe(0);
        const said = (number: number, first?: number) => ask(filter, arch, number, first);
        expect(said(call.read)).toBe(ALLOWED);
        expect([call.mount, call.unshare, call.memfd].map((number) => said(number))).toEqual([REFUSED, REFUSED, REFUSED]);
        // A new thread or process, and the same in a new namespace of users
        expect(said(call.clone, 0x3d0f00)).toBe(ALLOWED);
        expect(said(call.clone, 17)).toBe(ALLOWED);
        expect(said(call.clone, 0x10000000 | 17)).toBe(REFUSED);
        expect(said(435)).toBe(0x00050000 | 38);
        expect([1, 2, 10].map((family) => said(call.socket, family))).toEqual([ALLOWED, ALLOWED, ALLOWED]);
        expect([0, 16, 17, 40].map((family) => said(call.socket, family))).toEqual(Array(4).fill(0x00050000 | 97));
        expect(said(0x40000000 | call.read)).toBe(KILLED);
        expect(ask(filter, 0x40000003, call.read)).toBe(KILLED);
    });

    it('does not start on a machine without a list', () => {
        expect(() => seccompFilter('riscv64')).toThrow();
    });
});

describe('the server', () => {
    it('answers with what the program did', async () => {
        const run = vi.fn(async () => ANSWER);
        const url = await start(createRunner({ secret: 'right', once: false, run }));
        const response = await send(url);
        expect([response.status, await response.json()]).toEqual([200, ANSWER]);
        expect(run).toHaveBeenCalledWith({ language: 'cpp', code: CPP.code, input: '1' }, expect.any(AbortSignal));
        expect((await fetch(`${url}/health`)).status).toBe(200);
    });

    it('needs the secret, and a request that it understands', async () => {
        const run = vi.fn(async () => ANSWER);
        const url = await start(createRunner({ secret: 'right', once: false, run }));
        for (const secret of ['', 'wrong', 'right ', 'righ', 'rïght']) expect((await send(url, CPP, encodeURI(secret))).status).toBe(401);
        for (const body of ['{', 'null', '{}', 'x'.repeat(1_000_001)]) expect((await send(url, body)).status).toBe(400);
        expect((await fetch(url, { headers: { Authorization: 'Bearer right' } })).status).toBe(404);
        expect(run).not.toHaveBeenCalled();
    });

    it('runs one program at a time, lets 8 wait and refuses the next', async () => {
        const ends: (() => void)[] = [];
        const run = vi.fn(() => new Promise<Answer>((resolve) => ends.push(() => resolve(ANSWER))));
        const url = await start(createRunner({ secret: 'right', once: false, run }));
        const all = Array.from({ length: 10 }, () => send(url).then((response) => response.status));
        const refused = await Promise.race(all);
        expect(refused).toBe(429);
        for (let i = 0; i < 9; i++) {
            await vi.waitFor(() => expect(ends).toHaveLength(i + 1));
            ends[i]!();
        }
        expect((await Promise.all(all)).sort()).toEqual([...Array(9).fill(200), 429]);
    });

    it('stops the program of a caller who left, and goes on with the next', async () => {
        const seen: AbortSignal[] = [];
        const run = vi.fn((_program: Program, signal: AbortSignal) => new Promise<Answer>((resolve, reject) => {
            seen.push(signal);
            if (seen.length > 1) return resolve(ANSWER);
            signal.addEventListener('abort', () => reject(new Error('left')));
        }));
        const url = await start(createRunner({ secret: 'right', once: false, run }));
        const caller = new AbortController();
        const left = send(url, CPP, 'right', caller.signal).catch(() => 'left');
        await vi.waitFor(() => expect(seen).toHaveLength(1));
        const next = send(url);
        caller.abort();
        expect(await left).toBe('left');
        expect((await next).status).toBe(200);
    });

    it('does not say why when the walls do not stand', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const url = await start(createRunner({ secret: 'right', once: false, run: async () => { throw new Error('no bwrap'); } }));
        const response = await send(url);
        expect([response.status, await response.text()]).toEqual([500, '{"message":"The program could not be run"}']);
        expect(log).toHaveBeenCalledWith('Could not run a program:', 'no bwrap');
    });

    it('in a MicroVM runs one program for ever', async () => {
        const run = vi.fn(async () => ANSWER);
        const url = await start(createRunner({ secret: null, once: true, run }));
        expect((await send(url, '{}', '')).status).toBe(400);
        expect((await send(url, CPP, '')).status).toBe(200);
        expect((await send(url, CPP, '')).status).toBe(410);
        expect(run).toHaveBeenCalledTimes(1);
    });
});

describe('the hooks of a MicroVM', () => {
    const ask = (url: string, hook: string) => fetch(`${url}/aws/lambda-microvms/runtime/v1/${hook}`, { method: 'POST' }).then((response) => response.status);

    it('say when the compilers are warm, once for the snapshot and once for the first machine', async () => {
        const ends: (() => void)[] = [];
        const url = await start(createHooks(() => new Promise((resolve) => ends.push(resolve))));
        for (const [i, hook] of ['ready', 'validate'].entries()) {
            expect([await ask(url, hook), await ask(url, hook)]).toEqual([503, 503]);
            expect(ends).toHaveLength(i + 1);
            ends[i]!();
            await vi.waitFor(async () => expect(await ask(url, hook)).toBe(200));
        }
        expect([await ask(url, 'run'), await ask(url, 'terminate')]).toEqual([200, 200]);
        expect((await fetch(`${url}/run`, { method: 'POST' })).status).toBe(404);
    });

    it('let the build fail when something does not work', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const url = await start(createHooks(async () => { throw new Error('no compiler'); }));
        await ask(url, 'ready');
        await vi.waitFor(async () => expect(await ask(url, 'ready')).toBe(500));
    });
});
