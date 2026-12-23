import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import {
    MAX_SEQUENCE_CHARS, MAX_SEQUENCE_TITLE, parseSequence, suggestions,
    type SequenceClass, type SequenceShape, type Suggestion
} from "@/draw/sequence";

const SAVE_DELAY = 250;
export const MARGIN = 8;
const MAX_WIDTH = 960;
export const MAX_HEIGHT = 280;

const fieldClasses = "rounded-md border border-gray-300 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500";

/** Edits one sequence diagram. The board follows while typing. Escape or a click elsewhere saves and closes. */
export function SequenceEditor({ shape, classes, area, onChange, onDelete, onClose }: {
    shape: SequenceShape & { id: string };
    /** Classes on the board, offered while typing. */
    classes: SequenceClass[];
    /** The free part of the board, in window coordinates. */
    area: { left: number; top: number; right: number; bottom: number };
    /** Returns false when the shape is no longer on the board. */
    onChange: (id: string, content: { title: string; text: string }) => boolean;
    onDelete: (id: string) => void;
    onClose: () => void;
}) {
    const panelRef = useRef<HTMLDivElement>(null);
    const textRef = useRef<HTMLTextAreaElement>(null);
    const listId = useId();
    const [title, setTitle] = useState(shape.title);
    const [text, setText] = useState(shape.text);
    const [caret, setCaret] = useState(shape.text.length);
    const [listOpen, setListOpen] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [gone, setGone] = useState(false);
    const sent = useRef({ title: shape.title, text: shape.text });
    const finished = useRef(false);

    const options = useMemo(() => (listOpen ? suggestions(text, caret, classes) : []), [listOpen, text, caret, classes]);
    // Before anything is typed nothing is chosen, so Enter still starts a new line
    const active = picked ?? (options.length > 0 && options[0].from < options[0].to ? 0 : -1);
    const problems = useMemo(() => {
        const caretLine = text.slice(0, caret).split("\n").length;
        return parseSequence(text).problems.filter(problem => problem.line !== caretLine);
    }, [text, caret]);

    /** Sends what was typed. False when there is no shape left to save to. */
    const flush = () => {
        if (finished.current || (sent.current.title === title && sent.current.text === text)) return true;
        if (onChange(shape.id, { title, text })) {
            sent.current = { title, text };
            return true;
        }
        finished.current = true;
        setGone(true);
        return false;
    };
    const close = () => { if (flush()) onClose(); };
    const remove = () => {
        finished.current = true;
        onDelete(shape.id);
        onClose();
    };

    const accept = ({ insert, from, to }: Suggestion) => {
        const field = textRef.current;
        if (!field) return;
        field.focus();
        field.setSelectionRange(from, to);
        // Unlike setting the value, this keeps the browser's own undo working
        if (!document.execCommand("insertText", false, insert)) {
            field.setRangeText(insert, from, to, "end");
            field.dispatchEvent(new Event("input", { bubbles: true }));
        }
    };

    const moveCaret = () => {
        const position = textRef.current?.selectionStart ?? 0;
        if (position === caret) return;
        setCaret(position);
        setListOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.isComposing) return;
        const act = (action: () => void) => { e.preventDefault(); action(); };
        if (e.target === textRef.current && options.length > 0 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
            if (e.key === "Escape") return act(() => setListOpen(false));
            if (e.key === "ArrowDown") return act(() => setPicked((active + 1) % options.length));
            if (e.key === "ArrowUp" && active !== -1) return act(() => setPicked((active - 1 + options.length) % options.length));
            if ((e.key === "Enter" || e.key === "Tab") && options[active]) return act(() => accept(options[active]));
        }
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) act(close);
        else if (e.key === "Enter" && e.target instanceof HTMLInputElement) act(() => textRef.current?.focus());
    };

    const latest = useRef({ flush, close, handleKeyDown, moveCaret });
    useEffect(() => { latest.current = { flush, close, handleKeyDown, moveCaret }; });

    useEffect(() => {
        const timer = setTimeout(() => latest.current.flush(), SAVE_DELAY);
        return () => clearTimeout(timer);
    }, [title, text]);

    useEffect(() => {
        const field = textRef.current;
        if (field) {
            field.focus();
            field.setSelectionRange(field.value.length, field.value.length);
            field.scrollTop = field.scrollHeight;
        }
        const handlePointerDown = (e: PointerEvent) => {
            if (!panelRef.current?.contains(e.target as Node)) latest.current.close();
        };
        window.addEventListener("pointerdown", handlePointerDown, true);
        return () => {
            window.removeEventListener("pointerdown", handlePointerDown, true);
            latest.current.flush();
        };
    }, []);

    // Keep typing away from the board's own shortcuts. React would hear these keys too late to stop them.
    useEffect(() => {
        const panel = panelRef.current;
        const handleKey = (e: KeyboardEvent) => {
            e.stopPropagation();
            if (e.type === "keydown") latest.current.handleKeyDown(e);
            else latest.current.moveCaret();
        };
        panel?.addEventListener("keydown", handleKey);
        panel?.addEventListener("keyup", handleKey);
        return () => {
            panel?.removeEventListener("keydown", handleKey);
            panel?.removeEventListener("keyup", handleKey);
        };
    }, []);

    useEffect(() => {
        document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
    }, [listId, active]);

    const width = Math.min(MAX_WIDTH, area.right - area.left - 2 * MARGIN);
    const style = {
        width,
        height: Math.min(MAX_HEIGHT, (area.bottom - area.top) * 0.4),
        left: area.left + (area.right - area.left - width) / 2,
        bottom: window.innerHeight - area.bottom + MARGIN
    };

    // In the body, so that it is above every floating button
    return createPortal(
        <div
            ref={panelRef}
            role="dialog"
            aria-label="Edit sequence diagram"
            style={style}
            className="fixed z-[80] flex flex-col gap-2 p-3 bg-white rounded-xl shadow-2xl border border-gray-200"
        >
            <div className="flex items-center gap-2">
                <input
                    value={title}
                    maxLength={MAX_SEQUENCE_TITLE}
                    onChange={e => setTitle(e.target.value)}
                    aria-label="Title"
                    placeholder="Title, like: A car parks"
                    className={`${fieldClasses} flex-1 min-w-0 px-2 py-1 text-base`}
                />
                <button onClick={remove} aria-label="Delete diagram" title="Delete diagram" className="p-2 rounded-md text-red-600 hover:bg-red-50">
                    <Trash2 className="w-4 h-4" />
                </button>
                <button onClick={close} className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium">
                    {gone ? "Close" : "Done"}
                </button>
            </div>

            {gone && <p role="alert" className="text-sm text-red-600">Someone deleted this, so your changes were not saved.</p>}

            <div className="flex flex-1 min-h-0 gap-3">
                <textarea
                    ref={textRef}
                    value={text}
                    maxLength={MAX_SEQUENCE_CHARS}
                    onChange={e => {
                        setText(e.target.value);
                        setCaret(e.target.selectionStart);
                        setListOpen(true);
                        setPicked(null);
                    }}
                    onClick={moveCaret}
                    onBlur={() => setListOpen(false)}
                    role="combobox"
                    aria-label="Steps, one per line"
                    aria-autocomplete="list"
                    aria-haspopup="listbox"
                    aria-expanded={options.length > 0}
                    aria-controls={options.length > 0 ? listId : undefined}
                    aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
                    wrap="off"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    placeholder="Gate -> ParkingLot: park(car) => spot is taken"
                    className={`${fieldClasses} flex-1 min-w-0 resize-none px-3 py-2 font-mono text-lg leading-7`}
                />
                {/* Beside the text rather than over it, so nothing being typed is hidden */}
                <div className="w-2/5 max-w-72 overflow-y-auto text-sm text-gray-600">
                    {options.length > 0 ? (
                        <>
                            <ul id={listId} role="listbox" aria-label="Suggestions">
                                {options.map((option, i) => (
                                    <li
                                        key={option.insert}
                                        id={`${listId}-${i}`}
                                        role="option"
                                        aria-selected={i === active}
                                        title={option.label}
                                        // Keeps the caret in the text
                                        onMouseDown={e => e.preventDefault()}
                                        onClick={() => accept(option)}
                                        className={`px-2 py-1 rounded cursor-pointer truncate font-mono text-base ${i === active ? "bg-indigo-600 text-white" : "text-gray-900 hover:bg-gray-100"}`}
                                    >
                                        {option.label}
                                    </li>
                                ))}
                            </ul>
                            <p className="px-2 pt-1">{active === -1 ? "Down arrow to choose" : "Tab or Enter to use, Esc to hide"}</p>
                        </>
                    ) : problems.length > 0 ? (
                        <ul aria-label="Lines that are not drawn" className="space-y-1">
                            {problems.map(({ line, message }) => <li key={line}><b>Line {line}:</b> {message}</li>)}
                        </ul>
                    ) : (
                        <>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                                {[["A -> B: go()", "call"], ["A --> B: value", "reply"], ["=> is taken", "what changed"]].map(([example, meaning]) => (
                                    <div key={example} className="contents">
                                        <dt className="font-mono text-gray-900">{example}</dt>
                                        <dd>{meaning}</dd>
                                    </div>
                                ))}
                            </dl>
                            <p className="pt-2">Esc or a click on the board saves and closes.</p>
                        </>
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}
