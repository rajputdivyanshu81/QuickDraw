// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lk = vi.hoisted(() => ({
    sendText: vi.fn(async () => { }),
    agent: undefined as { identity: string } | undefined,
    isSpeaking: false,
    /** What LiveKit calls when the connection ends. */
    ended: (_reason?: number) => { },
    login: 'jwt'
}));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ userId: 'me', getToken: async () => lk.login }) }));
vi.mock('@livekit/components-styles', () => ({}));
vi.mock('@livekit/components-react', () => {
    const room = { localParticipant: { sendText: lk.sendText } };
    return {
        LiveKitRoom: ({ children, onDisconnected }: { children: React.ReactNode; onDisconnected: (reason?: number) => void }) => {
            lk.ended = onDisconnected;
            return <div data-testid="call">{children}</div>;
        },
        RoomAudioRenderer: () => null,
        BarVisualizer: () => null,
        VoiceAssistantControlBar: () => null,
        useRoomContext: () => room,
        useLocalParticipant: () => room,
        useIsSpeaking: () => lk.isSpeaking,
        useVoiceAssistant: () => ({ state: 'listening', agent: lk.agent })
    };
});

import { DisconnectReason } from 'livekit-client';
import { VoiceInterviewer } from './VoiceInterviewer';
import { AI_KEY_TOPIC, removeAiSettings, saveAiSettings } from '@/lib/ai-settings';
import { MAX_CODE_CHARS, SEND_INTERVAL_MS, WORKSPACE_TOPIC } from '@/lib/ai-workspace';

let root: Root, box: HTMLElement;
const fetchMock = vi.fn();
const ai = { provider: 'anthropic', apiKey: 'sk-ant-my-own-key', model: 'claude-opus-5-6' } as const;
type Props = React.ComponentProps<typeof VoiceInterviewer>;
const show = (props: Partial<Props> = {}) => act(async () => root.render(<VoiceInterviewer roomId="1" {...props} />));
const start = () => act(async () => { box.querySelector('button')!.click(); });
const inCall = () => box.querySelector('[data-testid=call]') !== null;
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
    ticket = { ok: true, body: { token: 't', url: 'wss://x', call: { id: 'c1', msLeft: 45 * MINUTE } } };
    msLeft = 45 * MINUTE;
    fetchMock.mockImplementation(async (url: string) => url.endsWith('/token')
        ? { ok: ticket.ok, json: async () => ticket.body }
        : { ok: true, json: async () => ({ msLeft }) });
    Object.assign(lk, { agent: undefined, isSpeaking: false, login: 'jwt' });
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

it('off: shows nothing', async () => {
    await show({ aiAvailable: false });
    expect(box.innerHTML).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
});

it('solo: does not start until the button is pressed', async () => {
    await show();
    expect(inCall()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(box.querySelector('button')!.title).toBe('Start AI Interview');
    await start();
    expect(inCall()).toBe(true);
});

it('on: everyone sees it, even before joining the call', async () => {
    await show({ aiAvailable: true });
    expect(box.textContent).toContain('AI interviewer is on');
    expect(inCall()).toBe(false);
});

it('turned off midway: leaves, and does not rejoin by itself when turned on again', async () => {
    await show({ aiAvailable: true });
    await start();
    expect(inCall()).toBe(true);
    await show({ aiAvailable: false });
    expect(box.innerHTML).toBe('');
    await show({ aiAvailable: true });
    expect(inCall()).toBe(false);
});

it('shows why the server refused', async () => {
    ticket = { ok: false, body: { message: 'The AI is off' } };
    await show();
    await start();
    expect(inCall()).toBe(false);
    expect(box.textContent).toContain('The AI is off');
});

it('sends the newest work to the agent only, limited in size and rate', async () => {
    lk.agent = { identity: 'agent-1' };
    await show({ bringsKey: false, diagramText: 'class A', codeText: 'x'.repeat(MAX_CODE_CHARS + 1) });
    await start();
    await act(async () => { vi.advanceTimersByTime(0); });
    expect(lk.sendText).toHaveBeenCalledTimes(1);
    const [text, options] = lk.sendText.mock.calls[0] as unknown as [string, object];
    expect(options).toEqual({ topic: WORKSPACE_TOPIC, destinationIdentities: ['agent-1'] });
    expect(JSON.parse(text).code).toHaveLength(MAX_CODE_CHARS);

    for (const name of ['B', 'C', 'D']) {
        await show({ bringsKey: false, diagramText: `class ${name}`, codeText: '' });
        await act(async () => { vi.advanceTimersByTime(500); });
    }
    expect(lk.sendText).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(SEND_INTERVAL_MS); });
    expect(lk.sendText).toHaveBeenCalledTimes(2);
    expect(lk.sendText).toHaveBeenLastCalledWith('{"diagram":"class D","code":""}', options);
});

it('sends nothing when no work is passed in', async () => {
    lk.agent = { identity: 'agent-1' };
    await show({ bringsKey: false });
    await start();
    await act(async () => { vi.advanceTimersByTime(SEND_INTERVAL_MS * 2); });
    expect(lk.sendText).not.toHaveBeenCalled();
});

const keyMessages = () => (lk.sendText.mock.calls as unknown as [string, { topic: string; destinationIdentities: string[] }][])
    .filter(([, options]) => options.topic === AI_KEY_TOPIC);

it('sends the person\'s own key to the AI only', async () => {
    lk.agent = { identity: 'agent-1' };
    await show();
    await start();
    expect(keyMessages()).toEqual([[JSON.stringify(ai), { topic: AI_KEY_TOPIC, destinationIdentities: ['agent-1'] }]]);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(ai.apiKey);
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
    await show({ aiAvailable: true, bringsKey: false });
    await start();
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
    await show({ offered: false, aiAvailable: true });
    expect(box.querySelector('[role=status]')!.textContent).toBe('AI interviewer is on');
    await show({ offered: false, aiAvailable: false });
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

const agent = { identity: 'agent-1' };

it('no minutes left: says so, and when new ones come', async () => {
    ticket = { ok: false, body: { message: 'You have used your 45 minutes with the AI interviewer for today.', again: '2027-03-02T00:00:00.000Z' } };
    await show();
    await start();
    expect(inCall()).toBe(false);
    const when = new Date('2027-03-02T00:00:00.000Z').toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    expect(box.textContent).toContain(`for today. New ones come on ${when}.`);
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
    await show({ aiAvailable: true });
    ticket.body = { token: 't', url: 'wss://x', call: { id: 'c1', msLeft: 10 * MINUTE } };
    msLeft = 5 * MINUTE;
    await start();
    expect(box.textContent).toContain('Up to 10 minutes left');
    await pass(MINUTE);
    msLeft = 4 * MINUTE; await pass(MINUTE);
    msLeft = 3 * MINUTE; await pass(MINUTE);
    msLeft = 2 * MINUTE; await pass(MINUTE);
    msLeft = MINUTE; await pass(MINUTE);
    expect(inCall()).toBe(true);
    await pass(MINUTE);
    expect(inCall()).toBe(false);
    expect(box.textContent).toContain('The time of this call is over');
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

it('no AI comes: leaves after a minute, because waiting uses up minutes too', async () => {
    await show({ aiAvailable: true });
    await start();
    await pass(MINUTE - 1);
    expect(inCall()).toBe(true);
    await pass(1);
    expect(inCall()).toBe(false);
    expect(box.textContent).toContain('The AI interviewer did not come');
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

    it('interview: never asks, because a person watches the time', async () => {
        await begin({ aiAvailable: true });
        await pass(10 * MINUTE);
        expect(asks()).toBe(false);
        expect(inCall()).toBe(true);
    });
});
