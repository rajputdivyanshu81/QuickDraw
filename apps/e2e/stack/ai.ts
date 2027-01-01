import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { PretendedServices } from '../pretend-ai/services';
import { checkLocalLiveKit } from './local-only.mjs';
import { LOGS, ROOT } from './paths.mjs';
import { module, start, startCopy, type Running } from './servers';

const HOOK = 'pretend-ai/hook.mjs';
const AGENT = 'ai-interviewer';
const REGISTER_MS = 60_000;

export interface Ai {
    services: PretendedServices;
    /** The address of an API server that asks the pretended companies. */
    api: string;
    /** One more of them, with other settings. It stops with the others. */
    startApi: (name: string, env: Record<string, string>) => Promise<string>;
    /** The calls with an AI interviewer that are open in LiveKit, by the names of their rooms. */
    calls: () => Promise<string[]>;
    stop: () => Promise<void>;
}

/** The AI features need no key and no money here. `withVoice` starts the AI interviewer too, which needs LiveKit on this computer. */
export async function startAi(site: string, addresses: { database: string; redis: string }, withVoice: boolean): Promise<Ai> {
    const services = new PretendedServices(), running: Running[] = [];
    // This key and this secret are the ones of LiveKit with --dev
    const livekit: Record<string, string> = withVoice ? { LIVEKIT_URL: checkLocalLiveKit(process.env.E2E_LIVEKIT_URL), LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'secret' } : {};
    const shared = { E2E_PRETENDED: await services.start(), ...livekit };
    const keep = async (starting: Promise<Running>) => {
        const program = await starting;
        running.push(program);
        return program.url;
    };
    const startApi: Ai['startApi'] = (name, env) => keep(startCopy('http-backend', name, addresses, { hook: HOOK, env: { SITE_URL: site, ...shared, ...env } }));
    const calls = async () => {
        const { RoomServiceClient } = createRequire(path.join(ROOT, 'apps/http-backend/package.json'))('livekit-server-sdk') as {
            RoomServiceClient: new (url: string, key: string, secret: string) => { listRooms: () => Promise<{ name: string }[]> }
        };
        return (await new RoomServiceClient(livekit.LIVEKIT_URL!.replace('ws', 'http'), 'devkey', 'secret').listRooms()).map(({ name }) => name);
    };
    const stop = async () => {
        services.stop();
        await Promise.all(running.map(program => program.stop()));
    };
    const startAgent = async () => {
        const program = path.join(ROOT, 'apps/ai-interviewer-agent/dist/agent.js'), log = path.join(LOGS, `${AGENT}.log`);
        await keep(start(AGENT, '/', LOGS, { ...shared, DEEPGRAM_API_KEY: 'pretended' }, () => ['--import', module(HOOK), program, 'start']));
        // It answers before LiveKit knows it, and a call that starts earlier would stay without an AI
        for (const deadline = Date.now() + REGISTER_MS; !readFileSync(log, 'utf8').includes('registered worker');) {
            if (Date.now() > deadline) throw new Error(`The AI interviewer did not reach LiveKit:\n${readFileSync(log, 'utf8')}`);
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    };
    try {
        const [api] = await Promise.all([startApi(`http-backend-with-ai${withVoice ? '-and-voice' : ''}`, {}), withVoice && startAgent()]);
        return { services, api, startApi, calls, stop };
    } catch (error) {
        await stop();
        throw error;
    }
}
