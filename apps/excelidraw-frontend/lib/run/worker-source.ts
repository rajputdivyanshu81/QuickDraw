import { MAX_RUN_OUTPUT_CHARS } from "@repo/common/run";

/**
 * The programs that run inside the workers of browser.ts, as text because they start from a blob.
 *
 * A worker sends `ready`, waits for a message with the input, and then sends `output` and
 * `errors` with text and one `end`. After that Python waits for the next program. Every piece of
 * text is sent at once: a program that hangs afterwards could not send it any more.
 */

/** Pyodide 314 only runs in module workers, and those do not start in a sandboxed frame. */
export const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v0.29.5/full/";

// One character more than allowed tells the page that there was too much
const SENDER = String.raw`
    const post = self.postMessage.bind(self);
    self.postMessage = undefined;
    const left = { output: 0, errors: 0 };
    const refill = () => { left.output = left.errors = ${MAX_RUN_OUTPUT_CHARS + 1}; };
    const send = (type, text) => {
        text = text.slice(0, left[type]);
        left[type] -= text.length;
        if (text) post({ type, text });
    };
`;

/** How often a running Python program looks whether it should stop. */
const STOP_CHECK_MS = 100;

/** A program that used more than this leaves a Python that keeps the memory. */
const MAX_KEPT_BYTES = 200_000_000;

const PYTHON_RUN = String.raw`
import builtins, gc, io, linecache, os, random, sys, traceback, types
# What answers use most, so that a program that changes one of them cannot spoil the next
import bisect, collections, copy, dataclasses, datetime, functools, heapq, itertools, json, math, operator, re, string, time, typing

fresh = ({name: dict(vars(m)) for name, m in sys.modules.items() if name not in ('sys', '__main__') and isinstance(m, types.ModuleType)}, set(sys.modules), list(sys.path), os.getcwd(), sys.getrecursionlimit(), sys.stdout, sys.stderr)
loaded = dict(sys.modules)

def reset():
    """What programs often change. Their variables are gone anyway, because each one gets a new __main__."""
    contents, modules, path, folder, limit, *streams = fresh
    for name, values in contents.items():
        current = vars(sys.modules.setdefault(name, loaded[name]))
        current.update(values)
        for extra in current.keys() - values.keys():
            del current[extra]
    for name in set(sys.modules) - modules:
        # Modules that came with Python can stay, and loading some of them twice breaks them
        file = getattr(sys.modules[name], "__file__", None)
        if file and not file.startswith("/lib/"):
            del sys.modules[name]
    sys.path[:] = path
    os.chdir(folder)
    sys.setrecursionlimit(limit)
    sys.stdout, sys.stderr = streams
    # A new one, because the old one may still hold input that the program before did not read
    sys.stdin = sys.__stdin__ = io.open(0, encoding="utf-8", errors="replace", closefd=False)
    random.seed()
    linecache.clearcache()
    gc.collect()

def run(code, own, name):
    reset()
    try:
        # Without the tests, so that the message cannot show a line of them
        program = compile(own, name, "exec", dont_inherit=True)
    except (SyntaxError, ValueError) as error:
        return ["compile_error", "".join(traceback.format_exception_only(error))]
    except (RecursionError, MemoryError):
        return ["compile_error", "The code is nested too deeply.\n"]
    if code != own:
        program = compile(code, "<run>", "exec", dont_inherit=True)

    main = types.ModuleType("__main__")
    main.__file__ = name
    sys.modules["__main__"] = main
    sys.argv = [name]
    # The tests call the person's file main.py
    for file in (name, "main.py"):
        linecache.cache[file] = (len(own), None, own.splitlines(True), file)

    def tidy(error):
        error.stack[:] = [f for f in error.stack if f.filename != "<run>" and "pyodide" not in f.filename]
        for frame in error.stack:
            if frame.filename == "main.py":
                frame.filename = name
        for inner in (error.__cause__, error.__context__, *(error.exceptions or ())):
            if inner:
                tidy(inner)

    result = ["finished", ""]
    try:
        exec(program, main.__dict__)
    except SystemExit as error:
        if isinstance(error.code, int) and error.code:
            result = ["crashed", f"The program ended with exit code {int(error.code)}.\n"]
        elif error.code is not None and not isinstance(error.code, int):
            result = ["crashed", f"{error.code}\n"]
    except BaseException as error:
        shown = traceback.TracebackException.from_exception(error)
        tidy(shown)
        result = ["crashed", "".join(shown.format())]
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.flush()
        except Exception:
            pass
    return result
`;

export const PYTHON_WORKER = String.raw`
importScripts("${PYODIDE_URL}pyodide.js");
(async () => {
    ${SENDER}
    // Unbuffered, so that print("a", end="") arrives before a loop that never ends
    const py = await loadPyodide({ indexURL: "${PYODIDE_URL}", env: { PYTHONUNBUFFERED: "1" } });
    const own = py.toPy({});
    py.runPython(${JSON.stringify(PYTHON_RUN)}, { globals: own, filename: "<run>" });
    const run = own.get("run");

    // A busy worker receives no messages, but it can still ask for a file. The frame takes the file
    // away to stop the program, which then gets a KeyboardInterrupt.
    let stopFile = null, nextCheck = 0;
    const Request = self.XMLHttpRequest, now = performance.now.bind(performance);
    const isThere = file => {
        try {
            const request = new Request();
            request.open("GET", file, false);
            request.send();
            return true;
        } catch {
            return false;
        }
    };
    const shouldStop = () => {
        if (!stopFile || now() < nextCheck) return false;
        nextCheck = now() + ${STOP_CHECK_MS};
        return !isThere(stopFile);
    };
    // Python reads the first item now and then while it runs, and sets it back to 0
    py.setInterruptBuffer({ get 0() { return shouldStop() ? 2 : 0; }, set 0(value) {} });

    const writer = type => {
        // A letter can arrive in two halves
        const decoder = new TextDecoder();
        return { write: bytes => (send(type, decoder.decode(bytes, { stream: true })), bytes.length) };
    };
    self.addEventListener("message", async ({ data }) => {
        refill();
        // Also drops half a letter that the program before may have left
        py.setStdout(writer("output"));
        py.setStderr(writer("errors"));
        const input = new TextEncoder().encode(data.input);
        let at = 0;
        py.setStdin({
            read: buffer => {
                const part = input.subarray(at, at + buffer.length);
                buffer.set(part);
                at += part.length;
                return part.length;
            }
        });
        let outcome, errors, again = true;
        nextCheck = now() + ${STOP_CHECK_MS};
        // A browser that never lets us read it would stop every program. There, Stop replaces Python.
        stopFile = isThere(data.stopFile) ? data.stopFile : null;
        try {
            // Called this way asyncio.run works, in browsers that can do it
            [outcome, errors] = (await run.callPromising(data.code, data.own, data.name)).toJs();
        } catch (error) {
            // Python itself broke
            again = false;
            outcome = "crashed";
            errors = error instanceof RangeError
                ? "RecursionError: a function called itself too many times\n"
                : String(error?.message ?? error) + "\n";
        }
        stopFile = null;
        again &&= py._module.HEAPU8.length < ${MAX_KEPT_BYTES};
        // What still runs in the background must not write into the next result
        left.output = left.errors = 0;
        post({ type: "end", outcome, errors, again });
    });
    post({ type: "ready" });
// Thrown outside of the promise, where the frame hears about it
})().catch(error => setTimeout(() => { throw error; }));
`;

const TYPESCRIPT_RUN = String.raw`
function $start(main) {
    ${SENDER}
    const { setTimeout, setInterval, clearTimeout } = self;
    let name = "", lastLine = 0, lines = [], settled = false, ended = false;
    const waiting = new Set();

    const end = (outcome, errors) => {
        if (ended) return;
        ended = true;
        post({ type: "end", outcome, errors });
    };
    const crash = error => {
        let text = "The program stopped with an error.";
        try { text = isError(error) ? describe(error) : "Uncaught " + inspect(error, 0, []); } catch {}
        end("crashed", text + "\n");
    };
    // One turn later, because a promise that nobody handles is only reported then
    const endWhenIdle = () => {
        const idle = () => settled && !waiting.size;
        if (idle()) setTimeout(() => setTimeout(() => idle() && end("finished", ""), 0), 0);
    };

    self.addEventListener("error", event => { event.preventDefault(); crash(event.error ?? event.message); });
    self.addEventListener("unhandledrejection", event => { event.preventDefault(); crash(event.reason); });

    self.setTimeout = (run, ms, ...args) => {
        const id = setTimeout(() => {
            waiting.delete(id);
            endWhenIdle();
            run(...args);
        }, ms);
        waiting.add(id);
        return id;
    };
    self.setInterval = (run, ms, ...args) => {
        const id = setInterval(() => run(...args), ms);
        waiting.add(id);
        return id;
    };
    self.clearTimeout = self.clearInterval = id => {
        clearTimeout(id);
        waiting.delete(id);
        endWhenIdle();
    };

    const isError = value => value instanceof Error || Object.prototype.toString.call(value) === "[object Error]";
    // Only the lines of the person's own file. Columns are left out: removing the types moves them.
    const describe = error => {
        const own = error.constructor?.name;
        const title = (error.name === "Error" && own ? own : error.name) + (error.message ? ": " + error.message : "");
        const places = [];
        for (const row of String(error.stack ?? "").split("\n")) {
            const place = row.split(self.location.href + ":")[1];
            const line = parseInt(place, 10);
            if (!(line >= 1 && line <= lastLine)) continue;
            const inside = /^\s*at (?:async )?(.+) \(/.exec(row)?.[1] ?? /^([^@]+)@/.exec(row)?.[1];
            places.push("\n    at " + (inside ? inside + " (" + name + ":" + line + ")" : name + ":" + line));
        }
        return title + places.join("");
    };

    const MAX_ITEMS = 100, MAX_DEPTH = 5, WIDTH = 72;
    const isShort = value => value === null || !["object", "function"].includes(typeof value);
    const key = value => typeof value === "string" && /^[A-Za-z_$][\w$]*$/.test(value) ? value
        : typeof value === "symbol" ? "[" + String(value) + "]" : JSON.stringify(value);
    const inspect = (value, depth, parents) => {
        if (typeof value === "string") return depth || parents.length ? JSON.stringify(value) : value;
        if (typeof value === "bigint") return value + "n";
        if (Object.is(value, -0)) return "-0";
        if (isShort(value)) return String(value);
        try {
            return inspectObject(value, depth, parents);
        } catch {
            return "[object]";
        }
    };
    const inspectObject = (value, depth, parents) => {
        const type = Object.getPrototypeOf(value)?.constructor?.name || "Object";
        if (typeof value === "function") {
            const isClass = /^class\b/.test(Function.prototype.toString.call(value));
            return "[" + (isClass ? "class" : "Function") + (value.name ? " " + value.name : "") + "]";
        }
        if (isError(value)) return describe(value);
        if (value instanceof Date || value instanceof RegExp) return String(value instanceof Date && !isNaN(value) ? value.toISOString() : value);
        if (parents.includes(value)) return "[Circular]";

        const isList = Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView));
        const isMap = value instanceof Map, isSet = value instanceof Set;
        const size = isList ? value.length : isMap || isSet ? value.size : 0;
        const label = isMap || isSet ? type + "(" + size + ") " : type === "Object" || type === "Array" ? "" : type + " ";
        if (depth >= MAX_DEPTH) return isList ? "[...]" : "[" + type + "]";
        const inner = item => inspect(item, depth + 1, [...parents, value]);

        const parts = [];
        let short = isList, count = size;
        if (isList) {
            for (let i = 0; i < size && i < MAX_ITEMS; i++) {
                short &&= isShort(value[i]);
                parts.push(i in value ? inner(value[i]) : "<empty>");
            }
        } else if (isMap || isSet) {
            for (const item of value) {
                if (parts.length === MAX_ITEMS) break;
                parts.push(isMap ? inner(item[0]) + " => " + inner(item[1]) : inner(item));
            }
        } else {
            const names = Reflect.ownKeys(value).filter(k => Object.getOwnPropertyDescriptor(value, k)?.enumerable);
            count = names.length;
            for (const k of names.slice(0, MAX_ITEMS)) {
                const property = Object.getOwnPropertyDescriptor(value, k);
                parts.push(key(k) + ": " + (property.get ? "[Getter]" : inner(property.value)));
            }
        }
        if (count > MAX_ITEMS) parts.push("... " + (count - MAX_ITEMS) + " more");

        const [open, close] = isList ? ["[", "]"] : ["{", "}"];
        if (!parts.length) return label + open + close;
        const line = parts.join(", ");
        if (short || (!line.includes("\n") && line.length + depth * 2 <= WIDTH)) {
            return label + (isList ? "[" + line + "]" : "{ " + line + " }");
        }
        const indent = "  ".repeat(depth);
        return label + open + "\n" + parts.map(part => indent + "  " + part).join(",\n") + "\n" + indent + close;
    };

    const print = type => (...values) => send(type, values.map(value => inspect(value, 0, [])).join(" ") + "\n");
    console.log = console.info = console.debug = console.table = console.dir = print("output");
    console.warn = console.error = print("errors");
    self.readline = () => lines.shift() ?? null;
    self.prompt = question => {
        if (question !== undefined) send("output", question + " ");
        return self.readline();
    };

    self.addEventListener("message", ({ data }) => {
        refill();
        ({ name, lastLine } = data);
        lines = data.input.split(/\r?\n/);
        if (!lines.at(-1)) lines.pop();
        main().then(() => { settled = true; endWhenIdle(); }, crash);
    }, { once: true });
    post({ type: "ready" });
}
`;

/** `code` is JavaScript. It starts on the first line, so that its lines keep their numbers. */
export function typescriptWorker(code: string): string {
    return `$start(async () => { "use strict"; ${code}\n});\n${TYPESCRIPT_RUN}`;
}
