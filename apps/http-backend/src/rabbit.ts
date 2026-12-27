/**
 * SERVER ONLY. RabbitMQ tells a worker at once that an email has to be sent (ADR 039). A message holds only the id of
 * a row in EmailTask, and the row stays until the email was sent. So a message that gets lost is only a delay.
 */
import type { Channel, ChannelModel, ConfirmChannel, ConsumeMessage, RecoveringChannelModel } from 'amqplib';

export const EMAILS = 'quickdraw.emails';
/** Emails that were given up, and messages that workers died with again and again. For an alarm: the row is gone by then. */
export const FAILED = 'quickdraw.emails.failed';
const KEEP_FAILED_MS = 14 * 86_400_000;
/** How often RabbitMQ gives a message out again after workers died with it. */
const MAX_DELIVERIES = 20;
const ANSWER_MS = 5_000;

/** Gives back whether the message is done. false puts it into the queue of failed ones. */
type Take = (id: string) => Promise<boolean>;

let connection: Promise<RecoveringChannelModel> | undefined;
let channel: ConfirmChannel | null = null;
let consumerTag: string | null = null;
let told = false;
const busy = new Set<Promise<void>>();

export const isRabbitConnected = () => channel !== null;

/** Both servers do this, so it does not matter which one starts first. */
async function declareQueues(ch: Channel) {
    // Quorum queues are on disk before RabbitMQ confirms, and count how often a message came back
    await ch.assertQueue(FAILED, { durable: true, arguments: { 'x-queue-type': 'quorum', 'x-message-ttl': KEEP_FAILED_MS } });
    await ch.assertQueue(EMAILS, {
        durable: true,
        arguments: { 'x-queue-type': 'quorum', 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': FAILED, 'x-delivery-limit': MAX_DELIVERIES }
    });
}

function connect(url: string, take?: { work: Take; atOnce: number }): Promise<RecoveringChannelModel> {
    return import('amqplib').then(async amqp => {
        const model = await amqp.connect(url, {
            timeout: ANSWER_MS,
            recovery: {
                initialDelay: 500, maxDelay: 30_000, waitForConnect: false,
                setup: async (inner: ChannelModel) => {
                    const ch = await inner.createConfirmChannel();
                    // Without a listener, one error would end the whole process. After it comes "close".
                    ch.on('error', (e: Error) => console.error('RabbitMQ refused something:', e.message));
                    ch.on('close', () => {
                        if (channel === ch) channel = null;
                        // The rest of the connection is of no use without it, and a new one brings a new channel
                        void inner.close().catch(() => {});
                    });
                    await declareQueues(ch);
                    if (take) {
                        await ch.prefetch(take.atOnce);
                        const onMessage = (msg: ConsumeMessage | null) => {
                            if (!msg) return void ch.close().catch(() => {}); // somebody deleted the queue
                            const work = answer(ch, msg, take.work).finally(() => busy.delete(work));
                            busy.add(work);
                        };
                        consumerTag = (await ch.consume(EMAILS, onMessage)).consumerTag;
                    }
                    channel = ch;
                }
            }
        });
        // The address holds the password, so only the kind of error is named
        const away = (e: Error & { code?: string }) => {
            if (!told) console.warn('No connection to RabbitMQ:', e.code ?? e.name);
            told = true;
        };
        model.on('connect-failed', away);
        model.on('disconnect', away);
        model.on('error', () => {});
        model.on('connect', () => {
            if (told) console.log('RabbitMQ is back.');
            told = false;
        });
        return model;
    });
}

async function answer(ch: ConfirmChannel, msg: ConsumeMessage, work: Take): Promise<void> {
    const done = await work(msg.content.toString()).catch(e => {
        // The row knows when to try again, so the message has done its part
        console.error('Could not work on an email:', e instanceof Error ? e.message : e);
        return true;
    });
    // On another channel this message is not known. RabbitMQ gives it to somebody again, and that does no harm.
    if (channel !== ch) return;
    if (done) ch.ack(msg);
    else ch.nack(msg, false, false);
}

/** For the worker: takes messages until stopRabbit. */
export function takeFromQueue(url: string, atOnce: number, work: Take): void {
    connection ??= connect(url, { work, atOnce });
}

/** Resolves when RabbitMQ has it on disk. false when that is not sure. */
export async function putIntoQueue(id: string): Promise<boolean> {
    const url = process.env.RABBITMQ_URL?.trim();
    if (!url) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLong = new Promise<false>(resolve => { timer = setTimeout(resolve, ANSWER_MS, false); });
    const put = async () => {
        await (connection ??= connect(url)).then(model => model.waitForConnect());
        const ch = channel;
        return ch ? new Promise<boolean>(resolve => { ch.sendToQueue(EMAILS, Buffer.from(id), { persistent: true }, e => resolve(!e)); }) : false;
    };
    try {
        return await Promise.race([put(), tooLong]);
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

/** Takes nothing new, finishes what was begun, and then goes. */
export async function stopRabbit(): Promise<void> {
    if (!connection) return;
    if (channel && consumerTag) await channel.cancel(consumerTag).catch(() => {});
    await Promise.allSettled(busy);
    // Closing the whole connection at once can overtake the last answers, and then those messages come again
    await channel?.close().catch(() => {});
    await (await connection).close().catch(() => {});
    [connection, channel, consumerTag] = [undefined, null, null];
}
