/** Must match src/workspace.ts in ai-interviewer-agent, which enforces the limits again. */
export const WORKSPACE_TOPIC = "quickdraw.workspace";
export const MAX_DIAGRAM_CHARS = 4_000;
export const MAX_CODE_CHARS = 8_000;
export const SEND_INTERVAL_MS = 3_000;

export function packWorkspace(diagram: string, code: string): string {
    return JSON.stringify({
        diagram: diagram.slice(0, MAX_DIAGRAM_CHARS),
        code: code.slice(0, MAX_CODE_CHARS)
    });
}

/** Milliseconds to wait so that messages are at least SEND_INTERVAL_MS apart. */
export function waitBeforeSending(lastSentAt: number, now: number): number {
    return Math.max(0, lastSentAt + SEND_INTERVAL_MS - now);
}
