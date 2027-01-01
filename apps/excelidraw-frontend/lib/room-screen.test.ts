import { expect, it } from "vitest";
import { PROBLEMS_OF, SCREENS, aiFits, readScreen, tabLabel, tabsFor, textName, writeScreen } from "./room-screen";

const read = (query: string) => readScreen(new URLSearchParams(query));
const BOARD = { screen: "board", problemId: null };

it("reads every screen, with and without a problem", () => {
    expect(read("")).toEqual(BOARD);
    for (const { id } of SCREENS) expect(read(`screen=${id}`)).toEqual({ screen: id, problemId: null });
    expect(read("screen=lld&problemId=elevator")).toEqual({ screen: "lld", problemId: "elevator" });
    expect(read("screen=dsa&problemId=two-sum")).toEqual({ screen: "dsa", problemId: "two-sum" });
});

it("opens older links, which have only the problem, on the screen of that problem", () => {
    for (const { id } of PROBLEMS_OF.hld) expect(read(`problemId=${id}`)).toEqual({ screen: "hld", problemId: id });
});

it("falls back for anything unknown", () => {
    for (const query of ["screen=", "screen=LLD", "screen=toString", "screen=x&problemId=tinyurl", "problemId=x", "problemId="]) {
        expect(read(query), query).toEqual(BOARD);
    }
    // A problem of another round
    expect(read("screen=lld&problemId=tinyurl")).toEqual({ screen: "lld", problemId: null });
    expect(read("screen=board&problemId=tinyurl")).toEqual(BOARD);
});

it("writes the choice and keeps the other parameters", () => {
    expect(writeScreen("?a=1&problemId=tinyurl&b=x%20y", { screen: "lld", problemId: "elevator" })).toBe("?a=1&b=x+y&screen=lld&problemId=elevator");
    expect(writeScreen("?screen=lld&problemId=elevator", { screen: "dsa", problemId: null })).toBe("?screen=dsa");
    expect(writeScreen("?problemId=tinyurl", { screen: "board", problemId: null })).toBe("");
});

it("reads back what it wrote", () => {
    for (const round of ["hld", "lld", "dsa"] as const) {
        for (const problemId of [null, ...PROBLEMS_OF[round].map((p) => p.id)]) {
            const choice = { screen: round, problemId };
            expect(read(writeScreen("?screen=board&x=1", choice))).toEqual(choice);
        }
    }
});

it("never uses one problem id in two rounds", () => {
    const ids = Object.values(PROBLEMS_OF).flatMap((problems) => problems.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
});

it("gives each screen its parts", () => {
    expect(tabsFor(null, "board")).toEqual(["Notes"]);
    expect(tabsFor(undefined, "hld")).toEqual(["Brief", "Notes"]);
    expect(tabsFor(null, "lld")).toEqual(["Brief", "Notes", "Code"]);
    expect(tabsFor(null, "dsa")).toEqual(["Brief", "Notes", "Code"]);
    expect(textName(tabsFor(null, "board"))).toBe("Notes");
    expect(textName(tabsFor(null, "hld"))).toBe("Text");
});

it("lets the round of an interview decide, whatever the address says", () => {
    for (const { id } of SCREENS) {
        expect(tabsFor("HLD", id)).toEqual(["Notes"]);
        expect(tabsFor("LLD", id)).toEqual(["Brief", "Notes", "Code"]);
        expect(aiFits("LLD", id)).toBe(true);
    }
    expect(SCREENS.filter((s) => aiFits(null, s.id)).map((s) => s.id)).toEqual(["board", "hld", "lld"]);
});

it("calls the first tab Brief only in an interview", () => {
    expect(tabLabel("Brief", true)).toBe("Brief");
    expect(tabLabel("Brief", false)).toBe("Problem");
    expect(tabLabel("Code", false)).toBe("Code");
});
