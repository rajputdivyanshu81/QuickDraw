/** SERVER ONLY. Interviewer material: see ../lld-answers.ts before using any of it. */
export const RUBRIC_ITEMS = [
    'requirements',
    'classDesign',
    'relationships',
    'solidPatterns',
    'codeQuality',
    'extensibility',
    'communication',
] as const;
export type RubricItem = (typeof RUBRIC_ITEMS)[number];

/** Each item is scored from 1 (weak) to 4 (strong). */
export interface RubricGuide {
    weak: string;
    strong: string;
}

/** AI reviews work from the diagram and code, so only a person may score these. */
export const HUMAN_ONLY_RUBRIC_ITEMS: readonly RubricItem[] = ['communication'];

export interface Clarification {
    question: string;
    answer: string;
}

export interface Entity {
    name: string;
    responsibility: string;
}

/** The same relation names as the class diagram connectors in docs/lld/DESIGN.md. */
export type RelationKind =
    | 'association'
    | 'aggregation'
    | 'composition'
    | 'inheritance'
    | 'implementation'
    | 'dependency';

/** Reads as "from, kind, to". For aggregation and composition, `from` is the whole. */
export interface Relationship {
    from: string;
    to: string;
    kind: RelationKind;
    note: string;
}

export interface FollowUp {
    /** Written to the candidate. Safe to show once revealed. */
    prompt: string;
    /** For the interviewer or AI only. */
    lookFor: string;
}

export interface UsefulPattern {
    name: string;
    why: string;
}

export interface LldAnswer {
    /** Always give this to whoever is judging, along with the rest of the answer. */
    alternativeDesigns: string;
    clarifications: Clarification[];
    entities: Entity[];
    relationships: Relationship[];
    /** In the order they should be revealed. */
    followUps: FollowUp[];
    patterns: UsefulPattern[];
    commonMistakes: string[];
    rubric: Record<RubricItem, RubricGuide>;
}

export const ALTERNATIVE_DESIGNS_ARE_VALID =
    'This is one good design, not the only one. Different names, fewer classes or other patterns are just as valid if the design meets the requirements and the candidate can explain it. Do not mark someone down for differing from this answer.';

export const alternatives = (example: string) => `${ALTERNATIVE_DESIGNS_ARE_VALID} ${example}`;
