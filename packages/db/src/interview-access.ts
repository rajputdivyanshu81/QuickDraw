import type { RoomVisibility } from '@prisma/client';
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
