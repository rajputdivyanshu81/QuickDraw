import { MAX_RUN_OUTPUT_CHARS, type RunResult } from "@repo/common/run";
import { PYODIDE_URL, PYTHON_WORKER, typescriptWorker } from "./worker-source";

/**
 * Runs Python and TypeScript in this browser.
 *
 * A room is shared, so the code may come from somebody else than the person who runs it. It runs in
 * a worker inside a sandboxed frame with an origin of its own: no page, no cookies, no login and no
 * network, except for the files of Python. The page never trusts what comes back.
 *
 * TypeScript gets a new frame for each run. Python stays and gets new variables, also after Stop. It
 * is only replaced if a program broke it or does not let itself be stopped. A new Python each time
 * would be cleaner, but Chrome ends the whole tab, and with it a call, after five to ten of them. The
 * first one takes some seconds, with 5 MB to download.
 */
export interface Program {
    /** With the tests around it, if there are any. */
    code: string;
    /** Only the person's file. Errors are shown with its lines. */
    own: string;
    /** Name of the file, for error messages. */
    name: string;
    input: string;
}

/** loading: Python is being downloaded */
export type RunStage = "loading" | "running";

export interface RunOptions {
    signal: AbortSignal;
    onStage?: (stage: RunStage) => void;
}

export interface Browser {
    python(program: Program, options: RunOptions): Promise<RunResult>;
    typescript(program: Program, options: RunOptions): Promise<RunResult>;
    dispose(): void;
}

const RUN_SECONDS = 10;
const LOAD_SECONDS = 60;
/** How long a Python program may take to stop, before all of Python is replaced. */
const STOP_SECONDS = 1.5;
const NO_PYTHON = "Python could not be loaded. Check your internet connection and try again.";
const NO_START = "The code could not be started in this browser. Please try again.";

export function randomHex(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const abortError = () => new DOMException("The program was stopped.", "AbortError");

/** Rejects with an AbortError as soon as the signal says so, whatever the promise does. */
export function orAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
        const stop = () => reject(abortError());
        if (signal.aborted) stop();
        signal.addEventListener("abort", stop);
        promise
            .then(resolve, (error) => reject(signal.aborted ? abortError() : error))
            .finally(() => signal.removeEventListener("abort", stop));
    });
}

/**
 * `network` is the only address that scripts and requests may use, besides the file that says whether
 * to stop (see worker-source.ts). The worker has the same rules.
 */
export function frameDocument(network: string): string {
    const nonce = randomHex();
    const rules = [
        "default-src 'none'",
        "worker-src blob:",
        `connect-src ${network ? `${network} blob:` : "'none'"}`,
        `script-src 'nonce-${nonce}' ${network && `${network} 'wasm-unsafe-eval'`}`,
    ].join("; ");
    return `<!DOCTYPE html><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${rules}"><script nonce="${nonce}">
let worker, stopFile;
onmessage = ({ source, data }) => {
    if (source !== parent) return;
    if (worker) {
        URL.revokeObjectURL(stopFile);
        if (data === "stop") return;
        stopFile = URL.createObjectURL(new Blob(["1"]));
        return worker.postMessage({ ...data, stopFile });
    }
    worker = new Worker(URL.createObjectURL(new Blob([data], { type: "text/javascript" })));
    worker.onmessage = event => parent.postMessage(event.data, "*");
    worker.onerror = event => event.preventDefault() ?? parent.postMessage({ type: "failed", message: String(event.message ?? ""), line: Number(event.lineno) || 0 }, "*");
};
</script>`;
}

type Message =
    | { type: "ready" }
    | { type: "failed"; message: string; line: number }
    | { type: "output" | "errors"; text: string }
    | { type: "end"; outcome: "finished" | "crashed" | "compile_error"; errors: string; again: boolean };

function readMessage(data: unknown): Message | null {
    if (typeof data !== "object" || data === null) return null;
    const { type, text, outcome, errors, message, line, again } = data as Record<string, unknown>;
    if (type === "ready") return { type };
    if (type === "failed" && typeof message === "string" && typeof line === "number") return { type, message, line };
    if ((type === "output" || type === "errors") && typeof text === "string") return { type, text };
    if (type === "end" && typeof errors === "string" && (outcome === "finished" || outcome === "crashed" || outcome === "compile_error")) {
        return { type, outcome, errors, again: again === true };
    }
    return null;
}

/** The worker could not start. For TypeScript that is a syntax error, with its line. */
class StartError extends Error {
    constructor(message: string, readonly line: number) {
        super(message);
    }
}

/** One frame with one worker. */
class Sandbox {
    readonly ready: Promise<void>;
    isReady = false;
    /** The last program ended by itself. */
    hasEnded = false;
    /** And it left everything in order. */
    canRunAgain = false;
    private readonly frame = document.createElement("iframe");
    private onMessage: (message: Message | null) => void = () => {};
    private onClose: () => void = () => {};

    constructor(worker: string, network: string, seconds: number) {
        this.frame.setAttribute("sandbox", "allow-scripts");
        this.frame.srcdoc = frameDocument(network);
        this.frame.hidden = true;
        this.frame.title = "Runs code";
        this.ready = new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new StartError("", 0)), seconds * 1000);
            this.onClose = () => (clearTimeout(timer), reject(abortError()));
            this.onMessage = (message) => {
                if (message?.type === "failed") reject(new StartError(message.message, message.line));
                if (message?.type !== "ready") return;
                clearTimeout(timer);
                this.isReady = true;
                resolve();
            };
        });
        // Nobody may be waiting for a Python that is prepared in advance
        this.ready.catch(() => {});
        window.addEventListener("message", this.receive);
        this.frame.addEventListener("load", () => this.frame.contentWindow?.postMessage(worker, "*"), { once: true });
        document.body.append(this.frame);
    }

    private readonly receive = (event: MessageEvent) => {
        if (event.source && event.source === this.frame.contentWindow) this.onMessage(readMessage(event.data));
    };

    run(start: object, signal: AbortSignal): Promise<RunResult> {
        const text = { output: "", errors: "" };
        let messages = 0;
        this.hasEnded = this.canRunAgain = false;
        const result = new Promise<RunResult>((resolve, reject) => {
            const end = (outcome: RunResult["outcome"], errors = "") => {
                clearTimeout(timer);
                resolve({
                    outcome,
                    output: text.output.slice(0, MAX_RUN_OUTPUT_CHARS),
                    errors: (text.errors + errors).slice(0, MAX_RUN_OUTPUT_CHARS),
                });
            };
            const timer = setTimeout(() => end("stopped"), RUN_SECONDS * 1000);
            this.onClose = () => (clearTimeout(timer), reject(abortError()));
            this.onMessage = (message) => {
                // Every message with text has at least one character, so more than this is a flood
                if (++messages > MAX_RUN_OUTPUT_CHARS * 3) return end("too_much_output");
                if (message?.type === "output" || message?.type === "errors") {
                    text[message.type] += message.text;
                    if (text[message.type].length > MAX_RUN_OUTPUT_CHARS) end("too_much_output");
                } else if (message?.type === "end") {
                    this.hasEnded = true;
                    this.canRunAgain = message.again;
                    end(message.outcome, message.errors);
                } else if (message?.type === "failed") {
                    this.hasEnded = true;
                    end("crashed", `${message.message}\n`);
                }
            };
            this.frame.contentWindow?.postMessage(start, "*");
        });
        return orAbort(result, signal).finally(() => {
            this.onMessage = () => {};
        });
    }

    /** Asks a program that is still running to stop. False if it does not. */
    stop(): Promise<boolean> {
        return new Promise((resolve) => {
            const end = (stopped: boolean) => {
                clearTimeout(timer);
                this.onMessage = () => {};
                resolve(stopped);
            };
            const timer = setTimeout(() => end(false), STOP_SECONDS * 1000);
            this.onClose = () => end(false);
            this.onMessage = (message) => {
                if (message?.type === "end") end(message.again);
                if (message?.type === "failed") end(false);
            };
            this.frame.contentWindow?.postMessage("stop", "*");
        });
    }

    /** Removing the frame also ends a worker that is stuck in a loop. */
    close() {
        window.removeEventListener("message", this.receive);
        this.frame.remove();
        this.onClose();
    }
}

const lineCount = (text: string) => text.split("\n").length;

export function createBrowser(): Browser {
    const open = new Set<Sandbox>();
    let disposed = false;
    /** A Python that is not running anything. */
    let next: Sandbox | null = null;
    /** The program before is being stopped. */
    let stopping: Promise<void> | null = null;

    const close = (sandbox: Sandbox) => {
        open.delete(sandbox);
        sandbox.close();
    };

    const openSandbox = (worker: string, network: string, seconds: number) => {
        const sandbox = new Sandbox(worker, network, seconds);
        open.add(sandbox);
        return sandbox;
    };

    const preparePython = () => {
        const sandbox = openSandbox(PYTHON_WORKER, PYODIDE_URL, LOAD_SECONDS);
        sandbox.ready.catch(() => {
            if (next === sandbox) next = null;
            close(sandbox);
        });
        return sandbox;
    };

    /** Keeps this Python for the next program, or prepares a new one. */
    const giveBack = (sandbox: Sandbox, inOrder: boolean) => {
        if (inOrder && !disposed && !next) {
            next = sandbox;
        } else {
            close(sandbox);
            if (!disposed) next ??= preparePython();
        }
    };

    return {
        async python({ code, own, name, input }, { signal, onStage }) {
            // Usually over in an instant, and quicker than another Python
            if (stopping) await orAbort(stopping, signal);
            let sandbox: Sandbox;
            // Two runs at once must not get the same one
            do {
                sandbox = next ??= preparePython();
                if (!sandbox.isReady) onStage?.("loading");
                // Stop during the download keeps it going, for the next time
                await orAbort(sandbox.ready, signal).catch((error) => {
                    throw error instanceof StartError ? new Error(NO_PYTHON) : error;
                });
            } while (next !== sandbox);
            next = null;
            onStage?.("running");
            try {
                return await sandbox.run({ code, own, name, input }, signal);
            } finally {
                if (sandbox.hasEnded) {
                    giveBack(sandbox, sandbox.canRunAgain);
                } else {
                    const stopped = sandbox.stop().then((inOrder) => {
                        giveBack(sandbox, inOrder);
                        if (stopping === stopped) stopping = null;
                    });
                    stopping = stopped;
                }
            }
        },

        async typescript({ code, own, name, input }, { signal, onStage }) {
            const compileError = (message: string, line: number): RunResult => {
                const isModule = /'(import|export)'|import statement/.test(message);
                const text = isModule ? "import and export do not work here. Keep all code in this file." : message;
                const place = line >= 1 && line <= lineCount(own) ? `\n    at ${name}:${line}` : "";
                return { outcome: "compile_error", output: "", errors: `SyntaxError: ${text}${place}\n` };
            };

            const { transform } = await orAbort(import("sucrase"), signal);
            // Modern syntax stays as it is: the replacements are slow and change error messages
            const toJavaScript = (text: string) => transform(text, { transforms: ["typescript"], disableESTransforms: true }).code;
            let script: string;
            try {
                // First without the tests, so that the error cannot be in a line of them
                if (own !== code) toJavaScript(own);
                script = toJavaScript(code);
            } catch (error) {
                const { message, loc } = error as Error & { loc?: { line: number } };
                return compileError(message.replace(/^Error transforming[^:]*: /, "").replace(/ \(\d+:\d+\)$/, ""), loc?.line ?? 0);
            }

            const sandbox = openSandbox(typescriptWorker(script), "", RUN_SECONDS);
            try {
                await orAbort(sandbox.ready, signal);
                onStage?.("running");
                return await sandbox.run({ name, input, lastLine: lineCount(own) }, signal);
            } catch (error) {
                if (!(error instanceof StartError)) throw error;
                // Sucrase lets some mistakes through, and then the browser finds them
                if (!error.message) throw new Error(NO_START);
                return compileError(error.message.replace(/^Uncaught (SyntaxError: )?/, ""), error.line);
            } finally {
                close(sandbox);
            }
        },

        dispose() {
            disposed = true;
            next = null;
            open.forEach(close);
        },
    };
}
