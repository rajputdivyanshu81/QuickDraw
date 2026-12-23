/** The keys must match ScoresSchema in packages/common/src/interview.ts. */
export const RUBRIC = [
    { key: "requirements", label: "Requirements", looksAt: "Asked about scope and stated their assumptions" },
    { key: "classDesign", label: "Class design", looksAt: "Each class has one clear job" },
    { key: "relationships", label: "Relationships", looksAt: "Links between classes are correct and needed" },
    { key: "solidPatterns", label: "SOLID and patterns", looksAt: "Patterns are used where they help" },
    { key: "codeQuality", label: "Code quality", looksAt: "Readable, correct and matches the diagram" },
    { key: "extensibility", label: "Extensibility", looksAt: "Took a new requirement without a rewrite" },
    { key: "communication", label: "Communication", looksAt: "Explained choices and listened" },
] as const;

export const SCORE_LEVELS = [
    { value: 1, name: "Weak", meaning: "Missing or mostly wrong, even with help" },
    { value: 2, name: "Developing", meaning: "Partly there, or needed several hints" },
    { value: 3, name: "Good", meaning: "Works, with small gaps" },
    { value: 4, name: "Strong", meaning: "Clear and complete with little help" },
] as const;

export const MAX_SUMMARY_LENGTH = 10_000;

export const levelName = (score: number) => SCORE_LEVELS.find((level) => level.value === score)?.name ?? "";
