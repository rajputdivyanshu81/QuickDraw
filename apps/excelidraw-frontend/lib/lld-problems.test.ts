import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { LLD_PROBLEMS } from "../config/lld-problems";
import { PRACTICE_TRACKS } from "../config/practice-tracks";

const root = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["node_modules", ".next", "out", "dist", "public"]);

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (SKIP.has(entry.name)) return [];
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(path);
        return /\.[cm]?[jt]sx?$/.test(entry.name) ? [path] : [];
    });
}

/** Finds the module names in import, export-from, dynamic import and require. */
function importsOf(code: string): string[] {
    return [...code.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]!);
}

const isServerOnly = (name: string) => /lld-answers|http-backend/.test(name);

it("never imports the answer file, or anything else from http-backend", () => {
    const files = sourceFiles(root);
    expect(files.map((f) => relative(root, f).replaceAll("\\", "/"))).toContain("config/practice-tracks.ts");
    const bad = files.filter((f) => importsOf(readFileSync(f, "utf8")).some(isServerOnly));
    expect(bad.map((f) => relative(root, f))).toEqual([]);
});

it("recognises every way of importing a file", () => {
    const target = ["../../http-backend/src/lld", "answers"].join("-");
    for (const code of [
        `import { a } from "${target}";`,
        `import {\n  a,\n} from '${target}';`,
        `import "${target}";`,
        `export * from "${target}";`,
        `const a = await import("${target}");`,
        `const a = require('${target}');`,
    ]) {
        expect(importsOf(code).some(isServerOnly), code).toBe(true);
    }
});

it("lists every LLD brief in the practice track", () => {
    const lld = PRACTICE_TRACKS.find((t) => t.id === "lld")!;
    expect(lld.problems).toEqual(LLD_PROBLEMS.map(({ id, title, difficulty, description }) => ({ id, title, difficulty, description })));
});

it("keeps the ids that existing links use, and never repeats an id across tracks", () => {
    const ids = PRACTICE_TRACKS.flatMap((t) => t.problems.map((p) => p.id));
    expect(ids).toEqual(expect.arrayContaining(["parking-lot", "elevator", "splitwise"]));
    expect(new Set(ids).size).toBe(ids.length);
});

it("gives every brief a description, requirements and constraints", () => {
    for (const p of LLD_PROBLEMS) {
        expect(p.requirements.length, p.id).toBeGreaterThan(0);
        expect(p.constraints.length, p.id).toBeGreaterThan(0);
        expect([p.title, p.description, ...p.requirements, ...p.constraints].every((s) => s.trim()), p.id).toBe(true);
    }
});
