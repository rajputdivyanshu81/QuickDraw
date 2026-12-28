"use client";
import { useEffect, useState, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import axios from "axios";
import { HTTP_BACKEND } from "@/config";
import { ChevronDown, Code, List, ListOrdered, SquareCode } from "lucide-react";
import { SYSTEM_DESIGN_PROBLEMS } from "@/config/problems";
import { NOTES_START, notesToText } from "@/lib/notes-text";
import { sanitizeNotes } from "@/lib/sanitize-notes";
import { Popover } from "./Popover";

const STYLES = [
    { tag: "p", name: "Text", look: "" },
    { tag: "h1", name: "Heading 1", look: "!text-[21px] !font-bold" },
    { tag: "h2", name: "Heading 2", look: "!text-[18px] !font-bold" },
    { tag: "h3", name: "Heading 3", look: "!text-[15px] !font-bold" },
];

const EMPTY = "<div><br></div>";
const POLL_MS = 2500;
const RETRY_MS = 5000;
const TEXT_MS = 500;

export function DocumentEditor({ roomId, problemId, readOnly = false, tabbed = false, template, onText }: {
    roomId: string;
    /**
     * The system design problem of an interview. Its brief is put at the top of the notes, for everyone.
     * Pass it only while it cannot change: a tab with an old one would write the old brief back.
     */
    problemId?: string;
    readOnly?: boolean;
    /** Shown under a tab, which already says "Notes". */
    tabbed?: boolean;
    /** Headings the button in the bar adds. Leave out to hide it. */
    template?: readonly string[];
    /** Called with the notes as plain text once they are loaded, and shortly after a change by anyone. */
    onText?: (text: string) => void;
}) {
    const { getToken } = useAuth();
    const [content, setContent] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const [saved, setSaved] = useState(false);
    /** Goes up when a save failed that can work later. */
    const [tries, setTries] = useState(0);
    const editorRef = useRef<HTMLDivElement>(null);
    const lastPushedContent = useRef("");
    /** Typed here and not saved yet. Nothing from the server may replace it. */
    const isLocalChange = useRef(false);
    /** Goes up with every change here, so an answer that was asked for before it is thrown away. */
    const edits = useRef(0);
    const newest = useRef("");
    // Typing before the notes arrive would replace what is saved
    const [loaded, setLoaded] = useState(false);
    const editable = loaded && !readOnly;

    const problem = problemId ? SYSTEM_DESIGN_PROBLEMS.find(p => p.id === problemId) : null;

    const getSpecCardHTML = () => {
        if (!problem) return "";
        const list = (title: string, items: string[]) => `<h3>${title}</h3><ul>${items.map(item => `<li>${item}</li>`).join("")}</ul>`;
        // Styled in globals.css, by element, because this is saved with the notes
        return `<div contenteditable="false"><div><span>System design practice</span><span>${problem.difficulty}</span></div>`
            + `<h1>${problem.title}</h1><p>${problem.description}</p>`
            + list("Functional requirements", problem.functionalRequirements)
            + list("Non-functional requirements", problem.nonFunctionalRequirements)
            + list("Assumed scale", problem.scaleEstimations)
            + "</div>";
    };

    const pull = useRef(async () => {});
    pull.current = async () => {
        if (isLocalChange.current) return;
        const asked = edits.current;
        try {
            const token = await getToken();
            if (!token) return;
            const headers = { Authorization: `Bearer ${token}` };
            const res = await axios.get(`${HTTP_BACKEND}/document/${roomId}`, { headers });
            if (asked !== edits.current || !editorRef.current) return;

            let html: string = res.data.document || EMPTY;
            if (problem && !html.includes('contenteditable="false"')) {
                html = getSpecCardHTML() + `<div>${NOTES_START}<br></div>` + (html === EMPTY ? "" : html);
                // Sync back to database immediately
                if (!readOnly) axios.put(`${HTTP_BACKEND}/document/${roomId}`, { document: html }, { headers }).catch(e => console.error(e));
            }
            setLoaded(true);
            if (html === newest.current || html === lastPushedContent.current) return;
            newest.current = html;
            lastPushedContent.current = html;
            setContent(html);
            editorRef.current.innerHTML = sanitizeNotes(html);
        } catch (e) {
            console.error("Failed to load the notes", e);
        }
    };
    useEffect(() => {
        void pull.current();
        const timer = setInterval(() => void pull.current(), POLL_MS);
        return () => clearInterval(timer);
    }, [roomId, problemId]);

    const onTextRef = useRef(onText);
    onTextRef.current = onText;
    useEffect(() => {
        if (!loaded) return;
        const timer = setTimeout(() => { if (editorRef.current) onTextRef.current?.(notesToText(editorRef.current)); }, TEXT_MS);
        return () => clearTimeout(timer);
    }, [content, loaded]);

    // Debounced save
    useEffect(() => {
        if (!isLocalChange.current) return;

        const timeoutId = setTimeout(async () => {
            setIsSaving(true);
            try {
                const token = await getToken();
                if (!token) return;

                await axios.put(`${HTTP_BACKEND}/document/${roomId}`, {
                    document: content
                }, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                lastPushedContent.current = content;
                // Something typed while this was on its way is saved next
                if (newest.current === content) isLocalChange.current = false;
                setSaveFailed(false);
                setSaved(true);
            } catch (e) {
                console.error("Failed to save document", e);
                setSaveFailed(true);
                // The server or its database is away for a moment. What it refused would be refused again.
                const status = (e as { response?: { status: number } }).response?.status;
                if (status === undefined || status >= 500) setTries(n => n + 1);
            } finally {
                setIsSaving(false);
            }
        }, saveFailed ? RETRY_MS : 1000); // 1s debounce

        return () => clearTimeout(timeoutId);
    }, [content, roomId, getToken, tries]);

    const handleInput = () => {
        if (editorRef.current) {
            edits.current++;
            newest.current = editorRef.current.innerHTML;
            setContent(newest.current);
            isLocalChange.current = true;
        }
    };

    const addTemplate = () => {
        const editor = editorRef.current;
        if (!editor || !template) return;
        // Added as nodes, so nothing already typed is rebuilt or lost
        if (!editor.textContent?.trim()) editor.replaceChildren();
        for (const heading of template) {
            const title = document.createElement("h3");
            title.textContent = heading;
            const list = document.createElement("ul");
            list.append(document.createElement("li"));
            list.firstElementChild!.append(document.createElement("br"));
            editor.append(title, list);
        }
        handleInput();
        const first = editor.querySelectorAll("li")[editor.querySelectorAll("li").length - template.length];
        editor.focus();
        if (first) window.getSelection()?.collapse(first, 0);
    };

    /** The buttons work on the selection, so make one when the person has not clicked in the notes yet. */
    const selectNotes = () => {
        const editor = editorRef.current, selection = window.getSelection();
        if (!editor || !selection || editor.contains(selection.anchorNode)) return;
        editor.focus();
        selection.selectAllChildren(editor);
        selection.collapseToEnd();
    };

    const formatBlock = (tag: string) => {
        document.execCommand("formatBlock", false, tag);
        handleInput();
    };

    const formatList = (type: "ul" | "ol") => {
        document.execCommand(type === "ul" ? "insertUnorderedList" : "insertOrderedList");
        handleInput();
    };

    const formatCode = (isBlock: boolean) => {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) return;
        const range = selection.getRangeAt(0);
        const selectedText = range.toString();

        if (isBlock) {
            document.execCommand("formatBlock", false, "pre");
        } else {
            const code = document.createElement("code");
            code.textContent = selectedText || "code";
            range.deleteContents();
            range.insertNode(code);

            // Auto-select the entire contents of the code node so typing immediately replaces it
            const newRange = document.createRange();
            newRange.selectNodeContents(code);
            selection.removeAllRanges();
            selection.addRange(newRange);
        }
        handleInput();
    };

    return (
        <div className="flex h-full w-full flex-col">
            {/* Pressing a button must not take the selection out of the notes */}
            <div onMouseDown={(e) => e.preventDefault()} onClickCapture={selectNotes} className={`rm-bar ${tabbed ? "!border-rule" : ""}`}>
                {!tabbed && <h2 className="rm-title px-2">Notes</h2>}
                {editable && (
                    <>
                        {template
                            ? <button type="button" onClick={addTemplate} title={template.join(", ")} className="rm-icon px-2.5">Add headings</button>
                            : !tabbed && <span className="rm-sep" />}
                        <Popover title="Text style" className="rm-icon px-2.5" panelClassName="rm-menu w-44" button={<>Style<ChevronDown className="!h-4 !w-4" /></>}>
                            {(close) => STYLES.map(({ tag, name, look }) => (
                                <button key={tag} type="button" onClick={() => { formatBlock(tag); close(); }} className={look}>{name}</button>
                            ))}
                        </Popover>
                        <button type="button" onClick={() => formatList("ul")} title="Bulleted List" aria-label="Bulleted list" className="rm-icon"><List /></button>
                        <button type="button" onClick={() => formatList("ol")} title="Numbered List" aria-label="Numbered list" className="rm-icon"><ListOrdered /></button>
                        <button type="button" onClick={() => formatCode(false)} title="Inline Code (</>)" aria-label="Code in a line" className="rm-icon"><Code /></button>
                        <button type="button" onClick={() => formatCode(true)} title="Code Block" aria-label="Code block" className="rm-icon"><SquareCode /></button>
                    </>
                )}
                {saveFailed && !isSaving
                    ? <span role="alert" className="ml-auto shrink-0 px-2 text-[13px] text-warn">Not saved. Copy your notes before you leave.</span>
                    : <span className="ml-auto shrink-0 px-2 text-[13px] text-muted">{isSaving ? "Saving" : saved ? "Saved" : ""}</span>}
            </div>
            <div
                ref={editorRef}
                data-paper-text
                role="textbox"
                aria-multiline="true"
                aria-label="Notes"
                contentEditable={editable}
                aria-busy={!loaded}
                suppressContentEditableWarning
                onInput={handleInput}
                className="notes min-h-0 w-full flex-1 overflow-y-auto px-6 pb-20 pt-5 text-base outline-none [contain:paint]"
            />
        </div>
    );
}
