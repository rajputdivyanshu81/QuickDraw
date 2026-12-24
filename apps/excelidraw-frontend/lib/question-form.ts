import { QuestionDraftSchema, missingFrom, type Question } from "@repo/common/interview";

/** A question as it is typed: one requirement or constraint on each line. */
export interface QuestionForm extends Omit<Question, "requirements" | "constraints"> {
    requirements: string;
    constraints: string;
}

export const MAX_LINES = 20;
export const MAX_LINE = 500;
export const MAX_FOLLOW_UPS = 10;

export const EMPTY_QUESTION: Question = QuestionDraftSchema.parse({});

export function toForm(question: Question): QuestionForm {
    return { ...question, requirements: question.requirements.join("\n"), constraints: question.constraints.join("\n") };
}

/** People often paste a list with its bullets or numbers. */
const toLines = (text: string) => text.split("\n").map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);

export function toQuestion(form: QuestionForm): Question {
    return {
        ...form,
        title: form.title.trim(),
        description: form.description.trim(),
        notes: form.notes.trim(),
        requirements: toLines(form.requirements),
        constraints: toLines(form.constraints),
        // An answer without a question cannot be asked, so it is dropped when saving
        followUps: form.followUps
            .map(({ prompt, lookFor }) => ({ prompt: prompt.trim(), lookFor: lookFor.trim() }))
            .filter(({ prompt }) => prompt),
    };
}

/** Why the server would refuse this, or null. The other fields stop at their limit while typing. */
export function cannotSave(form: QuestionForm): string | null {
    const { requirements, constraints } = toQuestion(form);
    for (const [name, lines] of [["requirements", requirements], ["constraints", constraints]] as const) {
        if (lines.length > MAX_LINES) return `You can have ${MAX_LINES} ${name}. Remove ${lines.length - MAX_LINES}.`;
        const long = lines.findIndex((line) => line.length > MAX_LINE);
        if (long >= 0) return `Line ${long + 1} of the ${name} is too long. Keep it under ${MAX_LINE} characters.`;
    }
    if (form.followUps.some(({ prompt, lookFor }) => !prompt.trim() && lookFor.trim())) {
        return "One follow-up has notes but no question. Write the question or remove it.";
    }
    return null;
}

export const isReady = (form: QuestionForm) => missingFrom(toQuestion(form)).length === 0;

export function isQuestionForm(value: unknown): value is QuestionForm {
    const form = value as QuestionForm | null;
    return typeof form?.title === "string" && typeof form.requirements === "string" && typeof form.constraints === "string"
        && typeof form.description === "string" && typeof form.notes === "string" && Array.isArray(form.followUps)
        && form.followUps.every((f) => typeof f?.prompt === "string" && typeof f.lookFor === "string");
}
