// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { usePreview, type DevicePreview } from './usePreview';

let root: Root, preview: DevicePreview;
class Track extends EventTarget { stop = vi.fn(); }
const tracks: Track[] = [];
const fault = (name: string) => Object.assign(new Error('Technical words'), { name });
const getUserMedia = vi.fn<(ask: MediaStreamConstraints) => Promise<unknown>>();
const open = async () => {
    const track = new Track();
    tracks.push(track);
    return { getTracks: () => [track] };
};

function Lobby({ active }: { active: boolean }) {
    preview = usePreview(active);
    return null;
}
// Effects run at the end of the first act, and the devices are asked for a moment later
const later = async (change: () => void) => {
    await act(async () => change());
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
};
const show = (active = true) => later(() => root.render(<Lobby active={active} />));

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    localStorage.clear();
    tracks.length = 0;
    getUserMedia.mockReset().mockImplementation(open);
    const cameras = [{ kind: 'videoinput', deviceId: 'c1', label: 'Desk' }, { kind: 'audioinput', deviceId: '', label: '' }];
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices: async () => cameras, addEventListener() {}, removeEventListener() {} } });
    root = createRoot(document.createElement('div'));
});
afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it('turns both on, lists only devices with a name to choose, and lets go of them for the call', async () => {
    await show();
    expect(getUserMedia.mock.calls.map(([ask]) => ask)).toEqual([{ video: true }, { audio: true }]);
    expect([preview.camera.on, preview.mic.on]).toEqual([true, true]);
    expect([preview.camera.list.length, preview.mic.list.length]).toEqual([1, 0]);
    await show(false);
    expect(tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true);
});

it('one that fails does not stop the other, stays off in the call, and can be tried again', async () => {
    getUserMedia.mockImplementation((ask) => ask.video ? Promise.reject(fault('NotAllowedError')) : open());
    await show();
    expect(preview.camera).toMatchObject({ on: false, problem: 'blocked' });
    expect(preview.mic.on).toBe(true);
    expect(preview.forCall()).toMatchObject({ camera: false, mic: true });
    getUserMedia.mockImplementation(open);
    await later(() => preview.camera.toggle());
    expect(preview.camera).toMatchObject({ on: true, problem: null });
});

it('remembers what was chosen, and uses another device when it is not there', async () => {
    await show();
    await later(() => preview.camera.choose('gone'));
    await later(() => preview.mic.toggle());
    act(() => root.unmount());
    root = createRoot(document.createElement('div'));
    getUserMedia.mockClear().mockImplementation((ask) => typeof ask.video === 'object' ? Promise.reject(fault('OverconstrainedError')) : open());
    await show();
    expect(getUserMedia.mock.calls.map(([ask]) => ask)).toEqual([{ video: { deviceId: { exact: 'gone' } } }, { video: true }]);
    expect([preview.camera.on, preview.mic.on]).toEqual([true, false]);
});

it('says so when a device is unplugged', async () => {
    await show();
    await later(() => tracks[0]!.dispatchEvent(new Event('ended')));
    expect(preview.camera.problem).toBe('missing');
});

it('survives a page where the browser gives no devices', async () => {
    vi.stubGlobal('navigator', {});
    await show();
    expect([preview.camera.problem, preview.mic.problem]).toEqual(['failed', 'failed']);
});
