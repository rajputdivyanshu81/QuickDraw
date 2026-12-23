import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { LLD_PROBLEMS } from "@/config/lld-problems";
import { SYSTEM_DESIGN_PROBLEMS } from "@/config/problems";
import type { PanelView } from "./shortcuts";

/**
 * What one person has around the shared board. In rooms without a chosen interview round
 * everyone picks their own, and nobody else is told.
 */
export type Screen = "board" | "hld" | "lld" | "dsa";
export type Round = Exclude<Screen, "board">;

export const SCREENS: { id: Screen; label: string; title: string }[] = [
    { id: "board", label: "Board", title: "The board, with notes when you want them" },
    { id: "hld", label: "HLD", title: "High-level design: a problem and notes beside the board" },
    { id: "lld", label: "LLD", title: "Low-level design: a problem, notes and code beside the board" },
    { id: "dsa", label: "DSA", title: "Data structures and algorithms: a problem, notes and code beside the board" },
];

export const PROBLEMS_OF: Record<Round, readonly { id: string; title: string; difficulty: string }[]> = {
    hld: SYSTEM_DESIGN_PROBLEMS,
    lld: LLD_PROBLEMS,
    dsa: DSA_PROBLEMS,
};

export interface ScreenChoice {
    screen: Screen;
    /** null on the board, and for a problem of their own. */
    problemId: string | null;
}

const has = (round: Round, problemId: string | null) => PROBLEMS_OF[round].some((p) => p.id === problemId);

/** From the address of the room. Anything unknown gives the board, or no problem. */
export function readScreen(params: Pick<URLSearchParams, "get">): ScreenChoice {
    const name = params.get("screen"), problemId = params.get("problemId");
    // Older links have only the problem
    const screen = name === null
        ? (Object.keys(PROBLEMS_OF) as Round[]).find((round) => has(round, problemId))
        : SCREENS.find((s) => s.id === name)?.id;
    if (!screen || screen === "board") return { screen: "board", problemId: null };
    return { screen, problemId: has(screen, problemId) ? problemId : null };
}

/** The query for this choice, with everything else in it kept. */
export function writeScreen(search: string, { screen, problemId }: ScreenChoice): string {
    const params = new URLSearchParams(search);
    params.delete("screen");
    params.delete("problemId");
    if (screen !== "board") {
        params.set("screen", screen);
        if (problemId) params.set("problemId", problemId);
    }
    const query = params.toString();
    return query && `?${query}`;
}

/** The parts of the text beside the board. One alone gets no tabs. */
export type TextTab = Extract<PanelView, "Brief" | "Notes" | "Code">;

const TABS: Record<Screen, readonly TextTab[]> = {
    board: ["Notes"],
    hld: ["Brief", "Notes"],
    lld: ["Brief", "Notes", "Code"],
    dsa: ["Brief", "Notes", "Code"],
};

/** An interview decides for everyone. Its system design problem is part of the notes. */
export function tabsFor(track: "HLD" | "LLD" | null | undefined, screen: Screen): readonly TextTab[] {
    return track ? TABS[track === "LLD" ? "lld" : "board"] : TABS[screen];
}

/** In an interview it is the brief. Elsewhere it is a problem someone picked for themselves. */
export const tabLabel = (tab: TextTab, inInterview: boolean) => (tab === "Brief" && !inInterview ? "Problem" : tab);

/** What the rail calls the text. */
export const textName = (tabs: readonly TextTab[]) => (tabs.length > 1 ? "Text" : "Notes");

/** The AI talks about system design unless the room itself has another round. */
export const aiFits = (track: "HLD" | "LLD" | null | undefined, screen: Screen) => !!track || screen === "board" || screen === "hld";
