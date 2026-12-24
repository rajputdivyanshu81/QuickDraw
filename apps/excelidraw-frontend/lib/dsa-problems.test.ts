import { expect, it } from "vitest";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { DSA_TESTS, type Value } from "@/config/dsa-tests";
import { isChosen } from "@/config/dsa-tests/only";

const LEVELS = ["Easy", "Medium", "Hard"];

it.skipIf(process.env.RUN_ONLY)("has 150 problems with their own ids and titles, from easy to hard", () => {
    expect(DSA_PROBLEMS).toHaveLength(150);
    expect(new Set(DSA_PROBLEMS.map((p) => p.id)).size).toBe(150);
    expect(new Set(DSA_PROBLEMS.map((p) => p.title)).size).toBe(150);
    const levels = DSA_PROBLEMS.map((p) => LEVELS.indexOf(p.difficulty));
    expect(levels).toEqual([...levels].sort());
    expect(new Set(levels)).toEqual(new Set([0, 1, 2]));
});

it.each(DSA_PROBLEMS.filter(isChosen).map((p) => [p.id, p] as const))("%s is complete", (id, p) => {
    expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    expect(p.examples).toHaveLength(2);
    expect(p.constraints.length).toBeGreaterThan(0);
    const texts = [p.title, p.description, ...p.constraints, ...p.examples.map((e) => e.explanation)];
    for (const text of texts) expect(text.trim()).not.toBe("");
    for (const text of texts.slice(1)) expect(text).toMatch(/\.$/);
    // Every value is written so that it can be read, and pasted into a test
    for (const { input, output } of p.examples) {
        for (const part of input.split(/, (?=[a-z]+ = )/)) {
            expect(part).toMatch(/^[a-z]+ = ./);
            expect(() => JSON.parse(part.slice(part.indexOf(" = ") + 3))).not.toThrow();
        }
        expect(() => JSON.parse(output)).not.toThrow();
    }
});

it("holds only what a candidate may read", () => {
    const fields = new Set(DSA_PROBLEMS.flatMap((p) => Object.keys(p)));
    expect([...fields].sort()).toEqual(["constraints", "description", "difficulty", "examples", "id", "title"]);
});

it("has tests for every problem, with values that every language can hold", () => {
    if (!process.env.RUN_ONLY) expect(Object.keys(DSA_TESTS).sort()).toEqual(DSA_PROBLEMS.map((p) => p.id).sort());
    const numbers = (value: Value): number[] => Array.isArray(value) ? value.flatMap(numbers) : typeof value === "number" ? [value] : [];
    for (const { id } of DSA_PROBLEMS.filter(isChosen)) {
        expect(DSA_TESTS[id], id).toBeDefined();
        const { cases } = DSA_TESTS[id];
        expect(cases.length, id).toBeGreaterThanOrEqual(3);
        for (const { args, expected } of cases) {
            for (const n of numbers([...args, expected])) expect(Math.abs(n), id).toBeLessThanOrEqual(2 ** 31);
            expect(numbers(expected).length, id).toBeLessThanOrEqual(1500);
        }
    }
});
