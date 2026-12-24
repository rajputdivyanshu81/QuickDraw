/**
 * SERVER ONLY. Interviewer material for low-level design problems.
 *
 * Never send a whole answer to a candidate. The only part a candidate may ever see is the
 * `prompt` of a follow-up, once it has been revealed. The public briefs are in
 * apps/excelidraw-frontend/config/lld-problems.ts and use the same ids.
 */

import { BOOKINGS } from './lld-answers/bookings.js';
import { EVERYDAY_SYSTEMS } from './lld-answers/everyday-systems.js';
import { FIRST_SET } from './lld-answers/first-set.js';
import { GAMES_AND_MORE } from './lld-answers/games-and-more.js';
import { MONEY_AND_SHOPPING } from './lld-answers/money-and-shopping.js';
import { PLATFORMS } from './lld-answers/platforms.js';
import { HUMAN_ONLY_RUBRIC_ITEMS, RUBRIC_ITEMS, type LldAnswer } from './lld-answers/types.js';

export * from './lld-answers/types.js';

const LLD_ANSWERS = {
    ...FIRST_SET,
    ...EVERYDAY_SYSTEMS,
    ...PLATFORMS,
    ...BOOKINGS,
    ...MONEY_AND_SHOPPING,
    ...GAMES_AND_MORE,
};
export type LldProblemId = keyof typeof LLD_ANSWERS;
export const LLD_PROBLEM_IDS = Object.keys(LLD_ANSWERS) as LldProblemId[];

export function isLldProblemId(id: string): id is LldProblemId {
    return Object.hasOwn(LLD_ANSWERS, id);
}

/** Problem ids come from links and the database, so an unknown one gives undefined. */
export function getLldAnswer(id: string): LldAnswer | undefined {
    return isLldProblemId(id) ? LLD_ANSWERS[id] : undefined;
}

/** The answer as text for the AI reviewer. Private: never send it to a browser. */
export function answerNotesFor(id: string): string | undefined {
    const answer = getLldAnswer(id);
    if (!answer) return undefined;
    const list = (title: string, lines: string[]) => `${title}:\n${lines.map((l) => `- ${l}`).join('\n')}`;
    const judged = RUBRIC_ITEMS.filter((item) => !HUMAN_ONLY_RUBRIC_ITEMS.includes(item));
    return [
        answer.alternativeDesigns,
        list('Scope answers', answer.clarifications.map((c) => `${c.question} ${c.answer}`)),
        list('Expected classes', answer.entities.map((e) => `${e.name}: ${e.responsibility}`)),
        list('Expected relationships', answer.relationships.map((r) => `${r.from} ${r.kind} ${r.to}: ${r.note}`)),
        list('Useful patterns', answer.patterns.map((p) => `${p.name}: ${p.why}`)),
        list('Common mistakes', answer.commonMistakes),
        list('Scoring', judged.map((i) => `${i}. Weak: ${answer.rubric[i].weak} Strong: ${answer.rubric[i].strong}`)),
    ].join('\n\n');
}
