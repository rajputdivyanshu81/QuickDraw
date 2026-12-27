/**
 * Starts one program of a stranger where it sees nothing and reaches nobody, and ends it with everything it started.
 *
 * Bubblewrap gives it its own processes, network (with nobody on it) and files: the compilers, which it can only read,
 * its own folder, and a /tmp in memory that disappears with it. It runs as a user who owns nothing else. In production
 * the machine around all this is used once and thrown away, so this wall is the inner one of two.
 */
import { spawn } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { MAX_OUTPUT_BYTES, type Limits } from './limits.ts';
import { usedMemory } from './memory.ts';
import { seccompFilter } from './seccomp.ts';

/** Who the programs run as. No name belongs to it. */
export const STRANGER = 10_001;
const LOOK_MS = 50;
/** Not in /usr/bin, see the Dockerfile */
const WALLS = '/usr/lib/code-runner';

export interface Step {
    command: string[];
    /** Becomes /work */
    folder: string;
    canWrite: boolean;
    input: string;
    limits: Limits;
}

export interface Ended {
    /** Why we stopped it, if we did */
    stopped: 'time' | 'memory' | 'output' | null;
    /** 128 + the signal when one ended it, as in a shell */
    code: number;
    output: string;
    errors: string;
}

export function commandOf({ command, folder, canWrite, limits }: Step): string[] {
    const { seconds, addressSpace, processes, fileSize, scratch } = limits;
    return [
        // When the machine runs out of memory, the kernel ends this first and not the runner.
        // And the runner has to get its turn to stop it.
        'choom', '-n', '1000', '--', 'nice', '-n', '10',
        // A network with nobody on it. Bubblewrap would do this too, but wants more rights to add an address for itself.
        `${WALLS}/unshare`, '--net', '--',
        `${WALLS}/bwrap`,
        '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-cgroup-try',
        '--die-with-parent', '--new-session',
        '--ro-bind', '/usr', '/usr',
        '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
        '--perms', '0755', '--dir', '/opt', '--ro-bind', '/opt/java', '/opt/java',
        '--proc', '/proc', '--dev', '/dev',
        '--size', String(scratch), '--perms', '1777', '--tmpfs', '/tmp',
        canWrite ? '--bind' : '--ro-bind', folder, '/work',
        '--chdir', canWrite ? '/work' : '/tmp',
        '--clearenv', '--setenv', 'PATH', '/usr/bin:/opt/java/openjdk/bin', '--setenv', 'HOME', '/tmp', '--setenv', 'LANG', 'C.UTF-8',
        // Only what the next command needs to become someone else and give up the rest
        '--cap-drop', 'ALL', '--cap-add', 'CAP_SETUID', '--cap-add', 'CAP_SETGID', '--cap-add', 'CAP_SETPCAP',
        '--seccomp', '3', '--json-status-fd', '4',
        '--',
        'setpriv', `--reuid=${STRANGER}`, `--regid=${STRANGER}`, '--clear-groups', '--bounding-set=-all', '--inh-caps=-all', '--no-new-privs',
        'prlimit', `--nproc=${processes}`, `--fsize=${fileSize}`, '--nofile=256', '--core=0', `--cpu=${seconds * 2}`,
        ...(addressSpace ? [`--as=${addressSpace}`] : []),
        '--',
        ...command
    ];
}

/** Collects at most `MAX_OUTPUT_BYTES`, and says when there is more. */
function collect(stream: Readable, onTooMuch: () => void): () => string {
    const parts: Buffer[] = [];
    let size = 0;
    stream.on('data', (part: Buffer) => {
        const room = MAX_OUTPUT_BYTES - size;
        if (part.length > room) onTooMuch();
        if (room <= 0) return;
        parts.push(part.subarray(0, room));
        size += Math.min(part.length, room);
    });
    return () => Buffer.concat(parts).toString('utf8');
}

/** Throws when the sandbox itself does not work. Then nothing of the stranger was started. */
export function runInSandbox(step: Step, signal?: AbortSignal): Promise<Ended> {
    return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const [program, ...args] = commandOf(step);
        const memoryBefore = usedMemory();
        // An empty environment, because the first process in the sandbox can be looked at from inside
        const child = spawn(program!, args, { env: { PATH: '/usr/bin' }, stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe'] });
        let stopped: Ended['stopped'] = null;
        /** Ends bubblewrap, and with it the first process inside. The kernel then ends all others there. */
        const stop = (reason: Ended['stopped']) => {
            stopped ??= reason;
            child.kill('SIGKILL');
        };
        const leave = () => stop(null);
        const timer = setTimeout(stop, step.limits.seconds * 1000, 'time');
        const watch = setInterval(() => {
            if (usedMemory() - memoryBefore > step.limits.memory) stop('memory');
        }, LOOK_MS);
        signal?.addEventListener('abort', leave);

        const [stdin, stdout, stderr, filter, status] = child.stdio as [Writable, Readable, Readable, Writable, Readable];
        // It may end without reading all of these
        stdin.on('error', () => {});
        filter.on('error', () => {});
        filter.end(seccompFilter());
        stdin.end(step.input);
        const output = collect(stdout, () => stop('output'));
        const errors = collect(stderr, () => stop('output'));
        const told = collect(status, () => {});

        const finish = (settle: () => void) => {
            clearTimeout(timer);
            clearInterval(watch);
            signal?.removeEventListener('abort', leave);
            settle();
        };
        child.on('error', (error) => finish(() => reject(error)));
        child.on('close', (code) => finish(() => {
            if (signal?.aborted) return reject(signal.reason);
            // Bubblewrap tells how the program ended, so without that there was no program
            if (!stopped && !/"exit-code"/.test(told())) return reject(new Error(`The sandbox did not start: ${errors().slice(0, 500)}`));
            resolve({ stopped, code: code ?? 137, output: output(), errors: errors() });
        }));
    });
}
