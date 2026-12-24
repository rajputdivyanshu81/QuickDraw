import type { Signature, Value } from "@/config/dsa-tests";

const inOrder = (values: Value[]) =>
    values.map((value) => [JSON.stringify(value), value] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, value]) => value);

/** Without the order, where it does not matter */
function sorted(value: Value, anyOrder: Signature["anyOrder"]): Value {
    if (!anyOrder || !Array.isArray(value)) return value;
    return inOrder(anyOrder === "all" ? value.map((item) => (Array.isArray(item) ? inOrder(item) : item)) : value);
}

function isEqual(a: unknown, b: Value, isFloat: boolean): boolean {
    if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length && b.every((item, i) => isEqual(a[i], item, isFloat));
    if (isFloat && typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b));
    return a === b;
}

/** Whether an answer is right. Decimal numbers may be off by a little. */
export function isRight(answer: Value, expected: Value, { returns, anyOrder, methods }: Signature): boolean {
    const isFloat = [returns, ...(methods ?? []).map((m) => m.returns)].some((type) => type?.startsWith("float"));
    return isEqual(sorted(answer, anyOrder), sorted(expected, anyOrder), isFloat);
}
