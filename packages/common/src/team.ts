import { z } from 'zod';

export const TEAM_ROLES = ['ADMIN', 'MEMBER'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export const CANDIDATE_STATUSES = ['IN_PROGRESS', 'OFFER', 'REJECTED', 'ON_HOLD'] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

const id = z.number().int().positive().max(2147483647);
const oneLine = (max: number) => z.string().trim().max(max).transform((text) => text.replace(/\s+/g, ' '));

export const TeamNameSchema = z.object({ name: oneLine(80).refine((name) => name.length > 0) });
export const TeamRoleSchema = z.object({ role: z.enum(TEAM_ROLES) });
/** The link works once, and for a week. */
export const TEAM_INVITE_HOURS = 168;

export const CandidateSchema = z.object({
    name: oneLine(120).refine((name) => name.length > 0),
    email: z.union([z.literal(''), z.string().trim().toLowerCase().email().max(254)]).nullable().default(null).transform((email) => email || null),
    position: oneLine(120).nullable().default(null).transform((position) => position || null),
    /** For the team only */
    notes: z.string().trim().max(10_000).default('')
});
export const CandidateStatusSchema = z.object({ status: z.enum(CANDIDATE_STATUSES) });

/** A round for a team: with whom, and who interviews. The person who plans it is always one of them. */
export const TeamRoundSchema = z.object({
    teamId: id,
    candidateId: id,
    interviewerIds: z.array(z.string().min(1).max(100)).max(10).default([])
});
export type TeamRound = z.infer<typeof TeamRoundSchema>;

/** null makes it private to the writer again. */
export const ShareQuestionSchema = z.object({ teamId: id.nullable() });

export interface Team { id: number; name: string; role: TeamRole; memberCount: number }
export interface TeamPerson { userId: string; name: string; role: TeamRole }
export interface TeamInviteInfo { id: string; role: TeamRole; expiresAt: string; usedAt: string | null; /** Whom we emailed it. null for a link that was copied by hand. */ email: string | null }
export interface TeamPage { team: Team; members: TeamPerson[]; /** Only for admins */ invites?: TeamInviteInfo[]; /** Only for admins: whether this server can send email */ canEmail?: boolean }

export interface TeamCandidate {
    id: number;
    name: string;
    email: string | null;
    position: string | null;
    status: CandidateStatus;
    rounds: number;
}
export interface RoundReview { authorName: string | null; isAi: boolean; scores: Record<string, unknown>; average: number | null; summary: string }
export interface CandidateRound {
    /** null when this person is not in the room, and so cannot open it */
    roomId: number | null;
    title: string | null;
    createdAt: string;
    startsAt: string | null;
    startedAt: string | null;
    endedAt: string | null;
    cancelledAt: string | null;
    interviewers: string[];
    /** `score-first`: they interviewed here and have not scored yet. `none`: only admins and the interviewers see this. */
    results: 'all' | 'score-first' | 'none';
    reviews: RoundReview[];
}
export interface CandidatePage {
    candidate: TeamCandidate & { notes: string; decidedByName: string | null; decidedAt: string | null };
    rounds: CandidateRound[];
    /** Decides, and deletes the candidate */
    isAdmin: boolean;
}
