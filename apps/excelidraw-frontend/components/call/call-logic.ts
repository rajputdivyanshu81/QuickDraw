/** The decisions of the video call, without React or the video service, so they can be tested. */

import type { CallInfo } from "@repo/common/call";
import type { LiveInterview, Member } from "@/lib/interviews-api";
import type { CallDock } from "./call-context";

// ---- What to show ----

interface ScreenFacts {
    /** null until the server answered */
    interview: LiveInterview | null;
    /** An ordinary room, or an interview this person may not see */
    refused: boolean;
    /** null until the server answered */
    info: CallInfo | null;
    /** How many people are in the call */
    people: number;
}

/** A company interview starts in the lobby. Every other room opens the board. */
export function firstScreen({ interview, refused, info, people }: ScreenFacts): "loading" | "lobby" | "board" {
    if (refused) return "board";
    if (!interview) return "loading";
    if (interview.mode !== "company") return "board";
    if (!info) return "loading";
    if (!info.available) return "board";
    const over = !!interview.endedAt && !interview.cancelledAt;
    if (over && (info.closed || people === 0)) return "board";
    return "lobby";
}

export type Gate = "open" | "early" | "cancelled" | "ended";

/** May this person join now? The server decides again when they do. */
export function gateFor(info: CallInfo, interview: Pick<LiveInterview, "cancelledAt"> | null): Gate {
    if (interview?.cancelledAt) return "cancelled";
    if (info.host) return "open";
    if (info.closed) return "ended";
    return info.opensAt ? "early" : "open";
}

const ASK_AGAIN_MS = 5_000;
/** Browsers fire at once when asked to wait longer than about 24 days. */
const LONGEST_WAIT_MS = 60 * 60_000;

/** How long to wait before asking the server again whether the call is open. This clock may be wrong, so never at once. */
export const waitUntilOpen = (opensAt: string, now: number) =>
    Math.min(LONGEST_WAIT_MS, Math.max(ASK_AGAIN_MS, Date.parse(opensAt) - now));

/** undefined while it is not known, null when nobody has joined yet. */
export function candidateName(members: Member[] | undefined): string | null | undefined {
    if (!members) return undefined;
    const candidate = members.find((m) => m.role === "CANDIDATE");
    return candidate ? candidate.name || "Your candidate" : null;
}

export const plannedTime = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** Only the time when it is today. */
export function openingTime(iso: string, now: number) {
    const at = new Date(iso);
    return at.toDateString() === new Date(now).toDateString()
        ? at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
        : plannedTime(iso);
}

export const initials = (name: string) =>
    name.trim().split(/\s+/).filter(Boolean).filter((_, i, all) => i === 0 || i === all.length - 1)
        .map((word) => [...word][0]!.toUpperCase()).join("") || "?";

export function startedText(names: string[]) {
    const [first, second] = names;
    if (names.length === 1) return `${first} started a call`;
    if (names.length === 2) return `${first} and ${second} are in a call`;
    return `${first} and ${names.length - 1} others are in a call`;
}

/** The people in `call_people`, once each, or null for any other message. */
export function readPeople(data: unknown): { userId: string; name: string }[] | null {
    const message = data as { type?: unknown; people?: unknown };
    if (message?.type !== "call_people" || !Array.isArray(message.people)) return null;
    const people = message.people.filter((p) => typeof p?.userId === "string");
    return [...new Map(people.map((p) => [p.userId, { userId: p.userId as string, name: String(p.name || "Someone") }])).values()];
}

// ---- What this browser remembers ----

export interface DeviceChoice {
    camera: boolean;
    mic: boolean;
    cameraId?: string;
    micId?: string;
    speakerId?: string;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const DEVICES_KEY = "qd-call-devices";
const DOCK_KEY = "qd-call-dock";
const externalKey = (roomId: string) => `qd-call-external:${roomId}`;

// Storage can be full or blocked. Then the choice is only forgotten.
function read(store: () => Store, key: string) {
    try { return store().getItem(key); } catch { return null; }
}
function write(store: () => Store, key: string, value: string | null) {
    try {
        if (value === null) store().removeItem(key);
        else store().setItem(key, value);
    } catch { /* see above */ }
}

export function readDevices(store: () => Store = () => localStorage): DeviceChoice {
    let saved: Partial<Record<keyof DeviceChoice, unknown>> = {};
    try {
        const value: unknown = JSON.parse(read(store, DEVICES_KEY) ?? "{}");
        if (typeof value === "object" && value) saved = value;
    } catch { /* not ours */ }
    const id = (value: unknown) => typeof value === "string" && value ? value : undefined;
    return {
        camera: saved.camera !== false,
        mic: saved.mic !== false,
        cameraId: id(saved.cameraId),
        micId: id(saved.micId),
        speakerId: id(saved.speakerId),
    };
}
export const saveDevices = (choice: DeviceChoice, store: () => Store = () => localStorage) => write(store, DEVICES_KEY, JSON.stringify(choice));

export function readDock(store: () => Store = () => localStorage): CallDock {
    const saved = read(store, DOCK_KEY);
    return saved === "bottom" || saved === "hidden" ? saved : "right";
}
export const saveDock = (dock: CallDock, store: () => Store = () => localStorage) => write(store, DOCK_KEY, dock);

/** Whether this tab came in without our video. A reload should not ask again. */
export const readExternal = (roomId: string, store: () => Store = () => sessionStorage) => read(store, externalKey(roomId)) === "1";
export const saveExternal = (roomId: string, external: boolean, store: () => Store = () => sessionStorage) =>
    write(store, externalKey(roomId), external ? "1" : null);

// ---- What went wrong ----

export type DeviceKind = "camera" | "microphone";
export type DeviceProblem = "blocked" | "missing" | "busy" | "failed";

/** The browser's own words are in English for developers, so only the kind of error is used. */
export function deviceProblem(error: unknown): DeviceProblem {
    const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
    // The second is how the video service says it
    if (name === "NotAllowedError" || name === "SecurityError" || String(message).startsWith("Permission was not granted")) return "blocked";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
    if (name === "NotReadableError" || name === "AbortError") return "busy";
    return "failed";
}

export function deviceText(kind: DeviceKind, problem: DeviceProblem) {
    switch (problem) {
        case "blocked": return `Your browser blocks the ${kind}. Allow it in the site settings next to the address bar, then turn it on again.`;
        case "missing": return `No ${kind} found. Connect one and turn it on again.`;
        case "busy": return `Your ${kind} is in use by another app. Close that app and turn it on again.`;
        case "failed": return `Your ${kind} did not start. Check that it is connected and turn it on again.`;
    }
}

export const CONNECT_PROBLEM = "The video call did not connect. Check your connection and try again.";

export type CloseReason = "left" | "ended" | "ended-by-me" | "removed" | "lost";
/** What people read once they are back at the board. null when they left on purpose. */
export const CLOSE_TEXT: Record<CloseReason, string | null> = {
    left: null,
    ended: "The call has ended.",
    "ended-by-me": "You ended the call for everyone.",
    removed: "You were removed from the call.",
    lost: "The video call was disconnected. You can join it again.",
};

/** What to say while the video service is not fully connected. null while it is. */
export function connectionText(state: string): string | null {
    if (state === "joined") return null;
    return state === "offline" ? "You are offline. The call comes back with your connection." : "The call was interrupted. Reconnecting...";
}
