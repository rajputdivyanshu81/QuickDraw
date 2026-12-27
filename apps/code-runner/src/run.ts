import { chmodSync, chownSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COMPILE, MAX_CODE_CHARS, MAX_INPUT_CHARS, RUN } from './limits.ts';
import { runInSandbox, STRANGER, type Ended } from './sandbox.ts';

/**
 * The names that http-backend uses for its two compilers, which are the ones of Wandbox. Any other is refused, so nobody
 * gets another version than they were promised. Its other options are fixed here and not read from the request.
 */
export const COMPILERS = { 'openjdk-jdk-21+35': 'java', 'gcc-13.2.0': 'cpp' } as const;
type Language = (typeof COMPILERS)[keyof typeof COMPILERS];

export interface Program { language: Language; code: string; input: string }

/** The part of an answer of Wandbox that http-backend reads. */
export interface Answer {
    /** The exit code. 137 also when it took too long or too much memory. Empty when it printed too much. */
    status: string;
    compiler_error: string;
    program_output: string;
    program_error: string;
}

/** null when it is not a request that we understand. */
export function readProgram(body: unknown): Program | null {
    if (typeof body !== 'object' || body === null) return null;
    const { compiler, code, stdin = '' } = body as Record<string, unknown>;
    if (typeof compiler !== 'string' || !Object.hasOwn(COMPILERS, compiler)) return null;
    if (typeof code !== 'string' || !code || code.length > MAX_CODE_CHARS) return null;
    if (typeof stdin !== 'string' || stdin.length > MAX_INPUT_CHARS) return null;
    return { language: COMPILERS[compiler as keyof typeof COMPILERS], code, input: stdin };
}

// The parallel collector and the files for other tools only cost time and threads here
const JAVA = ['java', '-XX:+UseSerialGC', '-XX:-UsePerfData', '-Xshare:auto'];

const LANGUAGES: Record<Language, { file: string; compile: string[]; start: (compiled: Ended) => string[]; run: typeof RUN; build: typeof RUN }> = {
    java: {
        file: 'prog.java',
        compile: [
            ...JAVA, '-XX:TieredStopAtLevel=1', '-Xmx768m', '-XX:SharedArchiveFile=/usr/lib/code-runner/compile.jsa',
            '-cp', '/usr/lib/code-runner/compile.jar', 'Compile', 'prog.java'
        ],
        // The compiler prints the name of the class that has main
        start: ({ output }) => [
            ...JAVA, '-Xmx512m', '-XX:MaxMetaspaceSize=128m', '-XX:MaxDirectMemorySize=64m', '-XX:ActiveProcessorCount=2', '-cp', '/work', output.trim()
        ],
        build: COMPILE,
        run: RUN
    },
    cpp: {
        file: 'prog.cc',
        // The Dockerfile prepares <bits/stdc++.h> with the same options, or it would not be used
        // Its messages with plain quotes, as from the public services. In UTF-8 it writes curly ones.
        compile: ['env', 'LC_ALL=C', 'g++-13', '-std=c++20', '-O2', '-fdiagnostics-color=never', 'prog.cc', '-o', 'prog'],
        start: () => ['/work/prog'],
        build: { ...COMPILE, addressSpace: COMPILE.memory },
        run: { ...RUN, addressSpace: RUN.memory }
    }
};

const TOO_LONG = `error: Compiling took longer than ${COMPILE.seconds} seconds, so it was stopped.`;
const TOO_BIG = 'error: Compiling needed too much memory, so it was stopped.';

/** http-backend looks for "error:" to tell a compiler that failed from a program that did. */
function compileErrors({ stopped, errors }: Ended): string {
    if (stopped === 'time') return `${TOO_LONG}\n${errors}`;
    if (stopped === 'memory') return `${TOO_BIG}\n${errors}`;
    return /\berror:/i.test(errors) ? errors : `error: The compiler could not finish.\n${errors}`;
}

export async function runProgram({ language, code, input }: Program, signal?: AbortSignal): Promise<Answer> {
    const { file, compile, start, build, run } = LANGUAGES[language];
    const folder = mkdtempSync(join(tmpdir(), 'run-'));
    try {
        writeFileSync(join(folder, file), code);
        // Bubblewrap goes in there when it has given up the right to open everything
        chmodSync(folder, 0o755);
        chownSync(folder, STRANGER, STRANGER);
        const compiled = await runInSandbox({ command: compile, folder, canWrite: true, input: '', limits: build }, signal);
        if (compiled.stopped || compiled.code !== 0) {
            return { status: '1', compiler_error: compileErrors(compiled), program_output: '', program_error: '' };
        }
        // Warnings are left out. In a program that ends silently they could be taken for errors.
        const ended = await runInSandbox({ command: start(compiled), folder, canWrite: false, input, limits: run }, signal);
        const status = ended.stopped === 'output' ? '' : ended.stopped ? '137' : String(ended.code);
        return { status, compiler_error: '', program_output: ended.output, program_error: ended.errors };
    } finally {
        // Does not follow links. Nothing in there runs any more.
        rmSync(folder, { recursive: true, force: true });
    }
}
