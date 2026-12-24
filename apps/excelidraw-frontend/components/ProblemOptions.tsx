import { inGroups, shortTitle } from "@/lib/problem-menu";

/** Built-in problems inside a menu, grouped by difficulty. */
export function ProblemOptions({ problems }: { problems: readonly { id: string; title: string; difficulty: string }[] }) {
    return inGroups(problems).map(([difficulty, group]) => (
        <optgroup key={difficulty} label={difficulty}>
            {group.map((p) => <option key={p.id} value={p.id}>{shortTitle(p.title)}</option>)}
        </optgroup>
    ));
}
