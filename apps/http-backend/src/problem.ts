/** SERVER ONLY. What is known about the problem of an interview, built in or written by the interviewer. */
import { CluesUsedSchema, OWN_QUESTION_ID, SetupSchema, type Setup, type ShownProblem } from '@repo/common/interview';
import type { InterviewStage } from '@repo/common/types';
import { answerNotesFor, getLldAnswer, type FollowUp, type LldAnswer } from './lld-answers.js';

interface ProblemSource {
    setup: unknown;
    room: { track: 'HLD' | 'LLD' | null; problemId: string | null };
}

/** Rooms made before setups existed have none. */
export function readSetup(setup: unknown): Setup {
    const result = SetupSchema.safeParse(setup ?? {});
    return result.success ? result.data : SetupSchema.parse({});
}

export function problemOf({ setup, room: { track, problemId } }: ProblemSource) {
    const own = problemId === OWN_QUESTION_ID ? readSetup(setup).question : undefined;
    const answer: LldAnswer | undefined = track === 'LLD' && problemId ? getLldAnswer(problemId) : undefined;
    const followUps: readonly FollowUp[] = own?.followUps ?? answer?.followUps ?? [];
    return {
        /** What the candidate reads. null for built-in problems, which the browser already has. */
        brief: own ? {
            title: own.title, difficulty: own.difficulty, description: own.description,
            requirements: own.requirements, constraints: own.constraints
        } : null,
        /** Private. Only an interviewer, or someone who has finished practising, may see it. */
        answer,
        /** Private notes on an own question. */
        ownNotes: own?.notes ?? '',
        /** Private: only the prompts of revealed ones may go to a candidate. */
        followUps
    };
}

/** What the AI interviewer asks about. */
export interface Topic { round: ShownProblem['screen']; problemId: string | null }

/** The chosen question, or else the problem that the interviewer shows now. null: there is none yet. */
export function topicOf({ setup, room: { track, problemId } }: ProblemSource): Topic | null {
    if (track) return { round: track === 'HLD' ? 'hld' : 'lld', problemId };
    const { shown } = readSetup(setup);
    return shown ? { round: shown.screen, problemId: shown.problemId } : null;
}

/** Private text for the AI reviewer. */
export function answerNotes(source: ProblemSource): string | undefined {
    const { brief, followUps, ownNotes } = problemOf(source);
    if (!brief) return source.room.problemId ? answerNotesFor(source.room.problemId) : undefined;
    return [
        `The problem: ${brief.title}. ${brief.description}`,
        `Requirements:\n${brief.requirements.map((r) => `- ${r}`).join('\n')}`,
        brief.constraints.length ? `Constraints:\n${brief.constraints.map((c) => `- ${c}`).join('\n')}` : '',
        ownNotes && `The interviewer's notes: ${ownNotes}`,
        followUps.length ? `Follow-ups:\n${followUps.map((f) => `- ${f.prompt} ${f.lookFor}`).join('\n')}` : ''
    ].filter(Boolean).join('\n\n');
}

const RELATION_WORDS: Record<string, string> = {
    association: 'knows about', aggregation: 'has', composition: 'owns', inheritance: 'is a kind of',
    implementation: 'implements', dependency: 'uses'
};

/** Small steps for someone who is stuck in practice: first a nudge, then the answer to it. */
export function cluesFor(source: ProblemSource, stage: InterviewStage, revealed: number): string[] {
    const { answer, followUps } = problemOf(source);
    switch (stage) {
        case 'CLARIFY':
            return answer?.clarifications.flatMap((c) => [`You could ask: ${c.question}`, `A likely answer: ${c.answer}`]) ?? [];
        case 'ENTITIES':
            return answer?.entities.flatMap((e) => [`Something needs this job: ${e.responsibility}`, `It could be called ${e.name}.`]) ?? [];
        case 'DIAGRAM':
            return answer?.relationships.flatMap((r) => [
                `How are ${r.from} and ${r.to} connected?`, `${r.from} ${RELATION_WORDS[r.kind]} ${r.to} (${r.kind}). ${r.note}`
            ]) ?? [];
        case 'CODE':
            return answer?.patterns.flatMap((p) => [`Think about this: ${p.why}`, `The pattern for that is ${p.name}.`]) ?? [];
        case 'EXTEND':
            return followUps.slice(0, revealed).flatMap((f) => (f.lookFor ? [f.lookFor] : []));
        default:
            return [];
    }
}

export const readCluesUsed = (used: unknown): Record<string, number> => {
    const result = CluesUsedSchema.safeParse(used ?? {});
    return result.success ? result.data : {};
};
