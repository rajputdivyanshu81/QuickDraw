/** One part of a page. An empty heading means the part before the first one. */
export interface SearchEntry {
    href: string;
    page: string;
    heading: string;
    group: string;
    text: string;
}

export interface SearchResult extends SearchEntry {
    /** A piece of the text around the first word that was found. */
    excerpt: string;
}

const MAX_RESULTS = 20;
const EXCERPT = 150;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Cuts common endings, so that "recordings" also finds "record" and "recorded". */
export function stem(word: string): string {
    const short = word.replace(/(ings?|ed|es|s)$/, "");
    return short.length >= 4 ? short : word;
}

const wordsOf = (query: string) => query.toLowerCase().split(/[^\p{L}\p{N}+#_]+/u).filter(Boolean);

/** Finds the words of a query in a text, at the start of a word. */
export function matcher(query: string): RegExp | null {
    const stems = wordsOf(query).map((word) => escape(stem(word)));
    return stems.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${stems.join("|")})[\\p{L}\\p{N}]*`, "giu") : null;
}

function scoreOf(entry: SearchEntry, words: string[]): number {
    const [page, heading, text] = [entry.page, entry.heading, entry.text].map((part) => part.toLowerCase()) as [string, string, string];
    let score = 0;
    for (const word of words) {
        const start = new RegExp(`(?<![\\p{L}\\p{N}])${escape(stem(word))}`, "gu");
        const count = (part: string) => part.match(start)?.length ?? 0;
        let points = Math.min(count(text), 5) * 2;
        if (count(heading)) points += 30;
        if (count(page)) points += entry.heading ? 12 : 40;
        // In the middle of a word, as in "WebSocket"
        if (!points && (heading.includes(word) || page.includes(word) || text.includes(word))) points = 1;
        // Every word has to be there
        if (!points) return 0;
        score += points;
    }
    const whole = words.join(" ");
    if (heading === whole || (!heading && page === whole)) score += 60;
    else if (words.length > 1 && (heading.includes(whole) || page.includes(whole))) score += 25;
    else if (words.length > 1 && text.includes(whole)) score += 8;
    return score;
}

function excerptOf(text: string, query: string): string {
    const at = matcher(query)?.exec(text)?.index ?? 0;
    if (text.length <= EXCERPT) return text;
    let from = Math.max(0, at - 50);
    if (from) from = text.indexOf(" ", from) + 1;
    let to = Math.min(text.length, from + EXCERPT);
    if (to < text.length) to = text.lastIndexOf(" ", to);
    const cut = text.slice(from, to);
    return `${from ? "…" : ""}${to < text.length ? `${cut.replace(/[.,:;]$/, "")}…` : cut}`;
}

export function search(index: SearchEntry[], query: string): SearchResult[] {
    const words = wordsOf(query);
    if (!words.length) return [];
    return index
        .map((entry, order) => ({ entry, order, score: scoreOf(entry, words) }))
        .filter(({ score }) => score > 0)
        // Equal results keep the order of the menu
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .slice(0, MAX_RESULTS)
        .map(({ entry }) => ({ ...entry, excerpt: excerptOf(entry.text, query) }));
}
