import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import type { UmlTarget } from "@/draw";
import { changedFields } from "@/draw/edits";
import {
    CLASS_KINDS, MAX_LABEL_LENGTH, MAX_LINE_LENGTH, MAX_MEMBERS, MAX_NAME_LENGTH, RELATIONS,
    type ClassContent, type ClassKind, type ConnectorContent, type Relation
} from "@/draw/uml";

const PANEL_WIDTH = 300;
const PANEL_HEIGHT = 400;

const toLines = (text: string) =>
    text.split("\n").map(line => line.trim().slice(0, MAX_LINE_LENGTH)).filter(Boolean).slice(0, MAX_MEMBERS);

const inputClasses = "rm-field w-full";
const labelClasses = "mb-1 block text-[13px] font-semibold text-muted";

/** Edits one class box or connector. Clicking anywhere else saves, Escape cancels. */
export function UmlEditor({ target, area, onSave, onDelete, onClose }: {
    target: UmlTarget;
    /** The free part of the board, in window coordinates. */
    area: { left: number; top: number; right: number; bottom: number };
    /** Gets only the fields that were changed here. Returns false when the shape is no longer on the board. */
    onSave: (id: string, content: Partial<ClassContent> | Partial<ConnectorContent>) => boolean;
    onDelete: (id: string) => void;
    onClose: () => void;
}) {
    const { shape } = target;
    const isClass = shape.type === "class";
    const panelRef = useRef<HTMLDivElement>(null);
    const firstFieldRef = useRef<HTMLInputElement>(null);
    const [gone, setGone] = useState(false);

    const [kind, setKind] = useState<ClassKind>(isClass ? shape.kind : "class");
    const [name, setName] = useState(isClass ? shape.name : "");
    const [fields, setFields] = useState(isClass ? shape.fields.join("\n") : "");
    const [methods, setMethods] = useState(isClass ? shape.methods.join("\n") : "");
    const [relation, setRelation] = useState<Relation>(isClass ? "association" : shape.relation);
    const [fromLabel, setFromLabel] = useState(isClass ? "" : shape.fromLabel ?? "");
    const [toLabel, setToLabel] = useState(isClass ? "" : shape.toLabel ?? "");

    const save = () => {
        const content = isClass
            ? { kind, name: name.trim() || shape.name, fields: toLines(fields), methods: toLines(methods) }
            : { relation, fromLabel: fromLabel.trim() || undefined, toLabel: toLabel.trim() || undefined };
        const changes = changedFields(shape, content);
        if (gone || Object.keys(changes).length === 0 || onSave(shape.id, changes)) onClose();
        else setGone(true);
    };

    const saveRef = useRef(save);
    useEffect(() => { saveRef.current = save; });

    useEffect(() => {
        firstFieldRef.current?.focus();
        firstFieldRef.current?.select();
        const handlePointerDown = (e: PointerEvent) => {
            if (!panelRef.current?.contains(e.target as Node)) saveRef.current();
        };
        window.addEventListener("pointerdown", handlePointerDown, true);
        return () => window.removeEventListener("pointerdown", handlePointerDown, true);
    }, []);

    // Keep typing away from the board's own shortcuts: undo, delete, space to pan, Escape
    useEffect(() => {
        const panel = panelRef.current;
        const handleKey = (e: KeyboardEvent) => {
            e.stopPropagation();
            if (e.type !== "keydown") return;
            if (e.key === "Escape") onClose();
            else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement)) saveRef.current();
        };
        panel?.addEventListener("keydown", handleKey);
        panel?.addEventListener("keyup", handleKey);
        return () => {
            panel?.removeEventListener("keydown", handleKey);
            panel?.removeEventListener("keyup", handleKey);
        };
    }, [onClose]);

    const style = window.innerWidth < 768 ? undefined : {
        width: PANEL_WIDTH,
        // Right of the click, or left of it when there is no room
        left: Math.max(area.left, target.clientX + 24 + PANEL_WIDTH <= area.right
            ? target.clientX + 24
            : Math.min(target.clientX - 24, area.right) - PANEL_WIDTH),
        top: Math.max(area.top, Math.min(target.clientY - 24, area.bottom - PANEL_HEIGHT))
    };

    // In the room rather than the board, so that it is above everything and gets the colors of the room
    return createPortal(
        <div
            ref={panelRef}
            role="dialog"
            aria-label={isClass ? "Edit class" : "Edit connector"}
            style={style}
            className={`rm-float fixed z-[80] max-h-[80vh] space-y-3 overflow-y-auto p-4 ${style ? "" : "inset-x-2 bottom-2"}`}
        >
            {isClass ? (
                <>
                    <div className="flex gap-2">
                        <label className="flex-1">
                            <span className={labelClasses}>Name</span>
                            <input ref={firstFieldRef} value={name} maxLength={MAX_NAME_LENGTH} onChange={e => setName(e.target.value)} className={inputClasses} />
                        </label>
                        <label>
                            <span className={labelClasses}>Kind</span>
                            <select value={kind} onChange={e => setKind(e.target.value as ClassKind)} className={inputClasses}>
                                {CLASS_KINDS.map(k => <option key={k.kind} value={k.kind}>{k.name}</option>)}
                            </select>
                        </label>
                    </div>
                    <label className="block">
                        <span className={labelClasses}>{kind === "enum" ? "Values, one per line" : "Fields, one per line"}</span>
                        <textarea
                            value={fields} rows={4} spellCheck={false} onChange={e => setFields(e.target.value)}
                            placeholder={kind === "enum" ? "ACTIVE" : "- capacity: int"} className={`${inputClasses} font-mono`}
                        />
                    </label>
                    <label className="block">
                        <span className={labelClasses}>Methods, one per line</span>
                        <textarea
                            value={methods} rows={4} spellCheck={false} onChange={e => setMethods(e.target.value)}
                            placeholder="+ park(v: Vehicle): Ticket" className={`${inputClasses} font-mono`}
                        />
                    </label>
                </>
            ) : (
                <>
                    <label className="block">
                        <span className={labelClasses}>Relationship</span>
                        <select value={relation} onChange={e => setRelation(e.target.value as Relation)} className={inputClasses}>
                            {RELATIONS.map(r => <option key={r.relation} value={r.relation}>{r.name}</option>)}
                        </select>
                    </label>
                    <div className="flex gap-2">
                        <label className="flex-1">
                            <span className={labelClasses}>Start label</span>
                            <input ref={firstFieldRef} value={fromLabel} maxLength={MAX_LABEL_LENGTH} placeholder="1" onChange={e => setFromLabel(e.target.value)} className={inputClasses} />
                        </label>
                        <label className="flex-1">
                            <span className={labelClasses}>End label</span>
                            <input value={toLabel} maxLength={MAX_LABEL_LENGTH} placeholder="0..*" onChange={e => setToLabel(e.target.value)} className={inputClasses} />
                        </label>
                    </div>
                </>
            )}

            {gone && <p role="alert" className="text-sm text-warn">Someone deleted this, so your changes were not saved.</p>}

            <div className="flex justify-between">
                <button type="button" onClick={() => { onDelete(shape.id); onClose(); }} className="rm-icon -ml-2 px-2 text-warn"><Trash2 /> Delete</button>
                <button type="button" onClick={save} className="rm-btn rm-btn-main">{gone ? "Close" : "Done"}</button>
            </div>
        </div>,
        document.getElementById("room")!
    );
}
