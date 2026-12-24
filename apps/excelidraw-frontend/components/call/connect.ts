/** One stay in one video call. Loaded together with the video SDK, only when someone joins. */

import { type Call, type CallingState, StreamVideoClient } from "@stream-io/video-react-sdk";
import type { CallTicket } from "@repo/common/call";
import { InterviewApiError, type InterviewsApi } from "@/lib/interviews-api";
import { CONNECT_PROBLEM, deviceProblem, deviceText, type CloseReason, type DeviceChoice, type DeviceKind } from "./call-logic";

const GIVE_UP_MS = 45_000;
const CHECK_MS = 10_000;
/** The SFU's reason for closing the call of one person. */
const KICKED = 3;

export interface Joined {
    client: StreamVideoClient;
    call: Call;
    ticket: CallTicket;
    /** Devices that did not start. They are off in the call. */
    problems: string[];
}

interface Options {
    roomId: string;
    api: Pick<InterviewsApi, "joinCall">;
    devices: DeviceChoice;
    onJoined: (joined: Joined) => void;
    /** Never joined. The text is safe to show. */
    onFailed: (message: string) => void;
    /** Was in the call and no longer is. A text says why the server refused, and replaces the usual one. */
    onClosed: (reason: CloseReason, message?: string) => void;
}

// A new call waits for the last one to let go of the camera and the account
let lastClosing: Promise<unknown> = Promise.resolve();

/** Turns the lights off first. The rest needs the network and can take a moment. */
async function close(client: StreamVideoClient, call: Call) {
    const devices = [call.camera, call.microphone, call.screenShare];
    for (const device of devices) device.state.mediaStream?.getTracks().forEach((track) => track.stop());
    await Promise.allSettled(devices.map((device) => device.disable(true)));
    // Leaving twice is an error, and so is leaving a call that just ended
    await call.leave().catch(() => {});
    await client.disconnectUser().catch(() => {});
}

/** The server will not let this person in, so trying again would not help. */
const isRefusal = (e: unknown): e is InterviewApiError => e instanceof InterviewApiError && !e.retryable;

/** Starts joining at once. The function it returns leaves, at any moment, and may be called twice. */
export function connect({ roomId, api, devices, onJoined, onFailed, onClosed }: Options): () => void {
    let over = false;
    let joined = false;
    let removed = false;
    let stop = () => {};

    const finish = (tell?: () => void) => {
        if (over) return;
        over = true;
        clearTimeout(giveUp);
        stop();
        tell?.();
    };
    const fail = (e: unknown) => {
        if (!(e instanceof InterviewApiError)) console.error("The video call did not connect", e);
        finish(() => onFailed(e instanceof InterviewApiError ? e.message : CONNECT_PROBLEM));
    };
    const giveUp = setTimeout(() => fail(new Error("Timed out")), GIVE_UP_MS);

    const start = async () => {
        await Promise.race([lastClosing, new Promise((resolve) => setTimeout(resolve, 5_000))]);
        if (over) return;
        const ticket = await api.joinCall(roomId);
        if (over) return;

        const client = new StreamVideoClient({
            apiKey: ticket.apiKey,
            user: { id: ticket.userId, name: ticket.name },
            token: ticket.token,
            tokenProvider: async () => {
                try {
                    return (await api.joinCall(roomId, ticket.callId)).token;
                } catch (e) {
                    // The sound and picture would go on without a valid token
                    if (isRefusal(e)) {
                        if (joined) finish(() => onClosed("ended", e.message));
                        else fail(e);
                    }
                    throw e;
                }
            },
            // The lobby remembers the devices
            options: { logLevel: "error", devicePersistence: { enabled: false } },
        });
        const call = client.call(ticket.callType, ticket.callId);

        const watchers: (() => void)[] = [];
        stop = () => {
            watchers.forEach((unwatch) => unwatch());
            lastClosing = close(client, call);
        };
        watchers.push(
            call.on("callEnded", (event) => { if (event.reason === KICKED) removed = true; }),
            call.on("call.kicked_user", (event) => { if (event.user.id === ticket.userId) removed = true; }),
        );

        // Both are set before joining. Otherwise the video service turns them on by itself.
        const problems: string[] = [];
        const set = async (kind: DeviceKind, on: boolean, id: string | undefined) => {
            const device = kind === "camera" ? call.camera : call.microphone;
            try {
                if (id && on) await device.select(id);
                await (on ? device.enable() : device.disable());
            } catch (e) {
                problems.push(deviceText(kind, deviceProblem(e)));
                await device.disable().catch(() => {});
            }
        };
        await Promise.all([set("camera", devices.camera, devices.cameraId), set("microphone", devices.mic, devices.micId)]);
        if (over) return void close(client, call);
        if (devices.speakerId) call.speaker.select(devices.speakerId);

        await call.join();
        if (over) return void close(client, call);
        joined = true;
        clearTimeout(giveUp);

        const closed = () => finish(() => onClosed(removed ? "removed" : call.state.endedAt ? "ended" : "lost"));
        const states = call.state.callingState$.subscribe((state: `${CallingState}`) => {
            if (state === "left" || state === "reconnecting-failed") closed();
        });
        // A lost message must not hide that the call is recorded, or keep someone in a call that ended
        const check = setInterval(() => {
            if (call.state.callingState !== "joined" as CallingState) return;
            call.get().then(() => { if (call.state.endedAt) closed(); }, () => { /* the next one may work */ });
        }, CHECK_MS);
        watchers.push(() => states.unsubscribe(), () => clearInterval(check));
        if (!over) onJoined({ client, call, ticket, problems });
    };

    // A moment later, so that React's double run in development joins only once
    const begin = setTimeout(() => void start().catch(fail));
    return () => {
        clearTimeout(begin);
        finish();
    };
}
