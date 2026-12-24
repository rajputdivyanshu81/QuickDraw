import { z } from 'zod';

/**
 * Running code from the DSA screen. Python and TypeScript run in the browser of the person who
 * presses Run. Java and C++ need a real compiler, so the server passes them to a service for that.
 */
export const SERVER_RUN_LANGUAGES = ['java', 'cpp'] as const;
export type ServerRunLanguage = (typeof SERVER_RUN_LANGUAGES)[number];

/** More than a room can hold (MAX_CODE_CHARS), because the tests add their own code around the file. */
export const MAX_RUN_CODE_CHARS = 150_000;
export const MAX_RUN_INPUT_CHARS = 10_000;
/** Of the output, and again of the errors. Longer text is cut. */
export const MAX_RUN_OUTPUT_CHARS = 50_000;

/** Body of POST /code/run. */
export const RunCodeSchema = z.object({
    language: z.enum(SERVER_RUN_LANGUAGES),
    code: z.string().min(1).max(MAX_RUN_CODE_CHARS),
    /** What the program reads from standard input. */
    input: z.string().max(MAX_RUN_INPUT_CHARS)
});
export type RunCode = z.infer<typeof RunCodeSchema>;

/**
 * - finished: ended by itself without an error
 * - compile_error: never started
 * - crashed: ended with an error
 * - stopped: took too long or used too much memory
 * - too_much_output: stopped because it printed too much
 */
export type RunOutcome = 'finished' | 'compile_error' | 'crashed' | 'stopped' | 'too_much_output';

export interface RunResult {
    outcome: RunOutcome;
    output: string;
    errors: string;
}
