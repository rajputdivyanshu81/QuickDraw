import { describe, expect, it, vi } from "vitest";
import { InterviewNoteSchema, ScoresSchema, AcceptInviteSchema } from "../../../packages/common/src/interview";
import { DsaHintSchema, MAX_BOARD_CHARS, type DsaHintRequest } from "@repo/common/ai";
import { InterviewApiError, MAX_CODE_CHARS, MAX_DIAGRAM_CHARS, createInterviewsApi } from "./interviews-api";
import { MAX_NOTE_LENGTH } from "./notes-autosave";
import { RUBRIC } from "./rubric";

const reply = (status: number, body: unknown = {}) =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

function setup(...replies: (Response | Error)[]) {
    const send = vi.fn(async (_url: string, _init: RequestInit) => {
        const next = replies.shift();
        if (!next) throw new Error("No reply left");
        if (next instanceof Error) throw next;
        return next;
    });
    let n = 0;
    const getToken = vi.fn(async (_options?: { skipCache?: boolean }): Promise<string | null> => `token-${++n}`);
    const api = createInterviewsApi({ baseUrl: "http://api", getToken, fetch: send as unknown as typeof fetch, timeoutMs: 50 });
    return { api, send, getToken };
}
const failure = (promise: Promise<unknown>) => promise.then(
    () => { throw new Error("Expected a failure"); },
    (e) => e as InterviewApiError
);

describe("requests", () => {
    it("asks Clerk for a token on every request", async () => {
        const { api, send } = setup(reply(200), reply(200));
        await api.get(7);
        await api.get(7);
        const tokens = send.mock.calls.map(([, init]) => (init.headers as Record<string, string>).Authorization);
        expect(tokens).toEqual(["Bearer token-1", "Bearer token-2"]);
    });

    it("sends the invite token in the body, never in the URL", async () => {
        const { api, send } = setup(reply(200));
        const token = "a".repeat(43);
        await api.acceptInvite(token);
        const [url, init] = send.mock.calls[0]!;
        expect(url).toBe("http://api/interviews/invites/accept");
        expect(init.body).toBe(JSON.stringify({ token }));
    });

    it("adds the key of a shared recording only when there is one", async () => {
        const { api, send } = setup(...Array.from({ length: 5 }, () => reply(200)));
        await api.recordings();
        await api.recordings(7);
        await api.recordings(7, "a&b");
        await api.recordingLink(3);
        await api.recordingLink(3, "a&b");
        expect(send.mock.calls.map(([url]) => url.replace("http://api", ""))).toEqual([
            "/recordings", "/rooms/7/recordings", "/rooms/7/recordings?key=a%26b", "/recordings/3/link", "/recordings/3/link?key=a%26b",
        ]);
    });

    it("sends a request for a hint as the server reads it, and it can be stopped", async () => {
        const { api, send } = setup(reply(200, { hint: "Look at line 2." }));
        const ai = { provider: "groq", apiKey: "gsk_my-own-key", model: "m" } as const;
        const request: DsaHintRequest = { reason: "asked", problem: "Two Sum", language: "java", code: "", result: null, changed: false, messages: [] };
        expect(await api.dsaHint(request, ai)).toEqual({ hint: "Look at line 2." });
        const [url, init] = send.mock.calls[0]!;
        const body = JSON.parse(init.body as string);
        expect([url, body.ai, DsaHintSchema.parse(body)]).toEqual(["http://api/ai/dsa-hint", ai, request]);

        const stop = new AbortController();
        stop.abort();
        await expect(api.dsaHint(request, ai, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    });

    it("cuts long work to what the AI review accepts", async () => {
        const { api, send } = setup(reply(201));
        const ai = { provider: "groq", apiKey: "gsk_my-own-key", model: "m" } as const;
        await api.requestAiReview(7, { diagram: "d".repeat(20_000), code: "c".repeat(40_000) }, ai);
        const body = JSON.parse(send.mock.calls[0]![1].body as string);
        expect(body.diagram).toHaveLength(MAX_DIAGRAM_CHARS);
        expect(body.code).toHaveLength(MAX_CODE_CHARS);
        expect(body.ai).toEqual(ai);
        expect(send.mock.calls[0]![0]).toBe("http://api/interviews/7/review");
    });

    it("sends the assistant what is on the board, but not more than it accepts, and nothing when it is empty", async () => {
        const { api, send } = setup(reply(200), reply(200));
        const ai = { provider: "groq", apiKey: "gsk_my-own-key", model: "m" } as const;
        await api.askAssistant([{ role: "user", content: "Hi" }], ai, "b".repeat(MAX_BOARD_CHARS + 1));
        await api.askAssistant([{ role: "user", content: "Hi" }], ai, "");
        const [long, empty] = send.mock.calls.map(([, init]) => JSON.parse(init.body as string));
        expect(long.board).toHaveLength(MAX_BOARD_CHARS);
        expect(empty).toEqual({ messages: [{ role: "user", content: "Hi" }], ai });
    });

    it("sends an AI key in the body, never in the URL, and does not repeat a refused one", async () => {
        const { api, send } = setup(reply(400, { message: "Claude did not accept your API key.", code: "AI_KEY_REJECTED" }));
        const ai = { provider: "anthropic", apiKey: "sk-ant-my-own-key", model: "m" } as const;
        expect((await failure(api.checkAiKey(ai))).message).toBe("Claude did not accept your API key.");
        expect(send).toHaveBeenCalledOnce();
        const [url, init] = send.mock.calls[0]!;
        expect(url).toBe("http://api/ai/check");
        expect(init.body).toBe(JSON.stringify({ ai }));
    });
});

describe("expired logins", () => {
    it.each([
        ["401", reply(401)],
        ["the auth middleware's 403", reply(403, { message: "Unauthorized", debug: "jwt expired" })],
    ])("tries once more with a new token after %s", async (_name, refused) => {
        const { api, getToken } = setup(refused, reply(200, { ok: true }));
        await expect(api.get(7)).resolves.toEqual({ ok: true });
        expect(getToken).toHaveBeenLastCalledWith({ skipCache: true });
    });

    it("then asks the person to log in, without debug details", async () => {
        const denied = () => reply(403, { message: "Unauthorized", debug: "jwt expired" });
        const { api, send } = setup(denied(), denied());
        const error = await failure(api.get(7));
        expect(error).toMatchObject({ session: true, retryable: true });
        expect(error.message).toMatch(/log in again/i);
        expect(error.message).not.toMatch(/jwt/);
        expect(send).toHaveBeenCalledTimes(2);
    });

    it("sends nothing when there is no session", async () => {
        const { api, send, getToken } = setup();
        getToken.mockResolvedValue(null);
        expect(await failure(api.get(7))).toMatchObject({ session: true });
        expect(send).not.toHaveBeenCalled();
    });
});

describe("error messages", () => {
    it.each([
        [403, "Only an interviewer can do this"],
        [409, "You already joined this interview as the candidate"],
        [410, "This invite link is not valid. It may have expired or been used."],
        [429, "Too many attempts, please try again in a minute"],
        [502, "The AI is off but may still be in the call. Turn it off again."],
        [400, "Draw a class or write some code first"],
    ])("shows the server's reason for %i", async (status, message) => {
        const { api, send } = setup(reply(status, { message }));
        expect(await failure(api.get(7))).toMatchObject({ status, message, session: false });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it.each([400, 403, 404, 409, 410, 429, 500, 502])("has its own text for %i when the body is not JSON", async (status) => {
        const { api } = setup(reply(status, "<html>Bad gateway</html>"));
        const error = await failure(api.get(7));
        expect(error.message.length).toBeGreaterThan(20);
        expect(error.message).not.toMatch(/html/i);
    });

    it("replaces wording that does not help", async () => {
        const { api } = setup(reply(400, { message: "Incorrect inputs" }), reply(404, { message: "No unused invite with this id" }));
        expect((await failure(api.get(7))).message).not.toBe("Incorrect inputs");
        expect((await failure(api.get(7))).message).toMatch(/couldn't find/);
    });

    it("only calls failures retryable when waiting can help", async () => {
        const { api } = setup(...[404, 409, 410, 429, 502].map((s) => reply(s)));
        const seen = [];
        for (let i = 0; i < 5; i++) seen.push((await failure(api.get(7))).retryable);
        expect(seen).toEqual([false, false, false, true, true]);
    });

    it("explains a lost connection", async () => {
        const { api } = setup(new TypeError("Failed to fetch"));
        expect(await failure(api.get(7))).toMatchObject({ status: 0, retryable: true, message: expect.stringMatching(/connection/) });
    });

    it("gives up when the server or Clerk never answers", async () => {
        const never = new Promise<never>(() => {});
        const slowServer = createInterviewsApi({ baseUrl: "", getToken: async () => "t", fetch: () => never, timeoutMs: 20 });
        const slowClerk = createInterviewsApi({ baseUrl: "", getToken: () => never, fetch: vi.fn(), timeoutMs: 20 });
        expect(await failure(slowServer.get(7))).toMatchObject({ status: 0 });
        expect(await failure(slowClerk.get(7))).toMatchObject({ status: 0 });
    });
});

describe("while the server is starting", () => {
    function sleeping(send: (url: string, init: RequestInit) => Promise<Response>) {
        let wake!: (awake: boolean) => void;
        const awake = new Promise<boolean>((resolve) => { wake = resolve; });
        const api = createInterviewsApi({ baseUrl: "", getToken: async () => "t", fetch: send as unknown as typeof fetch, timeoutMs: 20, awake: () => awake });
        return { api, wake };
    }
    const longerThanTheLimit = () => new Promise((resolve) => setTimeout(resolve, 60));

    it("waits, and counts the time limit from when it is awake", async () => {
        let answer!: (response: Response) => void;
        const { api, wake } = sleeping(() => new Promise((resolve) => { answer = resolve; }));
        const asked = api.get(7);
        await longerThanTheLimit();
        answer(reply(200, { fine: true }));
        expect(await asked).toEqual({ fine: true });
        wake(true); // later than the answer, so nothing is left to give up

        const awakeButStuck = sleeping(() => new Promise(() => {}));
        const failed = failure(awakeButStuck.api.get(7));
        awakeButStuck.wake(true);
        expect(await failed).toMatchObject({ status: 0, retryable: true });
    });

    it("gives up when it never wakes", async () => {
        const { api, wake } = sleeping(() => new Promise(() => {}));
        const failed = failure(api.get(7));
        wake(false);
        expect(await failed).toMatchObject({ status: 0, retryable: true });
    });

    it.each([["does not answer", new TypeError("Failed to fetch")], ["answers for it", reply(503)]])(
        "reads again when the host %s, but never sends a change twice", async (_, refusal) => {
            const send = vi.fn(async () => {
                if (send.mock.calls.length > 1) return reply(200, { fine: true });
                if (refusal instanceof Error) throw refusal;
                return refusal.clone();
            });
            const reading = sleeping(send);
            const read = reading.api.get(7);
            await longerThanTheLimit();
            expect(send).toHaveBeenCalledTimes(1);
            reading.wake(true);
            expect(await read).toEqual({ fine: true });

            send.mockClear();
            const changing = sleeping(send);
            expect((await failure(changing.api.again(7))).retryable).toBe(true);
            changing.wake(true);
            await longerThanTheLimit();
            expect(send).toHaveBeenCalledTimes(1);
        });

    it("says no at once when the server itself said no", async () => {
        const { api } = sleeping(async () => reply(404));
        expect((await failure(api.get(7))).status).toBe(404);
    });
});

describe("agreement with the server's schemas", () => {
    it("uses the same rubric items", () => {
        expect(RUBRIC.map(({ key }) => key)).toEqual(Object.keys(ScoresSchema.shape));
    });
    it("uses the same note limit", () => {
        expect(InterviewNoteSchema.safeParse({ body: "x".repeat(MAX_NOTE_LENGTH) }).success).toBe(true);
        expect(InterviewNoteSchema.safeParse({ body: "x".repeat(MAX_NOTE_LENGTH + 1) }).success).toBe(false);
    });
    it("uses the same token format", () => {
        expect(AcceptInviteSchema.safeParse({ token: "aZ0_-".padEnd(43, "x") }).success).toBe(true);
    });
});
