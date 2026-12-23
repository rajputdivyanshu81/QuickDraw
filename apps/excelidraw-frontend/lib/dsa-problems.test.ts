import { expect, it } from "vitest";
import { DSA_PROBLEMS } from "@/config/dsa-problems";

const LEVELS = ["Easy", "Medium", "Hard"];

it("has 12 problems with their own ids and titles, from easy to hard", () => {
    expect(DSA_PROBLEMS).toHaveLength(12);
    expect(new Set(DSA_PROBLEMS.map((p) => p.id)).size).toBe(12);
    expect(new Set(DSA_PROBLEMS.map((p) => p.title)).size).toBe(12);
    const levels = DSA_PROBLEMS.map((p) => LEVELS.indexOf(p.difficulty));
    expect(levels).toEqual([...levels].sort());
    expect(new Set(levels)).toEqual(new Set([0, 1, 2]));
});

it.each(DSA_PROBLEMS.map((p) => [p.id, p] as const))("%s is complete", (id, p) => {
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
