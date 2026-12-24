import type { DsaExample } from "./dsa/types";
import type { TestCase, Value } from "./dsa-tests/types";

/** The values of an example, such as `nums = [4, 9], target = 7`, by name. */
export const inputsOf = ({ input }: Pick<DsaExample, "input">): [name: string, value: Value][] =>
    input.split(/, (?=[a-z]+ = )/).map((part) => {
        const at = part.indexOf(" = ");
        return [part.slice(0, at), JSON.parse(part.slice(at + 3))];
    });

export const caseOf = (example: DsaExample): TestCase => ({
    args: inputsOf(example).map(([, value]) => value),
    expected: JSON.parse(example.output),
});
