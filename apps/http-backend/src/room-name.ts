/** Rooms we named ourselves have a random id in them. */
const isGenerated = (slug: string) => /[0-9a-f]{8}-[0-9a-f]{4}|^(room|hld|lld|dsa)-[0-9a-z]{10,}$/i.test(slug);

/** What people call this room, or null when nobody named it. */
export const boardName = ({ title, slug }: { title: string | null; slug: string }): string | null =>
    title ?? (isGenerated(slug) ? null : slug);
