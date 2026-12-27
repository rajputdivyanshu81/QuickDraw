/** Takes reminders that are due out of the SQS queue. EventBridge Scheduler puts them there at the right time. */
import { ChangeMessageVisibilityCommand, DeleteMessageCommand, ReceiveMessageCommand, SQSClient, type Message } from '@aws-sdk/client-sqs';
import { sendDueReminder } from 'http-backend/tasks';

/** As long as SQS allows, so that an empty queue costs almost nothing. */
const WAIT_SECONDS = 20;
const AT_ONCE = 5;
/** After the first, second, … failure. The queue decides how many there are, and then moves the message to its dead-letter queue. */
const PAUSES_SECONDS = [15, 60, 180, 300];
const AFTER_ERROR_MS = 5_000;

export interface ReminderQueue {
    isAway(): boolean;
    /** Takes nothing new and finishes what was begun. */
    stop(): Promise<void>;
}

export function takeReminders(queueUrl: string, onTurn: () => void): ReminderQueue {
    const sqs = new SQSClient({ region: process.env.AWS_REGION });
    const stopping = new AbortController();
    let isAway = false;

    async function work({ Body, ReceiptHandle, Attributes }: Message) {
        try {
            await sendDueReminder(JSON.parse(Body ?? ''));
        } catch (e) {
            console.error('Could not work on a reminder:', e instanceof Error ? e.name : 'unknown');
            const tries = Number(Attributes?.ApproximateReceiveCount ?? 1);
            const pause = PAUSES_SECONDS[Math.min(tries, PAUSES_SECONDS.length) - 1];
            await sqs.send(new ChangeMessageVisibilityCommand({ QueueUrl: queueUrl, ReceiptHandle, VisibilityTimeout: pause }));
            return;
        }
        // If this fails it comes again, and the database knows that it was sent
        await sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle }));
    }

    const running = (async () => {
        while (!stopping.signal.aborted) {
            onTurn();
            try {
                const { Messages = [] } = await sqs.send(new ReceiveMessageCommand({
                    QueueUrl: queueUrl, WaitTimeSeconds: WAIT_SECONDS, MaxNumberOfMessages: AT_ONCE, MessageSystemAttributeNames: ['ApproximateReceiveCount']
                }), { abortSignal: stopping.signal });
                isAway = false;
                for (const result of await Promise.allSettled(Messages.map(work))) {
                    if (result.status === 'rejected') console.warn('SQS did not take an answer, so a reminder comes again:', (result.reason as Error).name);
                }
            } catch (e) {
                if (stopping.signal.aborted) break;
                if (!isAway) console.warn('No answer from SQS:', e instanceof Error ? e.name : 'unknown');
                isAway = true;
                await new Promise<void>(resolve => {
                    const timer = setTimeout(resolve, AFTER_ERROR_MS);
                    stopping.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
                });
            }
        }
    })();

    return {
        isAway: () => isAway,
        async stop() {
            stopping.abort();
            await running;
            sqs.destroy();
        }
    };
}
