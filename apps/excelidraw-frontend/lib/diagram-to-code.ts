/**
 * Turns the class diagram on a board into class outlines: signatures, no logic.
 *
 * Three steps: read what people typed into boxes, settle everything that inheritance
 * affects, then write it out in one language. Members that override each other share
 * one Signature object, so a class can never disagree with its interface.
 */
import type { CodeLanguage } from "@repo/common/code";
import type { Shape } from "../draw/shapes";
import type { ClassKind } from "../draw/uml";

type Target = "java" | "python" | "cpp" | "typescript" | "text";
type Visibility = "public" | "package" | "protected" | "private";

/** `known` is a type every language has its own word for, `box` one from the board. */
type TypeRef = { name: string; args: (TypeRef | null)[]; known?: KnownType; box?: Box };
type Typed = { name: string; type: TypeRef | null };
type Field = Typed & { base: string; visibility?: Visibility; isStatic: boolean };
type Signature = { base: string; name: string; params: Typed[]; returns: TypeRef | null; visibility: Visibility; isStatic: boolean };
type Method = { owner: Box; signature: Signature; isAbstract: boolean; line: string };
type Constructor = { params: Typed[]; visibility: Visibility; line: string };
type Box = {
    kind: ClassKind;
    /** The name as typed, joined into one word. */
    label: string;
    /** The same, but valid and unique in this language. */
    name: string;
    typeParams: string[];
    parents: Box[];
    values: string[];
    fields: Field[];
    constructors: Constructor[];
    methods: Method[];
    notes: string[];
};

// $1 and $2 are the type arguments. `boxed` is what Java needs inside List<...>.
type KnownType = Record<Target, string> & { words: string; boxed?: string };
const KNOWN_TYPES: KnownType[] = [
    { words: "int integer short byte uint unsigned unsignedint sizet int32", text: "int", java: "int", boxed: "Integer", python: "int", cpp: "int", typescript: "number" },
    { words: "long longlong longint int64 bigint", text: "long", java: "long", boxed: "Long", python: "int", cpp: "long long", typescript: "number" },
    { words: "double float number real", text: "double", java: "double", boxed: "Double", python: "float", cpp: "double", typescript: "number" },
    { words: "decimal bigdecimal", text: "Decimal", java: "BigDecimal", python: "Decimal", cpp: "double", typescript: "number" },
    { words: "bool boolean", text: "bool", java: "boolean", boxed: "Boolean", python: "bool", cpp: "bool", typescript: "boolean" },
    { words: "char character", text: "char", java: "char", boxed: "Character", python: "str", cpp: "char", typescript: "string" },
    { words: "string str text varchar", text: "string", java: "String", python: "str", cpp: "std::string", typescript: "string" },
    { words: "uuid", text: "UUID", java: "UUID", python: "str", cpp: "std::string", typescript: "string" },
    { words: "date", text: "Date", java: "Date", python: "datetime", cpp: "std::chrono::system_clock::time_point", typescript: "Date" },
    { words: "datetime localdatetime localdate timestamp instant time", text: "DateTime", java: "LocalDateTime", python: "datetime", cpp: "std::chrono::system_clock::time_point", typescript: "Date" },
    { words: "void none null unit", text: "void", java: "void", python: "None", cpp: "void", typescript: "void" },
    { words: "any object unknown", text: "any", java: "Object", python: "Any", cpp: "void*", typescript: "unknown" },
    { words: "list arraylist linkedlist vector array collection iterable sequence", text: "List<$1>", java: "List<$1>", python: "list[$1]", cpp: "std::vector<$1>", typescript: "$1[]" },
    { words: "set hashset treeset linkedhashset unorderedset", text: "Set<$1>", java: "Set<$1>", python: "set[$1]", cpp: "std::unordered_set<$1>", typescript: "Set<$1>" },
    { words: "queue deque arraydeque blockingqueue", text: "Queue<$1>", java: "Queue<$1>", python: "deque[$1]", cpp: "std::queue<$1>", typescript: "$1[]" },
    { words: "priorityqueue heap minheap maxheap", text: "PriorityQueue<$1>", java: "PriorityQueue<$1>", python: "list[$1]", cpp: "std::priority_queue<$1>", typescript: "$1[]" },
    { words: "stack", text: "Stack<$1>", java: "Stack<$1>", python: "list[$1]", cpp: "std::stack<$1>", typescript: "$1[]" },
    { words: "map hashmap treemap linkedhashmap concurrenthashmap unorderedmap dict dictionary record hashtable", text: "Map<$1, $2>", java: "Map<$1, $2>", python: "dict[$1, $2]", cpp: "std::unordered_map<$1, $2>", typescript: "Map<$1, $2>" },
    { words: "optional", text: "Optional<$1>", java: "Optional<$1>", python: "$1 | None", cpp: "std::optional<$1>", typescript: "$1 | null" }
];
const KNOWN = new Map(KNOWN_TYPES.flatMap(type => type.words.split(" ").map(word => [word, type] as const)));
const known = (word: string, ...args: (TypeRef | null)[]): TypeRef => ({ name: word, args, known: KNOWN.get(word)! });
const ANY = known("any");

const words = (text: string) => new Set(text.split(" "));
const KEYWORDS: Record<Target, Set<string>> = {
    java: words("abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _"),
    python: words("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield self abstractmethod staticmethod auto mro"),
    cpp: words("alignas alignof and and_eq asm auto bitand bitor bool break case catch char char8_t char16_t char32_t class co_await co_return co_yield compl concept const consteval constexpr constinit const_cast continue decltype default delete do double dynamic_cast else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected public register reinterpret_cast requires return short signed sizeof static static_assert static_cast struct switch template this thread_local throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while xor xor_eq std NULL EOF assert errno stdin stdout stderr linux unix"),
    typescript: words("break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with implements interface let package private protected public static yield await arguments eval undefined NaN Infinity"),
    text: new Set()
};
/** Library names the generated code uses, so a box cannot have them. */
const LIBRARY_NAMES: Record<Target, Set<string>> = {
    java: words("Object String Integer Long Double Boolean Character Override UnsupportedOperationException LocalDateTime BigDecimal"),
    python: words("ABC Enum Any Decimal NotImplementedError"),
    cpp: words("FILE"),
    typescript: words("Object Map Set Date Error Array"),
    text: new Set()
};
const JAVA_FINAL_METHODS = words("getClass notify notifyAll wait finalize");
const JAVA_ENUM_METHODS = words("values valueOf name ordinal compareTo equals hashCode clone getDeclaringClass describeConstable");
const TS_STATIC_NAMES = words("name length prototype caller arguments");

const NOT_IMPLEMENTED = "not implemented";
const VISIBILITY_ORDER: Visibility[] = ["public", "package", "protected", "private"];
const MARKS: Record<Visibility, string> = { public: "+", package: "~", protected: "#", private: "-" };
const PRIMITIVE = /^(int|integer|float|double|bool|boolean|string|str|char|long|void)$/i;

/**
 * Text from the board that ends up in a line comment. A backslash could end the
 * comment: Java reads \u000a as a new line, and C++ joins lines on a trailing one,
 * which it also accepts written as two question marks and a slash.
 */
const commentText = (text: string) =>
    text.replace(/\\/g, "/").replace(/\?+/g, "?").replace(/[\s\p{C}]+/gu, " ").trim();

const capitalize = (word: string) => word.replace(/^./u, c => c.toUpperCase());
/** ParkingSpot becomes parkingSpot, ATM becomes atm. */
const decapitalize = (word: string) => word.replace(/^\p{Lu}+(?=\p{Lu}\p{Ll})|^\p{Lu}+/u, start => start.toLowerCase());
/** getFee becomes get_fee, MAX_SIZE stays. */
const toSnake = (word: string) => !/\p{Ll}/u.test(word) ? word :
    word.replace(/([\p{Ll}\p{Nd}])(\p{Lu})/gu, "$1_$2").replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1_$2").toLowerCase();
const plural = (word: string) =>
    /(s|x|ch|sh)$/i.test(word) ? `${word}es` : /[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;
/** How names are compared, so that "Parking Lot", "parkingLot" and "parking_lot" are the same. */
const nameKey = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");

/** Makes one identifier from free text. Empty when there is no letter or digit in it. */
function identifier(text: string, style: "Pascal" | "camel" | "snake"): string {
    if (!nameKey(text)) return "";
    const parts = text.normalize("NFKC").match(style === "Pascal" ? /[\p{L}\p{Nd}\p{Mn}\p{Mc}]+/gu : /[\p{L}\p{Nd}\p{Mn}\p{Mc}_]+/gu) ?? [];
    const name = style === "Pascal" ? parts.map(capitalize).join("")
        : style === "snake" ? parts.join("_")
        : parts.map((part, i) => i ? capitalize(part) : part).join("");
    return name.replace(/^_+/, "_").replace(/^(?![\p{L}_])/u, "_");
}

/** Splits where the separator is not inside brackets. */
function splitOutside(text: string, separator: string): string[] {
    const parts = [""];
    let depth = 0;
    for (const char of text) {
        if ("(<[{".includes(char)) depth++;
        else if (")>]}".includes(char)) depth = Math.max(0, depth - 1);
        if (char === separator && depth === 0) parts.push("");
        else parts[parts.length - 1] += char;
    }
    return parts.map(part => part.trim()).filter(Boolean);
}

/** Reads the marks and modifiers in front of a member: "- static final int x" leaves "int x". */
function readLine(raw: string) {
    let isStatic = false;
    let isAbstract = false;
    let visibility: Visibility | undefined;
    const useWord = (word: string) => {
        if (/static/.test(word)) isStatic = true;
        if (/abstract/.test(word)) isAbstract = true;
    };
    let text = raw.replace(/\s+/g, " ").replace(/\/\/.*$/, "")
        .replace(/\{[^}]*\}|<<[^>]*>>|«[^»]*»/g, marker => { useWord(marker); return " "; })
        .replace(/\.{3}|…/g, " ").replace(/\s+(?=[<[(])/g, "").trim().replace(/;$/, "");
    text = text.replace(/^[•*·]\s*/, "").replace(/^([+\-–—−#~])\s*/, (_, mark: string) => {
        visibility = mark === "+" ? "public" : mark === "#" ? "protected" : mark === "~" ? "package" : "private";
        return "";
    });
    for (;;) {
        const match = /^(public|private|protected|static|abstract|virtual|override|async|def|func|function|const|readonly|final|default|let|var|val) (?=\S)/.exec(text);
        if (!match) break;
        const word = match[1]!;
        const rest = text.slice(match[0].length);
        // "final price: double" and "- private key" are names, "final double price" has a modifier
        const mayBeName = /^(final|default|let|var|val)$/.test(word) || (visibility && /^p/.test(word));
        if (mayBeName && splitOutside(rest.split(/[:(=]/)[0]!, " ").length < 2) break;
        if (word === "public" || word === "private" || word === "protected") visibility ??= word;
        useWord(word);
        text = rest;
    }
    return { text: text.replace(/^<[^>]*>\s*/, ""), visibility, isStatic, isAbstract };
}

function targetFor(language: CodeLanguage): Target {
    switch (language) {
        case "java":
        case "python":
        case "cpp":
        case "typescript":
            return language;
        default:
            return "text";
    }
}

/** Returns "" when there are no classes on the board. */
export function diagramToCode(shapes: Shape[], language: CodeLanguage): string {
    const target = targetFor(language);
    const boxes = readBoxes(shapes, target);
    if (boxes.length === 0) return "";
    const ordered = parentsFirst(boxes);
    settleMembers(ordered, target);
    return RENDERERS[target](ordered);
}

// ---- Step 1: read the board ----

function readBoxes(shapes: Shape[], target: Target): Box[] {
    const byId = new Map<string, Box>();
    const byName = new Map<string, Box>();
    const takenNames = new Set<string>();
    const sources: { box: Box; fields: string[]; methods: string[] }[] = [];

    for (const shape of shapes) {
        if (shape.type !== "class") continue;
        const generic = /^([^<]+)<(.*)>\s*$/.exec(shape.name);
        const typedName = generic ? generic[1]! : shape.name;
        const label = identifier(typedName, "Pascal") || "Unnamed";
        const base = KEYWORDS[target].has(label) || LIBRARY_NAMES[target].has(label) ? `${label}_` : label;
        let name = base;
        // Capitals are ignored: Java writes one file per class, and Windows cannot hold Car and CAR
        for (let n = 2; takenNames.has(name.toLowerCase()); n++) name = `${base}${n}`;
        takenNames.add(name.toLowerCase());

        const box: Box = {
            kind: shape.kind, label, name, parents: [], values: [], fields: [], constructors: [], methods: [],
            typeParams: generic ? splitOutside(generic[2]!, ",").map(nameKey) : [],
            notes: generic ? [`${shape.name} on the board`] : []
        };
        byId.set(shape.id, box);
        if (nameKey(typedName) && !byName.has(nameKey(typedName))) byName.set(nameKey(typedName), box);
        sources.push({ box, fields: shape.fields, methods: shape.methods });
    }

    const boxes = sources.map(source => source.box);
    const boxNames = new Set(boxes.map(box => box.name));
    const byPlural = new Map([...byName].map(([key, box]) => [plural(key), box] as const));
    for (const { box, fields, methods } of sources) {
        new MemberReader(box, target, byName, byPlural, boxNames).read(fields, methods);
    }

    for (const shape of shapes) {
        if (shape.type !== "connector") continue;
        const from = byId.get(shape.fromId);
        const to = byId.get(shape.toId);
        if (!from || !to) continue;
        if (shape.relation === "inheritance" || shape.relation === "implementation") addParent(from, to, target);
        else if (shape.relation !== "dependency") addPart(from, to, isMany(shape.toLabel ?? ""), target, boxNames);
    }
    for (const box of boxes) {
        if (target !== "python" && target !== "cpp") continue;
        // Python and C++ reject or warn about a base that another base already has
        box.parents = box.parents.filter(p => !box.parents.some(other => other !== p && ancestorsOf(other).includes(p)));
    }
    return boxes;
}

/** Reads the lines typed into one box. */
class MemberReader {
    constructor(
        private box: Box, private target: Target, private byName: Map<string, Box>,
        private byPlural: Map<string, Box>, private boxNames: Set<string>
    ) {}

    read(fields: string[], methods: string[]) {
        const { box } = this;
        for (const raw of fields) {
            if (box.kind === "enum") this.readValues(raw);
            else if (box.kind === "interface") box.notes.push(`${raw} (an interface has no fields)`);
            else this.readFields(raw);
        }
        for (const raw of methods) this.readMethod(raw);
    }

    private readValues(raw: string) {
        for (const part of splitOutside(raw, ",")) {
            // "code: int" is a field of the enum, not one of its values
            const base = /:\s*\p{L}/u.test(part) ? "" : identifier(part.replace(/^[+\-–—−#~•*]\s*/, "").split(/[(=:;]| - /)[0]!, "snake");
            const word = KEYWORDS[this.target].has(base) ? `${base}_` : base;
            // Python keeps _name_ for itself
            const name = this.target === "python" ? word.replace(/^_(.*?)_+$/, "_$1") : word;
            if (!name) this.box.notes.push(part);
            else if (!this.box.values.includes(name)) this.box.values.push(name);
        }
    }

    private readFields(raw: string) {
        const { text, visibility, isStatic } = readLine(raw);
        let found = false;
        for (const part of splitOutside(text, ",")) {
            const { name, type } = this.typed(part);
            if (!name) continue;
            found = true;
            const same = this.box.fields.some(field => field.base === name && typeKey(field.type) === typeKey(type));
            if (!same) this.box.fields.push({ base: name, name, type, visibility, isStatic });
        }
        if (!found) this.box.notes.push(raw);
    }

    private readMethod(raw: string) {
        const { box } = this;
        const line = readLine(raw);
        const open = line.text.indexOf("(");
        let close = open;
        for (let depth = 0; open >= 0 && close < line.text.length; close++) {
            if (line.text[close] === "(") depth++;
            else if (line.text[close] === ")" && --depth === 0) break;
        }
        const head = open < 0 ? line.text : line.text.slice(0, open);
        const params = open < 0 ? [] : this.params(line.text.slice(open + 1, close));
        const tail = (open < 0 ? "" : line.text.slice(close + 1))
            .replace(/=\s*0\s*$|\bthrows\b.*$|\b(const|override|noexcept)\b/g, "").trim().replace(/^(:|->|=>)\s*/, "");
        const visibility = box.kind === "interface" ? "public" : line.visibility ?? "public";

        // Capitals matter here: Move(to) is the constructor of Move, move(to) is a method
        if (/^(__init__|constructor)$/.test(head) || (!tail && open >= 0 && identifier(head, "camel") === box.label)) {
            if (box.kind === "class" || box.kind === "abstract") box.constructors.push({ params, visibility, line: raw });
            else box.notes.push(raw);
            return;
        }
        const isOneWord = !/[ :]/.test(head);
        const { name, type } = isOneWord ? this.named(head, null) : this.typed(head);
        if (!name) {
            box.notes.push(raw);
            return;
        }
        const isListed = box.methods.some(({ signature: s }) => s.base === name && s.params.length === params.length
            && s.params.every((p, i) => p.name === params[i]!.name && typeKey(p.type) === typeKey(params[i]!.type)));
        if (isListed) return;
        const returns = this.type(tail, true) ?? (isOneWord ? null : type);
        box.methods.push({
            owner: box, line: raw,
            isAbstract: box.kind === "interface" || (box.kind === "abstract" && (line.isAbstract || /=\s*0\s*$/.test(line.text))),
            signature: { base: name, name, params, returns, visibility, isStatic: line.isStatic && box.kind !== "interface" }
        });
    }

    private params(text: string): Typed[] {
        const params: Typed[] = [];
        const parts = splitOutside(text, ",");
        if (/^(self|this|cls)\b/.test(parts[0] ?? "")) parts.shift();
        for (const part of parts) {
            const { name, type } = this.typed(readLine(part).text);
            if (!name) continue;
            const base = KEYWORDS[this.target].has(name) ? `${name}_` : name;
            let unique = base;
            for (let n = 2; params.some(p => p.name === unique); n++) unique = `${base}${n}`;
            params.push({ name: unique, type });
        }
        return params;
    }

    /** Reads "capacity: int", "int capacity", "capacity int", "Vehicle" or just "capacity". */
    private typed(text: string): Typed {
        const line = splitOutside(text, "=")[0] ?? "";
        const colon = /^([^:]*):(?!:)(.*)$/.exec(line);
        if (colon) return this.named(colon[1]!, this.type(colon[2]!));

        const parts = splitOutside(line, " ");
        const whole = parts.join(" ");
        if (this.isType(whole)) return this.named("", this.type(whole));
        if (parts.length > 1) {
            const last = parts[parts.length - 1]!;
            const start = parts.slice(0, -1).join(" ");
            // "Money price" is a type and a name, "Parking Fee" is only a name
            const isUnknownType = /^\p{Lu}[\p{L}\p{N}_]*[&*?]*$/u.test(start) && !/^\p{Lu}/u.test(last);
            if (this.isType(start) || isUnknownType) return this.named(last, this.type(start));
            if (this.isType(last)) return this.named(start, this.type(last));
        }
        return this.named(whole, null);
    }

    private named(text: string, given: TypeRef | null): Typed {
        const hint = this.byName.get(nameKey(text)) ?? this.byPlural.get(nameKey(text));
        const hintType: TypeRef | null = hint ? { name: hint.name, args: [], box: hint } : null;
        let type = given;
        // "spots" and "spots: List" next to a box called Spot
        if (!type && hintType) type = this.byName.has(nameKey(text)) ? hintType : known("list", hintType);
        else if (type?.known && type.args.length === 1 && !type.args[0]) type = { ...type, args: [hintType] };

        let name = this.target === "python" ? toSnake(identifier(text, "snake")) : identifier(text, "camel");
        if (!name && type) name = this.nameFor(type);
        return { name: besideClasses(name, this.boxNames), type };
    }

    private nameFor(type: TypeRef): string {
        const item = type.known && type.args.length === 1 ? type.args[0] : null;
        if (item) return item.args.length > 0 ? "values" : plural(this.nameFor(item));
        if (type.known) return "value";
        return this.target === "python" ? toSnake(decapitalize(type.name)) : decapitalize(type.name);
    }

    /** True only when it cannot be a plain name: "date" and "number" are common field names. */
    private isType(text: string): boolean {
        const bare = text.replace(/^const /, "").replace(/[&*?\s]+$/, "");
        return PRIMITIVE.test(bare) || /^(unsigned( int)?|long (long|int))$/.test(bare) || /^[\p{L}\w.:]+[<[].*[>\]]$/u.test(bare)
            || /^\w+(::\w+)+$/.test(bare) || (/^\p{Lu}/u.test(bare) && this.byName.has(nameKey(bare)));
    }

    /** Null when nothing was typed. Text that is not a type becomes "any". */
    private type(text: string, allowVoid = false): TypeRef | null {
        const bare = text.replace(/\b(const|final|readonly) /g, "").replace(/^\?\s*(extends|super) /, "").trim();
        if (!bare) return null;
        const optional = /^(.+?)(?:\s*\?|\s*\|\s*(?:null|undefined|None))$/.exec(bare);
        if (optional) return known("optional", this.type(optional[1]!));
        if (/^char\s*\*$/.test(bare)) return known("string");
        if (/[&*]$/.test(bare)) return this.type(bare.slice(0, -1), allowVoid);
        const array = /^(.+)\[\s*\d*\s*\]$/.exec(bare);
        if (array) return known("list", this.type(array[1]!));
        const listOf = /^(?:list|array|collection) of (.+)$/i.exec(bare);
        if (listOf) {
            const box = this.byPlural.get(nameKey(listOf[1]!));
            return known("list", box ? { name: box.name, args: [], box } : this.type(listOf[1]!));
        }

        const generic = /^([^<[]+)[<[](.*)[>\]]$/.exec(bare);
        const head = (generic ? generic[1]! : bare).trim();
        if (!/^[\p{L}\p{M}\p{N}_.:\s-]+$/u.test(head)) return ANY;
        const label = head.split(/[.:]+/).pop()!;
        const key = nameKey(label);
        if (!key || this.box.typeParams.includes(key)) return ANY;
        const args = generic ? splitOutside(generic[2]!, ",").map(arg => this.type(arg)) : [];

        const found = this.byName.get(key);
        // List<Spot> is the library type, even next to a box called List
        const box = found && args.length > 0 && found.typeParams.length === 0 && KNOWN.has(key) ? undefined : found;
        // Lower case "string" is always the built-in type, even next to a box called String
        if (box && !(PRIMITIVE.test(label) && label === label.toLowerCase())) return { name: box.name, args: [], box };
        const type = KNOWN.get(key);
        if (type) {
            if (type.text === "void" && !allowVoid) return null;
            const count = type.text.includes("$2") ? 2 : type.text.includes("$1") ? 1 : 0;
            return { name: key, known: type, args: Array.from({ length: count }, (_, i) => args[i] ?? null) };
        }
        const name = identifier(label, /[\s-]/.test(label) ? "Pascal" : "camel");
        return { name: KEYWORDS[this.target].has(name) ? `${name}_` : name, args };
    }
}

/** In C++ a member called Vehicle would hide the class. */
function besideClasses(name: string, boxNames: Set<string>): string {
    if (!boxNames.has(name)) return name;
    return boxNames.has(decapitalize(name)) ? `${name}_` : decapitalize(name);
}

function typeKey(type: TypeRef | null): string {
    if (!type) return "";
    return `${type.known?.text ?? type.name}<${type.args.map(typeKey).join()}>`;
}

const mentions = (type: TypeRef | null, box: Box): boolean =>
    !!type && (type.box === box || type.args.some(arg => mentions(arg, box)));

/** "*", "0..*", "1..n", "2..5", "4" and "many" are; "1" and "0..1" are not. */
function isMany(label: string): boolean {
    if (/[*+]|\b(many|n|m)\b/i.test(label)) return true;
    return Number(label.match(/\d+/g)?.pop() ?? 1) > 1;
}

function addPart(from: Box, to: Box, many: boolean, target: Target, boxNames: Set<string>) {
    if (from.kind === "interface" || from.kind === "enum") {
        from.notes.push(`Has ${to.name}`);
        return;
    }
    if (from.fields.some(field => mentions(field.type, to))) return;
    const single = target === "python" ? toSnake(decapitalize(to.name)) : decapitalize(to.name);
    const name = besideClasses(many ? plural(single) : single, boxNames);
    const type: TypeRef = { name: to.name, args: [], box: to };
    from.fields.push({ base: name, name, type: many ? known("list", type) : type, isStatic: false });
}

function addParent(child: Box, parent: Box, target: Target) {
    if (child === parent || child.parents.includes(parent)) return;
    const isClass = (box: Box) => box.kind !== "interface";
    const reason = child.kind === "enum" || parent.kind === "enum" ? "not possible with an enum"
        : ancestorsOf(parent).includes(child) ? "that would be a cycle"
        : !isClass(child) && isClass(parent) ? "an interface cannot extend a class"
        : (target === "java" || target === "typescript") && isClass(parent) && child.parents.some(isClass) ? "only one parent class is allowed"
        : null;
    if (reason) child.notes.push(`Also extends ${parent.name} on the board (${reason})`);
    else child.parents.push(parent);
}

/** Nearest first. */
function ancestorsOf(box: Box): Box[] {
    const found = new Set(box.parents);
    for (const ancestor of found) ancestor.parents.forEach(parent => found.add(parent));
    return [...found];
}

function parentsFirst(boxes: Box[]): Box[] {
    const ordered = new Set(boxes.filter(box => box.kind === "enum"));
    const visit = (box: Box) => {
        if (ordered.has(box)) return;
        box.parents.forEach(visit);
        ordered.add(box);
    };
    boxes.forEach(visit);
    return [...ordered];
}

// ---- Step 2: settle what inheritance affects ----

function settleMembers(boxes: Box[], target: Target) {
    const ancestors = new Map(boxes.map(box => [box, ancestorsOf(box)] as const));
    const families = new Map(boxes.map(box => [box, boxes.filter(b => b === box || ancestors.get(b)!.includes(box))] as const));
    /** The box and everything below it. */
    const family = (box: Box) => families.get(box)!;

    for (const box of boxes) {
        shareSignatures(boxes, [...ancestors.get(box)!].reverse().concat(box));
        inheritFields(box, ancestors.get(box)!);
        // A child could not call it
        if (family(box).length > 1) {
            box.constructors.forEach(c => { if (c.visibility === "private") c.visibility = "protected"; });
        }
    }
    for (const box of boxes) {
        box.methods = box.methods.filter((method, i) => box.methods.findIndex(m => m.signature === method.signature) === i);
    }
    for (const box of boxes) {
        for (const method of box.methods) {
            const { signature } = method;
            // An abstract class only gets abstract methods that a child also lists
            if (box.kind === "abstract" && family(box).some(b => b !== box && b.methods.some(m => m.signature === signature))) method.isAbstract = true;
            if (signature.isStatic) method.isAbstract = false;
            if (method.isAbstract && signature.visibility === "private") signature.visibility = "protected";
        }
    }
    for (const box of boxes) addStubs(box, ancestors, target);
    if (target === "java") boxes.forEach(box => box.methods.forEach(m => fitJavaObject(m.signature)));
    nameMembers(boxes, family, target);
    if (target === "java" || target === "cpp") boxes.forEach(addConstructor);
}

/** Finds methods in a class and its ancestors that are the same one, and makes them share a signature. */
function shareSignatures(all: Box[], lineage: Box[]) {
    const seen: Method[] = [];
    for (const method of lineage.flatMap(box => box.methods)) {
        const { base, params } = method.signature;
        const others = seen.filter(m => m.owner !== method.owner && m.signature.base === base);
        seen.push(method);
        if (others.some(m => m.signature === method.signature)) continue;

        const isOnlyOne = (m: Method) => m.owner.methods.filter(other => other.signature.base === base).length === 1;
        const fits = (m: Method, sameType: (a: TypeRef | null, b: TypeRef | null) => boolean) =>
            m.signature.params.length === params.length && params.every((p, i) => sameType(p.type, m.signature.params[i]!.type));
        const match = others.find(m => fits(m, (a, b) => typeKey(a) === typeKey(b)))
            ?? others.find(m => fits(m, (a, b) => !a || !b || typeKey(a) === typeKey(b)))
            // "park()" is often short for the "park(v: Vehicle)" in the other box
            ?? others.find(m => (!params.length || !m.signature.params.length) && isOnlyOne(m) && isOnlyOne(method));
        if (!match) continue;

        const [kept, dropped] = [match.signature, method.signature];
        const [longer, shorter] = kept.params.length < dropped.params.length ? [dropped, kept] : [kept, dropped];
        kept.params = longer.params.map((p, i) => ({ ...p, type: p.type ?? shorter.params[i]?.type ?? null }));
        kept.returns ??= dropped.returns;
        kept.isStatic = kept.isStatic && dropped.isStatic;
        const visibility = VISIBILITY_ORDER.find(v => v === kept.visibility || v === dropped.visibility)!;
        kept.visibility = visibility === "private" ? "protected" : visibility;
        for (const box of all) {
            for (const m of box.methods) if (m.signature === dropped) m.signature = kept;
        }
    }
}

/** A field the parent also lists is the parent's field, so the child has to be able to see it. */
function inheritFields(box: Box, ancestors: Box[]) {
    const inherited = ancestors.flatMap(ancestor => ancestor.fields);
    box.fields = box.fields.filter(field => {
        const same = inherited.find(f => f.base === field.base && (!f.type || !field.type || typeKey(f.type) === typeKey(field.type)));
        if (!same) return true;
        same.type ??= field.type;
        if (same.visibility !== "public") same.visibility = "protected";
        return false;
    });
}

/** Adds the methods a class has to have because of its interfaces and abstract parents. */
function addStubs(box: Box, ancestors: Map<Box, Box[]>, target: Target) {
    // TypeScript wants an abstract class to repeat the methods of its interfaces
    const repeatsAbstract = target === "typescript" && box.kind === "abstract";
    if (target === "text" || (box.kind !== "class" && !repeatsAbstract)) return;
    const lineage = ancestors.get(box)!;
    for (const contract of lineage.flatMap(ancestor => ancestor.methods).filter(m => m.isAbstract)) {
        const { signature, owner } = contract;
        if (box.methods.some(m => m.signature === signature)) continue;
        // C++ keeps one copy of the interface for each parent that has it, and every copy needs the method
        const copies = box.parents.filter(p => p === owner || ancestors.get(p)!.includes(owner)).length;
        const isDone = !(target === "cpp" && copies > 1) && lineage.some(ancestor => ancestor.kind !== "interface" && ancestor.methods.some(m => {
            if (m.signature !== signature) return false;
            if (repeatsAbstract) return true;
            // In C++ a method from an unrelated parent does not implement the interface's method
            return !m.isAbstract && !ancestors.get(owner)!.includes(ancestor) && (target !== "cpp" || ancestors.get(ancestor)!.includes(owner));
        }));
        if (!isDone) box.methods.push({ owner: box, signature, isAbstract: repeatsAbstract, line: contract.line });
    }
}

/** Every Java class already has these methods, with fixed return types. */
function fitJavaObject(signature: Signature) {
    const { base, params } = signature;
    const returns = params.length === 0 && base === "toString" ? known("string")
        : params.length === 0 && base === "hashCode" ? known("int")
        : params.length === 0 && base === "clone" ? (signature.returns?.box ? signature.returns : ANY)
        : params.length === 1 && base === "equals" && typeText(params[0]!.type, "java") === "Object" ? known("bool")
        : null;
    if (returns) Object.assign(signature, { returns, visibility: "public", isStatic: false });
}

/** Gives members their final names, without clashes in the class or in any child of it. */
function nameMembers(boxes: Box[], family: (box: Box) => Box[], target: Target) {
    const taken = new Map(boxes.map(box => [box, new Set(target === "python" ? box.values : [])] as const));
    const canOverload = target !== "python" && target !== "typescript";
    const sharesNames = target !== "java" && target !== "text";
    const isFree = (views: Box[], key: string) => !views.some(box => taken.get(box)!.has(key));
    const hide = (name: string, visibility?: Visibility) =>
        target === "python" && (visibility === "private" || visibility === "protected") && !name.startsWith("_") ? `_${name}` : name;

    const views = new Map<Signature, Set<Box>>();
    for (const box of boxes) {
        for (const { signature } of box.methods) {
            const seenBy = views.get(signature) ?? new Set();
            family(box).forEach(b => seenBy.add(b));
            views.set(signature, seenBy);
        }
    }
    for (const [signature, seenBy] of views) {
        const { base, params } = signature;
        const isEnum = [...seenBy].some(box => box.kind === "enum");
        // TypeScript allows every word except this one as a member name
        const isReserved = (target === "typescript" ? base === "constructor" : KEYWORDS[target].has(base))
            || (target === "typescript" && signature.isStatic && TS_STATIC_NAMES.has(base))
            || (target === "java" && ((JAVA_FINAL_METHODS.has(base) && (!params.length || base === "wait")) || (isEnum && JAVA_ENUM_METHODS.has(base))));
        const start = hide(isReserved ? `${base}_` : base, signature.visibility);
        // Java ignores what is inside List<...> when it compares methods
        const types = params.map(p => target === "java" ? typeText(p.type, target).replace(/<.*>/, "") : typeText(p.type, target)).join();
        const key = (name: string) => canOverload ? `${name}(${types})` : name;
        signature.name = start;
        for (let n = 2; !isFree([...seenBy], key(signature.name)); n++) signature.name = `${start}${n}`;
        for (const box of seenBy) {
            taken.get(box)!.add(key(signature.name));
            if (sharesNames) taken.get(box)!.add(signature.name);
        }
    }
    for (const box of boxes) {
        for (const field of box.fields) {
            const isReserved = target === "typescript"
                ? field.base === "constructor" || (field.isStatic && TS_STATIC_NAMES.has(field.base))
                : KEYWORDS[target].has(field.base);
            const start = hide(isReserved ? `${field.base}_` : field.base, field.visibility);
            const seenBy = family(box);
            field.name = start;
            for (let n = 1; !isFree(seenBy, field.name); n++) field.name = `${start}${n === 1 ? "_" : n}`;
            seenBy.forEach(b => taken.get(b)!.add(field.name));
        }
    }
}

/** Parents without an empty constructor: a child has to call one of the others. */
const needsArguments = (box: Box) => box.parents.filter(p => p.constructors.length > 0 && !p.constructors.some(c => c.params.length === 0));

/** Java and C++ do not inherit constructors, so a child needs one of its own to call the parent's. */
function addConstructor(box: Box) {
    const parent = needsArguments(box)[0];
    if (parent && box.constructors.length === 0) {
        box.constructors.push({ params: parent.constructors[0]!.params, visibility: "public", line: "" });
    }
}

/** Passes on parameters of the same name and type, and `empty` for the others. */
function parentArguments(parent: Box, own: Typed[], empty: (type: TypeRef | null) => string): string {
    return parent.constructors[0]!.params.map(({ name, type }) =>
        own.some(p => p.name === name && typeKey(p.type) === typeKey(type)) ? name : empty(type)).join(", ");
}

// ---- Step 3: write it out ----

function typeText(type: TypeRef | null, target: Target, boxNames?: Set<string>, inGeneric = false): string {
    if (!type) return ANY.known![target];
    const arg = (i: number) => typeText(type.args[i] ?? null, target, boxNames, true);
    if (type.box) return target === "cpp" && type.box.kind !== "enum" ? `std::shared_ptr<${type.box.name}>` : type.name;
    if (!type.known) {
        if (type.args.length === 0) return type.name;
        const args = type.args.map((_, i) => arg(i)).join(", ");
        return target === "python" ? `${type.name}[${args}]` : `${type.name}<${args}>`;
    }

    let template = inGeneric && target === "java" ? type.known.boxed ?? type.known.java : type.known[target];
    const first = type.args[0];
    if (target === "cpp" && type.known.text.startsWith("Optional") && first?.box && first.box.kind !== "enum") template = "$1"; // already nullable
    // Only simple keys have a hash in C++
    if (target === "cpp" && first?.known && (first.args.length > 0 || arg(0).includes("chrono"))) template = template.replace("unordered_", "");
    // A box may be called Queue or Date as well
    if (target === "java" && boxNames?.has(/^\w+/.exec(template)![0])) template = `java.util.${template}`;
    return template.replace(/\$([12])/g, (_, n: string) => {
        const text = arg(Number(n) - 1);
        return target === "typescript" && template.endsWith("[]") && text.includes(" | ") ? `(${text})` : text;
    });
}

const indent = (lines: string[]) => lines.map(line => line && `    ${line}`);
/** Joins groups of lines with an empty line between them. */
const spaced = (groups: string[][]) => groups.filter(group => group.length > 0).flatMap((group, i) => i ? ["", ...group] : group);
const comments = (box: Box, mark = "//") => box.notes.map(commentText).filter(nameKey).map(note => `${mark} ${note}`);
const file = (...groups: string[][]) => `${spaced(groups).join("\n")}\n`;
const listed = (word: string, names: string[]) => names.length ? ` ${word} ${names.join(", ")}` : "";
const classesOf = (box: Box) => box.parents.filter(p => p.kind !== "interface").map(p => p.name);
const interfacesOf = (box: Box) => box.parents.filter(p => p.kind === "interface").map(p => p.name);
const namesOf = (boxes: Box[]) => new Set(boxes.map(box => box.name));

function valueLines(values: string[], end = ""): string[] {
    const line = values.join(", ");
    if (line.length <= 80) return line || end ? [line + end] : [];
    return values.map((value, i) => value + (i < values.length - 1 ? "," : end));
}

/** `class X { }` on one line when it is empty. */
const braces = (header: string, body: string[], end = "}") => body.length ? [`${header} {`, ...indent(body), end] : [`${header} {${end}`];

/** The header shared by Java, TypeScript and the plain outline. */
function heading(box: Box): string {
    const kind = box.kind === "abstract" ? "abstract class" : box.kind;
    return box.kind === "interface"
        ? `${kind} ${box.name}${listed("extends", interfacesOf(box))}`
        : `${kind} ${box.name}${listed("extends", classesOf(box))}${listed("implements", interfacesOf(box))}`;
}

const overridesParent = (box: Box, signature: Signature) =>
    !signature.isStatic && ancestorsOf(box).some(a => a.methods.some(m => m.signature === signature));

function renderJava(boxes: Box[]): string {
    const boxNames = namesOf(boxes);
    const type = (ref: TypeRef | null) => typeText(ref, "java", boxNames);
    const list = (params: Typed[]) => params.map(p => `${type(p.type)} ${p.name}`).join(", ");
    const access = (visibility: Visibility) => visibility === "package" ? "" : `${visibility} `;
    const fail = `throw new UnsupportedOperationException("${NOT_IMPLEMENTED}");`;

    const method = (box: Box, { signature: s, isAbstract }: Method) => {
        const call = `${s.returns ? type(s.returns) : "void"} ${s.name}(${list(s.params)})`;
        if (box.kind === "interface") return [`${call};`];
        const start = `${access(s.visibility)}${isAbstract ? "abstract " : ""}${s.isStatic ? "static " : ""}${call}`;
        return [...(overridesParent(box, s) ? ["@Override"] : []), ...(isAbstract ? [`${start};`] : braces(start, [fail]))];
    };
    const constructor = (box: Box, c: Constructor) => {
        const parent = needsArguments(box)[0];
        const empty = (ref: TypeRef | null) => {
            const text = type(ref);
            if (/^(int|long|double)$/.test(text)) return "0";
            if (text === "boolean") return "false";
            // The cast picks one constructor when there are several
            return text === "char" ? "' '" : parent!.constructors.length > 1 ? `(${text}) null` : "null";
        };
        const body = [...(parent ? [`super(${parentArguments(parent, c.params, empty)});`] : []), ...(c.line ? [fail] : [])];
        return braces(`${access(c.visibility)}${box.name}(${list(c.params)})`, body);
    };
    const body = (box: Box) => {
        const methods = box.methods.map(m => method(box, m));
        if (box.kind === "interface") return [...comments(box), ...methods.flat()];
        return spaced([
            [...comments(box), ...valueLines(box.values, box.kind === "enum" && methods.length ? ";" : ""),
                ...box.fields.map(f => `${access(f.visibility ?? "private")}${f.isStatic ? "static " : ""}${type(f.type)} ${f.name};`)],
            ...distinctConstructors(box, "java").map(c => constructor(box, c)),
            ...methods
        ]);
    };
    const classes = boxes.map(box => braces(heading(box), body(box)));
    const code = classes.flat().join("\n");
    return file([
        ...(/\bBigDecimal\b/.test(code) ? ["import java.math.BigDecimal;"] : []),
        ...(/\bLocalDateTime\b/.test(code) ? ["import java.time.LocalDateTime;"] : []),
        "import java.util.*;"
    ], ...classes);
}

/** Leaves out a second constructor with the same parameter types. */
function distinctConstructors(box: Box, target: Target): Constructor[] {
    const key = (c: Constructor) => c.params.map(p => typeText(p.type, target).replace(target === "java" ? /<.*>/ : /^$/, "")).join();
    return box.constructors.filter((c, i) => box.constructors.findIndex(other => key(other) === key(c)) === i);
}

function renderTypeScript(boxes: Box[]): string {
    const type = (ref: TypeRef | null) => typeText(ref, "typescript");
    const list = (params: Typed[]) => params.map(p => `${p.name}: ${type(p.type)}`).join(", ");
    const access = (visibility: Visibility) => visibility === "private" || visibility === "protected" ? `${visibility} ` : "";
    const fail = `throw new Error("${NOT_IMPLEMENTED}");`;

    const method = (box: Box, { signature: s, isAbstract }: Method) => {
        const call = `${s.name}(${list(s.params)}): ${s.returns ? type(s.returns) : "void"}`;
        if (box.kind === "interface") return [`${call};`];
        const start = `${access(s.visibility)}${isAbstract ? "abstract " : ""}${s.isStatic ? "static " : ""}${call}`;
        return isAbstract ? [`${start};`] : braces(start, [fail]);
    };
    const constructor = (box: Box, c: Constructor) => {
        let parent = box.parents.find(p => p.kind !== "interface");
        const hasParent = !!parent;
        // Constructors are inherited, so it may be a grandparent's
        while (parent && parent.constructors.length === 0) parent = parent.parents.find(p => p.kind !== "interface");
        const args = parent ? parentArguments(parent, c.params, () => "undefined!") : "";
        return braces(`${access(c.visibility)}constructor(${list(c.params)})`, [...(hasParent ? [`super(${args});`] : []), fail]);
    };
    const body = (box: Box) => {
        if (box.kind === "enum") return [...comments(box), ...box.methods.map(m => `// ${commentText(m.line)}`), ...valueLines(box.values)];
        const methods = box.methods.map(m => method(box, m));
        if (box.kind === "interface") return [...comments(box), ...methods.flat()];
        return spaced([
            [...comments(box), ...box.constructors.slice(1).map(c => `// ${commentText(c.line)}`),
                ...box.fields.map(f => `${access(f.visibility ?? "private")}${f.isStatic ? "static " : ""}${f.name}${f.isStatic ? "" : "!"}: ${type(f.type)};`)],
            ...box.constructors.slice(0, 1).map(c => constructor(box, c)),
            ...methods
        ]);
    };
    return file(
        ["// Makes this a module, so that names like Event or Node do not clash with the browser's", "export {};"],
        ...boxes.map(box => braces(heading(box), body(box)))
    );
}

function renderCpp(boxes: Box[]): string {
    const type = (ref: TypeRef | null) => typeText(ref, "cpp");
    const list = (params: Typed[]) => params.map(p => `${type(p.type)} ${p.name}`).join(", ");
    const fail = `{ throw std::logic_error("${NOT_IMPLEMENTED}"); }`;
    const owners = new Map<Signature, number>();
    boxes.forEach(box => box.methods.forEach(m => owners.set(m.signature, (owners.get(m.signature) ?? 0) + 1)));

    const method = (box: Box, { signature: s, isAbstract }: Method) => {
        const isOverride = overridesParent(box, s);
        const isVirtual = !s.isStatic && !isOverride && (isAbstract || owners.get(s)! > 1);
        return `${s.isStatic ? "static " : ""}${isVirtual ? "virtual " : ""}${s.returns ? type(s.returns) : "void"} ${s.name}(${list(s.params)})`
            + `${isOverride ? " override" : ""} ${isAbstract ? "= 0;" : fail}`;
    };
    const constructor = (box: Box, c: Constructor) => {
        const empty = (ref: TypeRef | null) => type(ref) === "void*" ? "nullptr" : type(ref) === "long long" ? "0LL" : `${type(ref)}{}`;
        const calls = needsArguments(box).map(parent => `${parent.name}(${parentArguments(parent, c.params, empty)})`);
        return `${box.name}(${list(c.params)})${calls.length ? ` : ${calls.join(", ")}` : ""} ${c.line ? fail : "{}"}`;
    };
    const body = (box: Box) => {
        const isBase = box.kind !== "class" || boxes.some(other => other.parents.includes(box));
        const section = (name: "public" | "protected" | "private") => {
            const isHere = (visibility: Visibility) => (visibility === "package" ? "public" : visibility) === name;
            const lines = [
                ...(name === "public" && isBase ? [`virtual ~${box.name}() = default;`] : []),
                ...distinctConstructors(box, "cpp").filter(c => isHere(c.visibility)).map(c => constructor(box, c)),
                ...box.fields.filter(f => isHere(f.visibility ?? "private")).map(f => `${f.isStatic ? "static " : ""}${type(f.type)} ${f.name};`),
                ...box.methods.filter(m => isHere(m.signature.visibility)).map(m => method(box, m))
            ];
            return lines.length ? [`${name}:`, ...indent(lines)] : [];
        };
        const isPlain = box.kind === "abstract" && !box.methods.some(m => m.isAbstract);
        return [...indent([...comments(box), ...(isPlain ? ["// Abstract, but has no pure virtual method yet"] : [])]), ...spaced([section("public"), section("protected"), section("private")])];
    };
    const classes = boxes.map(box => {
        if (box.kind === "enum") {
            return braces(`enum class ${box.name}`, [...comments(box), ...box.methods.map(m => `// ${commentText(m.line)}`), ...valueLines(box.values)], "};");
        }
        const lines = body(box);
        const header = `class ${box.name}${box.parents.length ? ` : ${box.parents.map(p => `public ${p.name}`).join(", ")}` : ""}`;
        return lines.length ? [`${header} {`, ...lines, "};"] : [`${header} {};`];
    });
    const code = classes.flat().join("\n");
    const headers: [string, RegExp][] = [
        ["chrono", /std::chrono/], ["map", /std::map/], ["memory", /std::shared_ptr/], ["optional", /std::optional/],
        ["queue", /std::(priority_)?queue/], ["set", /std::set/], ["stack", /std::stack/], ["stdexcept", /std::logic_error/],
        ["string", /std::string/], ["unordered_map", /std::unordered_map/], ["unordered_set", /std::unordered_set/], ["vector", /std::vector/]
    ];
    const declared = boxes.filter(box => box.kind !== "enum");
    return file(
        headers.filter(([, used]) => used.test(code)).map(([name]) => `#include <${name}>`),
        declared.length > 1 ? declared.map(box => `class ${box.name};`) : [],
        ...classes
    );
}

function renderPython(boxes: Box[]): string {
    const type = (ref: TypeRef | null) => typeText(ref, "python");
    const fail = "raise NotImplementedError";
    const list = (params: Typed[], isStatic = false) =>
        [...(isStatic ? [] : ["self"]), ...params.map(p => p.type ? `${p.name}: ${type(p.type)}` : p.name)].join(", ");
    // Children first and interfaces last, the same for every class, or Python may find no method resolution order
    const order = new Map(boxes.map((box, i) => [box, box.kind === "interface" ? boxes.length - i : -i] as const));

    const bases = (box: Box) => {
        if (box.kind === "enum") return ["Enum"];
        const names = [...box.parents].sort((a, b) => order.get(a)! - order.get(b)!).map(p => p.name);
        const isAbc = (b: Box) => b.kind === "interface" || b.kind === "abstract";
        return isAbc(box) && !ancestorsOf(box).some(isAbc) ? [...names, "ABC"] : names;
    };
    const method = ({ signature: s, isAbstract }: Method) => [
        ...(s.isStatic ? ["@staticmethod"] : []),
        ...(isAbstract ? ["@abstractmethod"] : []),
        `def ${s.name}(${list(s.params, s.isStatic)}) -> ${s.returns ? type(s.returns) : "None"}:`,
        ...indent([fail])
    ];
    const classes = boxes.map(box => {
        const members = spaced([
            [...box.values.map(value => `${value} = auto()`), ...box.fields.map(f => `${f.name}: ${type(f.type)}`)],
            ...box.constructors.slice(0, 1).map(c => [`def __init__(${list(c.params)}) -> None:`, ...indent([fail])]),
            ...box.methods.map(method)
        ]);
        const notes = [...comments(box, "#"), ...box.constructors.slice(1).map(c => `# ${commentText(c.line)}`)];
        const names = bases(box);
        return [`class ${box.name}${names.length ? `(${names.join(", ")})` : ""}:`, ...indent([...notes, ...(members.length ? members : ["pass"])])];
    });
    const code = classes.flat().join("\n");
    const imports: [string, string[]][] = [
        ["abc", ["ABC", "abstractmethod"]], ["collections", ["deque"]], ["datetime", ["datetime"]],
        ["decimal", ["Decimal"]], ["enum", ["Enum", "auto"]], ["typing", ["Any"]]
    ];
    return file(
        ["from __future__ import annotations"],
        imports.map(([from, names]) => [from, names.filter(name => new RegExp(`\\b${name}\\b`).test(code))] as const)
            .filter(([, names]) => names.length > 0).map(([from, names]) => `from ${from} import ${names.join(", ")}`),
        ...classes.map(lines => ["", ...lines])
    );
}

/** A plain outline in the style of the boxes, for people who want to write pseudocode. */
function renderText(boxes: Box[]): string {
    const typed = (name: string, type: TypeRef | null) => type ? `${name}: ${typeText(type, "text")}` : name;
    const list = (params: Typed[]) => params.map(p => typed(p.name, p.type)).join(", ");
    return file(...boxes.map(box => [heading(box), ...indent([
        ...comments(box),
        ...box.values,
        ...box.fields.map(f => `${MARKS[f.visibility ?? "private"]} ${f.isStatic ? "static " : ""}${typed(f.name, f.type)}`),
        ...box.constructors.map(c => `${MARKS[c.visibility]} ${box.name}(${list(c.params)})`),
        ...box.methods.map(({ signature: s }) => `${MARKS[s.visibility]} ${s.isStatic ? "static " : ""}${typed(`${s.name}(${list(s.params)})`, s.returns)}`)
    ])]));
}

const RENDERERS: Record<Target, (boxes: Box[]) => string> = {
    java: renderJava, python: renderPython, cpp: renderCpp, typescript: renderTypeScript, text: renderText
};
