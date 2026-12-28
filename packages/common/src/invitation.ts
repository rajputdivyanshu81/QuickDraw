/** What people are told about an interview. The site shows it for copying and the server emails it, so both use this. */

// By its full name, because Node loads this file as it is and would not find './call'
import { EARLY_JOIN_MINUTES } from '@repo/common/call';

/** The text around the dates is English, so the dates are too. The order and clock follow the reader where they can. */
export function dateLocale(): string {
    const { locale } = new Intl.DateTimeFormat().resolvedOptions();
    return locale.startsWith('en') ? locale : 'en-GB';
}

/** The whole date with its time zone, for someone who may live in another one. "GMT+5:30", because IST means three places. */
export function fullWhen(iso: string, timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone): string {
    const at = Date.parse(iso);
    const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(dateLocale(), { timeZone, ...options }).format(at);
    const day = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = format({ hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset' });
    return `${day} at ${time} (${timeZone.replaceAll('_', ' ')})`;
}

export interface InvitationInterview {
    track: 'HLD' | 'LLD' | null;
    roundMinutes: number;
    title: string | null;
    startsAt: string | null;
    candidateNotes: string | null;
}

const ROUNDS = { HLD: 'high-level design ', LLD: 'low-level design ' } as const;

/** How an email names the interview. On one line, or a title could look like a line of ours. */
export const calledIn = (title: string | null) => title?.replace(/\s+/g, ' ') || 'interview on QuickDraw';

export const invitationSubject = ({ title }: Pick<InvitationInterview, 'title'>) => `Invitation: ${calledIn(title)}`;

/** The message for the candidate. It must not name the problem. */
export function invitationText({ url, interview, expiresAt, videoCall = true, timeZone }: {
    url: string;
    interview: InvitationInterview;
    /** When the link stops working */
    expiresAt?: string;
    /** false when this server has no video calls */
    videoCall?: boolean;
    timeZone?: string;
}): string {
    const { track, roundMinutes, title, startsAt, candidateNotes } = interview;
    const when = [
        startsAt ? `When: ${fullWhen(startsAt, timeZone)}` : '',
        roundMinutes ? `Length: about ${roundMinutes} minutes` : ''
    ].filter(Boolean);
    return [
        `You are invited to ${track === 'LLD' || track === 'HLD' ? `a ${ROUNDS[track]}` : 'an '}interview on QuickDraw${title ? `: ${calledIn(title)}` : ''}.`,
        '',
        ...(when.length ? [...when, ''] : []),
        `Your link: ${url}`,
        'Sign in when you open it, with the account you want to use. The link works once, for one person.',
        ...(expiresAt ? [`It stops working on ${fullWhen(expiresAt, timeZone)}. Once you have used it, find the interview at ${new URL(url).origin}/interviews.`] : []),
        '',
        ...(candidateNotes ? ['From your interviewer:', candidateNotes, ''] : []),
        'The call:',
        ...(videoCall
            ? [
                '- It happens in QuickDraw, in your browser, with camera and microphone. You do not need another app.',
                '- It may be recorded. Everyone sees a clear mark while it is.'
            ]
            : ['- We talk on a separate video call. Your interviewer sends you the link to it.']),
        '- A laptop is best, with Chrome or Edge.',
        startsAt
            ? `- You can come in ${EARLY_JOIN_MINUTES} minutes early to check that everything works and try the drawing board.`
            : '- Come in a little early to check that everything works and try the drawing board.',
        '',
        'The problem appears when the interview starts. Press ? on the board to see the keyboard shortcuts.'
    ].join('\n');
}

/** The email for someone who is asked to join a team. The names come from people, so each stays on one line. */
export function teamInvitation({ url, team, from, isAdmin, expiresAt, timeZone }: {
    url: string;
    team: string;
    /** null when we do not know their name */
    from: string | null;
    isAdmin: boolean;
    expiresAt: string;
    timeZone?: string;
}): { subject: string; text: string } {
    const name = team.replace(/\s+/g, ' ');
    return {
        subject: `Join the team ${name} on QuickDraw`,
        text: [
            `${from ? `${from.replace(/\s+/g, ' ')} invites you` : 'You are invited'} to join the team "${name}" on QuickDraw${isAdmin ? ' as an admin' : ''}.`,
            '',
            'A team interviews together. It shares its candidates and questions, and keeps every round of a candidate on one page.',
            '',
            `Join here: ${url}`,
            'Sign in or sign up when you open it, with the account you want to use. The link works once, for one person.',
            `It stops working on ${fullWhen(expiresAt, timeZone)}. Once you have joined, find the team at ${new URL(url).origin}/interviews/team.`,
            '',
            'Hackerrank sent this because an admin of the team entered this email address. If you do not expect it, ignore it. Replies do not reach them.'
        ].join('\n')
    };
}

const MINUTE = 60_000;
/** How long before the start people are reminded. */
export const REMINDERS = [
    { name: 'one day', before: 24 * 60 * MINUTE },
    { name: 'one hour', before: 60 * MINUTE }
] as const;
/** A reminder right after the invitation would only be noise. */
export const REMINDER_GAP_MS = 30 * MINUTE;

/** The reminders that still make sense for this start. */
export const remindersLeft = (startsAt: string | Date | null, now: number) =>
    startsAt === null ? [] : REMINDERS.filter(({ before }) => new Date(startsAt).getTime() - before > now + REMINDER_GAP_MS);
