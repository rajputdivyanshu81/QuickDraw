import { CLASS_KINDS, RELATIONS, type ClassKind, type Relation } from "@/draw/uml";

/** Second bar next to the toolbar: which kind of box or connector comes next. */
export function UmlOptions({ tool, classKind, onClassKind, relation, onRelation, vertical }: {
    tool: "class" | "connector";
    classKind: ClassKind;
    onClassKind: (kind: ClassKind) => void;
    relation: Relation;
    onRelation: (relation: Relation) => void;
    vertical: boolean;
}) {
    const options = tool === "class"
        ? CLASS_KINDS.map(k => ({ name: k.name, active: k.kind === classKind, select: () => onClassKind(k.kind) }))
        : RELATIONS.map(r => ({ name: r.name, active: r.relation === relation, select: () => onRelation(r.relation) }));
    const hint = tool === "class"
        ? "Click to place a box. Click a box to edit it."
        : RELATIONS.find(r => r.relation === relation)?.hint;

    return (
        <div className={`fixed z-50 bg-white/90 backdrop-blur-sm shadow-xl rounded-2xl border border-gray-200 p-1.5 ${vertical
            ? "right-20 top-1/2 -translate-y-1/2"
            : "bottom-[164px] left-20 right-2 md:bottom-auto md:top-20 md:left-1/2 md:right-auto md:-translate-x-1/2"}`}>
            <div className={`flex gap-1 ${vertical ? "flex-col" : "overflow-x-auto no-scrollbar"}`}>
                {options.map(option => (
                    <button
                        key={option.name}
                        onClick={option.select}
                        aria-pressed={option.active}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${option.active ? "bg-indigo-100 text-indigo-700" : "text-gray-600 hover:bg-gray-100"}`}
                    >
                        {option.name}
                    </button>
                ))}
            </div>
            <p className={`px-2.5 pt-1 text-[11px] text-gray-500 ${vertical ? "w-32" : ""}`}>{hint}</p>
        </div>
    );
}
