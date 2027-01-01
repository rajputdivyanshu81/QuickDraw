import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT } from '../stack/paths.mjs';

/** One request to an AI company. */
export interface Asked {
    /** Such as api.anthropic.com */
    company: string;
    system: string;
    /** The newest is the last one. */
    messages: { role: string; text: string; pictures: string[] }[];
}

/** What the AI answers: words, or the number of an error. */
type Answer = string | number;

interface Socket {
    on: (event: 'message', listener: (data: Buffer, isBinary: boolean) => void) => void;
    send: (data: string | Buffer) => void;
    close: () => void;
}

const HEARD_RATE = 16_000, SPOKEN_RATE = 24_000;
/** Louder than this is somebody who talks. */
const LOUD = 0.01;
/** Longer than the breaks between two sentences of one person. */
const QUIET_MS = 700;

function loudness(sound: Buffer) {
    let sum = 0;
    for (let i = 0; i + 1 < sound.length; i += 2) sum += (sound.readInt16LE(i) / 32_768) ** 2;
    return Math.sqrt(sum / (sound.length / 2));
}

/** A quiet tone, about half as long as somebody needs to say these words. */
function tone(words: string) {
    const samples = Math.ceil(words.length * 0.03 * SPOKEN_RATE), sound = Buffer.alloc(samples * 2);
    for (let i = 0; i < samples; i++) sound.writeInt16LE(Math.round(6_000 * Math.sin(2 * Math.PI * 440 * i / SPOKEN_RATE)), i * 2);
    return sound;
}

async function bodyOf(req: IncomingMessage) {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    return JSON.parse(Buffer.concat(parts).toString()) as Request;
}

type Block = { type: string; text?: string; source?: { data: string }; image_url?: { url: string } };
type Content = string | Block[];
interface Request { model: string; stream?: boolean; system?: Content; messages: { role: string; content: Content }[] }

const blocks = (content: Content = []): Block[] => typeof content === 'string' ? [{ type: 'text', text: content }] : content;
const textOf = (content?: Content) => blocks(content).flatMap(block => block.text ?? []).join('\n');
const picturesOf = (content: Content) => blocks(content).flatMap(block => block.source?.data ?? block.image_url?.url ?? []);

/**
 * Stands in for the AI companies and for Deepgram, so no key and no money is needed. The sound is real: it goes from a
 * browser over LiveKit to the AI interviewer and back. Only what the sound means comes from the test.
 */
export class PretendedServices {
    /** What the AI was asked, the newest last. */
    readonly asked: Asked[] = [];
    /** What the AI interviewer said aloud, the newest last. */
    readonly spoken: string[] = [];
    /** What it heard. */
    readonly heard: string[] = [];
    /** How many seconds of sound went to speech recognition, which costs money for each one. */
    secondsHeard = 0;
    answer: (asked: Asked) => Answer = () => 'What does that part do?';
    readonly #words: string[] = [];
    readonly #server = createServer((req, res) => void this.#answer(req, res).catch(error => { console.error(error); res.destroy(); }));

    /** The words for the next time that somebody talks. */
    nextWords(words: string) {
        this.#words.push(words);
    }

    async start() {
        const { WebSocketServer } = createRequire(path.join(ROOT, 'apps/ws-backend/package.json'))('ws') as {
            WebSocketServer: new (options: object) => { on: (event: 'connection', listener: (socket: Socket, req: IncomingMessage) => void) => void }
        };
        new WebSocketServer({ server: this.#server }).on('connection', (socket, { url }) => url?.startsWith('/v1/listen') ? this.#listen(socket) : this.#speak(socket));
        await new Promise<void>(done => this.#server.listen(0, '127.0.0.1', done));
        return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    }

    stop() {
        this.#server.closeAllConnections();
        this.#server.close();
    }

    async #answer(req: IncomingMessage, res: ServerResponse) {
        // hook.mjs puts the company in front of the path. What goes over TLS keeps its address, and only the host tells it.
        const [, first] = req.url!.split('/'), company = first!.includes('.') ? first! : req.headers.host!;
        const isClaude = company === 'api.anthropic.com';
        const { model, stream, system, messages } = await bodyOf(req);
        const isSystem = ({ role }: { role: string }) => role === 'system' || role === 'developer';
        const asked: Asked = {
            company,
            system: [textOf(system), ...messages.filter(isSystem).map(({ content }) => textOf(content))].join('\n'),
            messages: messages.filter(message => !isSystem(message)).map(({ role, content }) => ({ role, text: textOf(content), pictures: picturesOf(content) }))
        };
        this.asked.push(asked);
        const text = this.answer(asked);
        if (typeof text === 'number') {
            res.writeHead(text, { 'Content-Type': 'application/json' });
            return res.end('{"type":"error","error":{"type":"pretended","message":"An error of the tests"}}');
        }

        const usage = { input_tokens: 1, output_tokens: 1 }, base = { id: 'pretended', model };
        const claude = { ...base, type: 'message', role: 'assistant', usage };
        if (!stream) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(isClaude
                ? { ...claude, content: [{ type: 'text', text }], stop_reason: 'end_turn' }
                : { ...base, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }] }));
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        const send = (data: { type?: string }) => res.write(`${data.type ? `event: ${data.type}\n` : ''}data: ${JSON.stringify(data)}\n\n`);
        if (isClaude) {
            send({ type: 'message_start', message: { ...claude, content: [], stop_reason: null } } as object);
            send({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } as object);
            send({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } as object);
            send({ type: 'content_block_stop', index: 0 } as object);
            send({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage } as object);
            send({ type: 'message_stop' });
        } else {
            const chunk = (delta: object, finish_reason: string | null) => send({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] } as object);
            chunk({ role: 'assistant', content: text }, null);
            chunk({}, 'stop');
            res.write('data: [DONE]\n\n');
        }
        res.end();
    }

    /** Speech recognition: when it gets quiet after something loud, somebody has said something. */
    #listen(socket: Socket) {
        let samples = 0, start = 0, quiet: NodeJS.Timeout | undefined;
        const seconds = () => samples / HEARD_RATE;
        const send = (message: object) => socket.send(JSON.stringify(message));
        const result = (transcript: string, isFinal: boolean) => {
            const parts = transcript.split(' '), each = (seconds() - start) / parts.length;
            const words = parts.map((word, i) => ({ word, start: start + i * each, end: start + (i + 1) * each, confidence: 0.99 }));
            send({ type: 'Results', metadata: { request_id: 'pretended' }, is_final: isFinal, speech_final: isFinal, start, duration: seconds() - start, channel: { alternatives: [{ transcript, confidence: 0.99, words }] } });
        };
        socket.on('message', (data, isBinary) => {
            if (!isBinary) {
                if ((JSON.parse(String(data)) as { type: string }).type === 'CloseStream') socket.close();
                return;
            }
            samples += data.length / 2;
            this.secondsHeard += data.length / 2 / HEARD_RATE;
            if (loudness(data) < LOUD) return;
            if (!quiet) {
                start = seconds();
                send({ type: 'SpeechStarted' });
            } else clearTimeout(quiet);
            quiet = setTimeout(() => {
                quiet = undefined;
                const words = this.#words.shift() ?? 'Nobody expected these words.';
                this.heard.push(words);
                result(words, true);
            }, QUIET_MS);
        });
    }

    /** The voice: a tone for everything that the AI interviewer says. */
    #speak(socket: Socket) {
        let words = '';
        socket.on('message', data => {
            const message = JSON.parse(String(data)) as { type: string; text?: string };
            if (message.type === 'Speak') words += message.text;
            else if (message.type === 'Close') socket.close();
            else if (message.type === 'Flush') {
                if (words.trim()) {
                    this.spoken.push(words.trim());
                    socket.send(tone(words));
                }
                words = '';
                socket.send('{"type":"Flushed"}');
            }
        });
    }
}
