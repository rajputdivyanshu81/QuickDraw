// @vitest-environment jsdom
import { act, StrictMode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallInfo } from '@repo/common/call';
import type { InterviewStatus } from '@/hooks/useInterviews';
import type { InterviewsApi, LiveInterview, Member } from '@/lib/interviews-api';
import type { LiveCallProps } from './LiveCall';

const live = vi.hoisted(() => ({ props: null as unknown, mounts: 0 }));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ userId: 'me' }), useUser: () => ({ user: { fullName: 'Ada Lovelace' } }) }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('./LiveCall', () => ({
    LiveCall: (props: LiveCallProps) => {
        live.props = props;
        useEffect(() => { live.mounts++; }, []);
        return <div data-testid="live" />;
    },
}));

import { NoticeArea } from '../Notice';
import { CallButton } from './CallButton';
import { useRoomCall, type RoomCall } from './call-context';
import { CallRoom } from './CallRoom';

let root: Root, box: HTMLElement, call: RoomCall;
let boards = { mounted: 0, removed: 0 }, draws = 0;
let info: CallInfo;
const callInfo = vi.fn(async () => info);
const api = { callInfo } as unknown as InterviewsApi;
const call_ = () => live.props as LiveCallProps;

class Socket extends EventTarget {
    readyState: number = WebSocket.OPEN;
    sent: object[] = [];
    send(data: string) { this.sent.push(JSON.parse(data)); }
    people(...names: string[]) {
        const people = names.map((name) => ({ userId: name === 'Ada' ? 'me' : name, name }));
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'call_people', people }) }));
    }
}
let socket: Socket;

function Board() {
    call = useRoomCall();
    draws++;
    useEffect(() => {
        boards.mounted++;
        return () => { boards.removed++; };
    }, []);
    return <div data-testid="board"><NoticeArea /><CallButton /></div>;
}

const OPEN_TO_ALL = 'Anyone who is signed in and has the link or the number of this room can join.';
const ordinary = { details: null, refused: true } as unknown as InterviewStatus;
const company = (change: Partial<LiveInterview> = {}, members?: Member[]) => ({
    refused: false,
    details: {
        reviews: [], members,
        interview: {
            mode: 'company', role: 'OWNER', title: 'Backend round', startsAt: '2030-01-01T10:00:00Z', roundMinutes: 45,
            startedAt: null, endedAt: null, cancelledAt: null, ...change,
        },
    },
}) as unknown as InterviewStatus;

const show = (status: InterviewStatus, reconnecting = false, closed: React.ReactNode = null) => act(async () => root.render(
    <CallRoom roomId="7" api={api} socket={socket as unknown as WebSocket} status={status} closed={closed} reconnecting={reconnecting && <p>Connection lost</p>}
        loading={(openBoard) => <div data-testid="loading">{openBoard && <button onClick={openBoard}>Open the board now</button>}</div>}>
        <Board />
    </CallRoom>
));
const shown = (name: string) => box.querySelector(`[data-testid=${name}]`) !== null;
const press = (text: string) => act(async () => {
    const button = [...box.querySelectorAll<HTMLElement>('button, label')].find((b) => b.textContent!.trim().startsWith(text));
    if (!button) throw new Error(`No "${text}" in: ${box.textContent}`);
    button.click();
});
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    // jsdom has no dialogs
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
    localStorage.clear();
    sessionStorage.clear();
    info = { available: true, host: true, opensAt: null, closed: false };
    live.props = null;
    live.mounts = 0;
    boards = { mounted: 0, removed: 0 };
    socket = new Socket();
    box = document.createElement('div');
    document.body.append(box);
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe('an ordinary room', () => {
    it('opens the board directly, without anything of the video service', async () => {
        callInfo.mockImplementationOnce(() => new Promise(() => {}));
        await show(ordinary);
        expect(shown('board')).toBe(true);
        expect(box.querySelector('dialog')).toBe(null);
        expect(live.props).toBe(null);
        expect(call.external).toBe(false);
    });

    it('keeps the same board through a whole call', async () => {
        await show(ordinary);
        await press('Call');
        expect(box.querySelector('dialog')!.textContent).toContain('This call may be recorded');
        expect(box.querySelector('dialog')!.textContent).toContain(OPEN_TO_ALL);
        await press('Join the call');
        expect(call.phase).toBe('joining');
        await act(async () => call_().onJoined());
        expect(call).toMatchObject({ phase: 'in', people: 1 });
        expect(box.querySelector('dialog')).toBe(null);
        for (const dock of ['bottom', 'hidden', 'right'] as const) await act(async () => call_().setDock(dock));
        await show(ordinary, true);
        await show(ordinary);
        expect(live.mounts).toBe(1);
        await act(async () => call_().onClosed('ended'));
        expect(shown('live')).toBe(false);
        expect(box.textContent).toContain('The call has ended.');
        expect(boards).toEqual({ mounted: 1, removed: 0 });

        await press('Call');
        await press('Join the call');
        expect(live.mounts).toBe(2);
    });

    it('closes only the board while someone is in the call, and the rest after it', async () => {
        const over = <p data-testid="over">This interview is finished</p>;
        await show(ordinary);
        await press('Call');
        await press('Join the call');
        await act(async () => call_().onJoined());
        await show(ordinary, false, over);
        expect([shown('live'), shown('board'), shown('over'), live.mounts]).toEqual([true, false, true, 1]);
        await act(async () => call_().onClosed('left'));
        expect([shown('live'), shown('over')]).toEqual([false, true]);
        expect(box.textContent).toBe('This interview is finished');
    });

    it('says who can join in a practice room too', async () => {
        await show(company({ mode: 'solo' }));
        await press('Call');
        expect(box.querySelector('dialog')!.textContent).toContain(OPEN_TO_ALL);
    });

    it('goes back to the lobby with the reason when joining fails, and can be closed', async () => {
        await show(ordinary);
        await press('Call');
        await press('Join the call');
        await act(async () => call_().onFailed('The video call did not connect.'));
        expect(box.querySelector('dialog [role=alert]')).not.toBe(null);
        expect(box.querySelector('dialog')!.textContent).toContain('The video call did not connect.');
        await act(async () => box.querySelector('dialog')!.close());
        expect(call.phase).toBe('off');
        expect(shown('live')).toBe(false);
    });

    it('says once that someone started a call', async () => {
        await show(ordinary);
        await act(async () => socket.people('Grace'));
        expect(box.textContent).toContain('Grace started a call');
        expect(box.querySelector('.rm-badge')!.textContent).toBe('1');
        await press('Not now');
        await act(async () => socket.people());
        await act(async () => socket.people('Grace')); // her connection dropped for a moment
        expect(box.textContent).not.toContain('Grace started');
        await act(async () => socket.people());
        await wait(20_000);
        await act(async () => socket.people('Grace'));
        expect(box.textContent).toContain('Grace started a call');
        await press('Join');
        expect(call.phase).toBe('lobby');
    });

    it('says so when the server has no video', async () => {
        info = { ...info, available: false };
        await show(ordinary);
        await press('Call');
        expect(box.textContent).toContain('Video calls are not set up on this server yet.');
        expect(box.querySelector('dialog')).toBe(null);
    });

    it('tells the server who is in the call, also after a reconnect', async () => {
        await show(ordinary);
        expect(socket.sent).toEqual([{ type: 'call_presence', roomId: '7', inCall: false }]);
        await press('Call');
        await press('Join the call');
        await act(async () => call_().onJoined());
        socket.dispatchEvent(new Event('open'));
        await act(async () => call_().onClosed('left'));
        expect(socket.sent.map((m) => (m as { inCall: boolean }).inCall)).toEqual([false, true, true, false]);
    });

    it('brings hidden videos back, and remembers where they were', async () => {
        await show(ordinary);
        await press('Call');
        await press('Join the call');
        await act(async () => call_().onJoined());
        await act(async () => call_().setDock('bottom'));
        await act(async () => call_().setDock('hidden'));
        await act(async () => call_().onRecording(true));
        expect(call.recording).toBe(true);
        await press('Recording');
        expect(call.dock).toBe('bottom');
        expect(localStorage.getItem('qd-call-dock')).toBe('bottom');
    });

    it('lets the board know the microphone and who speaks, without drawing it again for each word', async () => {
        await show(ordinary);
        expect([call.microphone, call.othersSpeak.current]).toEqual([null, false]);
        await press('Call');
        await press('Join the call');
        await act(async () => { call_().onJoined(); call_().onMicrophone({ deviceId: 'headset', isMuted: false }); });
        expect(call.microphone).toEqual({ deviceId: 'headset', isMuted: false });
        const before = draws;
        await act(async () => call_().onOthersSpeak(true));
        expect([call.othersSpeak.current, draws]).toEqual([true, before]);
        await act(async () => call_().onMicrophone({ deviceId: 'headset', isMuted: true }));
        expect(call.microphone!.isMuted).toBe(true);
        // Nothing of a call that is over stays
        await act(async () => call_().onClosed('lost'));
        expect([call.microphone, call.othersSpeak.current]).toEqual([null, false]);
    });

    it('tells everyone when a recording starts and stops', async () => {
        await show(ordinary);
        await press('Call');
        await press('Join the call');
        await act(async () => call_().onJoined());
        await act(async () => call_().onRecording(true));
        await wait(60_000);
        expect(box.querySelector('[role=alert]')!.textContent).toContain('This call is being recorded');
        await act(async () => call_().onRecording(false));
        expect(box.textContent).toContain('The recording has stopped.');
        await wait(10_000);
        expect(box.textContent).not.toContain('The recording has stopped.');
    });
});

describe('a company interview', () => {
    it('starts in the lobby, and opens the board after joining', async () => {
        await show(company({}, [{ userId: 'x', name: 'Ada', role: 'OWNER' }]));
        expect(shown('board')).toBe(false);
        expect(box.querySelector('h1')!.textContent).toBe('Backend round');
        expect(box.textContent).toContain('45 minutes');
        expect(box.textContent).not.toContain(OPEN_TO_ALL);
        expect(box.textContent).toContain('Nobody yet.');
        expect(box.querySelector('a')!.getAttribute('href')).toBe('/interviews/7');
        await press('Join the room');
        expect(shown('board')).toBe(false);
        await act(async () => call_().onJoined());
        expect(shown('board')).toBe(true);
        expect(live.mounts).toBe(1);
        expect(call_().waitingFor).toBe('the candidate');
        expect(call.external).toBe(false);
    });

    it('does not say that nobody joined before that is known', async () => {
        await show(company());
        expect(box.textContent).not.toContain('Nobody yet');
    });

    it('has a way in without our video, which a reload remembers', async () => {
        await show(company());
        await press('Open the room without video');
        expect(shown('board')).toBe(true);
        expect(call.external).toBe(true);
        act(() => root.unmount());
        root = createRoot(box);
        await show(company());
        expect(shown('board')).toBe(true);
        expect(call.external).toBe(true);
    });

    it('goes straight to the board without video, or once it has ended', async () => {
        info = { ...info, available: false };
        await show(company());
        expect(shown('board')).toBe(true);
        expect(call.external).toBe(true);
        act(() => root.unmount());
        root = createRoot(box);
        info = { ...info, available: true, closed: true };
        await show(company({ endedAt: '2026-01-01' }));
        expect(shown('board')).toBe(true);
    });

    it('lets an early candidate in by itself when it opens', async () => {
        vi.setSystemTime('2030-01-01T09:40:00Z');
        info = { available: true, host: false, opensAt: '2030-01-01T09:45:00Z', closed: false };
        await show(company({ role: 'CANDIDATE' }));
        expect(box.textContent).toContain('You can join from');
        expect(box.textContent).not.toContain('Join the room');
        await wait(4 * 60_000);
        expect(live.props).toBe(null);
        info = { ...info, opensAt: null };
        await wait(61_000);
        expect(shown('live')).toBe(true);
    });

    it('waits for a press when the candidate wants that', async () => {
        vi.setSystemTime('2030-01-01T09:40:00Z');
        info = { available: true, host: false, opensAt: '2030-01-01T09:45:00Z', closed: false };
        await show(company({ role: 'CANDIDATE' }));
        await act(async () => box.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
        info = { ...info, opensAt: null };
        await wait(5 * 60_000);
        expect(live.props).toBe(null);
        expect(box.textContent).toContain('Join the room');
    });

    it('says when it was cancelled', async () => {
        info = { ...info, closed: true };
        await show(company({ cancelledAt: '2026-01-01' }));
        expect(box.textContent).toContain('This interview was cancelled.');
        expect(box.textContent).not.toContain('Join the room');
        await press('Open the room');
        expect(shown('board')).toBe(true);
    });

    it('never leaves anyone at an endless loading screen', async () => {
        callInfo.mockRejectedValueOnce(new Error('offline'));
        await show(company());
        expect(shown('loading')).toBe(true);
        await press('Open the board now');
        expect(shown('board')).toBe(true);
        await wait(2_000); // the answer arrives later
        expect(shown('board')).toBe(true);
        expect(call.available).toBe(true);
    });

    it('offers the board when nothing answers', async () => {
        await show({ details: null, refused: false } as unknown as InterviewStatus);
        expect(box.textContent).toBe('');
        await wait(4_000);
        await press('Open the board now');
        expect(shown('board')).toBe(true);
    });

    it('can finish the interview only while the room is connected', async () => {
        await show(company({ startedAt: '2030-01-01T10:00:00Z' }));
        await press('Join the room');
        await act(async () => call_().onJoined());
        socket.readyState = WebSocket.CONNECTING;
        expect(call_().finishInterview!()).toContain('reconnecting');
        socket.readyState = WebSocket.OPEN;
        expect(call_().finishInterview!()).toBe(null);
        expect(socket.sent.at(-1)).toEqual({ type: 'interview_stage', roomId: '7', stage: 'DONE' });
        await show(company({ startedAt: '2030-01-01T10:00:00Z', endedAt: '2030-01-01T11:00:00Z' }));
        expect(call_().finishInterview).toBe(undefined);
    });

    it('works under React\'s double run', async () => {
        await act(async () => root.render(
            <StrictMode>
                <CallRoom roomId="7" api={api} socket={socket as unknown as WebSocket} status={company()} reconnecting={null} loading={() => null}><Board /></CallRoom>
            </StrictMode>
        ));
        await press('Join the room');
        await act(async () => call_().onJoined());
        expect(call.phase).toBe('in');
    });
});
