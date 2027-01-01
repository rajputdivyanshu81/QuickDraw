/** Must match lib/ai-workspace.ts in the frontend. */
export const PICTURE_TOPIC = 'quickdraw.board-picture';
const MAX_BYTES = 1024 * 1024;

type Chunks = { [Symbol.asyncIterator](): { next(): Promise<IteratorResult<Uint8Array>> } };

/** Holds only the newest picture of the board. */
export class BoardPicture {
  private received = 0;
  private newest?: { url: string; order: number };

  /** As a data URL. */
  get url(): string | undefined {
    return this.newest?.url;
  }

  async receive(chunks: Chunks): Promise<void> {
    const order = ++this.received;
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of chunks) {
      size += chunk.length;
      if (size > MAX_BYTES) return;
      parts.push(chunk);
    }
    const bytes = Buffer.concat(parts);
    // Every JPEG starts and ends like this. LiveKit does not say when the end of a picture got lost.
    if (size < 5 || bytes.readUIntBE(0, 3) !== 0xffd8ff || bytes.readUInt16BE(size - 2) !== 0xffd9) return;
    // A slow older picture must not replace a newer one
    if (order < (this.newest?.order ?? 0)) return;
    this.newest = { url: `data:image/jpeg;base64,${bytes.toString('base64')}`, order };
  }

  forget(): void {
    this.newest = undefined;
  }
}
