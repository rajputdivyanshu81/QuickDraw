import { cleanLog, frameText, type CleanLog } from '@repo/common/clean';
import { currentWork } from '@repo/monitoring/work';

const LEVELS = { debug: 'debug', log: 'info', info: 'info', warn: 'warn', error: 'error' } as const;
type Method = keyof typeof LEVELS;

/** The console as it was. Things of our own that go wrong are said here, so that nothing goes round in circles. */
const plain: Partial<Record<Method, (...args: unknown[]) => void>> = {};
export const say = (method: Method, text: string) => (plain[method] ?? console[method])(text);

/**
 * Cleans everything that is written with console, so the places that write stay as they are.
 * `json`: one object for each line, for Loki. `failed` hears of every console.error.
 */
export function cleanConsole({ json, service, failed }: { json: boolean; service: string; failed: (log: CleanLog) => void }): () => void {
    if (plain.log) return () => {};
    for (const [method, level] of Object.entries(LEVELS) as [Method, string][]) {
        const write = plain[method] = console[method].bind(console);
        console[method] = (...args: unknown[]) => {
            let log: CleanLog;
            try {
                log = cleanLog(args);
            } catch {
                log = { text: 'Something could not be written to the log', error: null };
            }
            const work = currentWork();
            // Node writes its own warnings as errors
            const isError = level === 'error' && !/^\(node:\d+\) /.test(log.text);
            const stack = log.error?.frames.map(frameText).join('\n');
            write(json
                ? JSON.stringify({ time: new Date().toISOString(), level: level === 'error' && !isError ? 'warn' : level, service, message: log.text, ...(work && { requestId: work.id, ...(work.name && { work: work.name }) }), ...(stack && { stack }) })
                : stack ? `${log.text}\n${stack}` : log.text);
            if (isError) {
                if (work) work.failed = true;
                failed(log);
            }
        };
    }
    return () => {
        for (const method of Object.keys(plain) as Method[]) {
            console[method] = plain[method]!;
            delete plain[method];
        }
    };
}

