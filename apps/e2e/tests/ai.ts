import type { Page } from '@playwright/test';
import { startAi, type Ai } from '../stack/ai';
import { addresses, expect, stack, test as people } from './people';

/** The AI that somebody brings. Its answers come from the test, see pretend-ai/services.ts */
export const CLAUDE = { provider: 'anthropic', apiKey: 'pretended-key', model: 'claude-opus-5-6' };
export const GROQ = { provider: 'groq', apiKey: 'pretended-key', model: 'openai/gpt-oss-120b' };

interface Talker {
    /** null: this person has no AI key. */
    ai?: typeof CLAUDE | null;
    /** Another API server. */
    api?: string;
}

/** What `microphone` puts into the page. */
interface OwnMicrophone { talk: (sound: string) => Promise<void>; timesAsked: number }

/** Runs in the page: a microphone that is silent until the test lets somebody talk. */
function microphone() {
    let context: AudioContext | undefined, out: MediaStreamAudioDestinationNode;
    const ready = async () => {
        if (!context) {
            context = new AudioContext();
            out = context.createMediaStreamDestination();
        }
        await context.resume();
        return context;
    };
    const mine: OwnMicrophone = {
        timesAsked: 0,
        async talk(sound) {
            const context = await ready(), source = context.createBufferSource();
            source.buffer = await context.decodeAudioData(await (await fetch(sound)).arrayBuffer());
            source.connect(out);
            await new Promise(done => { source.onended = done; source.start(); });
        }
    };
    Object.assign(globalThis, { ownMicrophone: mine });
    // Only pages that are served safely have this
    if (!navigator.mediaDevices) return;
    navigator.mediaDevices.enumerateDevices = async () => [{ deviceId: 'own', groupId: '', kind: 'audioinput', label: 'Microphone of the tests', toJSON: () => ({}) }];
    navigator.mediaDevices.getUserMedia = async wanted => {
        if (!wanted?.audio) throw new DOMException('The tests have no camera', 'NotFoundError');
        mine.timesAsked++;
        await ready();
        return new MediaStream(out.stream.getAudioTracks().map(track => track.clone()));
    };
}

/** Somebody makes sounds, as loud as a person who talks. */
export const talk = (page: Page) => page.evaluate(sound => (globalThis as unknown as { ownMicrophone: OwnMicrophone }).ownMicrophone.talk(sound), '/sounds/hint-failing-test.mp3');

/** Somebody says this. The sound goes over LiveKit like that of any microphone, and speech recognition then hears these words. */
export async function say(page: Page, { services }: Ai, words: string) {
    // The AI interviewer hears nobody during the first 3 seconds of its greeting, so they let it finish
    await expect.poll(() => soundsIn(page), { message: 'the AI interviewer finishes', timeout: 30_000 }).toBe(0);
    services.nextWords(words);
    await talk(page);
    await expect.poll(() => services.heard, { message: `the AI interviewer hears "${words}"`, timeout: 30_000 }).toContain(words);
}

export const timesAskedForMicrophone = (page: Page) => page.evaluate(() => (globalThis as unknown as { ownMicrophone: OwnMicrophone }).ownMicrophone.timesAsked);

/** How many sounds this browser plays at this moment. */
export const soundsIn = (page: Page) => page.evaluate(async () => {
    const context = new AudioContext();
    await context.resume();
    const playing = [...document.querySelectorAll('audio')].filter(({ srcObject, paused, muted }) => srcObject instanceof MediaStream && !paused && !muted);
    const meters = playing.map(({ srcObject }) => {
        const meter = context.createAnalyser();
        context.createMediaStreamSource(srcObject as MediaStream).connect(meter);
        return meter;
    });
    await new Promise(resolve => setTimeout(resolve, 200));
    const loud = meters.filter(meter => {
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        return samples.some(sample => Math.abs(sample) > 0.01);
    });
    await context.close();
    return loud.length;
});

interface AiFixtures {
    /** Opens a browser for somebody with an AI key and a microphone. */
    talker: (name: string, options?: Talker) => Promise<Page>;
}

export const test = people.extend<AiFixtures, { withVoice: boolean; ai: Ai }>({
    /** Also starts the AI interviewer. */
    withVoice: [false, { scope: 'worker', option: true }],
    ai: [async ({ withVoice }, use) => {
        const ai = await startAi(stack().site, addresses(), withVoice);
        await use(ai);
        await ai.stop();
    }, { scope: 'worker', timeout: 90_000 }],
    talker: async ({ person, idOf, ai: { api: usual } }, use) => {
        await use(async (name, { ai = CLAUDE, api = usual } = {}) => {
            const page = await person(name), context = page.context();
            await context.addInitScript(microphone);
            // Without it Chrome does not use the addresses of this computer, and on Windows it then cannot reach LiveKit here
            await context.grantPermissions(['microphone']);
            await context.addInitScript(({ api, key, saved }) => {
                Object.assign((globalThis as unknown as { E2E_SERVERS: object }).E2E_SERVERS, { http: api });
                // The code of people runs in a frame that has no storage
                if (saved && origin !== 'null') localStorage.setItem(key, saved);
            }, { api, key: `quickdraw:ai:${idOf(name)}`, saved: ai && JSON.stringify({ active: ai.provider, saved: { [ai.provider]: ai } }) });
            // The first call in a new browser stops its page for seconds, so it gets that over with here
            await page.evaluate(() => { RTCRtpSender.getCapabilities('audio'); });
            return page;
        });
    }
});

export { expect };
