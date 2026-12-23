"use client";
import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
    EditorView, crosshairCursor, drawSelection, dropCursor, highlightActiveLine,
    highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection
} from "@codemirror/view";
import { bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";
import { Check, Copy, Download, Pencil, Shapes, Trash2 } from "lucide-react";
import {
    CODE_LANGUAGES, CODE_LANGUAGE_INFO, DEFAULT_CODE_LANGUAGE, MAX_CODE_CHARS, MAX_CODE_FILES, MAX_CODE_FILE_NAME, type CodeLanguage
} from "@repo/common/code";
import { addFile, allCode, deleteFile, listFiles, renameFile, setLanguage, totalChars, type CodeFile } from "@/lib/code-files";
import { CodeSync, type CodeSyncStatus } from "@/lib/code-sync";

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
    /** Dark text on white at this size, for a shared screen. Leave it out for the dark editor. */
    lightTextSize?: number;
    /** Class outlines for the diagram on the board, or "" when it has no classes. Leave out to hide the button. */
    outline?: (language: CodeLanguage) => string;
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

const theme = EditorView.theme({
    "&": { height: "100%" },
    ".cm-scroller": { fontFamily: "ui-monospace, Menlo, Consolas, monospace", lineHeight: "1.6" },
    // Room for the name label above a cursor on the first line
    ".cm-content": { paddingTop: "16px" },
    ".cm-ySelectionInfo": {
        opacity: "1", fontFamily: "system-ui, sans-serif", fontSize: "10px", lineHeight: "13px", top: "-13px", borderRadius: "2px"
    }
});
const dark = [
    EditorView.theme({ "&": { fontSize: "13px", backgroundColor: "#121212" }, ".cm-gutters": { backgroundColor: "#121212" } }, { dark: true }),
    oneDark
];
const light = (fontSize: number) => [
    EditorView.theme({
        "&": { fontSize: `${fontSize}px`, backgroundColor: "#ffffff", color: "#1a1a1a" },
        ".cm-gutters": { backgroundColor: "#ffffff", color: "#6b7280" }
    }),
    syntaxHighlighting(defaultHighlightStyle)
];

const STATUS_TEXT: Record<CodeSyncStatus, string> = {
    connecting: "Connecting...",
    live: "Connected",
    offline: "Offline",
    too_large: "Not saving",
    invalid: "Not saving"
};

const fieldClass = "bg-[#1e1e1e] border border-[#2a2a2a] rounded-md text-xs text-gray-200 px-2 py-1 "
    + "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50";
const iconClass = "p-1.5 rounded-md text-gray-400 hover:text-white hover:bg-[#2a2a2a] "
    + "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50";

/** Shared code files for a room. Code is written here, not run. */
export function CodeEditor({ roomId, socket, userName, readOnly = false, lightTextSize, outline, onFileChange, onCodeChange }: CodeEditorProps) {
    const [sync, setSync] = useState<CodeSync | null>(null);
    const [status, setStatus] = useState<CodeSyncStatus>("connecting");
    const [files, setFiles] = useState<CodeFile[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [renaming, setRenaming] = useState(false);
    const [notice, setNotice] = useState("");
    /** Raised to throw away this tab's copy and fetch the server's. */
    const [generation, setGeneration] = useState(0);

    const userNameRef = useRef(userName);
    useEffect(() => {
        userNameRef.current = userName;
        sync?.setUserName(userName);
    }, [sync, userName]);

    useEffect(() => {
        let mounted = true;
        const next = new CodeSync(roomId, userNameRef.current, () => {
            if (mounted) setStatus(next.status);
        });
        const root = next.doc.getMap("files");
        const refresh = () => setFiles(listFiles(next.doc));
        const onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[]) => {
            // Typing is handled by the editor itself
            if (events.some(event => !(event.target instanceof Y.Text))) refresh();
        };
        root.observeDeep(onChange);
        const flush = () => next.flush();
        window.addEventListener("pagehide", flush);
        setStatus(next.status);
        refresh();
        setSync(next);
        return () => {
            mounted = false;
            window.removeEventListener("pagehide", flush);
            root.unobserveDeep(onChange);
            next.destroy();
            setSync(null);
        };
    }, [roomId, generation]);

    useEffect(() => {
        if (!sync || !socket) return;
        sync.attach(socket);
        return () => sync.detach();
    }, [sync, socket]);

    const active = files.find(file => file.id === activeId) ?? files[0] ?? null;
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

    const addNewFile = (newLanguage: CodeLanguage) => {
        if (!sync) return;
        if (files.length >= MAX_CODE_FILES) return setNotice(`A room can have ${MAX_CODE_FILES} files.`);
        if (totalChars(sync.doc) + CODE_LANGUAGE_INFO[newLanguage].starter.length > MAX_CODE_CHARS) {
            return setNotice("This room has reached its code size limit.");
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

    const [copied, setCopied] = useState(false);
    const copyAll = async () => {
        if (!sync) return;
        const text = files.length === 1 ? files[0]!.text.toString() : files.map(f => `// File: ${f.name}\n${f.text.toString().trimEnd()}`).join("\n\n");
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

    return (
        <section aria-label="Code editor" className="flex flex-col h-full w-full min-h-0 bg-[#121212] text-gray-200">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#2a2a2a] px-2 py-1.5 shrink-0">
                {/* The wide minimum moves the buttons to a second row before file names get cut off */}
                <div ref={tabsRef} className="flex flex-auto basis-48 items-center gap-1 overflow-x-auto no-scrollbar min-w-[min(12rem,100%)] p-0.5">
                    {files.map(file => file.id === active?.id && renaming ? (
                        <input
                            key={file.id}
                            autoFocus
                            aria-label="File name"
                            defaultValue={file.name}
                            maxLength={MAX_CODE_FILE_NAME}
                            className={`${fieldClass} w-36 shrink-0`}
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
                            onDoubleClick={() => { if (editable) setRenaming(true); }}
                            className={`px-2.5 py-1 rounded-md text-xs font-mono whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                file.id === active?.id ? "bg-[#2a2a2a] text-white" : "text-gray-400 hover:text-white hover:bg-[#1e1e1e]"
                            }`}
                        >
                            {file.name}
                        </button>
                    ))}
                </div>
                <select
                    aria-label="New file"
                    value=""
                    disabled={!editable}
                    onChange={e => addNewFile(e.target.value as CodeLanguage)}
                    className={`${fieldClass} shrink-0`}
                >
                    <option value="" disabled>+ New file</option>
                    {CODE_LANGUAGES.map(l => <option key={l} value={l}>{CODE_LANGUAGE_INFO[l].label}</option>)}
                </select>

                {outline && (
                    <button type="button" disabled={!editable} onClick={addOutline} title="Write the classes on the board as code outlines, in a new file" className={`${fieldClass} flex shrink-0 items-center gap-1.5 hover:text-white`}>
                        <Shapes className="w-3.5 h-3.5" aria-hidden="true" /> From diagram
                    </button>
                )}

                <div className="flex items-center gap-1 ml-auto shrink-0">
                    {active && (
                        <>
                            <button type="button" aria-label="Copy all code" title={copied ? "Copied" : "Copy all code"} onClick={copyAll} className={iconClass}>
                                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button type="button" aria-label="Download this file" title="Download this file" onClick={download} className={iconClass}>
                                <Download className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" aria-label="Rename file" title="Rename file" disabled={!editable} onClick={() => setRenaming(true)} className={iconClass}>
                                <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" aria-label="Delete file" title="Delete file" disabled={!editable} onClick={removeActive} className={iconClass}>
                                <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <select
                                aria-label="Language"
                                value={active.language}
                                disabled={!editable}
                                onChange={e => { if (sync) setLanguage(sync.doc, active.id, e.target.value as CodeLanguage); }}
                                className={fieldClass}
                            >
                                {CODE_LANGUAGES.map(l => <option key={l} value={l}>{CODE_LANGUAGE_INFO[l].label}</option>)}
                            </select>
                        </>
                    )}
                    {/* A Run button belongs here once code can be run. */}
                    <span role="status" className={`text-xs px-1.5 ${status === "live" ? "text-gray-400" : "text-amber-400"}`}>
                        {STATUS_TEXT[status]}
                    </span>
                </div>
            </div>

            {loaded && status === "offline" && (
                <p role="alert" className="px-3 py-1.5 text-xs bg-amber-950/60 text-amber-200 shrink-0">
                    You are offline. New edits are only in this tab until the connection is back.
                </p>
            )}
            {stopped && (
                <div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs bg-red-950/60 text-red-200 shrink-0">
                    <span>
                        {status === "too_large" ? "This room's code is too large to save." : "Your last change could not be saved."}
                        {" "}Copy anything you need, then load the saved code.
                    </span>
                    <button type="button" onClick={discardAndReload} className="underline hover:text-white">Load saved code</button>
                </div>
            )}
            {notice && <p role="alert" className="px-3 py-1.5 text-xs bg-amber-950/60 text-amber-200 shrink-0">{notice}</p>}

            <div className="flex-1 min-h-0">
                {sync && active ? (
                    <FileEditor
                        key={`${generation}:${active.id}`}
                        sync={sync}
                        file={active}
                        readOnly={stopped || readOnly}
                        lightTextSize={lightTextSize}
                        onLimit={() => setNotice("This room has reached its code size limit.")}
                    />
                ) : (
                    <p className="p-4 text-sm text-gray-400">
                        {loaded ? "No files yet. Use New file to add one." : "Loading code..."}
                    </p>
                )}
            </div>
        </section>
    );
}

/** So that undo still works after switching to another file and back. */
const undoManagers = new WeakMap<Y.Text, Y.UndoManager>();
function undoManagerFor(text: Y.Text): Y.UndoManager {
    let manager = undoManagers.get(text);
    if (!manager) {
        // The editor adds itself as the only tracked origin: you undo your own typing, not other people's
        manager = new Y.UndoManager(text, { trackedOrigins: new Set() });
        undoManagers.set(text, manager);
    }
    return manager;
}

function FileEditor({ sync, file, readOnly, lightTextSize, onLimit }: { sync: CodeSync; file: CodeFile; readOnly: boolean; lightTextSize?: number; onLimit: () => void }) {
    const parent = useRef<HTMLDivElement>(null);
    const view = useRef<EditorView | null>(null);
    const [compartments] = useState(() => ({ language: new Compartment(), readOnly: new Compartment(), look: new Compartment() }));
    const { text, name, language } = file;

    const onLimitRef = useRef(onLimit);
    useEffect(() => { onLimitRef.current = onLimit; }, [onLimit]);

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
                        ...yUndoManagerKeymap, ...closeBracketsKeymap, ...completionKeymap,
                        ...foldKeymap, ...defaultKeymap, indentWithTab
                    ]),
                    compartments.language.of([]),
                    compartments.readOnly.of([]),
                    theme, compartments.look.of([]),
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
                compartments.look.reconfigure(lightTextSize ? light(lightTextSize) : dark)
            ]
        });
    }, [sync, text, compartments, language, name, readOnly, lightTextSize]);

    return <div ref={parent} className="h-full overflow-hidden" />;
}
