import { expect, it } from "vitest";
import { DSA_PROBLEM_IDS, type DsaProgress } from "@repo/common/dsa";
import { DSA_TOPICS, topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { NO_FILTER, dsaRoomPath, filterProblems, statusOf, type DsaFilter } from "./dsa-progress";
import { readScreen } from "./room-screen";

const ids = DSA_PROBLEMS.map((p) => p.id).sort();

it("the server knows the same problems as the site", () => {
    expect([...DSA_PROBLEM_IDS].sort()).toEqual(ids);
});

it("every problem has exactly one topic", () => {
    expect(Object.values(DSA_TOPICS).flat().sort()).toEqual(ids);
    expect(topicOf("two-sum")).toBe("Arrays and hashing");
});

it("only a Submit counts, and solved stays", () => {
    const row: DsaProgress = { problemId: "two-sum", triedAt: null, solvedAt: null, language: null, roomId: 7 };
    expect([undefined, row, { ...row, triedAt: "x" }, { ...row, triedAt: "x", solvedAt: "x" }].map(statusOf)).toEqual(["new", "new", "tried", "solved"]);
});

it("the filters work together", () => {
    const find = (filter: Partial<DsaFilter>) => filterProblems(DSA_PROBLEMS, { ...NO_FILTER, ...filter }, (id) => (id === "two-sum" ? "solved" : id === "three-sum" ? "tried" : "new"));
    expect(find({})).toHaveLength(150);
    expect(find({ status: "new" })).toHaveLength(148);
    expect(find({ search: " SUM two ", status: "solved" }).map((p) => p.id)).toEqual(["two-sum"]);
    expect(find({ topic: "Two pointers", status: "tried" }).map((p) => p.id)).toEqual(["three-sum"]);
    expect(find({ topic: "Two pointers", difficulty: "Hard" }).map((p) => p.id)).toEqual(["trapped-rain-water"]);
    expect(find({ search: "nothing like this" })).toEqual([]);
});

it("the link opens the DSA screen with the problem", () => {
    expect(readScreen(new URL(dsaRoomPath(7, "two-sum"), "http://x").searchParams)).toEqual({ screen: "dsa", problemId: "two-sum" });
});
