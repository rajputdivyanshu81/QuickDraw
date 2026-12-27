import { createServer } from 'node:http';
import { isEmailReady, isQueueOn, isRabbitConnected, stopRabbit, sweepEmails, sendQueuedEmail, takeFromQueue } from 'http-backend/tasks';
import { takeReminders } from './reminder-queue.js';

const EMAILS_AT_ONCE = 5;
const SWEEP_MS = 10_000;
/** One turn of a loop is much shorter, also when the email service is slow. Then it hangs, and a restart helps. */
const STUCK_MS = 10 * 60_000;

export interface Worker { port: number; stop(): Promise<void> }

/**
 * Sends the emails that wait in RabbitMQ, and reminders that are due in SQS. Each of them only with its settings.
 * Any number of these can run: the database decides who sends what.
 */
export async function startWorker(): Promise<Worker> {
    const queueUrl = process.env.REMINDER_QUEUE_URL?.trim(), hasEmails = isQueueOn();
    if (!isEmailReady()) throw new Error('Email is not set up. The worker needs the same settings for it as the server.');
    if (!hasEmails && !queueUrl) throw new Error('There is nothing to do without RABBITMQ_URL and EMAIL_TASK_SECRET, or REMINDER_QUEUE_URL.');

    const lastTurn = new Map<string, number>();
    const turn = (loop: string) => lastTurn.set(loop, Date.now());

    let sweep: Promise<unknown> = Promise.resolve(), timer: ReturnType<typeof setTimeout> | undefined, isStopping = false;
    const sweepAgain = () => {
        turn('sweep');
        sweep = sweepEmails().catch(e => console.error('Could not look for waiting emails:', e instanceof Error ? e.message : e)).then(() => {
            if (!isStopping) timer = setTimeout(sweepAgain, SWEEP_MS);
        });
    };
    if (hasEmails) {
        takeFromQueue(process.env.RABBITMQ_URL!.trim(), EMAILS_AT_ONCE, sendQueuedEmail);
        sweepAgain();
    }
    const reminders = queueUrl ? takeReminders(queueUrl, () => turn('reminders')) : null;

    // Broken only when a loop hangs. A restart does not bring RabbitMQ or SQS back, and emails go out without RabbitMQ too.
    const health = createServer((_req, res) => {
        const isStuck = [...lastTurn.values()].some(at => Date.now() - at > STUCK_MS);
        res.writeHead(isStuck ? 503 : 200, { 'content-type': 'application/json' }).end(JSON.stringify({
            status: isStuck ? 'stuck' : 'ok',
            rabbitmq: hasEmails ? (isRabbitConnected() ? 'ok' : 'away') : 'off',
            reminders: reminders ? (reminders.isAway() ? 'away' : 'ok') : 'off'
        }));
    });
    await new Promise<void>((resolve, reject) => health.once('error', reject).listen(Number(process.env.PORT || 8081), resolve));

    let stopped: Promise<void> | undefined;
    const stop = async () => {
        isStopping = true;
        clearTimeout(timer);
        await Promise.all([sweep, reminders?.stop(), stopRabbit()]);
        await new Promise(resolve => health.close(resolve));
    };
    return { port: (health.address() as { port: number }).port, stop: () => stopped ??= stop() };
}
