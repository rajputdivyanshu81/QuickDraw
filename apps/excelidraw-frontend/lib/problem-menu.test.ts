import { expect, it } from "vitest";
import { PRACTICE_TRACKS } from "../config/practice-tracks";
import { SYSTEM_DESIGN_PROBLEMS } from "../config/problems";
import { inGroups, shortTitle } from "./problem-menu";

it("leaves out the words that every title starts with, so typing finds a problem", () => {
    expect(["Design a Parking Lot", "Design an ATM", "Design the Moon", "Design WhatsApp (Messaging)", "Two Sum"].map(shortTitle))
        .toEqual(["Parking Lot", "ATM", "Moon", "WhatsApp (Messaging)", "Two Sum"]);
});

it("groups by difficulty, without empty groups", () => {
    const [a, b, c] = [{ difficulty: "Hard" }, { difficulty: "Easy" }, { difficulty: "Hard" }];
    expect(inGroups([a!, b!, c!])).toEqual([["Easy", [b]], ["Hard", [a, c]]]);
});

it("keeps the short list on the landing page in step with the problems", () => {
    for (const { id, total, featured, problems } of PRACTICE_TRACKS) {
        expect(total, id).toBe(problems.length);
        for (const f of featured) expect(problems).toContainEqual(expect.objectContaining(f));
    }
});

it("gives every high-level brief requirements and numbers, and never the solution", () => {
    for (const p of SYSTEM_DESIGN_PROBLEMS) {
        for (const list of [p.functionalRequirements, p.nonFunctionalRequirements, p.scaleEstimations]) {
            expect(list.length, p.id).toBeGreaterThan(2);
            expect(list.every((s) => s.trim()), p.id).toBe(true);
        }
        expect(JSON.stringify(p), p.id).not.toMatch(/redis|cassandra|shard|fan-?out|consistent hash|bloom|zookeeper|websocket|kubernetes/i);
    }
});
