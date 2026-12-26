import { z } from 'zod';

/** What someone has to type before their account is deleted. */
export const DELETE_WORD = 'DELETE';
export const DeleteAccountSchema = z.object({ confirm: z.literal(DELETE_WORD) });

/** Where the next part of the copy starts, for example `rooms:12`. `shapes:12:900` is the rest of the large board 12. */
export const AccountDataSchema = z.object({
    from: z.string().regex(/^((rooms|messages|drawings):\d{1,10}|shapes:\d{1,10}:\d{1,10})$/).optional()
});

export interface AccountCounts {
    /** With other people in them. Their rounds and questions stay there, so the numbers below leave those out. */
    teams: number;
    /** Where they are alone, and the candidates in those. These go with the account. */
    ownTeams: number;
    candidates: number;
    boards: number;
    /** DSA problems they opened or solved. */
    problems: number;
    submissions: number;
    questions: number;
    messages: number;
    /** Interviews they made, and how many of those are still to come. */
    interviews: number;
    planned: number;
    practiceRounds: number;
    candidateIn: number;
    recordings: number;
}

/** `started`: the data is gone, but the login is not, so the deletion has to be finished. */
export type AccountSummary = { started: false; counts: AccountCounts } | { started: true };

/** Candidates of planned interviews who got no email about the cancellation. */
interface Told { notTold: string[] }
/** `working`: there was more than fits into one request. Ask again. */
export type DeleteAccountResult = Told & ({ state: 'working'; left: number } | { state: 'done' });

/** One part of someone's own data. The browser puts the parts into one file. */
export interface AccountDataPart {
    /** Whose data it is. */
    owner: string;
    data: Record<string, unknown[]>;
    next: string | null;
}
