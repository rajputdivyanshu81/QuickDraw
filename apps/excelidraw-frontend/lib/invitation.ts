import { EARLY_JOIN_MINUTES } from "@repo/common/call";
import type { Interview } from "./interviews-api";
import { fullWhen } from "./schedule";

export type InvitationInterview = Pick<Interview, "track" | "roundMinutes" | "title" | "startsAt" | "candidateNotes">;

const ROUNDS = { HLD: "high-level design ", LLD: "low-level design " } as const;

export const invitationSubject = ({ title }: Pick<Interview, "title">) => `Invitation: ${title || "interview on QuickDraw"}`;

/** The message an interviewer sends to the candidate. They can change it before sending. It must not name the problem. */
export function invitationText({ url, interview, expiresAt, videoCall = true, timeZone }: {
    url: string;
    interview: InvitationInterview;
    /** When the link stops working */
    expiresAt?: string;
    /** false when this server has no video calls */
    videoCall?: boolean;
    timeZone?: string;
}): string {
    const { track, roundMinutes, title, startsAt, candidateNotes } = interview;
    const when = [
        startsAt ? `When: ${fullWhen(startsAt, timeZone)}` : "",
        roundMinutes ? `Length: about ${roundMinutes} minutes` : "",
    ].filter(Boolean);
    return [
        `You are invited to ${track === "LLD" || track === "HLD" ? `a ${ROUNDS[track]}` : "an "}interview on QuickDraw${title ? `: ${title}` : ""}.`,
        "",
        ...(when.length ? [...when, ""] : []),
        `Your link: ${url}`,
        "Sign in when you open it, with the account you want to use. The link works once, for one person.",
        ...(expiresAt ? [`It stops working on ${fullWhen(expiresAt, timeZone)}. Once you have used it, find the interview at ${new URL(url).origin}/interviews.`] : []),
        "",
        ...(candidateNotes ? ["From your interviewer:", candidateNotes, ""] : []),
        "The call:",
        ...(videoCall
            ? [
                "- It happens in QuickDraw, in your browser, with camera and microphone. You do not need another app.",
                "- It may be recorded. Everyone sees a clear mark while it is.",
            ]
            : ["- We talk on a separate video call. Your interviewer sends you the link to it."]),
        "- A laptop is best, with Chrome or Edge.",
        startsAt
            ? `- You can come in ${EARLY_JOIN_MINUTES} minutes early to check that everything works and try the drawing board.`
            : "- Come in a little early to check that everything works and try the drawing board.",
        "",
        "The problem appears when the interview starts. Press ? on the board to see the keyboard shortcuts.",
    ].join("\n");
}
