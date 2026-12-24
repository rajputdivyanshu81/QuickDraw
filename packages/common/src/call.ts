import { z } from 'zod';

/** Candidates may come in this long before the interview starts. Interviewers at any time. */
export const EARLY_JOIN_MINUTES = 15;
/** After the interview ended, a candidate may come back to a call this long, in case their connection dropped. */
export const REJOIN_MINUTES = 15;
/** The video provider deletes a recording after this. */
export const RECORDING_DAYS = 14;

/** What the page needs before anyone joins. */
export interface CallInfo {
    /** false when the server has no keys for the video provider */
    available: boolean;
    /** May record, and may end the call for everyone */
    host: boolean;
    /** When a candidate may join. null when they already can. */
    opensAt: string | null;
    /** The interview was cancelled, or is over. Candidates cannot join. */
    closed: boolean;
}

/** Lets one person into one call for an hour. The browser asks for a new one before that. */
export interface CallTicket {
    apiKey: string;
    token: string;
    callType: string;
    callId: string;
    userId: string;
    name: string;
    host: boolean;
}

export interface Recording {
    id: number;
    roomId: number;
    /** The interview's title, or the name of the room */
    title: string;
    startedAt: string;
    endedAt: string;
    keptUntil: string;
    /** May this person share and delete it? The fields below are only sent to them. */
    canManage: boolean;
    shared?: boolean;
    /** Who can watch it once it is shared: the candidate, or everyone who can open the room and has the key */
    audience?: 'candidate' | 'room';
    /** For the link to it. Room numbers can be guessed, so people who are not in the room need this too. */
    key?: string;
}

export interface RecordingList {
    /** Newest first */
    recordings: Recording[];
    /** Recorded, but the file is not ready yet */
    processing: { roomId: number; title: string; startedAt: string }[];
    /** The video provider could not be asked about every call, so something may be missing */
    incomplete: boolean;
}

export const JoinCallSchema = z.object({
    /** Sent when asking for a new token, so that never opens another call after this one ended. */
    callId: z.string().uuid().optional()
});
export const EndCallSchema = z.object({
    /** The call on the screen of whoever ends it. By now the room may have a newer one. */
    callId: z.string().uuid().optional()
});
/** The `key` in the address when someone asks for recordings. */
export const RecordingKeySchema = z.string().uuid();
export const RecordCallSchema = z.object({ recording: z.boolean() });
export const ShareRecordingSchema = z.object({ shared: z.boolean() });
