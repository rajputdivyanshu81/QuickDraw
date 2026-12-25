import { expect, it } from "vitest";
import { DSA_PROBLEM_IDS, type DsaProgress } from "@repo/common/dsa";
import { DSA_TOPICS, topicOf } from "@/config/dsa/topics";
import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { NO_FILTER, filterProblems, localDay, practiceYear, statusOf, streakOf, topicCounts, type DsaFilter } from "./dsa-progress";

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

it("counts what is solved in each topic", () => {
    const counts = topicCounts((id) => (id === "two-sum" ? "solved" : id === "three-sum" ? "tried" : "new"));
    expect(counts.find((c) => c.topic === "Arrays and hashing")).toEqual({ topic: "Arrays and hashing", solved: 1, total: 9 });
    expect(counts.find((c) => c.topic === "Two pointers")).toMatchObject({ solved: 0 });
    expect(counts.reduce((sum, c) => sum + c.total, 0)).toBe(150);
});

it("takes the date from the clock on the wall", () => {
    expect(localDay(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
    expect(localDay(new Date(2026, 11, 25, 23, 59))).toBe("2026-12-25");
});

it.each([
    ["nobody practised", [], { current: 0, longest: 0, today: false }],
    ["only today", ["2026-03-01"], { current: 1, longest: 1, today: true }],
    ["yesterday, today is still open", ["2026-02-28", "2026-02-27"], { current: 2, longest: 2, today: false }],
    ["a missed day ends it", ["2026-02-27", "2026-02-26"], { current: 0, longest: 2, today: false }],
    ["over the end of a month, with a longer one before", ["2026-03-01", "2026-02-28", "2026-02-20", "2026-02-19", "2026-02-18"], { current: 2, longest: 3, today: true }],
    ["after a flight to the west", ["2026-03-02", "2026-03-01"], { current: 2, longest: 2, today: true }],
])("streak: %s", (_, days, streak) => {
    expect(streakOf(days, "2026-03-01")).toEqual(streak);
});

it.each([
    ["over a new year", "2026-12-25", "2025-12-26", 365],
    ["with a leap day in it", "2028-12-25", "2027-12-26", 366],
    ["on a leap day", "2028-02-29", "2027-03-02", 365],
    ["on a Sunday", "2026-12-27", "2025-12-28", 365],
    ["on a Saturday", "2026-12-26", "2025-12-27", 365],
])("the practice year %s", (_, today, first, length) => {
    const { weeks, months } = practiceYear([], today);
    const all = weeks.flat().filter((d) => d !== null);
    expect([all[0]!.day, all.at(-1)!.day, all.length, new Set(all.map((d) => d.day)).size]).toEqual([first, today, length, length]);
    // Each one is in the row of its weekday, and every week but the last is full
    weeks.forEach((week, i) => {
        week.forEach((d, row) => { if (d) expect(new Date(d.day).getUTCDay()).toBe(row); });
        if (i < weeks.length - 1) expect(week).toHaveLength(7);
    });
    // A name stands over the week with the first of that month, and names never touch
    for (const { week, day } of months.slice(1)) expect(weeks[week]!.some((d) => d?.day === day)).toBe(true);
    months.slice(1).forEach(({ week }, i) => expect(week - months[i]!.week).toBeGreaterThan(2));
});

it("the practice year has the days with practice, and none from before", () => {
    const { weeks, count } = practiceYear(["2028-03-01", "2028-02-29", "2027-12-31", "2027-03-01", "2020-01-01"], "2028-03-01");
    expect(weeks.flat().filter((d) => d?.practised).map((d) => d!.day)).toEqual(["2027-12-31", "2028-02-29", "2028-03-01"]);
    expect(count).toBe(3);
});
