import type { Draft } from "./draft";

/** The server refuses longer notes. */
export const MAX_NOTE_LENGTH = 50_000;

export interface SavedNote { body: string; updatedAt: string | null }
export interface NoteDraft { body: string; base: string | null }

export function isNoteDraft(value: unknown): value is NoteDraft {
    const draft = value as NoteDraft | null;
    return typeof draft?.body === "string" && (draft.base === null || typeof draft.base === "string");
}

export interface NotesState {
    text: string;
    status: "saved" | "unsaved" | "saving" | "failed" | "too-long" | "conflict";
    /** Set when status is "failed". */
    error: unknown;
    /** Set when status is "conflict": the version saved from another tab or device. */
    theirs: string | null;
    /** The text came from a draft that never reached the server. */
    restored: boolean;
}

export interface NotesDeps {
    load(): Promise<SavedNote>;
    save(body: string): Promise<{ updatedAt: string }>;
    draft: Draft<NoteDraft>;
    /** May the same save work later without the person doing anything? */
    isRetryable?(error: unknown): boolean;
    delayMs?: number;
}

const MAX_RETRY_MS = 30_000;

/**
 * Saves private notes while someone types. Every change goes to a draft in the
 * browser first and stays there until the server has that exact text, so a failed
 * save, a closed tab or an unmount cannot lose it.
 */
export class NotesAutosave {
    private state: NotesState;
    private listeners = new Set<() => void>();
    private timer: ReturnType<typeof setTimeout> | undefined;
    private running: Promise<void> | null = null;
    private disposed = false;
    private failures = 0;
    /** Sent, but we never heard back. The server may or may not have it. */
    private unconfirmed: string | null = null;

    /** Throws if the notes cannot be loaded. Typing into an empty box would replace them. */
    static async open(deps: NotesDeps): Promise<NotesAutosave> {
        // Read first: a save still running from a previous mount clears the draft when it lands.
        const draft = deps.draft.read();
        return new NotesAutosave(deps, await deps.load(), draft);
    }

    private constructor(private deps: NotesDeps, private saved: SavedNote, draft: NoteDraft | null) {
        this.state = { text: saved.body, status: "saved", error: null, theirs: null, restored: false };
        if (!draft) return;
        if (draft.body === saved.body) {
            deps.draft.clear();
            return;
        }
        this.state = { ...this.state, text: draft.body, restored: true };
        if (draft.base === saved.updatedAt) this.edited();
        else this.state = { ...this.state, status: "conflict", theirs: saved.body };
    }

    getState = () => this.state;

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    get hasUnsavedText() {
        return this.state.status !== "saved";
    }

    setText(text: string) {
        this.set({ text });
        this.deps.draft.write({ body: text, base: this.saved.updatedAt });
        this.edited();
    }

    /** Adds a line at the end, for the one-click notes. */
    addLine(line: string) {
        const { text } = this.state;
        this.setText(text && !text.endsWith("\n") ? `${text}\n${line}` : text + line);
    }

    /** Saves now. Resolves once the save has worked or failed. */
    flush(): Promise<void> {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.running ??= this.run().finally(() => { this.running = null; });
        return this.running;
    }

    keepMine() {
        const { theirs } = this.state;
        if (theirs === null) return;
        this.saved = { ...this.saved, body: theirs };
        this.set({ theirs: null, status: "unsaved" });
        this.deps.draft.write({ body: this.state.text, base: this.saved.updatedAt });
        void this.flush();
    }

    useTheirs() {
        const { theirs } = this.state;
        if (theirs === null) return;
        this.saved = { ...this.saved, body: theirs };
        this.unconfirmed = null;
        this.deps.draft.clear();
        this.set({ text: theirs, theirs: null, status: "saved", restored: false });
    }

    /** Call on unmount. Unsaved text gets one last save. If that fails, the draft is still there. */
    dispose() {
        this.disposed = true;
        this.listeners.clear();
        void this.flush();
    }

    private get needsSave() {
        return this.state.text !== this.saved.body || this.unconfirmed !== null;
    }

    private set(change: Partial<NotesState>) {
        this.state = { ...this.state, ...change };
        this.listeners.forEach((listener) => listener());
    }

    private edited() {
        if (this.state.status === "conflict") return;
        if (this.state.text.length > MAX_NOTE_LENGTH) {
            this.set({ status: "too-long" });
            return;
        }
        if (this.running) return; // It saves again when it sees newer text.
        if (!this.needsSave) {
            this.settle();
            return;
        }
        // A failure stays on screen until the next try.
        if (this.state.status !== "failed") this.set({ status: "unsaved" });
        this.schedule(this.deps.delayMs ?? 1500);
    }

    private settle() {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.failures = 0;
        // Another tab may have written its own draft here. Leave that one alone.
        if (this.deps.draft.read()?.body === this.state.text) this.deps.draft.clear();
        this.set({ status: "saved", error: null, restored: false });
    }

    /** Does not restart a waiting timer, so steady typing still gets saved. */
    private schedule(ms: number) {
        if (this.disposed) return;
        this.timer ??= setTimeout(() => { void this.flush(); }, ms);
    }

    private async run() {
        try {
            while (this.needsSave) {
                if (this.state.status === "conflict") return;
                const body = this.state.text;
                if (body.length > MAX_NOTE_LENGTH) {
                    this.set({ status: "too-long" });
                    return;
                }
                this.set({ status: "saving", error: null });

                // The server takes any save, so look for someone else's changes first.
                const current = await this.deps.load();
                const ours = [this.saved.body, this.unconfirmed, body];
                if (current.updatedAt !== this.saved.updatedAt && !ours.includes(current.body)) {
                    this.saved = current;
                    this.unconfirmed = null;
                    this.set({ status: "conflict", theirs: current.body });
                    return;
                }

                this.unconfirmed = body;
                const { updatedAt } = await this.deps.save(body);
                this.unconfirmed = null;
                this.saved = { body, updatedAt };
                if (this.state.text !== body) {
                    this.deps.draft.write({ body: this.state.text, base: updatedAt });
                }
            }
            this.settle();
        } catch (error) {
            this.set({ status: "failed", error });
            if (this.deps.isRetryable?.(error) ?? true) {
                this.schedule(Math.min(MAX_RETRY_MS, 2000 * 2 ** this.failures++));
            }
        }
    }
}
