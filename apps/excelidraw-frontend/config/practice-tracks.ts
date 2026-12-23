import { SYSTEM_DESIGN_PROBLEMS } from "./problems";

export type Difficulty = "Easy" | "Medium" | "Hard";
export type TrackId = "hld" | "lld";

export interface PracticeProblem {
    id: string;
    title: string;
    difficulty: Difficulty;
    description: string;
}

export interface PracticeTrack {
    id: TrackId;
    label: string;
    name: string;
    /** "soon" adds a badge and disables starting problems, on the landing page and in the practice modal. */
    status: "live" | "soon";
    summary: string;
    capabilities: string[];
    problems: PracticeProblem[];
}

export const PRACTICE_TRACKS: PracticeTrack[] = [
    {
        id: "hld",
        label: "HLD",
        name: "High-level design",
        status: "live",
        summary: "Boxes, arrows and the numbers behind them. Decide what scales, what fails and what you would trade away.",
        capabilities: [
            "Requirements and scale numbers in every brief",
            "Architecture diagrams on a shared canvas",
            "A voice interviewer that asks about databases, load and failure",
            "Design notes beside the drawing",
        ],
        problems: SYSTEM_DESIGN_PROBLEMS.map(({ id, title, difficulty, description }) => ({
            id, title, difficulty, description,
        })),
    },
    {
        id: "lld",
        label: "LLD",
        name: "Low-level design",
        status: "live",
        summary: "Classes, interfaces and the code that joins them. Show how the design holds up when the requirements change.",
        capabilities: [
            "Class diagrams and UML relationships",
            "Object-oriented design problems",
            "A voice interviewer that asks about SOLID and patterns",
            "Code beside the diagram",
        ],
        problems: [
            {
                id: "parking-lot",
                title: "Design a Parking Lot",
                difficulty: "Easy",
                description: "Model floors, spots, vehicles and tickets, then add a new vehicle type without rewriting it.",
            },
            {
                id: "elevator",
                title: "Design an Elevator System",
                difficulty: "Medium",
                description: "Model cars, requests and a scheduling strategy you can swap out.",
            },
            {
                id: "splitwise",
                title: "Design Splitwise",
                difficulty: "Medium",
                description: "Model groups, expenses and split types, then settle balances between people.",
            },
        ],
    },
];
