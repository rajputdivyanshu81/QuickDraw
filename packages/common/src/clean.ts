/**
 * Takes private things out of what leaves a server or a browser as a log line, an error report or a trace.
 * People send us their own AI keys, login tokens, secret links and the code of candidates, and an AI key can be any
 * text. So patterns are only the second guard. The first is to keep just what our own code wrote: errors lose
 * everything in quotes, because that is where libraries repeat what they were given, and objects are left out.
 */

const LONGEST = 8_000;
const MOST_FRAMES = 30;
const GONE = '…';

/** One place in a stack. Only names and numbers can match, so a message that looks like a stack hides nothing. */
const FRAME = /^\s+at (?:async )?(?:((?:new )?[\w$.<>#]+(?: \[as [\w$.]+\])?) \()?((?:[A-Za-z]:|file:|node:|https?:|webpack-internal:|[\\/])?[^\s()?#'"`]*):(\d+):(\d+)\)?$/;

export interface Frame { fn: string | null; file: string; line: number; column: number }

/** Where our code or a library is, without the name of the computer's user or an address someone opened. */
function shortFile(file: string): string {
    const path = file.replaceAll('\\', '/');
    if (path.startsWith('node:')) return path;
    const known = path.match(/.*\/(node_modules\/(?!\.pnpm\/).+)$/) ?? path.match(/\/(_next\/static\/.+)$/) ?? path.match(/.*\/((?:apps|packages)\/.+)$/);
    return known ? known[1]! : 'elsewhere';
}

function readFrame(line: string): Frame | null {
    if (line.length > 1_000) return null;
    const found = FRAME.exec(line.trimEnd());
    return found && { fn: found[1] ?? null, file: shortFile(found[2]!), line: Number(found[3]), column: Number(found[4]) };
}
/** A place inside the engine, which has no file. */
const isNative = (line: string) => /^\s+at (?:async )?(?:new )?[\w$.<>]{1,80} \((?:<anonymous>|native|index \d+)\)$/.test(line.trimEnd());

export const frameText = ({ fn, file, line, column }: Frame) => `    at ${fn ? `${fn} (${file}:${line}:${column})` : `${file}:${line}:${column}`}`;

/** Public addresses belong to people. The others are our own servers. */
const isOurs = (ip: string) => /^(?:0|10|127)\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(ip);

const QUOTES = `"'\``;

/** From the first quote to the last: a quoted text may have quotes in it, so pairs cannot be trusted. */
function withoutQuotes(text: string): string {
    // Which property was missing, and which of its errors PostgreSQL means, are worth keeping and never from a person
    const kept: string[] = [];
    const rest = text.replaceAll('\u0000', '')
        .replace(/\((reading|setting) '([A-Za-z_$][\w$]{0,30})'\)$/gm, (_all, verb, name) => `(${verb} \u0000${kept.push(name) - 1}\u0000)`)
        .replace(/\bPostgresError \{ code: "([0-9A-Z]{5})"/, (_all, code) => `PostgresError ${code} {`);
    // An apostrophe inside a word is no quote
    const isQuote = (i: number) => QUOTES.includes(rest[i]!) && !(rest[i] === "'" && /\w/.test(rest[i - 1] ?? '') && /\w/.test(rest[i + 1] ?? ''));
    let first = -1, last = -1, count = 0;
    for (let i = 0; i < rest.length; i++) if (isQuote(i)) {
        if (first < 0) first = i;
        last = i;
        count++;
    }
    const cut = !count ? rest
        // One is left over, so we do not know where the text ends that somebody gave us
        : rest.slice(0, first) + GONE + (count % 2 ? '' : rest.slice(last + 1));
    return cut.replace(/\u0000(\d+)\u0000/g, (_all, i) => `'${kept[Number(i)] ?? ''}'`);
}

const PRISMA = /^[^\n]*\binvocation(?: in)?:?[^\S\n]*\n/m;

function cleanMessage(message: string): string {
    // Quotes first, and in the whole text: in a piece of it, one could begin that ends outside
    return withoutQuotes(message.replace(PRISMA, ''))
        .slice(0, LONGEST)
        // Only where it went. The rest can hold a token, and so can the name in front of the @
        .replace(/\b([a-z][a-z0-9+.-]{1,20}):\/\/(?:[^\s/@]*@)?([\w.-]+(?::\d+)?)?\S*/gi, (_all, scheme, host) =>
            /^(?:https?|wss?)$/i.test(scheme) && host ? `${scheme}://${host}/${GONE}` : `${scheme}://${GONE}`)
        .replace(/[^\s@<>()"',;:=]+@[^\s@<>()"',;:=]+/g, GONE)
        .replace(/\b(bearer|basic)\s+\S+/gi, `$1 ${GONE}`)
        .replace(/\b([\w-]*(?:token|api[_-]?key|secret|password|authorization|cookie|signature))\b\s*[=:]\s*\S+/gi, `$1 ${GONE}`)
        .replace(/=\(.*\)/g, `=(${GONE})`) // Key (email)=(ann@example.com), from PostgreSQL
        .replace(/[?&][\w.~%[\]-]+=\S*/g, `?${GONE}`)
        .replace(/\b(?:sk|pk|rk|gsk|xai|whsec|eyJ)[\w-]*[-_.][\w.-]{6,}/g, GONE)
        // Keys, tokens and ids of people. Words of our own are shorter or have no digit.
        .replace(/[A-Za-z0-9_-]{20,}/g, word => /\d/.test(word) || word.length >= 40 ? GONE : word)
        .replace(/[A-Za-z0-9+/_=-]{40,}/g, GONE)
        .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, ip => isOurs(ip) ? ip : GONE)
        .replace(/(?:[0-9a-f]{1,4}:){2,7}(?::?[0-9a-f]{1,4}){1,7}|(?:[0-9a-f]{1,4}:){1,6}:[0-9a-f:]+/gi, GONE)
        .trim();
}

/** Any text, also one with a stack in it. */
export function cleanText(text: string): string {
    const lines = text.split('\n'), frames: string[] = [];
    // Only at the end: something that looks like a place in the middle belongs to the message
    while (lines.length) {
        const line = lines.at(-1)!, frame = readFrame(line);
        if (!frame && !isNative(line)) break;
        if (frame) frames.unshift(frameText(frame));
        lines.pop();
    }
    return [cleanMessage(lines.join('\n')), ...frames.slice(0, MOST_FRAMES)].join('\n');
}

/** The line that says what is wrong. Prisma shows the call that it was given first. */
function mainLine(message: string, last: boolean): string {
    const lines = message.split('\n').map(line => line.trim()).filter(Boolean);
    return (last ? lines.at(-1) : lines[0]) ?? '';
}

export interface CleanError { name: string; code: string | null; message: string; frames: Frame[] }

const word = (value: unknown, otherwise: string | null) =>
    (typeof value === 'number' || (typeof value === 'string' && /^[\w$.-]{1,60}$/.test(value))) ? cleanMessage(String(value)) || otherwise : otherwise;

/** Reads a field that may be a trap: what was thrown can be anything. */
function field(from: object, key: string): unknown {
    try {
        return (from as Record<string, unknown>)[key];
    } catch {
        return undefined;
    }
}

/** An object can fail to become a text, and has nothing we want. */
const plain = (value: unknown) => typeof value === 'object' || typeof value === 'function' ? '' : String(value ?? '');

const isErrorLike = (value: unknown): value is object => value instanceof Error || (typeof value === 'object' && value !== null && typeof field(value, 'message') === 'string');

/** Everything else an error carries, such as the body of the request it came from, is left behind. */
export function cleanError(error: object): CleanError {
    const message = plain(field(error, 'message'));
    const stack = plain(field(error, 'stack'));
    return {
        name: word(field(error, 'name'), null) ?? 'Error',
        code: word(field(error, 'code') ?? field(error, 'reason') ?? field(error, 'status'), null),
        message: mainLine(cleanMessage(message), PRISMA.test(message)),
        // The message is in the stack too, and one with line breaks must not pass as a place
        frames: stack.slice(message && stack.includes(message) ? stack.indexOf(message) + message.length : 0)
            .split('\n').flatMap(line => readFrame(line) ?? []).slice(0, MOST_FRAMES)
    };
}

export const errorTitle = ({ name, code, message }: CleanError) => `${name}${code ? ` ${code}` : ''}${message ? `: ${message}` : ''}`;

export interface CleanLog { text: string; error: CleanError | null }

/** What was given to console.log or console.error, as one text, and the first error in it. */
export function cleanLog(args: readonly unknown[]): CleanLog {
    let error: CleanError | null = null;
    const parts = args.map(arg => {
        if (typeof arg === 'string') return cleanText(arg);
        if (isErrorLike(arg)) {
            const clean = cleanError(arg);
            error ??= clean;
            return errorTitle(clean);
        }
        // An object can be a decoded login or a whole request
        if (typeof arg === 'object' && arg !== null) return Array.isArray(arg) ? `[${arg.length}]` : `{${GONE}}`;
        return typeof arg === 'function' || typeof arg === 'symbol' ? GONE : cleanText(String(arg));
    });
    return { text: parts.join(' '), error };
}
