// The thread that talks to Kafka. Only board-history.ts starts it, and nothing else loads the client.
import { parentPort, workerData } from 'node:worker_threads';
import { ProduceAcks, Producer, stringSerializers } from '@platformatic/kafka';
import type { DrawingEvent, KafkaSettings } from './board-history.js';

const TOPIC = 'quickdraw.board-events';

const { brokers, login } = workerData as KafkaSettings;
const producer = new Producer({
  clientId: 'quickdraw-ws',
  bootstrapBrokers: brokers,
  serializers: stringSerializers,
  acks: ProduceAcks.ALL,
  // board-history.ts tries again, and knows how much waits
  retries: 0,
  connectTimeout: 3_000,
  requestTimeout: 5_000,
  tls: login ? {} : undefined,
  sasl: login ? { mechanism: 'SCRAM-SHA-512', ...login } : undefined
});

/** The code of the first cause. Never the text, which can name machines. */
function codeOf(error: any): string {
  const cause = error?.cause ?? error?.errors?.[0];
  return cause ? codeOf(cause) : String(error?.apiId ?? error?.code ?? error?.name);
}

parentPort!.on('message', async (events: DrawingEvent[]) => {
  try {
    await producer.send({
      messages: events.map(({ room, kind, at }) => ({
        topic: TOPIC, key: String(room), value: JSON.stringify({ room, kind, at }), timestamp: BigInt(at)
      }))
    });
    parentPort!.postMessage(null);
  } catch (e) {
    parentPort!.postMessage(codeOf(e));
  }
});
