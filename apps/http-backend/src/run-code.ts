import { Router } from 'express';
import type { Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { MAX_RUN_OUTPUT_CHARS, RunCodeSchema, type RunCode, type RunResult, type ServerRunLanguage } from '@repo/common/run';
import { HttpError, handle, parse, userIdOf } from './http.js';
import { middleware } from './middleware.js';

const DEFAULT_URL = 'https://wandbox.org/api/compile.json';
/** The service itself stops a program after about 33 s. */
const ANSWER_TIMEOUT_MS = 45_000;
/** It cuts what a program prints at 128 KB, but sends it twice and can need 6 bytes for one character. */
const MAX_ANSWER_BYTES = 2_000_000;
// All users share this server's address there, so it must not send many at once.
const MAX_RUNNING = 4;
const MAX_WAITING = 12;
const MAX_WAIT_MS = 20_000;

const SEGFAULT = 'The program touched memory it may not use.';

const COMPILERS: Record<ServerRunLanguage, object> = {
    java: { compiler: 'openjdk-jdk-21+35' },
    // Its name for C++20
    cpp: { compiler: 'gcc-13.2.0', options: 'c++2a', 'compiler-option-raw': '-O2' }
};

const AnswerSchema = z.object({
    status: z.string(),
    compiler_error: z.string().default(''),
    program_output: z.string().default(''),
    program_error: z.string().default('')
});
type Answer = z.infer<typeof AnswerSchema>;

const busy = () => new HttpError(429, 'Many people are running code right now. Try again in a minute.');
const callerLeft = () => new HttpError(499, 'The request was cancelled.');
const notAnswering = () => new HttpError(502, 'The service that runs Java and C++ is not answering. Try again in a minute.');

let running = 0;
const waiting: (() => void)[] = [];

/** Waits for one of the places at the service. Whoever gets one must give it back. */
async function takePlace(caller: AbortSignal): Promise<void> {
    if (caller.aborted) throw callerLeft();
    if (running < MAX_RUNNING) {
        running++;
        return;
    }
    if (waiting.length >= MAX_WAITING) throw busy();
    await new Promise<void>((resolve, reject) => {
        const settle = (finish: () => void) => {
            clearTimeout(timer);
            caller.removeEventListener('abort', onLeave);
            finish();
        };
        const enter = () => settle(resolve);
        const giveUp = (error: HttpError) => {
            waiting.splice(waiting.indexOf(enter), 1);
            settle(() => reject(error));
        };
        const onLeave = () => giveUp(callerLeft());
        const timer = setTimeout(() => giveUp(busy()), MAX_WAIT_MS);
        caller.addEventListener('abort', onLeave);
        waiting.push(enter);
    });
}

function givePlaceBack() {
    const next = waiting.shift();
    if (next) next();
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

async function askService(url: string, { language, code, input }: RunCode, caller: AbortSignal): Promise<Answer> {
    const request = new AbortController();
    const stop = () => request.abort();
    const timer = setTimeout(stop, ANSWER_TIMEOUT_MS);
    caller.addEventListener('abort', stop);
    let status: number | undefined;
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'code-runner' },
            body: JSON.stringify({ ...COMPILERS[language], code, stdin: input }),
            redirect: 'error',
            signal: request.signal
        });
        status = response.status;
        if (!response.ok) throw new Error('Refused');
        return AnswerSchema.parse(JSON.parse(await readText(response)));
    } catch (e) {
        // The answer may not be read to its end, and this closes the connection
        stop();
        if (caller.aborted) throw callerLeft();
        // Not the message, because it could quote the code
        console.error('Code service failed:', status ?? 'no answer', e instanceof Error ? e.name : typeof e);
        throw notAnswering();
    } finally {
        clearTimeout(timer);
        caller.removeEventListener('abort', stop);
    }
}

function readAnswer({ status, compiler_error, program_output, program_error }: Answer): RunResult {
    const result = (outcome: RunResult['outcome'], errors = program_error): RunResult => ({
        outcome,
        output: program_output.slice(0, MAX_RUN_OUTPUT_CHARS),
        errors: errors.slice(0, MAX_RUN_OUTPUT_CHARS)
    });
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

/** Runs a Java or C++ program at the outside service. Throws only HttpError. */
export async function runCode(run: RunCode, caller: AbortSignal): Promise<RunResult> {
    // Read here, because the settings are loaded after this file
    const url = process.env.CODE_RUNNER_URL?.trim() || DEFAULT_URL;
    if (url === 'off') {
        throw new HttpError(501, 'Java and C++ cannot be run on this server. Python and TypeScript still work.');
    }
    await takePlace(caller);
    try {
        return readAnswer(await askService(url, run, caller));
    } finally {
        givePlaceBack();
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

    const runLimiter = rateLimit({
        windowMs: 60 * 1000,
        limit: 15,
        keyGenerator: userIdOf,
        message: { message: 'You have run code many times. Wait a minute and try again.' },
        standardHeaders: 'draft-7',
        legacyHeaders: false
    });

    router.post('/code/run', middleware, runLimiter, handle((req, res): Promise<RunResult> =>
        runCode(parse(RunCodeSchema, req.body), callerSignal(res))));

    return router;
}
