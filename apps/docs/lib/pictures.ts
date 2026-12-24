import { openSync, readSync, closeSync } from "node:fs";
import path from "node:path";

/** Width and height of a PNG in public/, from the first bytes of the file. With them the page does not jump while the picture loads. */
export function pictureSize(src: string): { width: number; height: number } {
    const file = openSync(path.join(process.cwd(), "public", src), "r");
    try {
        const head = Buffer.alloc(24);
        readSync(file, head, 0, 24, 0);
        if (head.toString("latin1", 1, 4) !== "PNG") throw new Error(`${src} is not a PNG`);
        return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    } finally {
        closeSync(file);
    }
}
