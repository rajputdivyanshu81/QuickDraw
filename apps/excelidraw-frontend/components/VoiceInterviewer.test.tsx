// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const lk = vi.hoisted(() => ({
    sendText: vi.fn(async () => { }),
    agent: undefined as { identity: string } | undefined
}));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ userId: 'me', getToken: async () => 'jwt' }) }));
vi.mock('@livekit/components-styles', () => ({}));
vi.mock('@livekit/components-react', () => {
    const room = { localParticipant: { sendText: lk.sendText } };
    return {
        LiveKitRoom: ({ children }: { children: React.ReactNode }) => <div data-testid="call">{children}</div>,
        RoomAudioRenderer: () => null,
        BarVisualizer: () => null,
        VoiceAssistantControlBar: () => null,
        useRoomContext: () => room,
        useVoiceAssistant: () => ({ state: 'listening', agent: lk.agent })
    };
});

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

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ token: 't', url: 'wss://x' }) });
    lk.agent = undefined;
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
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ message: 'The AI is off' }) });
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
    await act(async () => answer({ ok: true, json: async () => ({ token: 't', url: 'wss://x' }) }));
    expect(inCall()).toBe(true);
});
