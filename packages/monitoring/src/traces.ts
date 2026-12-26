/**
 * OpenTelemetry traces, written by hand. The ready-made instrumentation records whole addresses, and SQL, and then has to
 * be told what to leave out. Here a span has a name and numbers from our own code, and nothing else.
 */
import { tracingChannel } from 'node:diagnostics_channel';
import type { Span } from '@opentelemetry/api';
import { currentWork, type Work } from '@repo/monitoring/work';

export interface Traces {
    start(work: Work): void;
    end(work: Work, name: string, attributes: Record<string, string | number>): void;
    stop(): Promise<void>;
}

/** One of twenty. A trace of everything would cost more than what it watches. */
const DEFAULT_PART = 0.05;

export function partOfWork(text = process.env.OTEL_TRACES_SAMPLER_ARG): number {
    const part = Number(text);
    return text?.trim() && part >= 0 && part <= 1 ? part : DEFAULT_PART;
}

/** Only names such as Room.findUnique or publish. */
const isName = (value: unknown): value is string => typeof value === 'string' && /^[$\w.]{1,60}$/.test(value);

/** The address, and headers with a password for it, are read from OTEL_EXPORTER_OTLP_ENDPOINT and _HEADERS by the library. */
export async function startTraces(service: string): Promise<Traces> {
    const [{ ROOT_CONTEXT, SpanKind, SpanStatusCode, trace }, { BasicTracerProvider, BatchSpanProcessor, ParentBasedSampler, TraceIdRatioBasedSampler }, { OTLPTraceExporter }, { resourceFromAttributes }] = await Promise.all([
        import('@opentelemetry/api'),
        import('@opentelemetry/sdk-trace-base'),
        import('@opentelemetry/exporter-trace-otlp-proto'),
        import('@opentelemetry/resources')
    ]);
    // Never made global, so no library finds it and adds something of its own
    const provider = new BasicTracerProvider({
        resource: resourceFromAttributes({ 'service.name': process.env.OTEL_SERVICE_NAME?.trim() || service }),
        sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(partOfWork()) }),
        spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter())]
    });
    const tracer = provider.getTracer('quickdraw');

    /** A part of what is being done now. null when that is not traced. */
    const child = (name: string): Span | null => {
        const parent = currentWork()?.span;
        return parent?.isRecording() ? tracer.startSpan(name, { kind: SpanKind.CLIENT }, trace.setSpan(ROOT_CONTEXT, parent)) : null;
    };
    const finish = (span: Span, failed: boolean) => {
        // Without the message, which can repeat what somebody typed
        if (failed) span.setStatus({ code: SpanStatusCode.ERROR });
        span.end();
    };

    // Prisma 6.3 looks for this name, as @prisma/instrumentation does it. `false` keeps the engine from sending its SQL.
    (globalThis as { PRISMA_INSTRUMENTATION?: unknown }).PRISMA_INSTRUMENTATION = {
        helper: {
            isEnabled: () => false,
            getTraceParent: () => '00-10-10-00',
            dispatchEngineSpans() {},
            getActiveContext() {},
            runInChildSpan<T>(options: string | { name: string; attributes?: { name?: unknown } }, run: () => T): T {
                const called = typeof options === 'object' && options.name === 'operation' ? options.attributes?.name : undefined;
                const span = isName(called) ? child(`prisma ${called}`) : null;
                if (!span) return run();
                let result: T;
                try {
                    result = run();
                } catch (e) {
                    finish(span, true);
                    throw e;
                }
                Promise.resolve(result).then(() => finish(span, false), () => finish(span, true));
                return result;
            }
        }
    };

    // ioredis says here when it does something. It also gives the arguments, which are not looked at.
    const commands = new WeakMap<object, Span>();
    const redis = tracingChannel('ioredis:command');
    const listeners = {
        start(command: object) {
            const { command: name } = command as { command?: unknown };
            const span = isName(name) ? child(`redis ${name}`) : null;
            if (span) commands.set(command, span);
        },
        end() {},
        asyncStart() {},
        asyncEnd(command: object) {
            const span = commands.get(command);
            if (span) finish(span, 'error' in command);
        },
        error() {}
    };
    redis.subscribe(listeners);

    return {
        start(work) {
            work.span = tracer.startSpan('work', { kind: SpanKind.SERVER }, ROOT_CONTEXT);
        },
        end(work, name, attributes) {
            if (!work.span) return;
            work.span.updateName(name).setAttributes(attributes);
            finish(work.span, work.failed);
        },
        async stop() {
            redis.unsubscribe(listeners);
            delete (globalThis as { PRISMA_INSTRUMENTATION?: unknown }).PRISMA_INSTRUMENTATION;
            await provider.shutdown();
        }
    };
}
