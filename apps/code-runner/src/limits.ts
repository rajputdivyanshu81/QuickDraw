/** The first three are copies from packages/common/src/run.ts: the image holds only this folder. A test compares them. */
export const MAX_CODE_CHARS = 150_000;
export const MAX_INPUT_CHARS = 10_000;
export const MAX_SHOWN_CHARS = 50_000;

/** What a program may print, and again as errors. Wandbox stops at the same length. More would not fit in what the site reads. */
export const MAX_OUTPUT_BYTES = 128 * 1024;

const MB = 1024 * 1024;

export interface Limits {
    seconds: number;
    /** Of all its processes and files in memory together */
    memory: number;
    /** Address space of each process. Not for Java, which reserves far more than it uses. */
    addressSpace?: number;
    /** Threads count too */
    processes: number;
    fileSize: number;
    /** The folder /tmp, in memory */
    scratch: number;
}

/** http-backend waits 45 seconds for all of it, and a new machine has to start first. */
export const COMPILE: Limits = { seconds: 15, memory: 1536 * MB, processes: 128, fileSize: 64 * MB, scratch: 256 * MB };
/** Tests end themselves after 8 seconds and say which case took too long, so this only stops other programs. */
export const RUN: Limits = { seconds: 20, memory: 1024 * MB, processes: 256, fileSize: 16 * MB, scratch: 64 * MB };
