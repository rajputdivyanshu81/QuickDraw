/**
 * SERVER ONLY. EventBridge Scheduler puts a message into our SQS queue when a reminder is due (ADR 039). The worker
 * takes it from there. The message says which reminder it is, and nothing about the people or the interview.
 */
const TIMEOUT_MS = 8_000;

const setting = (name: string) => process.env[name]?.trim() || undefined;
/** Without these, reminders wait at Brevo. */
export const isSchedulerReady = () => !!setting('AWS_REGION') && !!setting('REMINDER_QUEUE_ARN') && !!setting('REMINDER_ROLE_ARN');

export interface DueReminder {
    interviewId: number;
    /** Interview.reminderBatch. After any change of the plan it is another one, and this message means nothing. */
    batch: string;
    /** Minutes before the start */
    before: number;
}

type Scheduler = { client: import('@aws-sdk/client-scheduler').SchedulerClient; Create: typeof import('@aws-sdk/client-scheduler').CreateScheduleCommand };
let scheduler: Promise<Scheduler> | undefined;
const schedulerClient = () => scheduler ??= import('@aws-sdk/client-scheduler').then(({ SchedulerClient, CreateScheduleCommand }) =>
    ({ client: new SchedulerClient({ region: setting('AWS_REGION') }), Create: CreateScheduleCommand }));

/** Doing it twice makes one. */
export async function scheduleReminder(reminder: DueReminder, at: Date): Promise<void> {
    const { client, Create } = await schedulerClient();
    const deadQueue = setting('REMINDER_DEAD_QUEUE_ARN');
    try {
        await client.send(new Create({
            Name: `${reminder.batch}-${reminder.before}`,
            GroupName: setting('REMINDER_SCHEDULE_GROUP'),
            // It takes no milliseconds and no Z
            ScheduleExpression: `at(${at.toISOString().slice(0, 19)})`,
            ScheduleExpressionTimezone: 'UTC',
            FlexibleTimeWindow: { Mode: 'OFF' },
            ActionAfterCompletion: 'DELETE',
            Target: {
                Arn: setting('REMINDER_QUEUE_ARN'),
                RoleArn: setting('REMINDER_ROLE_ARN'),
                Input: JSON.stringify(reminder),
                // Later than that it would come after the interview has started
                RetryPolicy: { MaximumEventAgeInSeconds: 60 * 60 },
                ...(deadQueue && { DeadLetterConfig: { Arn: deadQueue } })
            }
        }), { abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
        if ((e as { name?: string }).name !== 'ConflictException') throw e;
    }
}
