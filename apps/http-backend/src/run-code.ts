import { Router } from 'express';
import type { Response } from 'express';
import { z } from 'zod';
import { MAX_RUN_OUTPUT_CHARS, RunCodeSchema, type RunCode, type RunResult, type ServerRunLanguage } from '@repo/common/run';
import { prismaClient } from '@repo/db/client';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { middleware } from './middleware.js';
import { limitOf } from './shared.js';

const EXPLORER_URL = 'https://godbolt.org/api/compiler/';
const WANDBOX_URL = 'https://wandbox.org/api/compile.json';
/** Compiler Explorer stops a program after 20 s. Without an answer by then, Wandbox gets its turn. */
const EXPLORER_TIMEOUT_MS = 28_000;
/** Wandbox stops a program after about 33 s. */
const WANDBOX_TIMEOUT_MS = 45_000;
/** Wandbox cuts what a program prints at 128 KB, but sends it twice and can need 6 bytes for one character. */
const MAX_ANSWER_BYTES = 2_000_000;
/** How many programs run at once, how many wait, and how many more may run for people who are in an interview. */
interface Places { running: number; waiting: number; forInterviews: number }
/** All users share this server's address at the services, so it must not send many at once. */
const SHARED: Places = { running: 4, waiting: 12, forInterviews: 0 };
/** Our own service starts a machine for each program, up to 5 in a second. */
const OWN: Places = { running: 20, waiting: 40, forInterviews: 10 };
const MAX_RUNNING_EACH = 2;
const MAX_WAIT_MS = 20_000;

const SEGFAULT = 'The program touched memory it may not use.';

const WANDBOX_COMPILERS: Record<ServerRunLanguage, object> = {
    java: { compiler: 'openjdk-jdk-21+35' },
    // Its name for C++20
    cpp: { compiler: 'gcc-13.2.0', options: 'c++2a', 'compiler-option-raw': '-O2' }
};
const EXPLORER_COMPILERS: Record<ServerRunLanguage, { id: string; lang: string; userArguments: string }> = {
    java: { id: 'java2102', lang: 'java', userArguments: '' },
    cpp: { id: 'g132', lang: 'c++', userArguments: '-std=c++20 -O2 -fdiagnostics-color=never' }
};

const AnswerSchema = z.object({
    status: z.string(),
    compiler_error: z.string().default(''),
    program_output: z.string().default(''),
    program_error: z.string().default('')
});
type Answer = z.infer<typeof AnswerSchema>;

const LinesSchema = z.array(z.object({ text: z.string() })).default([]);
const ExplorerSchema = z.object({
    code: z.number(),
    didExecute: z.boolean().default(false),
    timedOut: z.boolean().default(false),
    truncated: z.boolean().default(false),
    stdout: LinesSchema,
    stderr: LinesSchema,
    buildResult: z.object({ stderr: LinesSchema }).optional()
});

const busy = () => new HttpError(429, 'Many people are running code right now. Try again in a minute.');
const callerLeft = () => new HttpError(499, 'The request was cancelled.');
const notAnswering = () => new HttpError(502, 'The service that runs Java and C++ is not answering. Try again in a minute.');

let running = 0;
const waiting: { enter: () => void; isUrgent: boolean }[] = [];

/** Waits for one of the places at the service. Whoever gets one must give it back. */
async function takePlace(caller: AbortSignal, places: Places, isInInterview: () => Promise<boolean>): Promise<void> {
    if (caller.aborted) throw callerLeft();
    // Asked only when it makes a difference
    const isUrgent = running >= places.running && places.forInterviews > 0 && await isInInterview();
    if (caller.aborted) throw callerLeft();
    if (running < places.running + (isUrgent ? places.forInterviews : 0)) {
        running++;
        return;
    }
    if (!isUrgent && waiting.length >= places.waiting) throw busy();
    await new Promise<void>((resolve, reject) => {
        const settle = (finish: () => void) => {
            clearTimeout(timer);
            caller.removeEventListener('abort', onLeave);
            finish();
        };
        const waiter = { enter: () => settle(resolve), isUrgent };
        const giveUp = (error: HttpError) => {
            waiting.splice(waiting.indexOf(waiter), 1);
            settle(() => reject(error));
        };
        const onLeave = () => giveUp(callerLeft());
        const timer = setTimeout(() => giveUp(busy()), MAX_WAIT_MS);
        caller.addEventListener('abort', onLeave);
        // Before all who practise, and behind the others in interviews
        const firstPractice = waiting.findIndex((other) => !other.isUrgent);
        if (isUrgent && firstPractice >= 0) waiting.splice(firstPractice, 0, waiter);
        else waiting.push(waiter);
    });
}

function givePlaceBack(places: Places) {
    // The places for interviews are not passed on to people who practise
    const isKept = running > places.running && !waiting[0]?.isUrgent;
    const next = isKept ? undefined : waiting.shift();
    if (next) next.enter();
    else running--;
}

async function readText(response: globalThis.Response): Promise<string> {
    const chunks: Uint8Array[] = [];
    const reader = response.body?.getReader();
    let size = 0;
    while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_ANSWER_BYTES) throw new Error('Answer too long');
        chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
}

/** Sends the request and reads the answer with `read`, which throws when it is not a usable one. */
async function ask<T>(url: string, body: object, timeout: number, caller: AbortSignal, read: (answer: unknown) => T, secret?: string): Promise<T> {
    const request = new AbortController();
    const stop = () => request.abort();
    const timer = setTimeout(stop, timeout);
    caller.addEventListener('abort', stop);
    let status: number | undefined;
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'code-runner', ...(secret && { Authorization: `Bearer ${secret}` }) },
            body: JSON.stringify(body),
            redirect: 'error',
            signal: request.signal
        });
        status = response.status;
        if (!response.ok) throw new Error('Refused');
        return read(JSON.parse(await readText(response)));
    } catch (e) {
        // The answer may not be read to its end, and this closes the connection
        stop();
        if (caller.aborted) throw callerLeft();
        // Not the message, because it could quote the code
        console.error('Code service failed:', new URL(url).host, status ?? 'no answer', e instanceof Error ? e.name : typeof e);
        throw notAnswering();
    } finally {
        clearTimeout(timer);
        caller.removeEventListener('abort', stop);
    }
}

const cut = (outcome: RunResult['outcome'], output: string, errors: string): RunResult =>
    ({ outcome, output: output.slice(0, MAX_RUN_OUTPUT_CHARS), errors: errors.slice(0, MAX_RUN_OUTPUT_CHARS) });

/** `secret` is for our own service, which speaks the same language (apps/code-runner). */
const askWandbox = (url: string, { language, code, input }: RunCode, caller: AbortSignal, secret?: string): Promise<RunResult> =>
    ask(url, { ...WANDBOX_COMPILERS[language], code, stdin: input }, WANDBOX_TIMEOUT_MS, caller, (answer) => readWandbox(AnswerSchema.parse(answer)), secret);

function readWandbox({ status, compiler_error, program_output, program_error }: Answer): RunResult {
    const result = (outcome: RunResult['outcome'], errors = program_error) => cut(outcome, program_output, errors);
    const isSilent = !program_output && !program_error;

    if (status === '0') return result('finished');
    // Warnings come in the same field, and then the program did run. It may have ended with 1 without a word.
    if (isSilent && /\berror:/i.test(compiler_error)) return result('compile_error', compiler_error);
    if (status === '137') return result('stopped');
    // No status: the service gave up on it because of the length of its output
    if (status === '') return result(isSilent ? 'stopped' : 'too_much_output');
    // First, so that it is not cut off
    if (status === '139') return result('crashed', program_error ? `${SEGFAULT}\n${program_error}` : SEGFAULT);
    return result('crashed', program_error || `The program ended with code ${status}.`);
}

function askExplorer({ language, code, input }: RunCode, caller: AbortSignal): Promise<RunResult> {
    const { id, lang, userArguments } = EXPLORER_COMPILERS[language];
    return ask(`${EXPLORER_URL}${id}/compile`, {
        source: code,
        lang,
        // They would keep the code of a failed run for up to a week
        allowStoreCodeDebug: false,
        options: {
            userArguments,
            executeParameters: { args: [], stdin: input },
            compilerOptions: { executorRequest: true },
            filters: { execute: true },
            tools: [],
            libraries: []
        }
    }, EXPLORER_TIMEOUT_MS, caller, (answer) => readExplorer(language, ExplorerSchema.parse(answer)));
}

function readExplorer(language: ServerRunLanguage, answer: z.infer<typeof ExplorerSchema>): RunResult {
    // The file gets the name that it has at Wandbox, which the site knows
    const file = language === 'java' ? 'prog.java' : 'prog.cc';
    const text = (lines: { text: string }[]) => lines.map((line) => line.text).join('\n')
        .replace(/<source>|\/app\/example\.\w+|\bexample\.(java|cpp)\b/g, file);

    if (!answer.didExecute) {
        const errors = text(answer.buildResult?.stderr.length ? answer.buildResult.stderr : answer.stderr);
        // Without a reason it is their problem, and the other service can try
        if (!/\berror:/i.test(errors)) throw new Error('Not run');
        return cut('compile_error', '', errors);
    }

    // Its own words about how the program ended. We have ours.
    const errors = text(answer.stderr.filter((line) => !/^(Program terminated with signal|Killed - )/.test(line.text)));
    const output = answer.stdout.map((line) => `${line.text}\n`).join('');
    if (answer.timedOut || answer.code === 137) return cut('stopped', output, errors);
    if (answer.truncated) return cut('too_much_output', output, errors);
    if (answer.code === 0) return cut('finished', output, errors);
    if (answer.code === 139) return cut('crashed', output, errors ? `${SEGFAULT}\n${errors}` : SEGFAULT);
    return cut('crashed', output, errors || `The program ended with code ${answer.code}.`);
}

/** Is this person in a company interview that is going on now? Asked here, because the browser could say anything. */
async function isInInterview(userId: string): Promise<boolean> {
    try {
        return await prismaClient.interview.findFirst({
            where: {
                startedAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) },
                endedAt: null,
                cancelledAt: null,
                room: { visibility: 'PRIVATE', OR: [{ adminId: userId }, { members: { some: { userId } } }] }
            },
            select: { id: true }
        }) !== null;
    } catch (e) {
        console.error('Could not look for an interview:', e instanceof Error ? e.name : typeof e);
        return false;
    }
}

/** Runs a Java or C++ program at an outside service, or at our own. Throws only HttpError. */
export async function runCode(run: RunCode, caller: AbortSignal, userId = ''): Promise<RunResult> {
    // Read here, because the settings are loaded after this file
    const url = process.env.CODE_RUNNER_URL?.trim();
    const secret = process.env.CODE_RUNNER_SECRET?.trim();
    if (url === 'off') {
        throw new HttpError(501, 'Java and C++ cannot be run on this server. Python and TypeScript still work.');
    }
    if (secret && !url) {
        // Somebody wanted our own service. The code must not go to the public ones instead.
        console.error('CODE_RUNNER_SECRET is set, but not CODE_RUNNER_URL');
        throw notAnswering();
    }
    const places = secret ? OWN : SHARED;
    await takePlace(caller, places, () => isInInterview(userId));
    try {
        if (url) return await askWandbox(url, run, caller, secret);
        return await askExplorer(run, caller).catch((e) => {
            if (caller.aborted) throw e;
            return askWandbox(WANDBOX_URL, run, caller);
        });
    } finally {
        givePlaceBack(places);
    }
}

/** Aborts when the person closes the page or stops waiting. */
function callerSignal(res: Response): AbortSignal {
    const controller = new AbortController();
    // The login takes a moment, so they may be gone already
    if (res.destroyed || res.req.socket.destroyed) controller.abort();
    else res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    return controller.signal;
}

export function createRunCodeRouter(): Router {
    const router: Router = Router();

    const runLimiter = limitOf('run-code', {
        windowMs: 60 * 1000,
        limit: 15,
        keyGenerator: userIdOf,
        message: { message: 'You have run code many times. Wait a minute and try again.' }
    });

    // One person must not take all the places. The page runs one program at a time, so two leaves
    // room for a second tab.
    const active = new Map<string, number>();

    router.post('/code/run', middleware, runLimiter, handle(async (req, res): Promise<RunResult> => {
        const run = parse(RunCodeSchema, req.body);
        const userId = userIdOf(req);
        const mine = active.get(userId) ?? 0;
        if (mine >= MAX_RUNNING_EACH) throw new HttpError(429, 'Your other programs are still running. Stop one or wait until it ends.');
        active.set(userId, mine + 1);
        try {
            return await runCode(run, callerSignal(res), userId);
        } finally {
            const left = active.get(userId)! - 1;
            if (left) active.set(userId, left);
            else active.delete(userId);
        }
    }));

    return router;
}
