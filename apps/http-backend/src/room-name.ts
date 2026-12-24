import { randomUUID } from 'node:crypto';

/** Rooms we named ourselves have a random id in them. */
const isGenerated = (slug: string) => /[0-9a-f]{8}-[0-9a-f]{4}|^(room|hld|lld|dsa)-[0-9a-z]{10,}$/i.test(slug);

/**
 * The room that keeps the code of a practice page. Nobody else may open it, and only the server
 * makes private rooms, so a board that somebody gave such a name is not taken for one.
 */
const PRACTICE = { visibility: 'PRIVATE', prefix: 'practice-' } as const;
export const practiceRooms = { visibility: PRACTICE.visibility, slug: { startsWith: PRACTICE.prefix } } as const;
export const newPracticeRoom = () => ({ visibility: PRACTICE.visibility, slug: PRACTICE.prefix + randomUUID() });
export const isPracticeRoom = (room: { visibility: string; slug: string }) =>
    room.visibility === PRACTICE.visibility && room.slug.startsWith(PRACTICE.prefix);

/** What people call this room, or null when nobody named it. */
export const boardName = ({ title, slug }: { title: string | null; slug: string }): string | null =>
    title ?? (isGenerated(slug) ? null : slug);
