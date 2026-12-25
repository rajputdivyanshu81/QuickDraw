import type { PrismaClient, RoomVisibility } from '@prisma/client';
import type { RoomAccessRole } from './access';

/**
 * May this role run the interview: change the stage or timer, reveal follow-ups,
 * switch the AI on or off, invite people? Get the role from getRoomAccess.
 */
export function canControlInterview(role: RoomAccessRole): boolean {
    return role === 'OWNER' || role === 'INTERVIEWER';
}

/**
 * Company interviews are PRIVATE rooms and solo practice is a LINK room. There is
 * no column for this, so changing a room's visibility would change its mode.
 */
export function interviewMode(visibility: RoomVisibility): 'company' | 'solo' {
    return visibility === 'PRIVATE' ? 'company' : 'solo';
}

export const interviewTimes = { startedAt: true, stageEndsAt: true, endedAt: true } as const;
type Times = Record<keyof typeof interviewTimes, Date | null>;

/** Work sent just before Finish may still be on its way. Browsers lock at once. */
const LOCK_GRACE_MS = 5_000;
/** For interviews that nobody finishes. */
const OPEN_FOR_MS = 24 * 60 * 60_000;
/** After Finish a candidate can come back for this long, in case their connection dropped. The same as for the call. */
const COME_BACK_MS = 15 * 60_000;

/** When a candidate's board, code and notes lock. null before the start. */
export function workLocksAt({ startedAt, stageEndsAt, endedAt }: Times): Date | null {
    if (!startedAt) return null;
    if (endedAt) return new Date(endedAt.getTime() + LOCK_GRACE_MS);
    // Counting from the running stage as well lets an interviewer reopen an old interview
    return new Date(Math.max(startedAt.getTime(), stageEndsAt?.getTime() ?? 0) + OPEN_FOR_MS);
}

/**
 * `waiting`: not started, so the problem is still secret. `finished`: the work is locked.
 * `closed`: they cannot open the room any more. Someone who is still inside may stay.
 * Interviewers, and people practising alone, are always `open`.
 */
export type CandidatePhase = 'waiting' | 'open' | 'finished' | 'closed';

export function candidatePhase(role: RoomAccessRole, interview: Times | null | undefined): CandidatePhase {
    if (role !== 'CANDIDATE' || !interview) return 'open';
    const locksAt = workLocksAt(interview);
    if (!locksAt) return 'waiting';
    if (Date.now() < locksAt.getTime()) return 'open';
    const { endedAt } = interview;
    return endedAt && Date.now() < endedAt.getTime() + COME_BACK_MS ? 'finished' : 'closed';
}

/** The same, for callers that have not loaded the interview. Asks the database only about candidates. */
export async function loadCandidatePhase(
    db: Pick<PrismaClient, 'interview'>,
    role: RoomAccessRole,
    roomId: number
): Promise<CandidatePhase> {
    if (role !== 'CANDIDATE') return 'open';
    const times = await db.interview.findUnique({ where: { roomId }, select: interviewTimes });
    return candidatePhase(role, times);
}
