import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { readProgram, runProgram, type Answer, type Program } from './run.ts';

/** 150,000 characters, each up to 6 bytes in JSON, and the rest */
const MAX_BODY_BYTES = 1_000_000;
/** One program runs at a time, so that none can slow down or watch another. Those who wait longer had better ask elsewhere. */
const MAX_WAITING = 8;

type Run = (program: Program, signal: AbortSignal) => Promise<Answer>;

interface Settings {
    /** What the caller has to send. null only where someone else checks who calls, as in a MicroVM. */
    secret: string | null;
    /** Runs one program and then refuses everybody, because this machine is about to be thrown away. */
    once: boolean;
    run?: Run;
}

function send(res: ServerResponse, status: number, body: object) {
    if (res.destroyed) return;
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of req as AsyncIterable<Buffer>) {
        size += part.length;
        if (size > MAX_BODY_BYTES) return null;
        parts.push(part);
    }
    try {
        return JSON.parse(Buffer.concat(parts).toString('utf8'));
    } catch {
        return null;
    }
}

function isAllowed(secret: string | null, header = ''): boolean {
    if (secret === null) return true;
    const [sent, wanted] = [Buffer.from(header), Buffer.from(`Bearer ${secret}`)];
    return sent.length === wanted.length && timingSafeEqual(sent, wanted);
}

export function createRunner({ secret, once, run = runProgram }: Settings) {
    let waiting = 0, isUsed = false;
    let last: Promise<unknown> = Promise.resolve();

    return createServer(async (req, res) => {
        if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true });
        if (!isAllowed(secret, req.headers.authorization)) return send(res, 401, { message: 'Wrong secret' });
        if (req.method !== 'POST') return send(res, 404, { message: 'Not found' });
        const caller = new AbortController();
        res.on('close', () => { if (!res.writableEnded) caller.abort(); });
        const program = readProgram(await readJson(req).catch(() => null));
        if (!program) return send(res, 400, { message: 'Incorrect inputs' });
        if (once && isUsed) return send(res, 410, { message: 'This machine was used already' });
        if (waiting > MAX_WAITING) return send(res, 429, { message: 'Too many programs are waiting' });
        isUsed = true;
        waiting++;
        const mine = last.then(() => run(program, caller.signal));
        last = mine.catch(() => {});
        try {
            send(res, 200, await mine);
        } catch (e) {
            // Never the code or what it printed
            if (!caller.signal.aborted) console.error('Could not run a program:', e instanceof Error ? e.message : typeof e);
            send(res, 500, { message: 'The program could not be run' });
        } finally {
            waiting--;
        }
    });
}

const WARM_UP: Program[] = [
    {
        language: 'java', input: '1 2\n',
        code: 'import java.util.*;\nclass Main { public static void main(String[] a) { Scanner in = new Scanner(System.in);\n'
            + 'Map<String, List<Integer>> m = new HashMap<>(); m.computeIfAbsent("a", k -> new ArrayList<>()).add(in.nextInt());\n'
            + 'System.out.println(m.get("a").stream().mapToInt(x -> x).sum() + in.nextInt()); } }'
    },
    {
        language: 'cpp', input: '1 2\n',
        code: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { int a, b; cin >> a >> b; map<string, vector<int>> m; m["a"] = {a, b};\n'
            + 'sort(m["a"].begin(), m["a"].end()); cout << m["a"][0] + m["a"][1] << endl; }'
    }
];

/** Shows that the walls stand and the compilers work, and brings their files into memory, where a snapshot keeps them. */
export async function warmUp(run: Run = runProgram) {
    for (const program of WARM_UP) {
        const { status, program_output, compiler_error, program_error } = await run(program, new AbortController().signal);
        if (status !== '0' || program_output !== '3\n') throw new Error(`${program.language} does not work: ${compiler_error || program_error || status}`);
    }
}

/**
 * What AWS asks a MicroVM: `ready` before it takes the snapshot, `validate` on a first machine from it. It has a port
 * of its own, which the callers of the runner cannot reach.
 */
export function createHooks(work = warmUp) {
    const asked = new Map<string, 'busy' | 'done' | 'failed'>();
    return createServer((req, res) => {
        const hook = /^\/aws\/lambda-microvms\/runtime\/v1\/(\w+)$/.exec(req.url ?? '')?.[1];
        if (req.method !== 'POST' || !hook) return send(res, 404, { message: 'Not found' });
        if (hook !== 'ready' && hook !== 'validate') return send(res, 200, {});
        if (!asked.has(hook)) {
            asked.set(hook, 'busy');
            work().then(() => asked.set(hook, 'done'), (e) => {
                console.error(e);
                asked.set(hook, 'failed');
            });
        }
        // 503 means: ask again
        send(res, { busy: 503, done: 200, failed: 500 }[asked.get(hook)!], {});
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const { CODE_RUNNER_SECRET, PORT = '8080', HOOK_PORT } = process.env;
    const secret = CODE_RUNNER_SECRET?.trim() || null;
    // With a port for the hooks this is a MicroVM: AWS checks the callers, and one program is all it runs
    if (HOOK_PORT) createHooks().listen(Number(HOOK_PORT));
    else if (!secret) throw new Error('Set CODE_RUNNER_SECRET, or everybody who can reach this could run programs here');
    else await warmUp();
    createRunner({ secret, once: Boolean(HOOK_PORT) }).listen(Number(PORT), () => console.log(`Ready on port ${PORT}`));
    for (const name of ['SIGTERM', 'SIGINT'] as const) process.on(name, () => process.exit(0));
}
