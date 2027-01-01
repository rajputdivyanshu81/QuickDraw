import { DSA_PROBLEMS } from "@/config/dsa-problems";
import { LLD_PROBLEMS } from "@/config/lld-problems";
import { SYSTEM_DESIGN_PROBLEMS } from "@/config/problems";
import type { ShownProblem } from "@repo/common/interview";
import type { Work } from "./ai-workspace";
import type { Brief, LiveInterview, Track } from "./interviews-api";
import type { Round } from "./room-screen";

const list = (title: string, items: string[]) => (items.length ? [`${title}:`, ...items.map((item) => `- ${item}`)] : []);
const withHead = ({ title, difficulty, description }: Pick<Brief, "title" | "difficulty" | "description">, ...rest: string[]) =>
    [`${title} (${difficulty})`, description, ...rest].join("\n");

const briefToText = (brief: Brief) =>
    withHead(brief, ...list("Requirements", brief.requirements), ...list("Constraints", brief.constraints));

/** What people read about a built-in problem. Empty when there is none with this name. */
export function problemToText(round: Round, problemId: string): string {
    if (round === "lld") {
        const problem = LLD_PROBLEMS.find((p) => p.id === problemId);
        return problem ? briefToText(problem) : "";
    }
    if (round === "hld") {
        const problem = SYSTEM_DESIGN_PROBLEMS.find((p) => p.id === problemId);
        return problem ? withHead(
            problem,
            ...list("Functional requirements", problem.functionalRequirements),
            ...list("Non-functional requirements", problem.nonFunctionalRequirements),
            ...list("Assumed scale", problem.scaleEstimations)
        ) : "";
    }
    const problem = DSA_PROBLEMS.find((p) => p.id === problemId);
    return problem ? withHead(
        problem,
        ...problem.examples.map(({ input, output, explanation }, i) => `Example ${i + 1}: input ${input}, output ${output}. ${explanation}`),
        ...list("Constraints", problem.constraints)
    ) : "";
}

/** The problem of an interview with a chosen question, for the AI interviewer. */
export function interviewProblem(track: Track, { problemId, question, followUps }: Pick<LiveInterview, "problemId" | "question" | "followUps">): Work["problem"] {
    const text = question ? briefToText(question) : problemId ? problemToText(track === "LLD" ? "lld" : "hld", problemId) : "";
    return text ? { id: problemId, text, added: followUps.map((line) => line.replace(/\s+/g, " ").trim()).join("\n") } : null;
}

/** The same for a problem that somebody picked beside the board. */
export const shownProblem = (shown: ShownProblem | null): Work["problem"] =>
    shown && { id: shown.problemId, text: problemToText(shown.screen, shown.problemId), added: "" };
