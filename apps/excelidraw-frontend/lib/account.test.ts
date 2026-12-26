// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { InterviewApiError } from "./interviews-api";
import { clearBrowser, collectData, tellDrawingServer } from "./account";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); localStorage.clear(); sessionStorage.clear(); });

const textOf = (blob: Blob) => new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob);
});

function savedCode() {
    const doc = new Y.Doc(), file = new Y.Map(), text = new Y.Text();
    doc.getMap("files").set("f", file);
    file.set("name", "main.py");
    file.set("language", "python");
    file.set("text", text);
    text.insert(0, "print('mine')");
    return btoa(String.fromCharCode(...Y.encodeStateAsUpdate(doc)));
}

const read = async (file: Blob) => new DOMParser().parseFromString(await textOf(file), "text/html");
const flat = (node: Element | null) => node?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const chapter = (page: Document, title: string) => [...page.querySelectorAll("section")].find((s) => s.querySelector("h2")!.textContent === title)!;
const rect = (id: string) => ({ id, type: "rect", x: 0, y: 0, width: 9, height: 9 });
const room = (more: object) => ({ room: 1, kind: "board", name: "Board", createdAt: "2026-01-02T10:00:00Z", documentHtml: "", code: null, shapes: [], ...more });

it("makes a page with pictures, code and words that a person can read", async () => {
    const parts: Record<string, any> = {
        start: {
            data: {
                profile: [{ name: "Asha", email: "asha@x.test", otherEmails: ["asha@home.test"] }],
                questions: [{ content: { title: "Tea machine", difficulty: "Easy", description: "Make tea", requirements: ["Hot"], followUps: [{ prompt: "Milk?", lookFor: "Asks" }] }, createdAt: "2026-01-02T10:00:00Z", updatedAt: "2026-01-02T10:00:00Z" }],
                submissions: [{ problemId: "two-sum", language: "python", code: "if a < b: pass", passed: 3, total: 4, accepted: false, createdAt: "2026-01-02T10:00:00Z" }],
                practiceDays: ["2026-01-02"], payments: [], later: [{ made: "later" }],
            }, next: "rooms:0"
        },
        "rooms:0": { data: { rooms: [room({ name: "Plan", code: savedCode(), documentHtml: "<p>My note</p>", shapes: [rect("a"), null] })] }, next: "shapes:1:5" },
        "shapes:1:5": { data: { moreShapes: [{ room: 1, shapes: [rect("b")] }] }, next: "rooms:1" },
        "rooms:1": {
            data: {
                rooms: [
                    room({ room: 2, name: null, documentHtml: "<p>&nbsp;</p>" }), room({ room: 3, name: "Damaged", code: "bm90IGEgZG9jdW1lbnQ=" }),
                    room({ room: 4, kind: "interview", name: "x", interview: { title: "Round one", startsAt: null, notes: ["Quiet"], candidateNotes: null, reviews: [{ author: "HUMAN", scores: { requirements: 4 }, summary: "Good", createdAt: "2026-01-02T10:00:00Z" }] } }),
                ]
            }, next: "messages:0"
        },
        "messages:0": { data: { messages: [{ room: 1, message: "hello", createdAt: "2026-01-02T10:00:00Z" }, { room: 77, roomName: "Bobs board", message: "hi", createdAt: "2026-01-02T10:00:00Z" }, { room: 78, message: "bye", createdAt: "2026-01-02T10:00:00Z" }] }, next: "drawings:0" },
        "drawings:0": { data: { drawingsOnOtherBoards: [{ room: 77, shape: rect("c") }] }, next: null },
    };
    const seen: number[] = [], painted: string[][] = [];
    const paint = async (shapes: { id: string }[]) => { painted.push(shapes.map((s) => s.id)); return { picture: "data:image/png;base64,AAAA", missing: 0 }; };
    const page = await read(await collectData(async (from) => parts[from ?? "start"], (n) => seen.push(n), paint));

    expect(flat(page.querySelector("header"))).toMatch(/Asha.*asha@x\.test.*asha@home\.test/);
    expect(page.body.textContent).not.toMatch(/null|undefined/);
    expect(painted).toEqual([["a", "b"], ["c"]]);
    const boards = chapter(page, "Boards");
    expect(boards.querySelectorAll("article")).toHaveLength(2);
    expect(boards.querySelector("img")!.getAttribute("src")).toMatch(/^data:image/);
    expect(flat(boards)).toMatch(/Plan.*My note.*main\.py.*print\('mine'\).*Damaged.*The code could not be read/);
    expect(flat(chapter(page, "Empty boards"))).toContain("Untitled board, made");
    expect(flat(chapter(page, "Interviews you held"))).toMatch(/Round one.*Quiet.*Requirements: 4 of 4, Strong.*Good/);
    expect(flat(chapter(page, "Chat messages you wrote"))).toMatch(/Plan.*hello.*Bobs board.*hi.*someone else \(number 78\).*bye/);
    expect(flat(chapter(page, "Answers you submitted"))).toMatch(/Two Sum.*Python.*not accepted, 3 of 4.*if a < b: pass/i);
    expect(flat(chapter(page, "Your own questions"))).toMatch(/Tea machine.*Make tea.*Hot.*Milk\? \(Look for: Asks\)/);
    // Something this version does not know is still in the file
    expect(flat(chapter(page, "Other data"))).toContain('"made": "later"');
    expect([...page.querySelectorAll("nav a")].every((a) => page.querySelector(a.getAttribute("href")!))).toBe(true);
    expect(seen).toEqual([5, 6, 7, 10, 13, 14]);
});

it("runs and loads nothing that somebody wrote", async () => {
    const bad = `<img src=x onerror="alert(1)"><script>alert(1)</script>`;
    const parts: Record<string, any> = {
        start: { data: { profile: [{ name: bad, email: bad }], teams: [{ name: bad, role: "ADMIN" }] }, next: "rooms:0" },
        "rooms:0": { data: { rooms: [room({ name: bad, documentHtml: `<p contenteditable="true">x</p>${bad}<a href="javascript:alert(1)">y</a>`, shapes: [rect("a")] })], messages: [{ room: 1, message: bad }] }, next: null },
    };
    const page = await read(await collectData(async (from) => parts[from ?? "start"], () => {}, async () => { throw new Error("too large"); }));
    expect(page.querySelectorAll("script, [onerror], [contenteditable], a[href^=javascript]")).toHaveLength(0);
    expect(page.querySelector("meta[http-equiv]")!.getAttribute("content")).toContain("default-src 'none'");
    expect(flat(chapter(page, "Boards"))).toContain("could not be made into a picture");
});

it("leaves out nothing of a drawing without saying so", async () => {
    const image = (id: string, data: string) => ({ ...rect(id), type: "image", data });
    const load = async () => ({
        next: null, data: {
            rooms: [
                room({ name: "Mixed", shapes: [rect("a"), image("b", "https://pictures.test/a.png?x=1&y=2"), image("c", "javascript:alert(1)"), { type: "later", text: "<b>new</b>", data: `data:image/png;base64,${"A".repeat(900)}` }] }),
                room({ room: 2, name: "Nothing to see", shapes: [rect("d")] }),
            ]
        },
    });
    const paint = async (shapes: unknown[]) => shapes.length > 1 ? { picture: "data:image/png;base64,AAAA", missing: 2 } : { picture: null, missing: 0 };
    const [mixed, unseen] = chapter(await read(await collectData(load as never, () => {}, paint)), "Boards").querySelectorAll("article");
    expect(mixed!.querySelector("img")).toBeTruthy();
    expect(flat(mixed!)).toMatch(/2 pasted pictures could not be read.*on other websites.*pictures\.test.*javascript:alert\(1\).*could not be shown.*"type":"later","text":"<b>new<\/b>".*letters\)/);
    expect([...mixed!.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["https://pictures.test/a.png?x=1&y=2"]);
    expect(mixed!.querySelector("pre")!.textContent!.length).toBeLessThan(300);
    expect(flat(unseen!)).toContain("could not be made into a picture");
});

it("makes no file when a part is missing", async () => {
    const load = vi.fn().mockResolvedValueOnce({ data: {}, next: "rooms:0" }).mockRejectedValueOnce(new Error("offline"));
    await expect(collectData(load, () => {})).rejects.toThrow("offline");
});

it("makes no file out of two accounts", async () => {
    const load = vi.fn().mockResolvedValueOnce({ owner: "a", data: {}, next: "rooms:0" }).mockResolvedValueOnce({ owner: "b", data: {}, next: null });
    await expect(collectData(load, () => {})).rejects.toThrow("switched to another account");
});

it("waits when the server says it was too much, and goes on from there", async () => {
    vi.useFakeTimers();
    const load = vi.fn()
        .mockResolvedValueOnce({ owner: "a", data: {}, next: "rooms:0" })
        .mockRejectedValueOnce(new InterviewApiError(429, "Too many attempts"))
        .mockResolvedValueOnce({ owner: "a", data: {}, next: null });
    const file = collectData(load, () => {});
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await file).size).toBeGreaterThan(0);
    expect(load.mock.calls.map(([from]) => from)).toEqual([undefined, "rooms:0", "rooms:0"]);
});

it("clears what this person left in the browser, and nothing of another account", () => {
    const gone = ["quickdraw:ai:user_1", "qd-notes:user_1:4", "qd-scorecard:user_1:4", "quickdraw:unsent-code:4", "quickdraw:unsent-code:user_1:4", "practice-timer", "qd-call-devices"];
    const stays = ["quickdraw:ai:other", "qd-notes:other:4", "quickdraw:unsent-code:other:4", "theme", "__clerk_environment"];
    for (const key of [...gone, ...stays]) localStorage.setItem(key, "x");
    sessionStorage.setItem("qd-invite-token", "x");
    clearBrowser("user_1");
    expect(Object.keys(localStorage).sort()).toEqual(stays.sort());
    expect(sessionStorage).toHaveLength(0);
});

it("does not wait forever for the drawing server, and does not need it", async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const made: { url: string; onerror?: () => void }[] = [];
    vi.stubGlobal("WebSocket", class { onerror?: () => void; close = close; constructor(public url: string) { made.push(this); } });
    await tellDrawingServer(null);
    expect(made).toHaveLength(0);

    const refused = tellDrawingServer("t");
    expect(made[0]!.url).toMatch(/\?token=t$/);
    made[0]!.onerror!();
    await refused;

    const silent = tellDrawingServer("t");
    await vi.advanceTimersByTimeAsync(4_000);
    await silent;
    expect(close).toHaveBeenCalledTimes(2);
});
