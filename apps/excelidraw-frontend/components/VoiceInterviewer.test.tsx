// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lk = vi.hoisted(() => ({
    sendText: vi.fn(async () => { }),
    sendFile: vi.fn(async (_file: File, _options: object) => { }),
    agent: undefined as { identity: string } | undefined,
    isSpeaking: false,
    /** What LiveKit calls when the connection ends, and when it could not connect. */
    ended: (_reason?: number) => { },
    failed: (_error: Error) => { },
    login: 'jwt',
    state: 'listening',
    /** The other people in the call, and what the server wrote into it. */
    people: [] as { metadata?: string }[],
    metadata: undefined as string | undefined,
    /** Whether the call opens the microphone. */
    audio: undefined as unknown,
    /** What the agent says about itself. */
    attributes: {} as Record<string, string>,
    canPlayAudio: true,
    startAudio: vi.fn(async () => { }),
    connection: 'connected',
    isMicrophoneEnabled: true,
    setMicrophoneEnabled: vi.fn(async (_on: boolean) => { }),
    switchActiveDevice: vi.fn(async (..._: unknown[]) => { }),
    /** What LiveKit calls when the browser gives no microphone. */
    deviceFailed: (_error: Error) => { }
}));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ userId: 'me', getToken: async () => lk.login }) }));
vi.mock('@livekit/components-styles', () => ({}));
vi.mock('@livekit/components-react', () => {
    const room = {
        localParticipant: { sendText: lk.sendText, sendFile: lk.sendFile, setMicrophoneEnabled: lk.setMicrophoneEnabled },
        switchActiveDevice: lk.switchActiveDevice,
        on: (event: string, handler: typeof lk.deviceFailed) => { if (event === 'mediaDevicesError') lk.deviceFailed = handler; },
        off: () => { }
    };
    return {
        LiveKitRoom: ({ children, onDisconnected, onError, audio }: { children: React.ReactNode; onDisconnected: (reason?: number) => void; onError: (error: Error) => void; audio: unknown }) => {
            Object.assign(lk, { ended: onDisconnected, failed: onError, audio });
            return <div data-testid="call">{children}</div>;
        },
        RoomAudioRenderer: () => <i data-sound="everybody" />,
        AudioTrack: ({ trackRef }: { trackRef: string }) => <i data-sound={trackRef} />,
        BarVisualizer: () => null,
        MediaDeviceMenu: () => null,
        TrackToggle: () => <button>Microphone</button>,
        useRoomContext: () => room,
        useLocalParticipant: () => ({ ...room, isMicrophoneEnabled: lk.isMicrophoneEnabled }),
        useAudioPlayback: () => ({ canPlayAudio: lk.canPlayAudio, startAudio: lk.startAudio }),
        useConnectionState: () => lk.connection,
        useIsSpeaking: () => lk.isSpeaking,
        useRemoteParticipants: () => lk.people,
        useRoomInfo: () => ({ metadata: lk.metadata }),
        useVoiceAssistant: () => ({ state: lk.state, agent: lk.agent, agentAttributes: lk.attributes, audioTrack: lk.agent && 'the AI' })
    };
});

import { ConnectionError, DisconnectReason } from 'livekit-client';
import { VoiceInterviewer } from './VoiceInterviewer';
import { RoomCallContext, type RoomCall } from './call/call-context';
import { AI_KEY_TOPIC, removeAiSettings, saveAiSettings } from '@/lib/ai-settings';
import { PICTURE_TOPIC, SEND_INTERVAL_MS, WORKSPACE_TOPIC, type RoomWork } from '@/lib/ai-workspace';
import type { Shape } from '@/draw/shapes';

let root: Root, box: HTMLElement;
const fetchMock = vi.fn();
const agent = { identity: 'agent-1' };
const ai = { provider: 'anthropic', apiKey: 'sk-ant-my-own-key', model: 'claude-opus-5-6' } as const;
type Props = React.ComponentProps<typeof VoiceInterviewer>;
const noVideo: RoomCall = { available: true, phase: 'off', people: 0, recording: false, external: false, microphone: null, othersSpeak: { current: false }, dock: 'right', setDock: () => { }, open: () => { } };
/** `video`: our own video call. */
const show = (props: Partial<Props> = {}, video: Partial<RoomCall> = {}) => act(async () => root.render(
    <RoomCallContext.Provider value={{ ...noVideo, ...video }}><VoiceInterviewer roomId="1" {...props} /></RoomCallContext.Provider>
));
/** The button in the rail. */
const start = () => act(async () => { box.querySelector('button')!.click(); });
const inCall = () => box.querySelector('[data-testid=call]') !== null;
const buttons = () => [...box.querySelectorAll('button')].map((b) => b.textContent || b.getAttribute('aria-label'));
const press = (name: string) => act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent === name)!.click());
const calls = { joined: vi.fn(), pause: vi.fn() };
/** What the room says about the AI in a company interview. */
const as = (role: 'interviewer' | 'candidate', change: Partial<NonNullable<Props['interview']>> = {}): Partial<Props> =>
    ({ interview: { role, runs: true, joins: false, onJoined: calls.joined, isPaused: false, onPause: calls.pause, ...change } });
const MINUTE = 60_000;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** The signs of life that were sent: whether each said that the person leaves, and with which login. */
const signs = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/livekit/calls/c1/alive'))
    .map(([, init]) => ({ ...JSON.parse(init.body), login: init.headers.Authorization, keepalive: init.keepalive }));
/** What the server says to a start, and to a sign of life. */
let ticket: { ok: boolean; body: object }, msLeft: number | null;

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', fetchMock);
    ticket = { ok: true, body: { token: 't', url: 'wss://x', call: { id: 'c1', msLeft: 240 * MINUTE } } };
    msLeft = 240 * MINUTE;
    fetchMock.mockImplementation(async (url: string) => url.endsWith('/token')
        ? { ok: ticket.ok, json: async () => ticket.body }
        : { ok: true, json: async () => ({ msLeft }) });
    Object.assign(lk, { agent: undefined, isSpeaking: false, login: 'jwt', state: 'listening', people: [], metadata: undefined, audio: undefined,
        attributes: {}, canPlayAudio: true, connection: 'connected', isMicrophoneEnabled: true });
    saveAiSettings('me', ai);
    box = document.createElement('div');
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

it.each(['interviewer', 'candidate'] as const)('off: shows nothing to the %s', async (role) => {
    await show(as(role, { runs: false }));
    expect(box.innerHTML).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
});

it('solo: does not start until the button is pressed', async () => {
    await show();
    expect(inCall()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(box.querySelector('button')!.title).toBe('Start AI Interview');
    await start();
    expect([inCall(), lk.audio]).toEqual([true, true]);
    expect(buttons()).toEqual(['AI voice', 'Hide the AI panel', 'Microphone', 'Leave']);
    await press('Leave');
    expect([inCall(), buttons()]).toEqual([false, ['AI voice']]);
});

it.each(['interviewer', 'candidate'] as const)('on: the %s sees it, even before joining the call', async (role) => {
    await show(as(role));
    expect(box.querySelector('.sr-only')!.textContent).toBe('AI interviewer is on');
    expect(inCall()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
});

it('turned off midway: leaves, and does not rejoin by itself when turned on again', async () => {
    await show(as('interviewer'));
    await start();
    expect(inCall()).toBe(true);
    await show(as('interviewer', { runs: false }));
    expect(box.innerHTML).toBe('');
    await show(as('interviewer'));
    expect(inCall()).toBe(false);
});

describe('an interviewer', () => {
    it('joins by itself after the last press, only once and without a microphone', async () => {
        await show(as('interviewer', { joins: true }));
        await show(as('interviewer', { joins: true }));
        expect([inCall(), lk.audio]).toEqual([true, false]);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(calls.joined).toHaveBeenCalledTimes(1);
        await show(as('interviewer'));
        expect(buttons()).toEqual(['AI is on', 'Hide the AI panel', 'Pause AI', 'Stop listening']);

        await press('Stop listening');
        await pass(5 * MINUTE);
        expect([inCall(), buttons()]).toEqual([false, ['Listen in']]);
        await press('Listen in');
        expect([inCall(), lk.audio]).toEqual([true, false]);
    });

    it('starts one call, although React runs effects twice in development', async () => {
        await act(async () => root.render(<StrictMode><VoiceInterviewer roomId="1" {...as('interviewer', { joins: true })} /></StrictMode>));
        expect(inCall()).toBe(true);
        expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/token'))).toHaveLength(1);
    });

    it('without a key is asked for one, and joins once it is there', async () => {
        removeAiSettings('me', 'anthropic');
        await show(as('interviewer', { joins: true }));
        expect([inCall(), fetchMock.mock.calls, calls.joined.mock.calls]).toEqual([false, [], []]);
        expect(box.querySelector('a')!.textContent).toBe('Add your AI key');
        await act(async () => saveAiSettings('me', ai));
        expect(inCall()).toBe(true);
        expect(calls.joined).toHaveBeenCalledTimes(1);
    });

    it('without a key can say no, and can still listen in', async () => {
        removeAiSettings('me', 'anthropic');
        lk.agent = agent;
        await show(as('interviewer', { joins: true }));
        await press('Dismiss');
        expect(calls.joined).toHaveBeenCalledTimes(1);
        await show(as('interviewer'));
        expect(box.querySelector('[role=alert]')).toBeNull();
        await press('Listen in');
        expect([inCall(), keyMessages()]).toEqual([true, []]);
    });

    it('can pause the AI, and sees whether the candidate is there', async () => {
        const status = () => box.querySelector('[data-testid=call] [role=status]')!.textContent;
        lk.agent = agent;
        await show(as('interviewer'));
        await start();
        expect(status()).toBe('Waiting for the candidate');
        lk.people = [{ metadata: 'not JSON' }, { metadata: JSON.stringify({ role: 'CANDIDATE' }) }];
        lk.state = 'speaking';
        await show(as('interviewer'));
        expect(status()).toBe('It hears the candidate, and not you.');
        expect(box.textContent).toContain('Speaking');

        // The server has saved it, but the call has not heard of it
        await show(as('interviewer', { isPaused: true }));
        expect(buttons()).toContain('Go on');
        expect(box.textContent).not.toMatch(/paused/i);
        lk.metadata = JSON.stringify({ aiEnabled: true, paused: true });
        await show(as('interviewer', { isPaused: true }));
        expect(status()).toMatch(/^Paused\./);
        expect(box.textContent).not.toContain('Speaking');
    });

    it('reads that a key is missing only when nobody has given one', async () => {
        removeAiSettings('me', 'anthropic');
        Object.assign(lk, { agent, state: 'connecting', people: [{ metadata: JSON.stringify({ role: 'CANDIDATE' }) }] });
        await show(as('interviewer'));
        await start();
        expect(box.textContent).toContain('It needs an AI key from you or another interviewer.');
        lk.state = 'listening';
        await show(as('interviewer'));
        expect(box.textContent).not.toContain('AI key');
    });
});

describe('a candidate', () => {
    const card = () => box.querySelector('[aria-label="Join the AI interviewer"]');

    it('is asked first, reads what the AI gets, and joins with a microphone', async () => {
        await show(as('candidate'));
        expect(card()!.textContent).toContain('It hears you and gets your board, notes and code.');
        expect(card()!.querySelector('a')!.getAttribute('href')).toMatch(/\/docs\/privacy$/);
        expect(fetchMock).not.toHaveBeenCalled();
        await press('Join with microphone');
        expect([inCall(), lk.audio, card()]).toEqual([true, true, null]);
        expect(buttons()).toEqual(['AI is on', 'Hide the AI panel', 'Microphone', 'Leave']);
        await press('Leave');
        expect([inCall(), card()]).toEqual([false, null]);
    });

    it('can say no, and change their mind', async () => {
        await show(as('candidate'));
        // Yellow cannot be read on a pressed button
        const isYellow = () => box.querySelector('.rm-rail-item')!.classList.contains('!text-marigold');
        expect(isYellow()).toBe(false);
        await press('Not now');
        expect(isYellow()).toBe(true);
        expect([card(), buttons()]).toEqual([null, ['Join AI']]);
        await show(as('candidate'));
        expect(card()).toBeNull();
        await press('Join AI');
        expect(card()).not.toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('can try again when the server refused', async () => {
        ticket = { ok: false, body: { message: 'The AI interviewer comes when a problem is shown' } };
        await show(as('candidate'));
        await press('Join with microphone');
        expect(box.querySelector('[role=alert]')!.textContent).toContain('when a problem is shown');
        expect(card()).not.toBeNull();
    });

    it('knows why the AI is quiet', async () => {
        lk.agent = agent;
        lk.state = 'connecting';
        await show(as('candidate'));
        await press('Join with microphone');
        expect(box.textContent).toContain('An interviewer must be in this call too.');
        Object.assign(lk, { state: 'listening', metadata: JSON.stringify({ paused: true }) });
        await show(as('candidate'));
        expect(box.textContent).toContain('Paused. It hears and says nothing.');
    });
});

it('shows why the server refused', async () => {
    ticket = { ok: false, body: { message: 'The AI is off' } };
    await show();
    await start();
    expect(inCall()).toBe(false);
    expect(box.textContent).toContain('The AI is off');
});

describe('sound', () => {
    const sound = () => box.querySelector<HTMLElement>('[data-sound]')?.dataset.sound;

    it.each([
        ['hears everybody', {}, 'everybody'],
        ['is in our video call and hears only the AI', { phase: 'in' }, 'the AI'],
        ['came with Meet or Zoom and hears only the AI', { external: true }, 'the AI']
    ] as const)('somebody who %s', async (_, video, heard) => {
        lk.agent = agent;
        await show(as('interviewer', { joins: true }), video);
        expect(sound()).toBe(heard);
    });

    it('changes when they join or leave our video call, and the call goes on', async () => {
        lk.agent = agent;
        await show(as('interviewer', { joins: true }));
        await show(as('interviewer'), { phase: 'in' });
        expect(sound()).toBe('the AI');
        await show(as('interviewer'), { phase: 'off' });
        expect(sound()).toBe('everybody');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('can be turned on where the browser blocks it', async () => {
        await show(as('interviewer', { joins: true }));
        expect(buttons()).not.toContain('Turn the sound on');
        lk.canPlayAudio = false;
        lk.startAudio.mockRejectedValueOnce(new Error('still blocked'));
        await show(as('interviewer'));
        await press('Turn the sound on');
        expect(lk.startAudio).toHaveBeenCalledTimes(1);
    });
});

describe('the microphone in our video call', () => {
    const video = (microphone: RoomCall['microphone']) => ({ phase: 'in', microphone }) as const;
    const switched = () => lk.setMicrophoneEnabled.mock.calls.map(([on]) => on);
    const join = async (microphone: RoomCall['microphone']) => {
        await show(as('candidate'), video(microphone));
        await press('Join with microphone');
    };

    it('is the same one, and muted with it', async () => {
        await join(null);
        // Not known yet, so the AI hears nothing
        expect([lk.audio, switched(), buttons()]).toEqual([false, [false], ['AI is on', 'Hide the AI panel', 'Leave']]);
        await show(as('candidate'), video({ deviceId: 'usb', isMuted: false }));
        expect(switched()).toEqual([false, true]);
        expect(lk.switchActiveDevice.mock.calls).toEqual([['audioinput', 'usb', false]]);
        expect(box.textContent).toContain('It hears the microphone of the video call.');
        await show(as('candidate'), video({ deviceId: 'usb', isMuted: true }));
        expect(switched()).toEqual([false, true, false]);
        expect(box.textContent).toContain('You are muted in the video call, so it does not hear you.');
    });

    it('opens only once the AI call is connected, and without a device that is gone', async () => {
        lk.connection = 'connecting';
        await join({ deviceId: 'gone', isMuted: false });
        expect(switched()).toEqual([false]);
        lk.connection = 'connected';
        lk.switchActiveDevice.mockRejectedValueOnce(new Error('gone'));
        await show(as('candidate'), video({ deviceId: 'gone', isMuted: false }));
        expect(switched()).toEqual([false, true]);
    });

    it('stays closed when they mute themselves while the browser still asks', async () => {
        let allow = () => { };
        lk.setMicrophoneEnabled.mockImplementation((on) => on ? new Promise<void>((resolve) => { allow = resolve; }) : Promise.resolve());
        await join({ isMuted: false });
        await show(as('candidate'), video({ isMuted: true }));
        await act(async () => allow());
        expect(switched()).toEqual([true, false, false]);
        lk.setMicrophoneEnabled.mockReset();
        lk.setMicrophoneEnabled.mockResolvedValue(undefined);
    });

    it('has its own button again after the video call, and is not opened by that', async () => {
        await join({ isMuted: true });
        await show(as('candidate'), { phase: 'off' });
        expect(buttons()).toContain('Microphone');
        expect(switched()).toEqual([false]);
    });

    it('is never opened for an interviewer', async () => {
        await show(as('interviewer', { joins: true }), video({ isMuted: false }));
        expect([lk.audio, switched()]).toEqual([false, []]);
    });
});

it('says why the browser gives no microphone, until it works', async () => {
    lk.isMicrophoneEnabled = false;
    await show(as('candidate'));
    await press('Join with microphone');
    await act(async () => lk.deviceFailed(new DOMException('', 'NotAllowedError')));
    const alert = () => box.querySelector('[role=alert]')?.textContent;
    expect(alert()).toContain('Your browser blocks the microphone.');
    for (const isOn of [true, false]) {
        lk.isMicrophoneEnabled = isOn;
        await show(as('candidate'));
        expect(alert()).toBeUndefined();
    }
});

describe('an AI that does not answer', () => {
    const said = async (trouble: string, props: Partial<Props>) => {
        Object.assign(lk, { agent, attributes: { trouble }, people: [{ metadata: JSON.stringify({ role: 'CANDIDATE' }) }] });
        await show(props);
        await (props.interview?.role === 'candidate' ? press('Join with microphone') : start());
        return box.querySelector('[data-testid=call] [role=status]')!.textContent;
    };

    it.each([
        ['key', 'The AI key does not work. Change it in AI settings'],
        ['model', 'The AI key cannot use this model. Change it in AI settings'],
        ['limit', 'The AI key has reached its limit. Wait a minute.'],
        ['failed', 'The AI service does not answer. Wait a minute.'],
        ['something new', 'The AI service does not answer. Wait a minute.']
    ])('tells the interviewer why: %s', async (trouble, reason) => {
        const text = await said(trouble, as('interviewer'));
        expect(text).toContain(reason);
        expect(text).toMatch(/in AI settings, then turn the AI interviewer off and on\.$/);
        expect(box.textContent).not.toContain('Listening');
    });

    it('tells the candidate only to go on, and somebody who practises to start again', async () => {
        expect(await said('key', as('candidate'))).toBe('The AI interviewer has a technical problem. Please go on with your interviewer.');
        await act(async () => root.render(<i />));
        expect(await said('key', {})).toMatch(/then leave, and start the AI again half a minute later\.$/);
    });

    it('is fine again without a word', async () => {
        expect(await said('', as('interviewer'))).toBe('It hears the candidate, and not you.');
    });
});

const messages = (topic: string) => (lk.sendText.mock.calls as unknown as [string, { topic: string; destinationIdentities: string[] }][])
    .filter(([, options]) => options.topic === topic);

describe('the work in the room', () => {
    let work: RoomWork;
    const box1: Shape = { type: 'rect', id: 'a', x: 0, y: 0, width: 100, height: 60, label: 'API' };
    const getWork = () => work;
    const sent = () => messages(WORKSPACE_TOPIC).map(([text]) => JSON.parse(text));
    beforeEach(() => {
        work = { round: 'hld', stage: null, notes: null, code: '', openFile: null, problem: null, shapes: [box1], version: 1 };
        lk.agent = agent;
    });

    it('goes to the AI only: all of it at once, and later what is new, at most every 3 seconds', async () => {
        await show({ getWork });
        await start();
        expect(messages(WORKSPACE_TOPIC)[0]![1]).toEqual({ topic: WORKSPACE_TOPIC, destinationIdentities: ['agent-1'] });
        expect(sent()).toEqual([{ round: 'hld', stage: null, diagram: 'Not joined to anything:\nAPI', code: '', notes: null, problem: null, activity: 0, inCall: false }]);
        await pass(20_000);
        expect(sent()).toHaveLength(1);

        work = { ...work, code: 'a' };
        await pass(500);
        expect(sent().slice(1)).toMatchObject([{ code: 'a' }]);
        for (const code of ['b', 'c', 'd']) {
            work = { ...work, code };
            await pass(500);
        }
        expect(sent()).toHaveLength(2);
        await pass(SEND_INTERVAL_MS - 1_500);
        expect(sent().slice(2)).toMatchObject([{ code: 'd' }]);
    });

    it('looks at the shapes again only when the board says that they may have changed', async () => {
        await show({ getWork });
        await start();
        work.shapes.push({ ...box1, id: 'b', y: 500, label: 'Cache' });
        await pass(10_000);
        expect(sent()).toHaveLength(1);
        work = { ...work, version: 2 };
        await pass(500);
        expect(sent().slice(1)).toMatchObject([{ diagram: 'Not joined to anything:\nAPI\nCache' }]);
        // Somebody only moves the view
        for (const version of [3, 4, 5, 6, 7, 8]) { work = { ...work, version }; await pass(1_000); }
        expect(sent()).toHaveLength(2);
    });

    it('is not sent because time goes by, but when somebody changes the timer', async () => {
        const stage = { name: 'Code', stageEndsAt: new Date(Date.now() + 5 * MINUTE).toISOString(), pausedSeconds: null, offset: 0 };
        work = { ...work, stage };
        await show({ getWork, ...as('candidate') });
        await press('Join with microphone');
        await pass(MINUTE);
        expect(sent().map((w) => w.stage)).toEqual([{ name: 'Code', secondsLeft: 300, paused: false }]);
        work = { ...work, stage: { ...stage, stageEndsAt: null, pausedSeconds: 240 } };
        await pass(500);
        expect(sent()[1].stage).toEqual({ name: 'Code', secondsLeft: 240, paused: true });
    });

    it('is sent again when it did not arrive, and to a new AI', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => { });
        lk.sendText.mockRejectedValueOnce(new Error('offline'));
        await show({ getWork });
        await start();
        expect([sent().length, error.mock.calls.length]).toEqual([1, 1]);
        await pass(SEND_INTERVAL_MS);
        expect(sent()).toHaveLength(2);
        await pass(10_000);
        expect(sent()).toHaveLength(2);
        lk.agent = { identity: 'agent-2' };
        await show({ getWork });
        expect(sent()).toHaveLength(3);
        expect(messages(WORKSPACE_TOPIC)[2]![1].destinationIdentities).toEqual(['agent-2']);
        error.mockRestore();
    });

    it('says when somebody types, clicks or draws, at most every 3 seconds, and not when the mouse only moves', async () => {
        const happens = (event: Event) => act(async () => { document.body.dispatchEvent(event); });
        const activity = () => sent().map((w) => w.activity);
        // The board keeps its keys to itself
        const own = (event: Event) => event.stopPropagation();
        document.body.addEventListener('keydown', own);
        await show({ getWork });
        await start();
        await pass(SEND_INTERVAL_MS);
        await happens(new PointerEvent('pointermove', { bubbles: true }));
        await pass(SEND_INTERVAL_MS);
        expect(activity()).toEqual([0]);

        await happens(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
        await pass(500);
        for (let i = 0; i < 5; i++) {
            await happens(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
            await pass(500);
        }
        expect(activity()).toEqual([0, 1]);
        await pass(500);
        expect(activity()).toEqual([0, 1, 2]);
        await pass(10_000);
        expect(activity()).toEqual([0, 1, 2]);

        for (const event of [new PointerEvent('pointerdown', { bubbles: true }), new PointerEvent('pointermove', { bubbles: true, buttons: 1 }), new PointerEvent('pointerup', { bubbles: true })]) {
            await happens(event);
            await pass(SEND_INTERVAL_MS);
        }
        expect(activity()).toEqual([0, 1, 2, 3, 4, 5]);
        document.body.removeEventListener('keydown', own);
    });

    it('says who is in our video call, and that somebody else speaks there', async () => {
        const othersSpeak = { current: false };
        const signs = () => sent().map((w) => [w.activity, w.inCall]);
        await show({ getWork, ...as('candidate') }, { othersSpeak });
        await press('Join with microphone');
        await show({ getWork, ...as('candidate') }, { othersSpeak, phase: 'in' });
        await pass(SEND_INTERVAL_MS);
        expect(signs()).toEqual([[0, false], [0, true]]);
        // One word between two messages counts too
        othersSpeak.current = true;
        await pass(500);
        othersSpeak.current = false;
        await pass(2 * SEND_INTERVAL_MS);
        expect(signs().slice(2)).toEqual([[1, true]]);
        othersSpeak.current = true;
        await pass(3 * SEND_INTERVAL_MS);
        expect(signs().slice(3)).toEqual([[2, true], [3, true], [4, true]]);
    });

    it('stays here when it is not the work that counts', async () => {
        await show(as('interviewer'));
        await start();
        await pass(10_000);
        expect(sent()).toEqual([]);
    });
});

describe('a picture of the board', () => {
    let work: RoomWork;
    const getWork = () => work;
    const getPicture = vi.fn(async (): Promise<Blob | null> => new Blob(['jpeg']));
    const box1: Shape = { type: 'rect', id: 'a', x: 0, y: 0, width: 100, height: 60 };
    /** Somebody draws. */
    const draw = (x: number) => { work = { ...work, version: work.version + 1, shapes: [{ ...box1, x }] }; };
    const sent = () => lk.sendFile.mock.calls.length;
    const props = { getWork, getPicture };
    beforeEach(() => {
        work = { round: null, stage: null, notes: null, code: '', openFile: null, problem: null, shapes: [box1], version: 1 };
        Object.assign(lk, { agent, attributes: { pictures: 'yes' } });
    });

    it('goes to an AI that can see: a second after the last change, and not because the view moved', async () => {
        await show(props);
        await start();
        expect(sent()).toBe(0);
        await pass(1_000);
        expect(lk.sendFile.mock.calls).toEqual([[expect.any(File), { topic: PICTURE_TOPIC, mimeType: 'image/jpeg', destinationIdentities: ['agent-1'] }]]);
        for (let i = 0; i < 10; i++) {
            work = { ...work, version: work.version + 1 };
            await pass(1_000);
        }
        expect(sent()).toBe(1);
        for (let x = 1; x <= 5; x++) {
            draw(x);
            await pass(1_000);
        }
        expect(sent()).toBe(1);
        await pass(1_000);
        expect(sent()).toBe(2);
        // At most every 3 seconds
        draw(9);
        await pass(2_000);
        expect(sent()).toBe(2);
        await pass(1_000);
        expect(sent()).toBe(3);
    });

    it('is made only for an AI that can see, and only where the work counts', async () => {
        for (const [pictures, more] of [['', props], ['no', props], ['yes', { ...as('interviewer'), getPicture }]] as const) {
            lk.attributes = { pictures };
            await act(async () => root.render(<i />));
            await show(more);
            await start();
            await pass(10_000);
        }
        expect(getPicture).not.toHaveBeenCalled();
        // Known a moment after the AI started to talk
        lk.attributes = {};
        await act(async () => root.render(<i />));
        await show(props);
        await start();
        await pass(5_000);
        lk.attributes = { pictures: 'yes' };
        await show(props);
        await pass(1_000);
        expect(sent()).toBe(1);
    });

    it('is sent again when it did not arrive, and not at all when the board is empty', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => { });
        lk.sendFile.mockRejectedValueOnce(new Error('offline'));
        await show(props);
        await start();
        await pass(1_000);
        expect([sent(), error.mock.calls.length]).toEqual([1, 1]);
        await pass(SEND_INTERVAL_MS);
        expect(sent()).toBe(2);
        getPicture.mockResolvedValueOnce(null);
        draw(5);
        await pass(20_000);
        expect([sent(), getPicture.mock.calls.length]).toEqual([2, 3]);
        error.mockRestore();
    });

    it('is not sent after they left the call', async () => {
        let ready = (_: Blob) => { };
        getPicture.mockReturnValueOnce(new Promise((resolve) => { ready = resolve; }));
        await show(props);
        await start();
        await pass(1_000);
        await press('Leave');
        await act(async () => ready(new Blob(['jpeg'])));
        expect(sent()).toBe(0);
    });

    it.each([
        ['yes', 'It sees your board, and reads the notes and the code.', 'It sees the board, and reads the notes and the code.'],
        ['no', 'It cannot see handwriting and pictures.', 'It reads the board, the notes and the code. It cannot see handwriting and pictures.']
    ])('people read what the AI can see: %s', async (pictures, mine, theirs) => {
        lk.attributes = {};
        await show();
        await start();
        expect(box.textContent).not.toMatch(/It (sees|reads)/);
        lk.attributes = { pictures };
        await show();
        expect(box.textContent).toContain(mine);
        await act(async () => root.render(<i />));
        await show(as('interviewer', { joins: true }));
        expect(box.textContent).toContain(theirs);
    });
});

const keyMessages = () => messages(AI_KEY_TOPIC);

it('sends the person\'s own key to the AI only', async () => {
    lk.agent = { identity: 'agent-1' };
    await show();
    await start();
    expect(keyMessages()).toEqual([[JSON.stringify(ai), { topic: AI_KEY_TOPIC, destinationIdentities: ['agent-1'] }]]);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(ai.apiKey);
});

it('sends the key again when it did not arrive, and not after they left', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => { });
    lk.agent = agent;
    lk.sendText.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    await show();
    await start();
    expect(keyMessages()).toHaveLength(1);
    await pass(SEND_INTERVAL_MS - 1);
    expect(keyMessages()).toHaveLength(1);
    await pass(1);
    expect(keyMessages()).toHaveLength(2);
    await pass(SEND_INTERVAL_MS);
    expect(keyMessages()).toHaveLength(3);
    await pass(10 * SEND_INTERVAL_MS);
    expect(keyMessages()).toHaveLength(3);
    lk.sendText.mockRejectedValueOnce(new Error('offline'));
    await act(async () => root.render(<i />));
    await show();
    await start();
    expect(keyMessages()).toHaveLength(4);
    await press('Leave');
    await pass(10 * SEND_INTERVAL_MS);
    expect(keyMessages()).toHaveLength(4);
    error.mockRestore();
});

it('without a key: asks for one instead of starting, and starts once it is added', async () => {
    removeAiSettings('me', 'anthropic');
    await show();
    await start();
    expect(inCall()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(box.querySelector('a')!.getAttribute('href')).toBe('/settings');
    await act(async () => saveAiSettings('me', ai));
    expect(box.querySelector('a')).toBe(null);
    await start();
    expect(inCall()).toBe(true);
});

it('candidate in a company interview: joins without a key and never sends theirs', async () => {
    lk.agent = { identity: 'agent-1' };
    await show(as('candidate'));
    await press('Join with microphone');
    expect(inCall()).toBe(true);
    expect(keyMessages()).toEqual([]);
});

it('not offered on this screen: no button, but it comes back', async () => {
    await show({ offered: false });
    expect(box.innerHTML).toBe('');
    await show({ offered: true });
    expect(box.querySelector('button')).not.toBe(null);
});

it('not offered on this screen: still says that the AI is on', async () => {
    await show({ offered: false, ...as('interviewer') });
    expect(box.querySelector('[role=status]')!.textContent).toBe('AI interviewer is on');
    await show({ offered: false, ...as('interviewer', { runs: false }) });
    expect(box.innerHTML).toBe('');
});

it('not offered on this screen: a running call goes on and can still be opened', async () => {
    await show();
    await start();
    const call = box.querySelector('[data-testid=call]');
    await show({ offered: false });
    expect(box.querySelector('[data-testid=call]')).toBe(call);
    expect(box.querySelector('button')).not.toBe(null);
    expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('not offered on this screen: a call that is starting still starts', async () => {
    let answer = (_: unknown) => { };
    fetchMock.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await show();
    await start();
    await show({ offered: false });
    await act(async () => answer({ ok: true, json: async () => ticket.body }));
    expect(inCall()).toBe(true);
});

it('no minutes left: says so, and when new ones come', async () => {
    ticket = { ok: false, body: { message: 'The voice minutes for practice in this month are used up. All people share them.', again: '2027-04-01T00:00:00.000Z' } };
    await show();
    await start();
    expect(inCall()).toBe(false);
    const when = new Date('2027-04-01T00:00:00.000Z').toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    expect(box.textContent).toContain(`All people share them. New ones come on ${when}.`);
});

it('tells the server every minute that the person is still there, and once that they left', async () => {
    lk.agent = agent;
    await show();
    await start();
    await pass(MINUTE - 1);
    expect(signs()).toEqual([]);
    await pass(1);
    expect(signs()).toEqual([{ left: false, login: 'Bearer jwt', keepalive: false }]);
    await pass(2 * MINUTE);
    expect(signs()).toHaveLength(3);
    await act(async () => lk.ended(DisconnectReason.CLIENT_INITIATED));
    expect(inCall()).toBe(false);
    expect(box.querySelector('[role=alert]')).toBeNull();
    expect(signs().slice(3)).toEqual([{ left: true, login: 'Bearer jwt', keepalive: true }]);
    await pass(5 * MINUTE);
    expect(signs()).toHaveLength(4);
});

it('a page that closes says so with the login it has, because it cannot wait for a new one', async () => {
    lk.agent = agent;
    await show();
    await start();
    lk.login = 'newer';
    await pass(20_000);
    lk.login = 'too late';
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    expect(signs()).toEqual([{ left: true, login: 'Bearer newer', keepalive: true }]);
    act(() => root.unmount());
    await pass(MINUTE);
    expect(signs()).toHaveLength(1);
    root = createRoot(box);
});

it('leaves when the server says that the call is over, and stays when it does not answer', async () => {
    lk.agent = agent;
    await show();
    await start();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await pass(MINUTE);
    expect(inCall()).toBe(true);
    msLeft = null;
    await pass(MINUTE);
    expect(inCall()).toBe(false);
});

it('ends when its time is over, and follows what the server says about it', async () => {
    lk.agent = agent;
    await show(as('interviewer'));
    ticket.body = { token: 't', url: 'wss://x', call: { id: 'c1', msLeft: 10 * MINUTE } };
    msLeft = 5 * MINUTE;
    await start();
    expect(box.textContent).not.toContain('left');
    await pass(MINUTE);
    expect(box.textContent).toContain('Up to 5 minutes left');
    msLeft = 4 * MINUTE; await pass(MINUTE);
    msLeft = 3 * MINUTE; await pass(MINUTE);
    msLeft = 2 * MINUTE; await pass(MINUTE);
    msLeft = MINUTE; await pass(MINUTE);
    expect(inCall()).toBe(true);
    await pass(MINUTE);
    expect(inCall()).toBe(false);
    expect(box.textContent).toContain('The time of this call is over');
});

it('no call shows an end that is hours away', async () => {
    lk.agent = agent;
    await show(as('interviewer'));
    await start();
    await pass(200 * MINUTE);
    expect(inCall()).toBe(true);
    expect(box.textContent).not.toContain('minutes left');
});

it('LiveKit does not let somebody in: says what it can be, and not that a connection broke off', async () => {
    await show();
    await start();
    await act(async () => {
        lk.ended(DisconnectReason.UNKNOWN_REASON);
        lk.failed(ConnectionError.internal('no'));
    });
    expect(inCall()).toBe(false);
    expect(box.querySelector('[role=alert]')!.textContent).toContain('did not let you in');
});

it.each([
    ['they left before the call came up', () => ConnectionError.cancelled('left')],
    ['the server ended it, and says why by itself', () => ConnectionError.leaveRequest('bye', DisconnectReason.ROOM_DELETED)],
    ['only the microphone does not work', () => new DOMException('no', 'NotAllowedError')]
])('an error that is none: %s', async (_, error) => {
    await show();
    await start();
    await act(async () => lk.failed(error()));
    expect(inCall()).toBe(true);
    expect(box.querySelector('[role=alert]')).toBeNull();
});

it.each([
    ['another window', DisconnectReason.DUPLICATE_IDENTITY, 'goes on there'],
    ['the AI closed the call', DisconnectReason.ROOM_DELETED, 'has left the call'],
    ['the network', DisconnectReason.SIGNAL_CLOSE, 'broke off']
])('says why the call ended: %s', async (_, reason, text) => {
    lk.agent = agent;
    await show();
    await start();
    await act(async () => lk.ended(reason));
    expect(inCall()).toBe(false);
    expect(box.querySelector('[role=alert]')!.textContent).toContain(text);
});

it.each([
    ['practice', {}, 'Start it again in half a minute.'],
    ['an interviewer', as('interviewer', { joins: true }), 'Turn it off and on again'],
    ['a candidate', as('candidate'), 'Tell your interviewer.']
])('no AI comes: %s leaves after a minute, because waiting uses up minutes too', async (_, props, advice) => {
    await show(props);
    if (!inCall()) await (props.interview ? press('Join with microphone') : start());
    await pass(MINUTE - 1);
    expect(inCall()).toBe(true);
    await pass(1);
    expect(inCall()).toBe(false);
    expect(box.querySelector('[role=alert]')!.textContent).toContain(`The AI interviewer did not come. ${advice}`);
});

describe('five quiet minutes', () => {
    const asks = () => !!box.textContent?.includes('Are you still there?');
    const begin = async (props: Partial<Props> = {}) => {
        lk.agent = agent;
        await show(props);
        await start();
        await pass(5 * MINUTE - 1_000);
        expect(asks()).toBe(false);
        await pass(1_000);
    };

    it('practice: asks, and leaves a minute later', async () => {
        await begin();
        expect(asks()).toBe(true);
        await pass(MINUTE);
        expect(inCall()).toBe(false);
        expect(box.textContent).toContain('It was quiet for a while');
    });

    it.each(['keydown', 'pointermove', 'wheel'])('%s is an answer', async sign => {
        await begin();
        await act(async () => { window.dispatchEvent(new Event(sign)); });
        await pass(1_000);
        expect(asks()).toBe(false);
        await pass(4 * MINUTE);
        expect(inCall()).toBe(true);
        expect(asks()).toBe(false);
    });

    it('somebody who talks is there', async () => {
        lk.isSpeaking = true;
        await begin();
        expect(asks()).toBe(false);
    });

    it('interview: never asks, because people sit quiet and think', async () => {
        await begin(as('interviewer'));
        await pass(10 * MINUTE);
        expect(asks()).toBe(false);
        expect(inCall()).toBe(true);
    });
});
