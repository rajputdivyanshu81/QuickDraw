import type { SystemDesignProblem } from "./hld/types";

export type Difficulty = SystemDesignProblem["difficulty"];
export type TrackId = "hld" | "lld";

export interface RoundInfo {
    id: TrackId;
    label: string;
    name: string;
    /** "soon" adds a badge and disables starting problems, on the landing page and in the practice modal. */
    status: "live" | "soon";
    summary: string;
    /** How many problems there are, and a few to start with. Copies, so that the landing page need not load every brief. A test compares them. */
    total: number;
    featured: { id: string; title: string; difficulty: Difficulty }[];
}

export const ROUNDS: RoundInfo[] = [
    {
        id: "hld",
        label: "HLD",
        name: "High-level design",
        status: "live",
        summary: "Boxes, arrows and the numbers behind them. Decide what scales, what fails and what you would trade away.",
        total: 45,
        featured: [
            { id: "tinyurl", title: "Design a URL Shortener (TinyURL)", difficulty: "Easy" },
            { id: "distributed-cache", title: "Design a Distributed Cache", difficulty: "Easy" },
            { id: "whatsapp", title: "Design WhatsApp (Messaging)", difficulty: "Medium" },
            { id: "rate-limiter", title: "Design a Rate Limiter", difficulty: "Medium" },
            { id: "uber", title: "Design a Ride Hailing Service (Uber)", difficulty: "Hard" },
            { id: "google-docs", title: "Design a Collaborative Document Editor (Google Docs)", difficulty: "Hard" },
        ],
    },
    {
        id: "lld",
        label: "LLD",
        name: "Low-level design",
        status: "live",
        summary: "Classes, interfaces and the code that joins them. Show how the design holds up when the requirements change.",
        total: 33,
        featured: [
            { id: "parking-lot", title: "Design a Parking Lot", difficulty: "Easy" },
            { id: "vending-machine", title: "Design a Vending Machine", difficulty: "Easy" },
            { id: "lru-cache", title: "Design an LRU Cache", difficulty: "Medium" },
            { id: "elevator", title: "Design an Elevator System", difficulty: "Medium" },
            { id: "splitwise", title: "Design Splitwise", difficulty: "Hard" },
            { id: "chess", title: "Design a Chess Game", difficulty: "Hard" },
        ],
    },
];
