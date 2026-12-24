import { z } from 'zod';

export const MAX_BOARD_TITLE = 80;
/** An empty title takes the name away again. */
export const RenameBoardSchema = z.object({ title: z.string().trim().max(MAX_BOARD_TITLE) });

/** One of the boards someone made. Interviews are not in this list. */
export interface Board {
    roomId: number;
    /** null when nobody named it. */
    title: string | null;
    createdAt: string;
    /** When its owner last opened it. null for a board from before this was saved. */
    lastOpenedAt: string | null;
}

export interface BoardList {
    boards: Board[];
    /** There are older ones that are not in the list. */
    more: boolean;
}
