import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDraft } from "./draft";
import { MAX_NOTE_LENGTH, NotesAutosave, isNoteDraft, type SavedNote } from "./notes-autosave";

/** A server with one saved note, and a browser with one draft. */
function setup(initial: SavedNote = { body: "old", updatedAt: "v1" }) {
    const store = new Map<string, string>();
    const storage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
    };
    const draft = createDraft(() => storage, "notes", isNoteDraft);
    const server = { ...initial };
    let version = 1;
    const write = (body: string) => {
        server.body = body;
        server.updatedAt = `v${++version}`;
        return { updatedAt: server.updatedAt };
    };
    const save = vi.fn(async (body: string) => write(body));
    const load = vi.fn(async (): Promise<SavedNote> => ({ ...server }));
    const open = (isRetryable?: () => boolean) => NotesAutosave.open({ load, save, draft, isRetryable, delayMs: 1000 });
    return { server, write, save, load, draft, open };
}
function deferred<T>() {
    let resolve!: (value: T) => void, reject!: (error: unknown) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("saving", () => {
    it("waits, saves once, then drops the draft", async () => {
        const { open, save, draft } = setup();
        const notes = await open();
        notes.setText("n");
        notes.setText("new");
        expect(notes.getState().status).toBe("unsaved");
        expect(draft.read()?.body).toBe("new");
        await tick(1000);
        expect(save.mock.calls).toEqual([["new"]]);
        expect(notes.getState().status).toBe("saved");
        expect(draft.read()).toBeNull();
    });

    it("still saves while someone types without stopping", async () => {
        const { open, save } = setup();
        const notes = await open();
        for (let i = 0; i < 12; i++) { notes.setText(`t${i}`); await tick(200); }
        expect(save).toHaveBeenCalled();
    });

    it("does not open when the notes cannot be loaded", async () => {
        const { open, load, save } = setup();
        load.mockRejectedValueOnce(new Error("offline"));
        await expect(open()).rejects.toThrow("offline");
        expect(save).not.toHaveBeenCalled();
    });

    it("keeps text that is too long and says so", async () => {
        const { open, save, draft } = setup();
        const notes = await open();
        const long = "x".repeat(MAX_NOTE_LENGTH + 1);
        notes.setText(long);
        await tick(5000);
        expect(notes.getState()).toMatchObject({ status: "too-long", text: long });
        expect(save).not.toHaveBeenCalled();
        expect(draft.read()?.body).toBe(long);
        notes.setText("short");
        await tick(1000);
        expect(notes.getState().status).toBe("saved");
    });
});

describe("a failed save", () => {
    it("keeps the text, says so, and tries again", async () => {
        const { open, save, draft, server } = setup();
        save.mockRejectedValueOnce(new Error("offline"));
        const notes = await open();
        notes.setText("new");
        await tick(1000);
        expect(notes.getState()).toMatchObject({ status: "failed", text: "new" });
        expect(notes.hasUnsavedText).toBe(true);
        expect(draft.read()?.body).toBe("new");
        await tick(2000);
        expect(notes.getState().status).toBe("saved");
        expect(server.body).toBe("new");
    });

    it("does not keep trying when it can never work, but saves on request", async () => {
        const { open, save } = setup();
        save.mockRejectedValueOnce(new Error("forbidden"));
        const notes = await open(() => false);
        notes.setText("new");
        await tick(120_000);
        expect(save).toHaveBeenCalledTimes(1);
        await notes.flush();
        expect(notes.getState().status).toBe("saved");
    });

    it("is not mistaken for someone else's change when it did reach the server", async () => {
        const { open, save, write, server } = setup();
        save.mockImplementationOnce(async (body) => { write(body); throw new Error("timed out"); });
        const notes = await open();
        notes.setText("new");
        await tick(1000);
        notes.setText("new and more");
        await tick(5000);
        expect(notes.getState().status).toBe("saved");
        expect(server.body).toBe("new and more");
    });

    it("is followed by another save when the person undoes the change", async () => {
        const { open, save, write, server } = setup();
        save.mockImplementationOnce(async (body) => { write(body); throw new Error("timed out"); });
        const notes = await open();
        notes.setText("new");
        await tick(1000);
        notes.setText("old");
        await tick(5000);
        expect(server.body).toBe("old");
        expect(notes.getState().status).toBe("saved");
    });
});

describe("a slow save", () => {
    it("never overlaps another, and saves newer text afterwards", async () => {
        const { open, save, write, draft, server } = setup();
        const slow = deferred<{ updatedAt: string }>();
        save.mockImplementationOnce(() => slow.promise);
        const notes = await open();
        notes.setText("first");
        await tick(1000);
        notes.setText("first and second");
        await tick(10_000);
        expect(save).toHaveBeenCalledTimes(1);
        expect(notes.getState().status).toBe("saving");
        expect(draft.read()?.body).toBe("first and second");
        slow.resolve(write("first"));
        await tick();
        expect(save).toHaveBeenLastCalledWith("first and second");
        expect(server.body).toBe("first and second");
        expect(notes.getState().status).toBe("saved");
    });
});

describe("unmounting", () => {
    it("saves unsaved text straight away", async () => {
        const { open, server, draft } = setup();
        const notes = await open();
        notes.setText("last words");
        notes.dispose();
        await tick();
        expect(server.body).toBe("last words");
        expect(draft.read()).toBeNull();
    });

    it("during a save still saves the newer text", async () => {
        const { open, save, write, server } = setup();
        const slow = deferred<{ updatedAt: string }>();
        save.mockImplementationOnce(() => slow.promise);
        const notes = await open();
        notes.setText("one");
        await tick(1000);
        notes.setText("one two");
        notes.dispose();
        slow.resolve(write("one"));
        await tick();
        expect(server.body).toBe("one two");
    });

    it("keeps the draft if that save fails, and brings it back next time", async () => {
        const { open, save, server } = setup();
        save.mockRejectedValueOnce(new Error("offline"));
        const first = await open();
        first.setText("last words");
        first.dispose();
        await tick(60_000);
        expect(save).toHaveBeenCalledTimes(1);
        expect(server.body).toBe("old");

        const second = await open();
        expect(second.getState()).toMatchObject({ text: "last words", restored: true });
        await tick(1000);
        expect(server.body).toBe("last words");
    });

    it("sends nothing when everything is saved", async () => {
        const { open, save } = setup();
        (await open()).dispose();
        await tick(5000);
        expect(save).not.toHaveBeenCalled();
    });
});

describe("notes changed somewhere else", () => {
    it("shows both versions instead of overwriting", async () => {
        const { open, write, save, draft, server } = setup();
        const notes = await open();
        write("from my phone");
        notes.setText("from my laptop");
        await tick(1000);
        expect(notes.getState()).toMatchObject({ status: "conflict", theirs: "from my phone", text: "from my laptop" });
        notes.setText("from my laptop, more");
        await tick(5000);
        expect(save).not.toHaveBeenCalled();
        expect(draft.read()?.body).toBe("from my laptop, more");
        notes.keepMine();
        await tick();
        expect(server.body).toBe("from my laptop, more");
        expect(notes.getState().status).toBe("saved");
    });

    it("can take the other version", async () => {
        const { open, write, draft } = setup();
        const notes = await open();
        write("theirs");
        notes.setText("mine");
        await tick(1000);
        notes.useTheirs();
        expect(notes.getState()).toMatchObject({ status: "saved", text: "theirs" });
        expect(draft.read()).toBeNull();
    });

    it("asks when an old draft no longer matches the server", async () => {
        const { open, draft, save } = setup({ body: "newer", updatedAt: "v5" });
        draft.write({ body: "old draft", base: "v1" });
        const notes = await open();
        await tick(5000);
        expect(notes.getState()).toMatchObject({ status: "conflict", text: "old draft", theirs: "newer" });
        expect(save).not.toHaveBeenCalled();
    });
});

it("works when the browser refuses to store drafts", async () => {
    const { save, load } = setup();
    const draft = createDraft(() => { throw new Error("SecurityError"); }, "notes", isNoteDraft);
    const notes = await NotesAutosave.open({ load, save, draft, delayMs: 1000 });
    notes.setText("new");
    await tick(1000);
    expect(notes.getState().status).toBe("saved");
});
