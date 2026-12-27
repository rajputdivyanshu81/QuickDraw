/** What apps/worker takes from this server. It must not lead to index.ts, which starts listening. */
export { isEmailReady } from './email.js';
export { isQueueOn, sendQueuedEmail, sweepEmails } from './email-tasks.js';
export { isRabbitConnected, stopRabbit, takeFromQueue } from './rabbit.js';
export { sendDueReminder } from './reminders.js';
