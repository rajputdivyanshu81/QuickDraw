/** Measuring and breaking the words on the board. */

let measuring: CanvasRenderingContext2D | null | undefined;
/** The board is drawn again many times a second, mostly with the same words. */
const known = new Map<string, number>();

/** Has its own canvas, because the font of the board changes while it is drawn. A guess where there is no canvas. */
export function textWidth(text: string, size: number): number {
    if (measuring === undefined) measuring = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (!measuring) return text.length * size * 0.56;
    const key = `${size} ${text}`;
    let width = known.get(key);
    if (width === undefined) {
        measuring.font = `${size}px Arial`;
        width = measuring.measureText(text).width;
        if (known.size > 5000) known.clear();
        known.set(key, width);
    }
    return width;
}

/** Breaks a text into lines that fit. A word that is too long for a line of its own is cut. */
export function wrapText(text: string, size: number, room: number): string[] {
    return text.split("\n").flatMap((paragraph) => {
        const lines: string[] = [];
        let line = "";
        for (let word of paragraph.split(/\s+/).filter(Boolean)) {
            const longer = line ? `${line} ${word}` : word;
            if (textWidth(longer, size) <= room) {
                line = longer;
                continue;
            }
            if (line) lines.push(line);
            while (textWidth(word, size) > room) {
                const letters = [...word];
                let fits = letters.length - 1;
                while (fits > 1 && textWidth(letters.slice(0, fits).join(""), size) > room) fits--;
                if (fits < 1) break;
                lines.push(letters.slice(0, fits).join(""));
                word = letters.slice(fits).join("");
            }
            line = word;
        }
        return [...lines, line];
    });
}
