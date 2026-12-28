/** Typed client for the /interviews and AI routes in apps/http-backend. */

import { MAX_BOARD_CHARS, type AiSettings, type DsaHintRequest } from "@repo/common/ai";
import { DELETE_WORD, type AccountDataPart, type AccountSummary, type DeleteAccountResult } from "@repo/common/account";
import type { Board, BoardList } from "@repo/common/board";
import type { DsaProgress, DsaProgressList, DsaSubmission, SaveDsaProgress } from "@repo/common/dsa";
import type { CallInfo, CallTicket, Recording, RecordingList } from "@repo/common/call";
import type { Question, RoundMinutes, Schedule, ShownProblem } from "@repo/common/interview";
import type { RunCode, RunResult } from "@repo/common/run";
import type { LinkAccess, SharedRole, Sharing } from "@repo/common/share";
import type { CandidatePage, CandidateStatus, Team, TeamCandidate, TeamPage, TeamRole, TeamRound } from "@repo/common/team";

export type Role = "OWNER" | "INTERVIEWER" | "CANDIDATE" | "GUEST" | SharedRole;
export type InviteRole = "INTERVIEWER" | "CANDIDATE";
export type Track = "HLD" | "LLD";

export type Brief = Pick<Question, "title" | "difficulty" | "description" | "requirements" | "constraints">;

/** `again`: when new minutes come, if there are none now. */
export interface VoiceMinutes { minutes: number; again: string | null }

export interface Interview {
    roomId: number;
    mode: "company" | "solo";
    role: Role;
    track: Track | null;
    problemId: string | null;
    /** The brief of a question the interviewer wrote. null for built-in problems, which are in config/. */
    question: Brief | null;
    /** What the interviewer shows while there is no chosen question. Old servers do not send it. */
    shownProblem?: ShownProblem | null;
    /** 0 is practice without a timer. */
    roundMinutes: RoundMinutes;
    stage: string;
    stageEndsAt: string | null;
    startedAt: string | null;
    endedAt: string | null;
    /** When a candidate can no longer change anything. null before the start. */
    workLocksAt: string | null;
    /** The interview is over and this candidate cannot open the room any more. */
    roomClosed?: boolean;
    aiEnabled: boolean;
    aiPaused: boolean;
    /** How long the AI interviewer could talk now. Only for interviewers. null when this server has no AI voice. */
    voice?: VoiceMinutes | null;
    revealedHints: number;
    /** Seconds left while the timer is paused. */
    pausedSeconds: number | null;
    createdAt: string;
    /** What the candidate is told. null for practice and for older interviews. */
    title: string | null;
    startsAt: string | null;
    candidateNotes: string | null;
    cancelledAt: string | null;
    /** Only for interviewers. */
    candidateEmail?: string | null;
    /** When QuickDraw emailed the invitation to that address */
    invitedAt?: string | null;
    /** Whether this server can send email. Without it, nothing about email is shown. */
    canEmail?: boolean;
    /** The round of a team, and the page of its candidate. Only for interviewers. */
    teamId?: number | null;
    candidateId?: number | null;
    /** Who joined as the candidate, or null. Only in lists, for interviewers. */
    candidateName?: string | null;
    /** The average score someone gave themselves. Only in lists. */
    ownScore?: number | null;
}

export interface Member { userId: string; name: string | null; role: Role }

export interface AiRating {
    score: number;
    /** Copied from the candidate's own diagram or code. */
    citation: string;
    comment: string;
}

/** The last four fields are left out for candidates. */
interface ReviewBase {
    id: number;
    summary: string;
    createdAt: string;
    shared?: boolean;
    authorId?: string | null;
    authorName?: string | null;
}
export interface HumanReview extends ReviewBase { author: "HUMAN"; scores: Record<string, number> }
/** Never scores communication. codeQuality is null when there was no code. */
export interface AiReview extends ReviewBase { author: "AI"; scores: Record<string, AiRating | null> }
export type Review = HumanReview | AiReview;

/** Answer notes for the problem. For interviewers, and for someone who has finished practising. */
export interface Guide {
    alternativeDesigns: string;
    clarifications: { question: string; answer: string }[];
    entities: { name: string; responsibility: string }[];
    relationships: { from: string; to: string; kind: string; note: string }[];
    followUps: { prompt: string; lookFor: string }[];
    patterns: { name: string; why: string }[];
    commonMistakes: string[];
    rubric: Record<string, { weak: string; strong: string }>;
}

/** The private part of a question someone wrote themselves. */
export type OwnGuide = Pick<Question, "notes" | "followUps">;

/** A question in "My questions". It is a draft while anything is missing. */
export interface SavedQuestion {
    id: number;
    updatedAt: string;
    question: Question;
    missing: string[];
    /** The team that shares it. Old servers do not send these five. */
    teamId?: number | null;
    teamName?: string | null;
    writtenBy?: string | null;
    isMine?: boolean;
    canEdit?: boolean;
}

export interface Clues { shown: string[]; total: number }

export interface Note { authorId: string; authorName: string | null; body: string; updatedAt: string }
export interface Invite { id: string; role: InviteRole; expiresAt: string; usedAt: string | null; createdAt: string; emailed?: boolean }
/** The only response that holds the token. The server keeps just a hash of it. */
export interface NewInvite { id: string; role: InviteRole; expiresAt: string; token: string }

export interface LiveInterview extends Interview {
    /** Text of the follow-ups revealed so far. Safe for candidates. */
    followUps: string[];
    /** How many the problem has in total. 0 for HLD. */
    followUpCount: number;
    /** Hints for each stage. Only for the person practising. */
    clues?: Record<string, Clues>;
}
export interface InterviewDetails { interview: LiveInterview; reviews: Review[]; members?: Member[]; scoreFirst?: boolean }
export interface Report {
    interview: LiveInterview;
    members: Member[];
    notes: Note[];
    reviews: Review[];
    /** Others' notes and scores are left out until this interviewer has scored. */
    scoreFirst: boolean;
    /** The shared notes as HTML. Untrusted. */
    document: string;
    /** The code files, as a Yjs update in base64. null when the code was never opened. */
    code: string | null;
}

/** What became of the email to the candidate about a change. Left out when there was nobody to tell. */
export type Told = "sent" | "failed" | "limit";

/** One of the two ids. */
export interface QuestionChoice { track: Track; problemId?: string; questionId?: number }

/** Without a question, the interviewer chooses it in the room. Company interviews only. */
export interface NewInterview extends Partial<QuestionChoice> {
    mode: "company" | "solo";
    schedule?: Schedule;
    roundMinutes: RoundMinutes;
    aiEnabled: boolean;
    /** The address of the candidate then comes from their page. */
    team?: TeamRound;
}
/** What the team knows about a candidate, as it is typed */
export interface CandidateDetails { name: string; email: string; position: string; notes: string }
/** Like NewInvite, for a team */
export interface NewTeamInvite { id: string; role: TeamRole; expiresAt: string; token: string }

export const MAX_DIAGRAM_CHARS = 12_000;
export const MAX_CODE_CHARS = 30_000;
const AI_TIMEOUT_MS = 120_000;
const AI_CHAT_TIMEOUT_MS = 70_000;
/** Compiling elsewhere is slow. The server waits for a place, then for one service and then for the other. */
const RUN_TIMEOUT_MS = 95_000;

/** May this role run the interview? The server makes the real decision. */
export const canControl = (role: Role) => role === "OWNER" || role === "INTERVIEWER";

/** `message` is always safe to show. `status` is 0 if no answer arrived. */
export class InterviewApiError extends Error {
    constructor(
        readonly status: number,
        message: string,
        /** Signing in again should fix it. */
        readonly session = false
    ) {
        super(message);
        this.name = "InterviewApiError";
    }

    /** The same request may work later without changing anything. */
    get retryable() {
        return this.session || this.status === 0 || this.status === 429 || this.status >= 500;
    }
}

const SESSION_MESSAGE = "We couldn't confirm your login. Log in again, then retry.";
const NETWORK_MESSAGE = "We couldn't reach QuickDraw. Check your connection and try again.";

/** Used when the server sends no reason, or one that would not help the reader. */
const FALLBACKS: Record<number, string> = {
    400: "Something in this request isn't valid. Check what you entered.",
    403: "You don't have access to this interview. Ask the owner for an invite.",
    404: "We couldn't find this. It may have been removed, or the link may be wrong.",
    409: "This changed while you were working. Reload and try again.",
    410: "This invite link is not valid. It may have expired or been used.",
    429: "Too many attempts. Wait a minute and try again.",
    502: "QuickDraw isn't responding right now. Try again in a moment.",
    503: "QuickDraw is starting up. Try again in a moment.",
};
const SERVER_MESSAGE_IS_CLEARER = new Set([400, 403, 409, 410, 429, 501, 502]);

async function toError(res: Response): Promise<InterviewApiError> {
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const reason = typeof body?.message === "string" ? body.message : null;

    // The auth middleware answers 403 "Unauthorized" for an expired login, not 401.
    if (res.status === 401 || (res.status === 403 && reason === "Unauthorized")) {
        return new InterviewApiError(res.status, SESSION_MESSAGE, true);
    }
    const isUseful = SERVER_MESSAGE_IS_CLEARER.has(res.status) && reason !== "Incorrect inputs";
    const message = (isUseful && reason)
        || FALLBACKS[res.status]
        || "Something went wrong on our side. Try again in a moment.";
    return new InterviewApiError(res.status, message);
}

/** Turns anything thrown into text for the page. */
export function errorMessage(e: unknown): string {
    return e instanceof InterviewApiError ? e.message : "Something went wrong. Try again.";
}

/** Clerk's getToken. */
export type GetToken = (options?: { skipCache?: boolean }) => Promise<string | null>;

interface ClientOptions {
    baseUrl: string;
    getToken: GetToken;
    fetch?: typeof fetch;
    timeoutMs?: number;
    /**
     * Whether the server woke up. The host can hold a request for a minute while the server
     * starts, so the time limit counts from the moment it is awake.
     */
    awake?: () => Promise<boolean>;
}

export function createInterviewsApi({ baseUrl, getToken, fetch: send, timeoutMs = 20_000, awake }: ClientOptions) {
    async function attempt(method: string, path: string, body: unknown, skipCache: boolean, signal: AbortSignal) {
        // Asked for every time, because Clerk tokens last about a minute.
        const token = await getToken(skipCache ? { skipCache } : undefined);
        if (!token) throw new InterviewApiError(401, SESSION_MESSAGE, true);
        const res = await (send ?? fetch)(`${baseUrl}${path}`, {
            method,
            signal,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (!res.ok) throw await toError(res);
        return res.json();
    }

    async function call<T>(method: string, path: string, body?: unknown, limitMs = timeoutMs, signal?: AbortSignal): Promise<T> {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let stop = () => {};
        let done = false;
        let starting = Boolean(awake);
        // Raced as well as aborted, because getToken has no way to be aborted.
        const timeout = new Promise<never>((_, reject) => {
            const giveUp = () => {
                reject(new InterviewApiError(0, NETWORK_MESSAGE));
                controller.abort();
            };
            const startTimer = () => { timer = setTimeout(giveUp, limitMs); };
            if (!awake) startTimer();
            else void awake().then((isAwake) => {
                starting = !isAwake;
                if (!done) (isAwake ? startTimer : giveUp)();
            });
            stop = () => {
                reject(signal!.reason);
                controller.abort();
            };
            if (signal?.aborted) stop();
            else signal?.addEventListener("abort", stop);
        });
        const run = async () => {
            try {
                return await attempt(method, path, body, false, controller.signal);
            } catch (e) {
                if (controller.signal.aborted) throw e;
                // A refused login never reached the route, so sending it again is safe.
                if (e instanceof InterviewApiError && e.session) return attempt(method, path, body, true, controller.signal);
                // The host may refuse while the server starts. Only for reading, which can always be done twice.
                const answered = e instanceof InterviewApiError && e.status < 500;
                if (answered || method !== "GET" || !starting || !(await awake!())) throw e;
                return attempt(method, path, body, false, controller.signal);
            }
        };
        try {
            return (await Promise.race([run(), timeout])) as T;
        } catch (e) {
            if (signal?.aborted) throw signal.reason;
            throw e instanceof InterviewApiError ? e : new InterviewApiError(0, NETWORK_MESSAGE);
        } finally {
            done = true;
            clearTimeout(timer);
            signal?.removeEventListener("abort", stop);
        }
    }

    const request = <T>(method: string, path: string, body?: unknown, limitMs?: number) =>
        call<T>(method, `/interviews${path}`, body, limitMs);
    const room = (roomId: number | string) => `/${encodeURIComponent(String(roomId))}`;
    const keyQuery = (key?: string) => (key ? `?key=${encodeURIComponent(key)}` : "");

    return {
        list: (before?: number) =>
            request<{ interviews: Interview[]; nextBefore: number | null }>("GET", before ? `?before=${before}` : ""),
        /** Company interviews that have not ended or been cancelled, soonest first. */
        upcoming: () => request<{ interviews: Interview[] }>("GET", "/upcoming"),
        create: (input: NewInterview) => request<{ interview: LiveInterview }>("POST", "", input),
        /** Only before the start, like chooseQuestion. */
        saveSchedule: (roomId: number | string, input: Schedule & { roundMinutes: RoundMinutes }) =>
            request<{ interview: LiveInterview; told?: Told }>("PUT", `${room(roomId)}/schedule`, input),
        /** Emails a new link to the saved address. Resolves when it was accepted, which does not mean that it arrived. */
        sendInvitation: (roomId: number | string, timeZone: string) =>
            request<{ interview: LiveInterview }>("POST", `${room(roomId)}/invitation`, { timeZone }),
        chooseQuestion: (roomId: number | string, input: QuestionChoice) =>
            request<{ interview: LiveInterview }>("PUT", `${room(roomId)}/question`, input),
        /** Only without a chosen question, and also after the start. null takes the problem away. */
        showProblem: (roomId: number | string, shown: ShownProblem | null) =>
            request<{ interview: LiveInterview }>("PUT", `${room(roomId)}/shown-problem`, { shown }),
        setCancelled: (roomId: number | string, cancelled: boolean) =>
            request<{ interview: LiveInterview; told?: Told }>("PUT", `${room(roomId)}/cancelled`, { cancelled }),
        /** A new empty room with the same problem and rules. */
        again: (roomId: number | string) => request<{ interview: LiveInterview }>("POST", `${room(roomId)}/again`),
        removeMember: (roomId: number | string, userId: string) =>
            request<{ success: true }>("DELETE", `${room(roomId)}/members/${encodeURIComponent(userId)}`),
        get: (roomId: number | string) => request<InterviewDetails>("GET", room(roomId)),
        /** Faster than `get`: no reviews or members. */
        getInterview: (roomId: number | string) =>
            request<{ interview: LiveInterview }>("GET", `${room(roomId)}?only=interview`),
        report: (roomId: number | string) => request<Report>("GET", `${room(roomId)}/report`),

        listInvites: (roomId: number | string) => request<{ invites: Invite[] }>("GET", `${room(roomId)}/invites`),
        createInvite: (roomId: number | string, input: { role: InviteRole; expiresInHours: number }) =>
            request<NewInvite>("POST", `${room(roomId)}/invites`, input),
        revokeInvite: (roomId: number | string, inviteId: string) =>
            request<{ success: true }>("DELETE", `${room(roomId)}/invites/${encodeURIComponent(inviteId)}`),
        acceptInvite: (token: string) =>
            request<{ roomId: number; role: Role; joined: boolean }>("POST", "/invites/accept", { token }),

        notes: (roomId: number | string) => request<{ notes: Note[] }>("GET", `${room(roomId)}/notes`),
        saveNotes: (roomId: number | string, body: string) =>
            request<{ updatedAt: string }>("PUT", `${room(roomId)}/notes`, { body }),
        saveScorecard: (roomId: number | string, input: { scores: Record<string, number>; summary: string }) =>
            request<{ id: number; shared: boolean }>("PUT", `${room(roomId)}/scorecard`, input),
        shareReview: (roomId: number | string, reviewId: number, shared: boolean) =>
            request<{ id: number; shared: boolean }>("PUT", `${room(roomId)}/reviews/${reviewId}/share`, { shared }),

        revealHint: (roomId: number | string, current: number) =>
            request<{ revealedHints: number; followUps: string[] }>("POST", `${room(roomId)}/hints`, { current }),
        guide: (roomId: number | string) => request<{ guide: Guide | null; ownGuide: OwnGuide | null }>("GET", `${room(roomId)}/guide`),
        /** `current` is the count on screen, so a double click uses only one. */
        clue: (roomId: number | string, stage: string, current: number) =>
            request<Clues>("POST", `${room(roomId)}/clues`, { stage, current }),
        /** The AI can take a minute to answer. Longer work is cut to what the server accepts. */
        requestAiReview: (roomId: number | string, work: { diagram: string; code: string }, ai: AiSettings) =>
            request<{ review: AiReview }>("POST", `${room(roomId)}/review`, {
                diagram: work.diagram.slice(0, MAX_DIAGRAM_CHARS),
                code: work.code.slice(0, MAX_CODE_CHARS),
                ai,
            }, AI_TIMEOUT_MS),
        /** Turning it on also lets a paused AI go on. */
        setAi: (roomId: number | string, enabled: boolean) =>
            request<{ aiEnabled: boolean; aiPaused: boolean }>("PUT", `${room(roomId)}/ai`, { enabled }),
        pauseAi: (roomId: number | string, paused: boolean) =>
            request<{ aiPaused: boolean }>("PUT", `${room(roomId)}/ai/paused`, { paused }),

        /** What this person has, to show before it is deleted */
        account: () => call<AccountSummary>("GET", "/account"),
        accountData: (from?: string) => call<AccountDataPart>("GET", `/account/data${from ? `?from=${from}` : ""}`, undefined, 60_000),
        /** Call it again while it answers `working`, or after an error. It goes on where it stopped. */
        deleteAccount: () => call<DeleteAccountResult>("POST", "/account/delete", { confirm: DELETE_WORD }, 120_000),

        // The boards someone made themselves
        boards: () => call<BoardList>("GET", "/rooms"),
        renameBoard: (roomId: number, title: string) => call<{ board: Board }>("PATCH", `/rooms${room(roomId)}`, { title }),
        /** With everything in it, for everyone. Its recordings are deleted one by one, so it can take a while. */
        deleteBoard: (roomId: number) => call<{ success: true }>("DELETE", `/rooms${room(roomId)}`, undefined, 60_000),

        /** Lets this person in with the key from a link. `joined` is false when they could open the board already. */
        joinBoard: (roomId: number | string, key: string) => call<{ joined: boolean }>("POST", `/rooms${room(roomId)}/join`, { key }),
        leaveBoard: (roomId: number) => call<{ success: true }>("DELETE", `/rooms${room(roomId)}/membership`),
        /** Who may open a board. For its owner. After a change, send `sharing_changed` to the room. */
        sharing: (roomId: number) => call<Sharing>("GET", `/rooms${room(roomId)}/sharing`),
        changeSharing: (roomId: number, change: { linkAccess?: LinkAccess; newLink?: true }) => call<Sharing>("PUT", `/rooms${room(roomId)}/sharing`, change),
        changePerson: (roomId: number, userId: string, role: SharedRole) =>
            call<Sharing>("PUT", `/rooms${room(roomId)}/people/${encodeURIComponent(userId)}`, { role }),
        /** Makes a new link too, or they could come straight back. */
        removePerson: (roomId: number, userId: string) => call<Sharing>("DELETE", `/rooms${room(roomId)}/people/${encodeURIComponent(userId)}`),

        // Which DSA problems this person solved
        dsaProgress: () => call<DsaProgressList>("GET", "/dsa/progress"),
        /** Where the code of the practice page is kept. The first visit makes it. */
        openPractice: (problemId: string) => call<{ roomId: number }>("POST", `/dsa/practice/${encodeURIComponent(problemId)}`),
        saveDsaProgress: (problemId: string, body: SaveDsaProgress) =>
            call<{ progress: DsaProgress }>("PUT", `/dsa/progress/${encodeURIComponent(problemId)}`, body),
        dsaSubmissions: (problemId: string) =>
            call<{ submissions: DsaSubmission[] }>("GET", `/dsa/submissions/${encodeURIComponent(problemId)}`),
        dsaSubmission: (problemId: string, id: string) =>
            call<{ submission: DsaSubmission & { code: string } }>("GET", `/dsa/submissions/${encodeURIComponent(problemId)}/${encodeURIComponent(id)}`),

        // Video calls work in every room, so these are not under /interviews.
        callInfo: (roomId: number | string) => call<CallInfo>("GET", `/rooms${room(roomId)}/call`),
        /** Opens the room's call if there is none. Pass callId to only renew the token of that call. */
        joinCall: (roomId: number | string, callId?: string) => call<CallTicket>("POST", `/rooms${room(roomId)}/call`, { callId }),
        recordCall: (roomId: number | string, recording: boolean) =>
            call<{ recording: boolean }>("PUT", `/rooms${room(roomId)}/call/recording`, { recording }),
        /** Ends it for everyone. */
        endCall: (roomId: number | string, callId?: string) => call<{ success: true }>("DELETE", `/rooms${room(roomId)}/call`, { callId }),

        /** Of one room, or of every room this person may see. Someone who is not in the room needs the key from the link. */
        recordings: (roomId?: number | string, key?: string) =>
            call<RecordingList>("GET", roomId === undefined ? "/recordings" : `/rooms${room(roomId)}/recordings${keyQuery(key)}`),
        /** A link to the file. Ask for it when someone presses Watch or Download, and do not keep it. */
        recordingLink: (id: number, key?: string) => call<{ url: string }>("GET", `/recordings/${id}/link${keyQuery(key)}`),
        shareRecording: (id: number, shared: boolean) => call<{ recording: Recording }>("PUT", `/recordings/${id}/share`, { shared }),
        deleteRecording: (id: number) => call<{ success: true }>("DELETE", `/recordings/${id}`),

        questions: () => call<{ questions: SavedQuestion[] }>("GET", "/questions"),
        /** Saves a new question, or an existing one when it has an id. */
        saveQuestion: (question: Question, id?: number) =>
            call<SavedQuestion>(id ? "PUT" : "POST", id ? `/questions/${id}` : "/questions", question),
        deleteQuestion: (id: number) => call<{ success: true }>("DELETE", `/questions/${id}`),
        /** Only its writer can. null makes it private again. */
        shareQuestion: (id: number, teamId: number | null) => call<SavedQuestion>("PUT", `/questions/${id}/team`, { teamId }),

        teams: () => call<{ teams: Team[] }>("GET", "/teams"),
        createTeam: (name: string) => call<{ team: Team }>("POST", "/teams", { name }),
        team: (teamId: number) => call<TeamPage>("GET", `/teams/${teamId}`),
        renameTeam: (teamId: number, name: string) => call<TeamPage>("PATCH", `/teams/${teamId}`, { name }),
        inviteToTeam: (teamId: number, role: TeamRole) => call<NewTeamInvite>("POST", `/teams/${teamId}/invites`, { role }),
        /** Emails the link to them. The answer is the team as it is now. */
        emailTeamInvite: (teamId: number, input: { email: string; role: TeamRole; timeZone: string }) =>
            call<TeamPage>("POST", `/teams/${teamId}/invites/email`, input),
        revokeTeamInvite: (teamId: number, inviteId: string) =>
            call<{ success: true }>("DELETE", `/teams/${teamId}/invites/${encodeURIComponent(inviteId)}`),
        acceptTeamInvite: (token: string) => call<{ teamId: number; joined: boolean }>("POST", "/teams/invites/accept", { token }),
        changeTeamRole: (teamId: number, userId: string, role: TeamRole) =>
            call<TeamPage>("PUT", `/teams/${teamId}/members/${encodeURIComponent(userId)}`, { role }),
        /** Someone else as an admin, or yourself to leave. */
        leaveTeam: (teamId: number, userId: string, deleteTeam = false) =>
            call<{ teamDeleted: boolean }>("DELETE", `/teams/${teamId}/members/${encodeURIComponent(userId)}${deleteTeam ? "?deleteTeam=true" : ""}`, undefined, 40_000),

        candidates: (teamId: number) => call<{ candidates: TeamCandidate[] }>("GET", `/teams/${teamId}/candidates`),
        createCandidate: (teamId: number, details: CandidateDetails) =>
            call<{ candidate: TeamCandidate }>("POST", `/teams/${teamId}/candidates`, details),
        candidate: (teamId: number, id: number) => call<CandidatePage>("GET", `/teams/${teamId}/candidates/${id}`),
        saveCandidate: (teamId: number, id: number, details: CandidateDetails) =>
            call<CandidatePage>("PUT", `/teams/${teamId}/candidates/${id}`, details),
        decide: (teamId: number, id: number, status: CandidateStatus) =>
            call<CandidatePage>("PUT", `/teams/${teamId}/candidates/${id}/status`, { status }),
        deleteCandidate: (teamId: number, id: number) => call<{ success: true }>("DELETE", `/teams/${teamId}/candidates/${id}`),

        /** Fails with the reason if the key or model does not work. */
        checkAiKey: (ai: AiSettings) => call<{ ok: true }>("POST", "/ai/check", { ai }, AI_CHAT_TIMEOUT_MS),
        /** `board` is what is on the board, as text. */
        askAssistant: (messages: { role: "user" | "assistant"; content: string }[], ai: AiSettings, board = "") =>
            call<{ content: string }>("POST", "/ai-chat", { messages, ai, ...(board && { board: board.slice(0, MAX_BOARD_CHARS) }) }, AI_CHAT_TIMEOUT_MS),
        /** A written hint in DSA practice. Aborting the signal rejects with an AbortError. */
        dsaHint: (request: DsaHintRequest, ai: AiSettings, signal?: AbortSignal) =>
            call<{ hint: string }>("POST", "/ai/dsa-hint", { ...request, ai }, AI_TIMEOUT_MS, signal),

        /** Java and C++ only. Aborting the signal rejects with an AbortError. */
        runCode: (body: RunCode, signal?: AbortSignal) => call<RunResult>("POST", "/code/run", body, RUN_TIMEOUT_MS, signal),
    };
}

export type InterviewsApi = ReturnType<typeof createInterviewsApi>;
