/**
 * The door to the runner on AWS: a small Lambda function with an address of its own. For each program it starts a new
 * MicroVM, sends the program there, and throws the machine away. It never runs any of the code itself, and the machine
 * never sees the secret, a role or the network.
 *
 * It speaks the same language as the runner, so http-backend does not know which of the two it talks to.
 */
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { AwsClient } from 'aws4fetch';

const API = '/2025-09-09/microvms';
const PORT = 8080;
/** http-backend gives up after 45 seconds. */
const ALL_MS = 43_000;
/** Not much, so that something is left for the program itself */
const START_MS = 8_000;
const LOOK_MS = 100;
/** The machine ends by itself after this long, also when this function is gone. */
const MAX_LIFE_SECONDS = 60;
const MAX_ANSWER_BYTES = 2_000_000;

interface Event { headers?: Record<string, string | undefined>; body?: string; isBase64Encoded?: boolean; requestContext?: { http?: { method?: string } } }
interface Reply { statusCode: number; headers: Record<string, string>; body: string }
interface Machine { microvmId: string; endpoint: string; state: string }

const reply = (statusCode: number, body: string): Reply => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body });
const refuse = (statusCode: number, message: string) => reply(statusCode, JSON.stringify({ message }));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setting(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name} is not set`);
    return value;
}

/** The ones from Lambda change when the role is renewed, so they are read each time. */
const awsClient = () => new AwsClient({
    accessKeyId: setting('AWS_ACCESS_KEY_ID'),
    secretAccessKey: setting('AWS_SECRET_ACCESS_KEY'),
    sessionToken: process.env.AWS_SESSION_TOKEN,
    service: 'lambda',
    region: setting('AWS_REGION'),
    // We decide ourselves what to try again, and for how long
    retries: 0
});

class AwsError extends Error {
    readonly status: number;

    constructor(what: string, status: number) {
        super(`${what} was answered with ${status}`);
        this.status = status;
    }
}

async function aws<T>(client: AwsClient, method: string, path: string, body: object | null, signal: AbortSignal): Promise<T> {
    const response = await client.fetch(`https://lambda.${setting('AWS_REGION')}.amazonaws.com${API}${path}`, {
        method, signal, ...(body && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
    });
    const text = await response.text();
    if (!response.ok) throw new AwsError(`${method} ${API}${path && '/...'}`, response.status);
    return (text ? JSON.parse(text) : {}) as T;
}

/** Tries again when too many start at once, or when AWS has a problem of its own. */
async function start(client: AwsClient, signal: AbortSignal): Promise<Machine> {
    const request = {
        // The same for every try, so that two of them never start two machines
        clientToken: randomUUID(),
        imageIdentifier: setting('RUNNER_IMAGE_ARN'),
        // Without this list a machine can reach the whole internet, so there is no default for it
        egressNetworkConnectors: [setting('CLOSED_CONNECTOR_ARN')],
        ingressNetworkConnectors: [`arn:aws:lambda:${setting('AWS_REGION')}:aws:network-connector:aws-network-connector:HTTP_INGRESS`],
        maximumDurationInSeconds: MAX_LIFE_SECONDS,
        logging: { disabled: {} }
        // No executionRoleArn: then there are no keys in the machine that a program could take
    };
    for (let tries = 0; ; tries++) {
        try {
            return await aws<Machine>(client, 'POST', '', request, signal);
        } catch (e) {
            const canRetry = e instanceof AwsError && (e.status === 429 || e.status >= 500);
            if (!canRetry || signal.aborted) throw e;
            await wait(Math.random() * Math.min(2_000, 200 * 2 ** tries));
        }
    }
}

async function untilRunning(client: AwsClient, machine: Machine, signal: AbortSignal): Promise<void> {
    let { state } = machine;
    while (state !== 'RUNNING') {
        if (state !== 'PENDING') throw new Error(`The machine is ${state}`);
        await wait(LOOK_MS);
        ({ state } = await aws<Machine>(client, 'GET', `/${machine.microvmId}`, null, signal));
    }
}

async function runOnNewMachine(program: string): Promise<string> {
    const client = awsClient();
    const all = AbortSignal.timeout(ALL_MS);
    const early = AbortSignal.any([all, AbortSignal.timeout(START_MS)]);
    const machine = await start(client, early);
    try {
        await untilRunning(client, machine, early);
        const { authToken } = await aws<{ authToken: Record<string, string> }>(client, 'POST', `/${machine.microvmId}/auth-token`,
            // Only the port for programs, not the one for the hooks
            { expirationInMinutes: 1, allowedPorts: [{ port: PORT }] }, early);
        const response = await fetch(`https://${machine.endpoint}/run`, {
            method: 'POST',
            headers: { ...authToken, 'X-aws-proxy-port': String(PORT), 'Content-Type': 'application/json' },
            body: program,
            redirect: 'error',
            signal: all
        });
        const answer = await response.text();
        if (!response.ok || answer.length > MAX_ANSWER_BYTES) throw new Error(`The machine answered with ${response.status}`);
        return answer;
    } finally {
        // Not with the signals above: it has to happen also when the time is over.
        // When it fails, the machine still ends by itself after a minute.
        await aws(client, 'DELETE', `/${machine.microvmId}`, null, AbortSignal.timeout(3_000))
            .catch((e) => console.error('Could not end a machine early:', e instanceof Error ? e.message : typeof e));
    }
}

function isAllowed(header = ''): boolean {
    const [sent, wanted] = [Buffer.from(header), Buffer.from(`Bearer ${setting('CODE_RUNNER_SECRET')}`)];
    return sent.length === wanted.length && timingSafeEqual(sent, wanted);
}

export async function handler({ headers = {}, body = '', isBase64Encoded, requestContext }: Event): Promise<Reply> {
    try {
        if (!isAllowed(headers.authorization)) return refuse(401, 'Wrong secret');
        if (requestContext?.http?.method !== 'POST' || !body) return refuse(400, 'Incorrect inputs');
        return reply(200, await runOnNewMachine(isBase64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body));
    } catch (e) {
        // Never the code or what it printed
        console.error('Could not run a program:', e instanceof Error ? e.message : typeof e);
        return refuse(502, 'The program could not be run');
    }
}
