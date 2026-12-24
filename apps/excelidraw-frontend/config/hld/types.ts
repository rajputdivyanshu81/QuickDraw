/** Public briefs for high-level design. They set the scale, but must not give away the design. */
export interface SystemDesignProblem {
    id: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard";
    description: string;
    functionalRequirements: string[];
    nonFunctionalRequirements: string[];
    scaleEstimations: string[];
}
