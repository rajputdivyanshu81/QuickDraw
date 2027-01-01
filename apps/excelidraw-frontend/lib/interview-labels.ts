import { AcceptInviteSchema } from "@repo/common/interview";
import { PRACTICE_TRACKS } from "@/config/practice-tracks";
import type { Interview, Role, VoiceMinutes } from "./interviews-api";
import { inviteUrl, teamInviteUrl } from "./invite-token";
import { readShareKey, shareHash } from "./share-link";

export const ROLE_LABELS: Record<Role, string> = {
    OWNER: "Owner",
    INTERVIEWER: "Interviewer",
    CANDIDATE: "Candidate",
    GUEST: "Guest",
    EDITOR: "Can edit",
    VIEWER: "Can only look",
};

type Problem = Pick<Interview, "track" | "problemId" | "question">;

/** Candidates get no question before the start, so for them this can also mean that it is still secret. */
export const hasQuestion = ({ track, problemId, question }: Problem) => !!track && !!(problemId || question);

export function problemTitle({ track, problemId, question }: Problem): string {
    if (question) return question.title;
    const problems = PRACTICE_TRACKS.find((t) => t.label === track)?.problems;
    return problems?.find((p) => p.id === problemId)?.title ?? problemId ?? "Interview";
}

/** What everyone may see. Practice and older interviews only have the name of their question. */
export const interviewTitle = (interview: Problem & Pick<Interview, "title">) => interview.title || problemTitle(interview);

export const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export const interviewRoomPath = (roomId: number | string) => `/canvas/${roomId}?interview=1`;

export type InterviewPhase = "before" | "running" | "finished";
export const phaseOf = ({ startedAt, endedAt }: Pick<Interview, "startedAt" | "endedAt">): InterviewPhase =>
    endedAt ? "finished" : startedAt ? "running" : "before";

/** For interviewers, once the AI interviewer is on: what it waits for, or that everything is there. Nobody here knows whether it is really in the call. */
export function aiStatus({ phase, paused, hasProblem, hasKey, voice }: {
    phase: InterviewPhase;
    paused: boolean;
    /** A chosen question, or one that is shown. */
    hasProblem: boolean;
    /** Only of this browser. Another interviewer may bring theirs. */
    hasKey: boolean;
    /** undefined: not known yet. */
    voice: VoiceMinutes | null | undefined;
}): string {
    if (phase === "finished") return "The interview is finished, so the AI interviewer has left.";
    if (voice === null) return "This server has no AI voice, so the AI interviewer cannot come.";
    if (voice?.again) return "Waits for new voice minutes.";
    if (!hasProblem) return phase === "before" ? "Starts with the interview, once you show a problem." : "Starts when you show a problem.";
    if (!hasKey) return "Needs an AI key from you or another interviewer.";
    if (phase === "before") return "Starts with the interview.";
    return paused ? "Paused. It hears and says nothing until you press Go on." : "Ready. The candidate can join with one click.";
}

export type RoomLink = { path: string; invite: boolean } | { problem: string };

/** The largest room number the database can hold */
const MAX_ROOM = 2147483647;

/**
 * Reads what someone pasted: a room link, with or without a secret key, an invite link or a room number. `origin` is this site.
 * The path is built again from its parts, so nothing pasted here can lead to another site.
 */
export function parseRoomLink(input: string, origin: string): RoomLink {
    const text = input.trim();
    if (!text) return { problem: "Paste a room link, an invite link or a room number." };

    const isRoom = (key: string) => !/^\d+$/.test(key) || (Number(key) > 0 && Number(key) <= MAX_ROOM);
    if (/^\d+$/.test(text)) {
        return isRoom(text) ? { path: `/canvas/${Number(text)}`, invite: false } : { problem: "There is no room with this number." };
    }

    const { host, protocol } = new URL(origin);
    // People also copy addresses without the https:// in front
    const full = text.toLowerCase().startsWith(`${host}/`) ? `${protocol}//${text}` : text;
    const looksLikeLink = /^https?:\/\//i.test(full) || full.startsWith("/");
    const notALink = { problem: "This is not a QuickDraw link. Paste the whole link, or just the room number." };
    if (!looksLikeLink) return notALink;

    let url: URL;
    let parts: string[];
    try {
        url = new URL(full, origin);
        parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
        return notALink;
    }
    if (url.host !== host) return { problem: `This link goes to another website, ${url.host}. Only links to ${host} open here.` };

    const [kind, key, ...rest] = parts;
    if (kind === "invite" && (!key || (key === "team" && !rest.length))) {
        const token = AcceptInviteSchema.safeParse({ token: url.hash.slice(1) });
        return token.success
            ? { path: (key ? teamInviteUrl : inviteUrl)("", token.data.token), invite: true }
            : { problem: "This invite link is incomplete. Copy the whole link from your message and paste it again." };
    }
    if (kind === "canvas" && key && key.length <= 64 && rest.length === 0) {
        if (!isRoom(key)) return { problem: "There is no room with this number." };
        const kept = new URLSearchParams([...url.searchParams].filter(([name]) => ["interview", "screen", "problemId"].includes(name)));
        const share = readShareKey(url.hash);
        if (share.status === "broken") return { problem: "This link is incomplete. Copy the whole link and paste it again." };
        return { path: `/canvas/${encodeURIComponent(key)}${kept.size ? `?${kept}` : ""}${share.status === "ready" ? shareHash(share.key) : ""}`, invite: false };
    }
    if (kind === "interviews" && key && /^\d+$/.test(key) && isRoom(key) && rest.length === 0) return { path: `/interviews/${Number(key)}`, invite: false };
    return { problem: "This link does not open a room. Room links look like " + `${host}/canvas/123.` };
}
