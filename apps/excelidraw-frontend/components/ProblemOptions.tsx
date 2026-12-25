import type { DsaStatus } from "@/lib/dsa-progress";
import { inGroups, shortTitle } from "@/lib/problem-menu";

/** After the title, so that typing still finds a problem. */
const MARKS: Record<DsaStatus, string> = { solved: " ✓", tried: " (tried)", new: "" };

/** Built-in problems inside a menu, grouped by difficulty. */
export function ProblemOptions({ problems, markOf }: {
    problems: readonly { id: string; title: string; difficulty: string }[];
    markOf?: (problemId: string) => DsaStatus;
}) {
    return inGroups(problems).map(([difficulty, group]) => (
        <optgroup key={difficulty} label={difficulty}>
            {group.map((p) => <option key={p.id} value={p.id}>{shortTitle(p.title)}{markOf && MARKS[markOf(p.id)]}</option>)}
        </optgroup>
    ));
}
