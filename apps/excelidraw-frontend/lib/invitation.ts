import type { RoundMinutes } from "@repo/common/interview";
import type { Track } from "./interviews-api";

/** The message an interviewer sends to the candidate. It must not name the problem. */
export function invitationText({ url, track, roundMinutes }: { url: string; track: Track | null; roundMinutes: RoundMinutes }): string {
    const round = track === "HLD" ? "high-level design" : "low-level design";
    return [
        `You are invited to a ${round} interview on QuickDraw.`,
        "",
        `Your link: ${url}`,
        "It works once, so open it with the account you want to use.",
        "",
        "Before the interview:",
        "- Use a computer, with Chrome or Edge if you can.",
        "- Open the link early and try the drawing board. The problem appears when the interview starts.",
        "- Press ? on the board to see the keyboard shortcuts.",
        "",
        "During the interview:",
        "- We talk on the video call, and you share your screen.",
        "- Close other tabs and turn off notifications first.",
        roundMinutes ? `- It takes about ${roundMinutes} minutes. Everyone sees the same timer.` : "",
    ].join("\n").trim();
}
