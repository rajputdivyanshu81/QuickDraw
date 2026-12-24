"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deviceProblem, readDevices, saveDevices, type DeviceChoice, type DeviceKind, type DeviceProblem } from "./call-logic";

interface Preview {
    stream: MediaStream | null;
    problem: DeviceProblem | null;
    starting: boolean;
}
const OFF: Preview = { stream: null, problem: null, starting: false };

async function openDevice(kind: DeviceKind, id: string | undefined) {
    const media = navigator.mediaDevices; // missing on pages without HTTPS
    if (!media?.getUserMedia) throw new Error("No device access");
    const ask = (device: MediaTrackConstraints | true) => media.getUserMedia(kind === "camera" ? { video: device } : { audio: device });
    if (!id) return ask(true);
    try {
        return await ask({ deviceId: { exact: id } });
    } catch (e) {
        // The remembered one is not plugged in today
        if (deviceProblem(e) !== "missing") throw e;
        return ask(true);
    }
}

/** One camera or microphone, only for the lobby. The call opens its own once someone joins. */
function useDevice(kind: DeviceKind, on: boolean, id: string | undefined, onOpen: () => void): Preview & { retry: () => void } {
    const [preview, setPreview] = useState<Preview>(OFF);
    const [attempt, setAttempt] = useState(0);
    const opened = useRef(onOpen);
    opened.current = onOpen;

    useEffect(() => {
        if (!on) return;
        let stream: MediaStream | undefined;
        let stale = false;
        setPreview({ ...OFF, starting: true });
        // A moment later, so that React's double run in development asks only once
        const start = setTimeout(() => {
            openDevice(kind, id).then((result) => {
                if (stale) return result.getTracks().forEach((track) => track.stop());
                stream = result;
                result.getTracks()[0]?.addEventListener("ended", () => {
                    if (!stale) setPreview({ ...OFF, problem: "missing" }); // unplugged
                });
                setPreview({ ...OFF, stream: result });
                opened.current();
            }, (e) => {
                if (!stale) setPreview({ ...OFF, problem: deviceProblem(e) });
            });
        });
        return () => {
            stale = true;
            clearTimeout(start);
            stream?.getTracks().forEach((track) => track.stop());
            setPreview(OFF);
        };
    }, [kind, on, id, attempt]);

    return { ...preview, retry: () => setAttempt((n) => n + 1) };
}

/** Safari can choose a speaker on paper, but the sound then breaks. */
const canChooseSpeaker = () =>
    typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype && !navigator.vendor?.startsWith("Apple");

/** What the lobby shows of this person's devices. `active` is false while joining, so the call can open them. */
export function usePreview(active: boolean) {
    const [choice, setChoice] = useState<DeviceChoice>(() => readDevices());
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

    const list = useCallback(() => {
        navigator.mediaDevices?.enumerateDevices?.().then(setDevices, () => { /* no pickers then */ });
    }, []);
    useEffect(() => {
        list();
        const media = navigator.mediaDevices;
        media?.addEventListener?.("devicechange", list);
        return () => media?.removeEventListener?.("devicechange", list);
    }, [list]);

    // The names of the devices are hidden until one was allowed
    const camera = useDevice("camera", active && choice.camera, choice.cameraId, list);
    const mic = useDevice("microphone", active && choice.mic, choice.micId, list);

    const change = (next: Partial<DeviceChoice>) => {
        const changed = { ...choice, ...next };
        setChoice(changed);
        saveDevices(changed);
    };
    const toggle = (key: "camera" | "mic", device: { problem: DeviceProblem | null; retry: () => void }) => {
        if (choice[key] && device.problem) device.retry();
        else change({ [key]: !choice[key] });
    };
    const named = (kind: MediaDeviceKind) => devices.filter((d) => d.kind === kind && d.deviceId);

    return {
        camera: { ...camera, on: choice.camera && !camera.problem, toggle: () => toggle("camera", camera), id: choice.cameraId, list: named("videoinput"), choose: (cameraId: string) => change({ cameraId }) },
        mic: { ...mic, on: choice.mic && !mic.problem, toggle: () => toggle("mic", mic), id: choice.micId, list: named("audioinput"), choose: (micId: string) => change({ micId }) },
        speaker: { id: choice.speakerId, list: canChooseSpeaker() ? named("audiooutput") : [], choose: (speakerId: string) => change({ speakerId }) },
        /** What to take into the call. A device that did not start stays off there too. */
        forCall: (): DeviceChoice => ({ ...choice, camera: choice.camera && !camera.problem, mic: choice.mic && !mic.problem }),
    };
}

export type DevicePreview = ReturnType<typeof usePreview>;
