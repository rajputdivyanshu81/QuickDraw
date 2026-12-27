import { createServer, type Server } from 'node:http';
import type { Histogram, Counter } from 'prom-client';
import { say } from '@repo/monitoring/logs';

export interface Gauges {
    /** Open windows, and rooms with somebody in them. Only the drawing server has them. */
    connections?: () => number;
    rooms?: () => number;
    redisUp: () => boolean;
    /** Events that never got to Kafka. Only the drawing server writes any. */
    historyLost?: () => number;
}

export interface Metrics {
    request(method: string, route: string, status: number, seconds: number): void;
    message(type: string, seconds: number): void;
    stop(): Promise<void>;
}

/** Each bucket is a series of its own for every route, so there are few. The limits of the alerts, 1.5 and 0.5, are among them. */
const REQUEST_SECONDS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2.5, 10, 60];
const MESSAGE_SECONDS = [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 5];

/** Serves the numbers on a port of their own. On the public port, anybody could read them. */
export async function startMetrics(port: number, gauges: Gauges): Promise<Metrics> {
    const { Registry, collectDefaultMetrics, Counter, Gauge, Histogram } = (await import('prom-client')).default;
    // Our own list, so that starting twice in one process does not fail
    const registry = new Registry();
    collectDefaultMetrics({ register: registry });

    const gauge = (name: string, help: string, read: () => number) =>
        new Gauge({ name, help, registers: [registry], collect() { this.set(read()); } });
    const { connections, rooms, redisUp, historyLost } = gauges;
    let messages: Counter<'type'> | undefined, messageSeconds: Histogram | undefined, requests: Histogram<'method' | 'route' | 'status'> | undefined;
    if (connections && rooms) {
        gauge('quickdraw_ws_connections', 'Open connections on this drawing server', connections);
        gauge('quickdraw_ws_rooms', 'Rooms with somebody in them on this drawing server', rooms);
        messages = new Counter({ name: 'quickdraw_ws_messages_total', help: 'Messages from browsers. invalid: could not be read', labelNames: ['type'], registers: [registry] });
        messageSeconds = new Histogram({ name: 'quickdraw_ws_message_seconds', help: 'How long a message took', buckets: MESSAGE_SECONDS, registers: [registry] });
    } else {
        requests = new Histogram({ name: 'http_request_duration_seconds', help: 'How long a request took', labelNames: ['method', 'route', 'status'], buckets: REQUEST_SECONDS, registers: [registry] });
    }
    // Without Redis in the settings there is nothing that could be down
    if (process.env.REDIS_URL?.trim()) gauge('quickdraw_redis_up', '1 when this server is connected to Redis', () => redisUp() ? 1 : 0);
    if (historyLost && process.env.KAFKA_BROKERS?.trim()) {
        new Counter({
            name: 'quickdraw_history_lost_total', help: 'Events of the history of the boards that were thrown away, because Kafka did not take them', registers: [registry],
            collect() { this.reset(); this.inc(historyLost()); }
        });
    }

    const server = createServer((req, res) => {
        if (req.method !== 'GET' || req.url?.split('?')[0] !== '/metrics') {
            res.writeHead(404).end();
            return;
        }
        registry.metrics().then(
            text => res.writeHead(200, { 'Content-Type': registry.contentType }).end(text),
            () => res.writeHead(500).end()
        );
    });
    await listen(server, port);

    return {
        request: (method, route, status, seconds) => requests?.observe({ method, route, status }, seconds),
        message(type, seconds) {
            messages?.inc({ type });
            messageSeconds?.observe(seconds);
        },
        stop: () => new Promise(done => {
            server.close(() => done());
            server.closeAllConnections();
        })
    };
}

function listen(server: Server, port: number): Promise<void> {
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, () => {
            server.off('error', reject);
            // Without a listener, one failure would end the whole process
            server.on('error', () => say('warn', 'The port for the metrics had a problem'));
            server.unref();
            resolve();
        });
    });
}
