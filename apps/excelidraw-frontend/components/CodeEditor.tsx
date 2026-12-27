"use client";
import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { useAuth } from "@clerk/nextjs";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
    EditorView, crosshairCursor, drawSelection, dropCursor, highlightActiveLine,
    highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection
} from "@codemirror/view";
import { HighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { javascript } from "@codemirror/lang-javascript";
import { tags } from "@lezer/highlight";
import { Check, Copy, Download, Pencil, Shapes, Trash2 } from "lucide-react";
import {
    CODE_LANGUAGES, CODE_LANGUAGE_INFO, DEFAULT_CODE_LANGUAGE, MAX_CODE_CHARS, MAX_CODE_FILES, MAX_CODE_FILE_NAME, type CodeLanguage
} from "@repo/common/code";
import { DSA_PROBLEM_IDS } from "@repo/common/dsa";
import { REPLACED, addFile, addSharedFile, allCode, deleteFile, isPlainStarter, listFiles, renameFile, replaceCode, setLanguage, totalChars, type CodeFile } from "@/lib/code-files";
import { CodeSync, type CodeSyncStatus } from "@/lib/code-sync";
import type { RunLanguage } from "@/lib/run/types";
import { RunBar, RunPanel, useCodeRunner, type RunSettings } from "./CodeRunner";

const RUN_LANGUAGES = CODE_LANGUAGES.filter((l): l is RunLanguage => l !== "text");

const PRACTICE_LANGUAGE_KEY = "quickdraw:practice-language";
/** The last language chosen in practice. Storage can be blocked, and then it is the first one every time. */
function readPracticeLanguage(): RunLanguage {
    try {
        const saved = localStorage.getItem(PRACTICE_LANGUAGE_KEY);
        return RUN_LANGUAGES.find((l) => l === saved) ?? DEFAULT_CODE_LANGUAGE as RunLanguage;
    } catch {
        return DEFAULT_CODE_LANGUAGE as RunLanguage;
    }
}
const savePracticeLanguage = (language: CodeLanguage) => { try { localStorage.setItem(PRACTICE_LANGUAGE_KEY, language); } catch { /* see above */ } };

/** The file that holds the code for a problem, in the first of these languages that has one. */
function practiceFile(all: CodeFile[], problemId: string, languages: RunLanguage[], { starterFile, starterName }: Pick<typeof import("@/lib/run/runner"), "starterFile" | "starterName">) {
    // Code from an older board can have any name, and can belong to other problems as well
    const others = new Set(DSA_PROBLEM_IDS.filter((id) => id !== problemId).flatMap((id) => RUN_LANGUAGES.map((l) => starterName(id, l))));
    const firstOf = (fits: (file: CodeFile, language: RunLanguage) => boolean) =>
        languages.map((l) => all.find((f) => f.language === l && fits(f, l))).find(Boolean);
    const isOwn = (f: CodeFile, l: RunLanguage) => f.name === starterName(problemId, l);
    // Two windows that opened a new problem at once each added a file. The one that somebody wrote in is meant.
    return languages.map((l) => all.find((f) => f.language === l && isOwn(f, l) && f.text.toString() !== starterFile(problemId, l).text)
        ?? all.find((f) => f.language === l && isOwn(f, l))).find(Boolean) ?? firstOf((f) => !others.has(f.name) && !isPlainStarter(f));
}

/** Puts an earlier answer into the editor. Gives back what went wrong, or null. */
export type PutAnswer = (answer: { language: RunLanguage; code: string }) => Promise<string | null>;

/** Wait this long after a keystroke before telling the parent about it. */
const REPORT_DELAY_MS = 300;

export interface CurrentCodeFile {
    name: string;
    language: CodeLanguage;
    text: string;
}

interface CodeEditorProps {
    /** Must be the key this socket joined the room with. */
    roomId: string;
    /** The room's socket. Pass a new one after a reconnect: unsent edits are kept as long as this stays mounted. */
    socket: WebSocket | null;
    userName: string;
    /** Someone else may still type. */
    readOnly?: boolean;
    /** In pixels, for people watching a shared screen. */
    textSize?: number;
    /** Class outlines for the diagram on the board, or "" when it has no classes. Leave out to hide the button. */
    outline?: (language: CodeLanguage) => string;
    /** Lets people run the open file and test it against this problem. Leave out to hide the buttons. */
    run?: RunSettings;
    /** For practice. Called with a way to put an earlier answer in, or with null while nobody can edit. */
    onCanPut?: (put: PutAnswer | null) => void;
    /** Called with the open file when it changes, or with null when there is none. */
    onFileChange?: (file: CurrentCodeFile | null) => void;
    /** Called with every file as one text when any of them changes, by anyone. */
    onCodeChange?: (text: string) => void;
}

const languageSupport: Record<CodeLanguage, () => Extension> = {
    java: () => [java(), indentUnit.of("    ")],
    python: () => [python(), indentUnit.of("    ")],
    cpp: () => [cpp(), indentUnit.of("    ")],
    text: () => [indentUnit.of("    ")],
    typescript: () => [javascript({ typescript: true }), indentUnit.of("  ")]
};

const DEFAULT_TEXT_SIZE = 14;

/** The colors are in globals.css, so the code follows the theme of the page. Adapted from CodeSync, see THIRD_PARTY_NOTICES.md. */
const look = [
    EditorView.theme({
        "&": { height: "100%", color: "var(--paper)", backgroundColor: "var(--board)" },
        "&.cm-focused": { outline: "none" },
        ".cm-scroller": { fontFamily: "var(--font-geist-mono), ui-monospace, Menlo, Consolas, monospace", lineHeight: "1.6" },
        // Room for the name label above a cursor on the first line
        ".cm-content": { paddingTop: "16px", caretColor: "var(--vermilion)" },
        ".cm-cursor, .cm-dropCursor": { borderLeft: "2px solid var(--vermilion)" },
        "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "var(--code-selected)" },
        ".cm-gutters": { color: "var(--muted)", backgroundColor: "var(--board)", border: "none" },
        ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--code-line)" },
        "&.cm-focused .cm-matchingBracket": { backgroundColor: "transparent", outline: "1px solid var(--line)" },
        ".cm-foldPlaceholder": { border: "1px solid var(--line)", borderRadius: "0", color: "var(--muted)", backgroundColor: "transparent" },
        ".cm-tooltip": { border: "1px solid var(--line)", color: "var(--paper)", backgroundColor: "var(--board)" },
        ".cm-tooltip-autocomplete ul li[aria-selected]": { color: "var(--board)", backgroundColor: "var(--paper)" },
        ".cm-ySelectionInfo": {
            opacity: "1", fontFamily: "system-ui, sans-serif", fontSize: "10px", lineHeight: "13px", top: "-13px", borderRadius: "0"
        }
    }),
    syntaxHighlighting(HighlightStyle.define([
        { tag: tags.comment, color: "var(--muted)", fontStyle: "italic" },
        { tag: [tags.keyword, tags.modifier, tags.self], color: "var(--warn)" },
        { tag: [tags.string, tags.character, tags.regexp, tags.special(tags.string)], color: "var(--code-string)" },
        { tag: [tags.number, tags.bool, tags.null], color: "var(--marigold)" },
        { tag: [tags.typeName, tags.className, tags.annotation], color: "var(--code-type)" },
    ]))
];

const STATUS_TEXT: Record<CodeSyncStatus, string> = {
    connecting: "Connecting...",
    live: "Connected",
    offline: "Offline",
    too_large: "Not saving",
    invalid: "Not saving"
};

/** Shared code files for a room. */
export function CodeEditor({ roomId, socket, userName, readOnly = false, textSize, outline, run, onCanPut, onFileChange, onCodeChange }: CodeEditorProps) {
    const [sync, setSync] = useState<CodeSync | null>(null);
    const [status, setStatus] = useState<CodeSyncStatus>("connecting");
    const [files, setFiles] = useState<CodeFile[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [renaming, setRenaming] = useState(false);
    const [notice, setNotice] = useState("");
    /** Raised to throw away this tab's copy and fetch the server's. */
    const [generation, setGeneration] = useState(0);

    // Only where the room belongs to one person, so nobody finds old edits of theirs in shared code
    const { userId } = useAuth();
    const keepsFor = run?.isPractice && userId ? userId : null;
    const userNameRef = useRef(userName);
    useEffect(() => {
        userNameRef.current = userName;
        sync?.setUserName(userName);
    }, [sync, userName]);

    useEffect(() => {
        let mounted = true;
        const next = new CodeSync(roomId, userNameRef.current, () => {
            if (mounted) setStatus(next.status);
        }, keepsFor);
        const root = next.doc.getMap("files");
        const refresh = () => setFiles(listFiles(next.doc));
        const onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
            // Typing is handled by the editor itself
            if (events.some(event => !(event.target instanceof Y.Text))) refresh();
        };
        root.observeDeep(onChange);
        const leave = () => next.leave();
        window.addEventListener("pagehide", leave);
        setStatus(next.status);
        refresh();
        setSync(next);
        return () => {
            mounted = false;
            window.removeEventListener("pagehide", leave);
            root.unobserveDeep(onChange);
            next.destroy();
            setSync(null);
        };
    }, [roomId, generation, keepsFor]);

    useEffect(() => {
        if (!sync || !socket) return;
        sync.attach(socket);
        return () => sync.detach();
    }, [sync, socket]);

    const opened = files.find(file => file.id === activeId) ?? files[0] ?? null;
    // In practice the plain file that a new document begins with goes away at once, so it is not shown.
    // A file that was opened stays, whatever is in it.
    const active = run?.isPractice && opened && opened.id !== activeId && isPlainStarter(opened) ? null : opened;
    const tabsRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        tabsRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [active?.id]);
    const stopped = status === "too_large" || status === "invalid";
    const editable = !!sync?.loaded && !stopped && !readOnly;

    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(""), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    const onFileChangeRef = useRef(onFileChange);
    useEffect(() => { onFileChangeRef.current = onFileChange; }, [onFileChange]);

    const { text, name, language } = active ?? {};
    const loaded = !!sync?.loaded;
    useEffect(() => {
        if (!loaded) return;
        if (!text || name === undefined || !language) {
            onFileChangeRef.current?.(null);
            return;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const report = () => {
            timer = undefined;
            onFileChangeRef.current?.({ name, language, text: text.toString() });
        };
        const onText = () => { timer ??= setTimeout(report, REPORT_DELAY_MS); };
        report();
        text.observe(onText);
        return () => {
            clearTimeout(timer);
            text.unobserve(onText);
        };
    }, [loaded, text, name, language]);

    const onCodeChangeRef = useRef(onCodeChange);
    useEffect(() => { onCodeChangeRef.current = onCodeChange; }, [onCodeChange]);
    useEffect(() => {
        if (!sync || !loaded) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const report = () => {
            timer = undefined;
            onCodeChangeRef.current?.(allCode(sync.doc));
        };
        const onUpdate = () => { timer ??= setTimeout(report, REPORT_DELAY_MS); };
        report();
        sync.doc.on("update", onUpdate);
        return () => {
            clearTimeout(timer);
            sync.doc.off("update", onUpdate);
        };
    }, [sync, loaded]);

    const isPractice = !!run?.isPractice;
    const tooLong = isPractice ? "Your code for this problem is too long. Make it shorter to add more." : "This room has reached its code size limit.";
    const tooManyFiles = isPractice ? "There are too many files for this problem. Press Start again for a fresh one." : `A room can have ${MAX_CODE_FILES} files.`;
    const addNewFile = (newLanguage: CodeLanguage) => {
        if (!sync) return;
        if (files.length >= MAX_CODE_FILES) return setNotice(tooManyFiles);
        if (totalChars(sync.doc) + CODE_LANGUAGE_INFO[newLanguage].starter.length > MAX_CODE_CHARS) {
            return setNotice(tooLong);
        }
        setActiveId(addFile(sync.doc, newLanguage));
    };

    const addOutline = () => {
        if (!sync || !outline) return;
        const language = active?.language ?? DEFAULT_CODE_LANGUAGE;
        const text = outline(language);
        if (!text) return setNotice("There are no class boxes on the board yet. Draw some, then try again.");
        if (files.length >= MAX_CODE_FILES) return setNotice(`A room can have ${MAX_CODE_FILES} files.`);
        if (totalChars(sync.doc) + text.length > MAX_CODE_CHARS) return setNotice("This room has reached its code size limit.");
        setActiveId(addFile(sync.doc, language, { name: `${language === "java" ? "Outline" : "outline"}.${CODE_LANGUAGE_INFO[language].extension}`, text }));
    };

    const runner = useCodeRunner(active, run);
    const addingStarter = useRef(false);
    /** The last starter file that came by itself, to take it away again when nobody wrote in it. */
    const ownStarter = useRef<{ id: string; text: string } | null>(null);
    /** `isAsked` is false when it comes by itself, because somebody chose a problem or another language. */
    const addStarter = async (isAsked = true, newLanguage?: RunLanguage) => {
        const problemId = run?.problemId;
        if (!sync || !problemId || addingStarter.current) return;
        addingStarter.current = true;
        const language = newLanguage ?? (isPractice ? readPracticeLanguage() : active && active.language !== "text" ? active.language : "java");
        try {
            const starters = await import("@/lib/run/runner");
            const { starterFile } = starters;
            const file = starterFile(problemId, language);
            if (!isAsked) {
                const all = listFiles(sync.doc);
                const own = all.find((f) => f.id === ownStarter.current?.id);
                if (isPractice) {
                    const written = practiceFile(all, problemId, newLanguage ? [newLanguage] : [language, ...RUN_LANGUAGES], starters);
                    if (written) return setActiveId(written.id);
                } else if (!newLanguage) {
                    const names = RUN_LANGUAGES.map((l) => starterFile(problemId, l).name);
                    const existing = all.find((f) => names.includes(f.name));
                    if (existing) return setActiveId(existing.id);
                }
                if (own && own.text.toString() === ownStarter.current!.text) deleteFile(sync.doc, own.id);
                // The file a new room begins with has a main part, which is not needed here
                all.filter(isPlainStarter).forEach((f) => deleteFile(sync.doc, f.id));
            }
            // Others may have added files while this was loading
            if (listFiles(sync.doc).length >= MAX_CODE_FILES) return setNotice(tooManyFiles);
            if (totalChars(sync.doc) + file.text.length > MAX_CODE_CHARS) return setNotice(tooLong);
            const id = (isAsked ? addFile : addSharedFile)(sync.doc, language, file);
            ownStarter.current = { id, text: file.text };
            setActiveId(id);
        } catch {
            setNotice("Could not load the starter code. Check your connection and try again.");
        } finally {
            addingStarter.current = false;
            // Another problem was chosen while this was loading
            if (latestProblem.current && latestProblem.current !== problemId) void addStarterRef.current(false);
        }
    };

    // As soon as somebody chooses a problem, there is a file to write in
    const problemId = run?.problemId;
    const latestProblem = useRef(problemId);
    latestProblem.current = problemId;
    const addStarterRef = useRef(addStarter);
    addStarterRef.current = addStarter;
    useEffect(() => {
        if (problemId && editable) void addStarterRef.current(false);
    }, [problemId, editable]);

    const putAnswer: PutAnswer = async ({ language, code }) => {
        const notNow = "Your code could not be opened. Try again in a moment.";
        if (!sync || !problemId || !editable || addingStarter.current) return notNow;
        addingStarter.current = true;
        try {
            const starters = await import("@/lib/run/runner");
            // Only the code in its own language makes room for it
            const old = practiceFile(listFiles(sync.doc), problemId, [language], starters);
            if (totalChars(sync.doc) - (old?.text.length ?? 0) + code.length > MAX_CODE_CHARS) return tooLong;
            if (!old && listFiles(sync.doc).length >= MAX_CODE_FILES) return tooManyFiles;
            const id = old?.id ?? addFile(sync.doc, language, starters.starterFile(problemId, language));
            const undo = undoManagerFor(listFiles(sync.doc).find((f) => f.id === id)!.text);
            // One step of its own, not joined with what was typed just before or after
            undo.stopCapturing();
            replaceCode(sync.doc, id, code);
            undo.stopCapturing();
            savePracticeLanguage(language);
            setActiveId(id);
            return null;
        } catch {
            return notNow;
        } finally {
            addingStarter.current = false;
        }
    };
    const putAnswerRef = useRef(putAnswer);
    putAnswerRef.current = putAnswer;
    useEffect(() => {
        if (!editable || !onCanPut) return;
        onCanPut((answer) => putAnswerRef.current(answer));
        return () => onCanPut(null);
    }, [editable, onCanPut]);

    const startAgain = () => {
        if (!sync || addingStarter.current || !window.confirm("Start again with fresh code? What you wrote for this problem is deleted, in every language. Your drawing and your solved mark stay.")) return;
        listFiles(sync.doc).forEach((f) => deleteFile(sync.doc, f.id));
        void addStarter(false, RUN_LANGUAGES.find((l) => l === active?.language));
    };

    const changeLanguage = (next: CodeLanguage) => {
        if (!sync || !active) return;
        if (isPractice && next !== "text") {
            // Each language keeps its own answer
            savePracticeLanguage(next);
            void addStarter(false, next);
            return;
        }
        const isUntouched = problemId && active.id === ownStarter.current?.id && active.text.toString() === ownStarter.current.text;
        if (isUntouched && next !== "text") void addStarter(false, next);
        else setLanguage(sync.doc, active.id, next);
    };

    const [copied, setCopied] = useState(false);
    const copyAll = async () => {
        if (!sync) return;
        const text = isPractice && active ? active.text.toString() : files.length === 1 ? files[0]!.text.toString() : files.map(f => `// File: ${f.name}\n${f.text.toString().trimEnd()}`).join("\n\n");
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setNotice("Could not copy. Select the code and copy it yourself.");
        }
    };
    const download = () => {
        if (!active) return;
        const url = URL.createObjectURL(new Blob([active.text.toString()], { type: "text/plain" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = active.name.replace(/[\\/:*?"<>|]/g, "_");
        link.click();
        URL.revokeObjectURL(url);
    };

    const removeActive = () => {
        if (!sync || !active) return;
        if (window.confirm(`Delete ${active.name} for everyone in this room?`)) deleteFile(sync.doc, active.id);
    };

    const discardAndReload = () => {
        if (window.confirm("Discard your changes that were not saved and load the saved code?")) setGeneration(g => g + 1);
    };

    const copyLabel = isPractice ? "Copy the code" : "Copy all code";
    /** From an older board. Files that the language menu cannot reach. */
    const hasExtraFiles = new Set(files.map((f) => f.language)).size < files.length;
    const languageMenu = active && (
        <select
            aria-label="Language"
            value={active.language}
            disabled={!editable}
            onChange={e => changeLanguage(e.target.value as CodeLanguage)}
            className="rm-field ml-1 h-9 !py-0"
        >
            {(isPractice && active.language !== "text" ? RUN_LANGUAGES : CODE_LANGUAGES).map(l => <option key={l} value={l}>{CODE_LANGUAGE_INFO[l].label}</option>)}
        </select>
    );

    return (
        // With the results open on a phone, the parts keep a usable height and this scrolls
        <section aria-label="Code editor" className={`flex h-full min-h-0 w-full flex-col ${run ? "overflow-y-auto" : ""}`}>
            <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-rule px-2 py-1.5">
                {/* The wide minimum moves the buttons to a second row before file names get cut off */}
                {(!isPractice || hasExtraFiles) && <div ref={tabsRef} className="no-scrollbar flex min-w-[min(12rem,100%)] flex-auto basis-48 items-center overflow-x-auto">
                    {files.map(file => file.id === active?.id && renaming ? (
                        <input
                            key={file.id}
                            autoFocus
                            aria-label="File name"
                            defaultValue={file.name}
                            maxLength={MAX_CODE_FILE_NAME}
                            className="rm-field h-8 w-36 shrink-0 font-mono !text-[13px]"
                            onFocus={e => e.target.select()}
                            onKeyDown={e => {
                                if (e.key === "Escape") e.currentTarget.value = file.name;
                                if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                            }}
                            onBlur={e => {
                                if (sync && editable) renameFile(sync.doc, file.id, e.target.value);
                                setRenaming(false);
                            }}
                        />
                    ) : (
                        <button
                            key={file.id}
                            type="button"
                            aria-pressed={file.id === active?.id}
                            onClick={() => setActiveId(file.id)}
                            onDoubleClick={() => { if (editable && !isPractice) setRenaming(true); }}
                            className="rm-tab font-mono !text-[13px] !font-medium"
                        >
                            {file.name}
                        </button>
                    ))}
                </div>}
                {isPractice ? active && languageMenu : <select
                    aria-label="New file"
                    value=""
                    disabled={!editable}
                    onChange={e => addNewFile(e.target.value as CodeLanguage)}
                    className="rm-field h-9 shrink-0 !py-0"
                >
                    <option value="" disabled>+ New file</option>
                    {CODE_LANGUAGES.map(l => <option key={l} value={l}>{CODE_LANGUAGE_INFO[l].label}</option>)}
                </select>}

                {outline && (
                    <button type="button" disabled={!editable} onClick={addOutline} title="Write the classes on the board as code outlines, in a new file" className="rm-btn">
                        <Shapes aria-hidden="true" /> From diagram
                    </button>
                )}

                <div className="ml-auto flex shrink-0 items-center">
                    {active && (
                        <>
                            <button type="button" aria-label={copyLabel} title={copied ? "Copied" : copyLabel} onClick={copyAll} className="rm-icon">
                                {copied ? <Check /> : <Copy />}
                            </button>
                            <button type="button" aria-label="Download this file" title="Download this file" onClick={download} className="rm-icon">
                                <Download />
                            </button>
                            {!isPractice && <><button type="button" aria-label="Rename file" title="Rename file" disabled={!editable} onClick={() => setRenaming(true)} className="rm-icon">
                                <Pencil />
                            </button>
                            <button type="button" aria-label="Delete file" title="Delete file" disabled={!editable} onClick={removeActive} className="rm-icon">
                                <Trash2 />
                            </button>
                            {languageMenu}</>}
                        </>
                    )}
                    <span role="status" className={`px-2 text-[13px] ${status === "live" ? "text-muted" : "text-marigold"}`}>
                        {isPractice && status === "live" ? "Saves by itself" : STATUS_TEXT[status]}
                    </span>
                </div>
            </div>

            {run && <RunBar runner={runner} file={active} fileCount={files.length} onStarter={() => (isPractice ? startAgain() : void addStarter())} canAdd={editable} />}

            {loaded && status === "offline" && (
                <p role="alert" className="shrink-0 bg-raised px-3 py-2 text-sm text-marigold">
                    {keepsFor
                        ? "You are offline. New edits are kept in this browser until the connection is back."
                        : "You are offline. New edits are only in this tab until the connection is back."}
                </p>
            )}
            {stopped && (
                <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-raised px-3 py-2 text-sm text-warn">
                    <span>
                        {status === "too_large" ? (isPractice ? "Your code is too long to save." : "This room's code is too large to save.") : "Your last change could not be saved."}
                        {" "}Copy anything you need, then load the saved code.
                    </span>
                    <button type="button" onClick={discardAndReload} className="rm-link">Load saved code</button>
                </div>
            )}
            {notice && <p role="alert" className="shrink-0 bg-raised px-3 py-2 text-sm text-marigold">{notice}</p>}

            <div className={`flex-1 ${run ? "min-h-32" : "min-h-0"}`}>
                {sync && active ? (
                    <FileEditor
                        key={`${generation}:${active.id}`}
                        sync={sync}
                        file={active}
                        readOnly={stopped || readOnly}
                        textSize={textSize}
                        onRun={run && (() => runner.start("run"))}
                        onLimit={() => setNotice(tooLong)}
                    />
                ) : (
                    <p className="p-4 text-muted">
                        {loaded && !isPractice ? "No files yet. Use New file to add one." : "Loading code..."}
                    </p>
                )}
            </div>
            {run && <RunPanel runner={runner} />}
        </section>
    );
}

/** So that undo still works after switching to another file and back. */
const undoManagers = new WeakMap<Y.Text, Y.UndoManager>();
function undoManagerFor(text: Y.Text): Y.UndoManager {
    let manager = undoManagers.get(text);
    if (!manager) {
        // The editor adds itself too: you undo what you typed or replaced, not what other people did
        manager = new Y.UndoManager(text, { trackedOrigins: new Set([REPLACED]) });
        undoManagers.set(text, manager);
    }
    return manager;
}

function FileEditor({ sync, file, readOnly, textSize = DEFAULT_TEXT_SIZE, onRun, onLimit }: { sync: CodeSync; file: CodeFile; readOnly: boolean; textSize?: number; onRun?: () => void; onLimit: () => void }) {
    const parent = useRef<HTMLDivElement>(null);
    const view = useRef<EditorView | null>(null);
    const [compartments] = useState(() => ({ language: new Compartment(), readOnly: new Compartment(), size: new Compartment() }));
    const { text, name, language } = file;

    const onLimitRef = useRef(onLimit);
    useEffect(() => { onLimitRef.current = onLimit; }, [onLimit]);
    const onRunRef = useRef(onRun);
    useEffect(() => { onRunRef.current = onRun; }, [onRun]);

    useEffect(() => {
        const editor = new EditorView({
            parent: parent.current!,
            state: EditorState.create({
                doc: text.toString(),
                extensions: [
                    // One character per line break, as in the shared text. Otherwise positions drift apart.
                    EditorState.lineSeparator.of("\n"),
                    EditorView.clipboardInputFilter.of(pasted => pasted.replace(/\r\n?/g, "\n")),
                    EditorState.changeFilter.of(tr => {
                        const growth = tr.newDoc.length - tr.startState.doc.length;
                        if (growth <= 0 || !tr.isUserEvent("input") || totalChars(sync.doc) + growth <= MAX_CODE_CHARS) return true;
                        onLimitRef.current();
                        return false;
                    }),
                    lineNumbers(), foldGutter(), highlightSpecialChars(), drawSelection(), dropCursor(),
                    EditorState.allowMultipleSelections.of(true), rectangularSelection(), crosshairCursor(),
                    indentOnInput(), bracketMatching(), closeBrackets(), autocompletion(),
                    highlightActiveLine(), highlightActiveLineGutter(),
                    // Yjs does the undo, so CodeMirror's own history must stay out
                    keymap.of([
                        {
                            // Before the default keys, where this adds an empty line
                            key: "Mod-Enter",
                            run: () => {
                                if (!onRunRef.current) return false;
                                onRunRef.current();
                                return true;
                            }
                        },
                        ...yUndoManagerKeymap, ...closeBracketsKeymap, ...completionKeymap,
                        ...foldKeymap, ...defaultKeymap, indentWithTab
                    ]),
                    compartments.language.of([]),
                    compartments.readOnly.of([]),
                    look, compartments.size.of([]),
                    yCollab(text, sync.awareness, { undoManager: undoManagerFor(text) })
                ]
            })
        });
        view.current = editor;
        return () => {
            view.current = null;
            editor.destroy();
        };
    }, [sync, text, compartments]);

    useEffect(() => {
        view.current?.dispatch({
            effects: [
                compartments.language.reconfigure([
                    languageSupport[language](),
                    EditorView.contentAttributes.of({ "aria-label": `Code in ${name}` })
                ]),
                compartments.readOnly.reconfigure(EditorState.readOnly.of(readOnly)),
                compartments.size.reconfigure(EditorView.theme({ "&": { fontSize: `${textSize}px` } }))
            ]
        });
    }, [sync, text, compartments, language, name, readOnly, textSize]);

    return <div ref={parent} className="h-full overflow-hidden" />;
}
