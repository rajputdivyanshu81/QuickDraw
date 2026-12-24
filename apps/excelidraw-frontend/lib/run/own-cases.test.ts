import { expect, it } from "vitest";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { DSA_TESTS } from "@/config/dsa-tests";
import { classTests, type ProblemTests, type ValueType } from "@/config/dsa-tests/types";
import { parseOwnCases } from "./own-cases";

const takes = (type: ValueType): ProblemTests => ({ name: "f", params: [{ name: "x", type }], returns: "int", cases: [] });
const parse = (text: string, tests: ProblemTests) => parseOwnCases(text, tests, []);

it("knows the answers of the examples of every problem", () => {
    for (const { id, examples } of DSA_PROBLEMS) {
        const cases = parseOwnCases(examples.map((e) => e.input).join("\n"), DSA_TESTS[id], examples);
        expect(cases.map((c) => c.expected), id).toEqual(examples.map((e) => JSON.parse(e.output)));
    }
});

it("takes other values, without an expected answer", () => {
    const { examples } = DSA_PROBLEMS.find((p) => p.id === "two-sum")!;
    expect(parseOwnCases("\n nums = [1, 2], target = 3 \n\n", DSA_TESTS["two-sum"], examples)).toEqual([{ args: [[1, 2], 3] }]);
});

it.each<[ValueType, string]>([
    ["int", "1.5"], ["int", "3000000000"], ["int", '"1"'], ["float", "true"], ["bool", "0"], ["string", "1"], ["int[]", "[1, null]"],
    ["int[]", "1"], ["string[]", "[1]"], ["int[][]", "[1]"], ["list", "[[1]]"], ["tree", "[null, 1]"], ["tree", "[1, null, null, 2]"],
])("wants the right kind of value: %s is not %s", (type, value) => {
    expect(() => parse(`x = ${value}`, takes(type))).toThrow(/^Test case in line 1: x has to be /);
});

it("says what is wrong with a line", () => {
    const two = DSA_TESTS["two-sum"];
    expect(() => parse(" \n", two)).toThrow("There are no test cases.");
    expect(() => parse("\n[1, 2], 3", two)).toThrow("Test case in line 2: It has to look like the examples of the problem.");
    expect(() => parse("target = 3, nums = [1]", two)).toThrow("It needs nums and target");
    expect(() => parse("x = 1\n".repeat(11), takes("int"))).toThrow("Run takes up to 10 test cases at once.");
});

it("checks the calls of a class", () => {
    const box = classTests("Box", [{ name: "size", type: "int" }], [{ name: "put", params: [{ name: "key", type: "string" }], returns: null }], []);
    expect(parse('operations = ["Box", "put"], values = [[2], ["a"]]', box)).toEqual([{ args: [["Box", "put"], [[2], ["a"]]] }]);
    for (const [line, message] of [
        ['operations = ["put"], values = [["a"]]', 'The first operation has to be "Box".'],
        ["operations = [], values = []", 'The first operation has to be "Box".'],
        ['operations = ["Box"], values = []', "the same number of items"],
        ['operations = ["Box", "toString"], values = [[2], []]', 'There is no method called "toString".'],
        ['operations = ["Box", "put"], values = [[2], [1]]', "put needs [key] in values."],
        ['operations = ["Box"], values = [[]]', "Box needs [size] in values."],
    ]) expect(() => parse(line, box)).toThrow(message);
});
