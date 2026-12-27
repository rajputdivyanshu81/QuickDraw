import { z } from 'zod';

/** What the link of a board lets a new person do. NONE: nobody new gets in. */
export const LINK_ACCESS = ['EDIT', 'VIEW', 'NONE'] as const;
export type LinkAccess = (typeof LINK_ACCESS)[number];

/** How someone who used the link may use the board. */
export const SHARED_ROLES = ['EDITOR', 'VIEWER'] as const;
export type SharedRole = (typeof SHARED_ROLES)[number];

export const SHARE_KEY = /^[A-Za-z0-9_-]{43}$/;
export const JoinBoardSchema = z.object({ key: z.string().regex(SHARE_KEY) });

/** `newLink` makes a new link, and the old one stops working. */
export const ChangeSharingSchema = z.object({ linkAccess: z.enum(LINK_ACCESS).optional(), newLink: z.literal(true).optional() })
    .refine(({ linkAccess, newLink }) => linkAccess || newLink);
export const ChangePersonSchema = z.object({ role: z.enum(SHARED_ROLES) });

export interface SharedPerson {
    userId: string;
    name: string;
    role: SharedRole;
}

/** What the owner sees in the Share window. */
export interface Sharing {
    linkAccess: LinkAccess;
    /** The secret part of the link. null for an older board, which everyone can open by its number. */
    key: string | null;
    people: SharedPerson[];
}

/** Sent as `room_access` to one browser when it joins, and when that changes. */
export interface RoomAccessMessage {
    /** The number of the room, also when it was opened by its name. */
    id: number;
    role: 'OWNER' | 'INTERVIEWER' | 'CANDIDATE' | 'GUEST' | SharedRole;
    canEdit: boolean;
    /** The server answers every numbered change with `saved` or `save_failed`. Older servers do not. */
    answers?: boolean;
}

/** To the browser that sent change `n`. `again`: the database is away, so it can work later. */
export type SaveAnswer = { type: 'saved'; n: number } | { type: 'save_failed'; n: number; again: boolean };
