import 'dotenv/config';
import { startMonitoring, stopMonitoring } from '@repo/monitoring';
import { startWorker } from './worker.js';

startMonitoring({ service: 'quickdraw-worker', redisUp: () => false }); // it does not use Redis

/** Kubernetes waits 30 seconds after it asked, and then ends the process. What is not finished by then is done by another worker. */
const LONGEST_STOP_MS = 25_000;

startWorker().then(worker => {
    console.log(`The worker is running. Its health check is on port ${worker.port}.`);
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
        process.once(signal, () => {
            console.log('The worker finishes what it began and stops.');
            setTimeout(() => process.exit(1), LONGEST_STOP_MS).unref();
            void worker.stop().then(stopMonitoring).then(() => process.exit(0));
        });
    }
}, async e => {
    console.error('The worker did not start:', e);
    await stopMonitoring();
    process.exit(1);
});
