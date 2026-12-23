// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (event: object) => void;
const sdk = vi.hoisted(() => ({ calls: [] as FakeCall[], clients: [] as FakeClient[], join: async () => {}, enable: async () => {} }));

class FakeDevice {
    log: string[] = [];
    track = { stop: vi.fn() };
    state = { mediaStream: { getTracks: () => [this.track] } };
    select = vi.fn(async (id: string) => void this.log.push(`select ${id}`));
    enable = vi.fn(async () => { await sdk.enable(); this.log.push('on'); });
    disable = vi.fn(async () => void this.log.push('off'));
}
class FakeCall {
    camera = new FakeDevice();
    microphone = new FakeDevice();
    screenShare = new FakeDevice();
    speaker = { select: vi.fn() };
    listeners = new Set<(state: string) => void>();
    handlers: Record<string, Handler> = {};
    state = {
        callingState: 'idle',
        endedAt: undefined as Date | undefined,
        callingState$: { subscribe: (fn: (state: string) => void) => {
            this.listeners.add(fn);
            fn(this.state.callingState);
            return { unsubscribe: () => this.listeners.delete(fn) };
        } },
    };
    on = (name: string, fn: Handler) => {
        this.handlers[name] = fn;
        return () => { delete this.handlers[name]; };
    };
    go(state: string) {
        this.state.callingState = state;
        [...this.listeners].forEach((fn) => fn(state));
    }
    join = vi.fn(async () => { await sdk.join(); this.go('joined'); });
    get = vi.fn(async () => {});
    leave = vi.fn(async () => {
        if (this.state.callingState === 'left') throw new Error('Cannot leave call that has already been left.');
        this.go('left');
    });
}
class FakeClient {
    call = vi.fn(() => {
        const call = new FakeCall();
        sdk.calls.push(call);
        return call;
    });
    disconnectUser = vi.fn(async () => {});
    constructor(readonly options: { token: string; tokenProvider: () => Promise<string> }) { sdk.clients.push(this); }
}
vi.mock('@stream-io/video-react-sdk', () => ({ StreamVideoClient: vi.fn(function (options) { return new FakeClient(options); }) }));

import { InterviewApiError } from '@/lib/interviews-api';
import { connect } from './connect';

const ticket = { apiKey: 'k', token: 't1', callType: 'quickdraw', callId: 'c1', userId: 'me', name: 'Ada', host: true };
const api = { joinCall: vi.fn(async (_room: string | number, _id?: string) => ticket) };
const onJoined = vi.fn(), onFailed = vi.fn(), onClosed = vi.fn();
const start = (devices = {}) => connect({ roomId: '1', api, devices: { camera: true, mic: true, ...devices }, onJoined, onFailed, onClosed });
const settle = () => vi.advanceTimersByTimeAsync(1);

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sdk.calls = [];
    sdk.clients = [];
    sdk.join = sdk.enable = async () => {};
    api.joinCall.mockImplementation(async () => ticket);
});
afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
});

describe('joining', () => {
    it('sets the devices as chosen in the lobby before it joins', async () => {
        const leave = start({ mic: false, cameraId: 'cam', micId: 'mic', speakerId: 'speaker' });
        await settle();
        const [call] = sdk.calls;
        expect(call!.camera.log).toEqual(['select cam', 'on']);
        expect(call!.microphone.log).toEqual(['off']);
        expect(call!.speaker.select).toHaveBeenCalledWith('speaker');
        expect(call!.camera.enable.mock.invocationCallOrder[0]).toBeLessThan(call!.join.mock.invocationCallOrder[0]!);
        expect(onJoined).toHaveBeenCalledTimes(1);
        leave();
    });

    it('joins without a device that does not start, and says so', async () => {
        sdk.enable = async () => { throw Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }); };
        const leave = start({ mic: false });
        await settle();
        expect(sdk.calls[0]!.camera.log).toEqual(['off']);
        expect(onJoined.mock.calls[0]![0].problems).toEqual(['Your camera is in use by another app. Close that app and turn it on again.']);
        leave();
    });

    it('asks the server once under React\'s double run', async () => {
        start()();
        const leave = start();
        await settle();
        expect(api.joinCall).toHaveBeenCalledTimes(1);
        expect(onJoined).toHaveBeenCalledTimes(1);
        leave();
    });

    it('shows the server\'s reason, but not the words of the video service', async () => {
        api.joinCall.mockRejectedValue(new InterviewApiError(403, 'This interview was cancelled'));
        start();
        await settle();
        expect(onFailed).toHaveBeenCalledWith('This interview was cancelled');
        expect(sdk.clients).toHaveLength(0);

        api.joinCall.mockResolvedValue(ticket);
        sdk.join = async () => { throw new Error('SFU error 500'); };
        start();
        await settle();
        expect(onFailed).toHaveBeenLastCalledWith('The video call did not connect. Check your connection and try again.');
        expect(sdk.calls[0]!.camera.track.stop).toHaveBeenCalled();
        expect(sdk.clients[0]!.disconnectUser).toHaveBeenCalled();
    });

    it('gives up when nothing answers', async () => {
        sdk.join = () => new Promise(() => {});
        start();
        await vi.advanceTimersByTimeAsync(46_000);
        expect(onFailed).toHaveBeenCalledTimes(1);
        expect(sdk.clients[0]!.disconnectUser).toHaveBeenCalled();
    });

    it('leaves nothing on when someone goes away while joining', async () => {
        let enter = () => {};
        sdk.join = () => new Promise<void>((resolve) => { enter = resolve; });
        const leave = start();
        await settle();
        leave();
        enter();
        await settle();
        expect(onJoined).not.toHaveBeenCalled();
        expect(onClosed).not.toHaveBeenCalled();
        expect(sdk.calls[0]!.camera.log.at(-1)).toBe('off');
        expect(sdk.clients[0]!.disconnectUser).toHaveBeenCalled();
    });
});

describe('the end', () => {
    const join = async () => {
        const leave = start();
        await settle();
        return { leave, call: sdk.calls.at(-1)!, client: sdk.clients.at(-1)! };
    };

    it('says nothing after leaving on purpose', async () => {
        const { leave, call, client } = await join();
        leave();
        leave();
        await settle();
        expect(call.leave).toHaveBeenCalledTimes(1);
        expect([call.camera, call.microphone, call.screenShare].map((d) => d.log.at(-1))).toEqual(['off', 'off', 'off']);
        expect(client.disconnectUser).toHaveBeenCalled();
        expect(onClosed).not.toHaveBeenCalled();
    });

    it('tells an ended call, a removal and a lost connection apart', async () => {
        const ended = await join();
        ended.call.state.endedAt = new Date();
        ended.call.go('left');
        const kicked = await join();
        kicked.call.handlers.callEnded!({ reason: 3 });
        kicked.call.state.endedAt = new Date(); // the video service sets it for this too
        kicked.call.go('left');
        const lost = await join();
        lost.call.go('reconnecting-failed');
        await settle();
        expect(onClosed.mock.calls).toEqual([['ended'], ['removed'], ['lost']]);
        expect(lost.call.leave).toHaveBeenCalled();
        expect(lost.call.camera.track.stop).toHaveBeenCalled();
    });

    it('stays through a short interruption', async () => {
        const { call, leave } = await join();
        for (const state of ['reconnecting', 'joining', 'offline', 'joined']) call.go(state);
        expect(onClosed).not.toHaveBeenCalled();
        leave();
    });

    it('can join again', async () => {
        const first = await join();
        first.leave();
        await settle();
        const second = await join();
        expect(onJoined).toHaveBeenCalledTimes(2);
        expect(second.call).not.toBe(first.call);
        second.leave();
    });

    it('asks every ten seconds, so a lost message cannot hide a recording or an ended call', async () => {
        const { call } = await join();
        call.go('reconnecting');
        await vi.advanceTimersByTimeAsync(10_000);
        expect(call.get).not.toHaveBeenCalled();
        call.go('joined');
        await vi.advanceTimersByTimeAsync(10_000);
        expect(call.get).toHaveBeenCalledTimes(1);
        call.state.endedAt = new Date();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(onClosed).toHaveBeenCalledWith('ended');
        await vi.advanceTimersByTimeAsync(30_000);
        expect(call.get).toHaveBeenCalledTimes(2);
    });

    it('renews the token for this call only, and closes when the server refuses', async () => {
        const { client } = await join();
        expect(client.options.token).toBe('t1');
        await expect(client.options.tokenProvider()).resolves.toBe('t1');
        expect(api.joinCall).toHaveBeenLastCalledWith('1', 'c1');

        api.joinCall.mockRejectedValueOnce(new InterviewApiError(0, 'Offline'));
        await expect(client.options.tokenProvider()).rejects.toThrow();
        expect(onClosed).not.toHaveBeenCalled();
        api.joinCall.mockRejectedValueOnce(new InterviewApiError(409, 'This call has ended'));
        await expect(client.options.tokenProvider()).rejects.toThrow();
        expect(onClosed).toHaveBeenCalledWith('ended', 'This call has ended');
    });
});
