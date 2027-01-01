// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InterviewApiError, type InterviewsApi } from '@/lib/interviews-api';

const sdk = vi.hoisted(() => ({
    people: [] as object[], recording: false, state: 'joined',
    mic: { toggle: vi.fn(async () => {}) }, micState: {}, camera: { toggle: vi.fn(async () => {}) }, share: { toggle: vi.fn(async () => {}) },
    leave: vi.fn(), get: vi.fn(async () => {}), host: true, problems: [] as string[],
}));
vi.mock('@stream-io/video-react-sdk', () => {
    const Pass = ({ children }: { children: React.ReactNode }) => <>{children}</>;
    const remote = () => sdk.people.filter((p) => !(p as { isLocalParticipant?: boolean }).isLocalParticipant);
    return {
        StreamVideo: Pass, StreamCall: Pass,
        ParticipantsAudio: ({ participants }: { participants: object[] }) => <div data-testid="audio">{participants.length}</div>,
        ParticipantView: ({ participant, VideoPlaceholder, trackType }: { participant: object; trackType: string; VideoPlaceholder: React.ComponentType<{ participant: object }> | null }) =>
            <div data-testid={trackType}>{VideoPlaceholder && <VideoPlaceholder participant={participant} />}</div>,
        hasAudio: (p: { audio?: boolean }) => !!p.audio,
        hasScreenShare: (p: { screen?: boolean }) => !!p.screen,
        useCall: () => ({ get: sdk.get }),
        useCallStateHooks: () => ({
            useParticipants: () => sdk.people, useRemoteParticipants: remote, useCallCallingState: () => sdk.state,
            useIsCallRecordingInProgress: () => sdk.recording, useIsAutoplayBlocked: () => false,
            useMicrophoneState: () => ({ microphone: sdk.mic, ...sdk.micState }),
            useCameraState: () => ({ camera: sdk.camera, optimisticIsMute: true }),
            useScreenShareState: () => ({ screenShare: sdk.share, optimisticIsMute: true }),
        }),
    };
});
vi.mock('./connect', () => ({
    connect: ({ onJoined }: { onJoined: (joined: object) => void }) => {
        onJoined({ client: {}, call: {}, ticket: { host: sdk.host }, problems: sdk.problems });
        return sdk.leave;
    },
}));

import { LiveCall, type LiveCallProps } from './LiveCall';

let root: Root, box: HTMLElement;
const api = { recordCall: vi.fn(async () => ({ recording: true })), endCall: vi.fn(async () => ({ success: true })) };
const on = { onJoined: vi.fn(), onFailed: vi.fn(), onClosed: vi.fn(), onRecording: vi.fn(), onMicrophone: vi.fn(), onOthersSpeak: vi.fn(), setDock: vi.fn(), onShow: vi.fn() };
const show = (props: Partial<LiveCallProps> = {}) => act(async () => root.render(
    <LiveCall roomId="7" api={api as unknown as InterviewsApi} devices={{ camera: true, mic: true }} dock="right" waitingFor="the candidate" {...on} {...props} />
));
const button = (name: string) => [...box.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name);
const press = (name: string) => act(async () => {
    if (!button(name)) throw new Error(`No "${name}" in: ${box.innerHTML}`);
    button(name)!.click();
});
const me = { sessionId: 'a', name: 'Ada Lovelace', isLocalParticipant: true, audio: true };
const grace = { sessionId: 'b', name: 'Grace Hopper', isSpeaking: true };
const micOn = { selectedDevice: 'headset', isMute: false, optimisticIsMute: false };

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
    Object.assign(sdk, { people: [me], recording: false, state: 'joined', host: true, problems: [], micState: micOn });
    box = document.createElement('div');
    document.body.append(box);
    root = createRoot(box);
});
afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

it('shows who is there, who is muted and who speaks', async () => {
    await show();
    expect(on.onJoined).toHaveBeenCalledTimes(1);
    expect(box.textContent).toContain('Waiting for the candidate');
    sdk.people = [me, grace];
    await show();
    const [mine, hers] = box.querySelectorAll('.call-tile');
    expect(mine!.textContent).toBe('ALAda Lovelace (you)');
    expect(hers!.textContent).toBe('GHGrace Hopper');
    expect(hers!.hasAttribute('data-speaking')).toBe(true);
    expect([mine, hers].map((t) => t!.querySelector('[aria-label=Muted]') !== null)).toEqual([false, true]);
    expect(box.textContent).not.toContain('Waiting for');
});

it('shows the screen of someone else, with a way to full screen, but not the own one', async () => {
    sdk.people = [{ ...me, screen: true }, grace];
    await show();
    expect(box.querySelector('[data-testid=screenShareTrack]')).toBe(null);
    expect(box.textContent).toContain('You are sharing your screen');
    sdk.people = [me, { ...grace, screen: true }];
    await show();
    expect(box.querySelector('[data-testid=screenShareTrack]')).not.toBe(null);
    expect(button('Open the screen of Grace Hopper in full screen')).toBeTruthy();
    expect(box.querySelector('#call-dock')!.hasAttribute('data-sharing')).toBe(true);
});

it('hidden: the sound, the Recording mark and a way back stay', async () => {
    Object.assign(sdk, { people: [me, grace], recording: true });
    await show({ dock: 'hidden' });
    expect(box.querySelector('.call-tile')).toBe(null);
    expect(box.querySelector('[data-testid=audio]')!.textContent).toBe('1');
    expect(box.querySelector('.call-recording')!.textContent).toBe('Recording');
    expect(on.onRecording).toHaveBeenCalledWith(true);
    await press('Show videos');
    expect(on.onShow).toHaveBeenCalled();
});

it('explains what a recording holds before it starts, and shows why it failed', async () => {
    await show();
    await press('Record');
    expect(box.textContent).toContain('The board is not in it, unless you share your screen.');
    api.recordCall.mockRejectedValueOnce(new InterviewApiError(502, 'The video service did not answer.'));
    await press('Start recording');
    expect(api.recordCall).toHaveBeenCalledWith('7', true);
    expect(box.querySelector('[role=alert]')!.textContent).toBe('The video service did not answer.');
    await press('Record');
    await press('Start recording');
    expect(button('The recording is starting')!.disabled).toBe(true);
    sdk.recording = true;
    await show();
    await press('Stop recording');
    expect(api.recordCall).toHaveBeenLastCalledWith('7', false);
});

it('others cannot record or end the call', async () => {
    sdk.host = false;
    await show();
    expect([button('Record'), button('End')]).toEqual([undefined, undefined]);
    await press('Leave');
    expect(sdk.leave).toHaveBeenCalled();
    expect(on.onClosed).toHaveBeenCalledWith('left');
});

it('says in plain words why a device did not start', async () => {
    await show();
    sdk.camera.toggle.mockRejectedValueOnce(Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }));
    await press('Turn the camera on');
    expect(box.querySelector('[role=alert]')!.textContent).toContain('Your camera is in use by another app.');
    await press('Dismiss');
    expect(box.querySelector('[role=alert]')).toBe(null);
});

it('is quiet when someone closes the list of screens', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices: { getDisplayMedia: () => {} } }));
    await show();
    sdk.share.toggle.mockRejectedValueOnce(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }));
    await press('Share your screen');
    expect(box.querySelector('[role=alert]')).toBe(null);
});

it('ends the call for everyone, and finishes the interview first when asked', async () => {
    const finishInterview = vi.fn<() => string | null>(() => 'The room is reconnecting.');
    await show({ finishInterview });
    await press('End');
    expect(api.endCall).not.toHaveBeenCalled();
    await act(async () => box.querySelector<HTMLInputElement>('dialog input')!.click());
    await press('End the call');
    expect(box.querySelector('dialog [role=alert]')!.textContent).toBe('The room is reconnecting.');
    expect(api.endCall).not.toHaveBeenCalled();

    finishInterview.mockReturnValue(null);
    await press('End the call');
    expect(finishInterview.mock.invocationCallOrder[1]).toBeLessThan(api.endCall.mock.invocationCallOrder[0]!);
    expect(on.onClosed).toHaveBeenCalledWith('ended-by-me');
});

it('has no question about the interview where there is none to finish', async () => {
    await show();
    await press('End');
    expect(box.querySelector('dialog input')).toBe(null);
    await press('Stay in the call');
    expect(box.querySelector('dialog')).toBe(null);
});

it('says that it reconnects, and keeps keys away from the board', async () => {
    sdk.state = 'reconnecting';
    await show();
    expect(box.textContent).toContain('Reconnecting...');
    const board = vi.fn();
    window.addEventListener('keydown', board);
    button('Leave')!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    window.removeEventListener('keydown', board);
    expect(board).not.toHaveBeenCalled();
});

it('tells the room which microphone is in use and whether it is muted, only when that changes', async () => {
    await show();
    sdk.people = [me, grace];
    sdk.micState = { ...micOn, isSpeakingWhileMuted: true };
    await show();
    expect(on.onMicrophone.mock.calls).toEqual([[{ deviceId: 'headset', isMuted: false }]]);
    // Muted at once, and open only when the video call has the sound too
    for (const change of [{ optimisticIsMute: true }, { isMute: true, optimisticIsMute: true }, { isMute: true }, {}, { selectedDevice: 'webcam' }]) {
        sdk.micState = { ...micOn, ...change };
        await show();
    }
    expect(on.onMicrophone.mock.calls.slice(1)).toEqual([[{ deviceId: 'headset', isMuted: true }], [{ deviceId: 'headset', isMuted: false }], [{ deviceId: 'webcam', isMuted: false }]]);
});

it('tells whether somebody else speaks, but not this person, and nobody does while the call is interrupted', async () => {
    sdk.people = [{ ...me, isSpeaking: true }, { ...grace, isSpeaking: false }];
    await show();
    expect(on.onOthersSpeak.mock.calls).toEqual([[false]]);
    sdk.people = [me, grace];
    await show();
    sdk.state = 'reconnecting';
    await show();
    expect(on.onOthersSpeak.mock.calls).toEqual([[false], [true], [false]]);
});

it('leaves when the page closes', async () => {
    await show();
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    expect(sdk.leave).toHaveBeenCalled();
});
