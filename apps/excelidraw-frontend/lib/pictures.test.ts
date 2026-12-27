import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadPicture, setPictureStore, uploadPicture } from "./pictures";

const PICTURE = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
const UPLOAD = { upload: { picture: PICTURE, url: "https://store.test/put?signed" } };
const file = (type = "image/png") => new File(["bytes"], "a", { type });
const token = async () => "jwt";
const answers = (...all: (Response | Error)[]) => {
    const fake = vi.fn(async (_url: string, _init: RequestInit) => { const next = all.shift()!; if (next instanceof Error) throw next; return next; });
    vi.stubGlobal("fetch", fake);
    return fake;
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setPictureStore(true); });

it("asks our server with the login, and sends the picture to the store without it", async () => {
    const fake = answers(json(UPLOAD), new Response(null));
    expect(await uploadPicture("my room", file(), token)).toBe(PICTURE);
    const [ask, put] = fake.mock.calls;
    expect(ask![0]).toMatch(/\/pictures\/my%20room$/);
    expect(JSON.parse(ask![1].body as string)).toEqual({ type: "image/png", size: 5 });
    expect(ask![1].headers).toMatchObject({ Authorization: "Bearer jwt" });
    expect([put![0], put![1].method, put![1].headers]).toEqual([UPLOAD.upload.url, "PUT", { "Content-Type": "image/png" }]);
});

it.each([
    ["no store", json({ upload: null })], ["an older server", new Response("Cannot POST", { status: 404 })],
    ["a server that fails", json({ message: "x" }, 500)], ["no answer", new TypeError("offline")]
])("the picture stays inside the drawing with %s", async (_, answer) => {
    const fake = answers(answer);
    expect(await uploadPicture("1", file(), token)).toBeNull();
    expect(fake).toHaveBeenCalledTimes(1);
});

it("does not even ask for a kind that the store does not take", async () => {
    const fake = answers();
    for (const type of ["image/svg+xml", "image/bmp", ""]) expect(await uploadPicture("1", file(type), token)).toBeNull();
    expect(fake).not.toHaveBeenCalled();
});

it("asks nobody when the board came from a server without a store, because it may be asleep now", async () => {
    const fake = answers();
    setPictureStore(false);
    expect(await uploadPicture("1", file(), token)).toBeNull();
    expect(fake).not.toHaveBeenCalled();
});

it("says why it is refused, and when the store does not take it", async () => {
    answers(json({ message: "You can only look at this board" }, 403));
    await expect(uploadPicture("1", file(), token)).rejects.toThrow("You can only look at this board");
    for (const failure of [new Response(null, { status: 403 }), new TypeError("CORS")]) {
        answers(json(UPLOAD), failure);
        await expect(uploadPicture("1", file(), token)).rejects.toThrow("could not be sent");
    }
});

it("loads the bytes with a new address each time it tries again", async () => {
    const fake = answers(json({ url: "https://store.test/1" }), new Response(null, { status: 403 }), json({ url: "https://store.test/2" }), new Response("bytes"));
    const loaded = loadPicture("1", PICTURE, token);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await (await loaded).text()).toBe("bytes");
    expect(fake.mock.calls.map(([url]) => url)).toEqual([expect.stringMatching(`/pictures/1/${PICTURE}$`), "https://store.test/1", expect.anything(), "https://store.test/2"]);
});

it("gives up at once when it is refused, and after three tries when nothing answers", async () => {
    const refused = answers(json({ message: "no" }, 403));
    await expect(loadPicture("1", PICTURE, token)).rejects.toThrow();
    expect(refused).toHaveBeenCalledTimes(1);
    const offline = answers(new TypeError("x"), new TypeError("x"), new TypeError("x"));
    const failed = expect(loadPicture("1", PICTURE, token)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
    expect(offline).toHaveBeenCalledTimes(3);
});

it("waits when the server says it was too much", async () => {
    answers(...Array.from({ length: 6 }, () => json({ message: "wait" }, 429)), json({ url: "https://store.test/1" }), new Response("bytes"));
    const loaded = loadPicture("1", PICTURE, token);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await (await loaded).text()).toBe("bytes");
});
