import { CLASS_KINDS, RELATIONS, type ClassKind, type Relation } from "@/draw/uml";

/** Beside the tools: which kind of box or connector comes next. */
export function UmlOptions({ tool, classKind, onClassKind, relation, onRelation }: {
    tool: "class" | "connector";
    classKind: ClassKind;
    onClassKind: (kind: ClassKind) => void;
    relation: Relation;
    onRelation: (relation: Relation) => void;
}) {
    const options = tool === "class"
        ? CLASS_KINDS.map(k => ({ name: k.name, active: k.kind === classKind, select: () => onClassKind(k.kind) }))
        : RELATIONS.map(r => ({ name: r.name, active: r.relation === relation, select: () => onRelation(r.relation) }));
    const hint = tool === "class"
        ? "Click to place a box. Click a box to edit it."
        : RELATIONS.find(r => r.relation === relation)?.hint;

    return (
        <div className="rm-float absolute left-3 top-3 z-10 max-w-[calc(100%-24px)] p-1">
            <div className="no-scrollbar flex overflow-x-auto">
                {options.map(option => (
                    <button key={option.name} type="button" onClick={option.select} aria-pressed={option.active} className="rm-tab">{option.name}</button>
                ))}
            </div>
            <p className="px-3 pb-1 pt-1.5 text-[13px] text-muted">{hint}</p>
        </div>
    );
}
