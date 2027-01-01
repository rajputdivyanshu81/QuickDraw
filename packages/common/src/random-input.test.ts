import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AI_PROVIDER_IDS, readAiSettings } from './ai.js';
import { cleanLog, cleanText } from './clean.js';
import { CandidateSchema, TeamNameSchema } from './team.js';
import { ClientMessageSchema } from './types.js';

/** What a stranger can send: any JSON, and JSON that looks nearly right, so that it gets past the first checks. */
const TYPES = ClientMessageSchema.options.map(option => option.shape.type.value);
const key = fc.oneof(fc.string(), fc.integer(), fc.constantFrom('1', '%', '', '__proto__'));
const shape = fc.oneof(fc.record({ id: fc.oneof(fc.string(), fc.uuid(), fc.constantFrom('a%', 'a_b', "a' OR 1=1")), x: fc.jsonValue() }, { requiredKeys: [] }), fc.jsonValue());
const message = fc.record({
    type: fc.constantFrom(...TYPES),
    roomId: key,
    n: fc.oneof(fc.nat(), fc.jsonValue()),
    shape,
    shapeId: fc.oneof(fc.string(), fc.uuid()),
    message: fc.oneof(fc.string(), shape.map(shape => JSON.stringify({ shape }))),
    update: fc.oneof(fc.base64String(), fc.string()),
    stateVector: fc.oneof(fc.base64String(), fc.string()),
    x: fc.double(),
    y: fc.double()
}, { requiredKeys: ['type', 'roomId'] });

describe('random input', () => {
    it('a message over the WebSocket is read or refused, never more', () => {
        let read = 0;
        fc.assert(fc.property(fc.oneof({ arbitrary: message, weight: 5 }, fc.jsonValue()), sent => {
            const result = ClientMessageSchema.safeParse(sent);
            if (!result.success) return;
            read++;
            const event = result.data;
            expect(event.roomId).toMatch(/^[^]{1,200}$/);
            // These go into a LIKE filter of the database
            const id = event.type === 'chat' ? JSON.parse(event.message).shape.id
                : event.type === 'update_shape' ? event.shape.id
                    : event.type === 'delete_shape' ? event.shapeId : 'none';
            expect(id).toMatch(/^[A-Za-z0-9-]{1,64}$/);
        }), { numRuns: 3_000 });
        // Otherwise nothing was tested here
        expect(read).toBeGreaterThan(100);
    });

    it('settings for an AI are usable or null', () => {
        const settings = fc.record({ provider: fc.oneof(fc.constantFrom(...AI_PROVIDER_IDS), fc.string()), apiKey: fc.string({ minLength: 6 }), model: fc.string() });
        fc.assert(fc.property(fc.oneof(settings, fc.anything()), value => {
            const read = readAiSettings(value);
            if (!read) return;
            expect(AI_PROVIDER_IDS).toContain(read.provider);
            // It is sent as a header, where a line break would start a new one
            expect(read.apiKey + read.model).not.toMatch(/\s/);
        }));
    });

    it('names stay the same when they are read a second time', () => {
        fc.assert(fc.property(fc.string({ unit: 'binary' }), name => {
            for (const Schema of [TeamNameSchema, CandidateSchema]) {
                const once = Schema.safeParse({ name });
                if (!once.success) continue;
                expect(once.data.name).not.toMatch(/[\r\n]/);
                expect(Schema.parse(once.data)).toEqual(once.data);
            }
        }));
    });

    it('anything can be logged, and what is in quotes never is', () => {
        fc.assert(fc.property(fc.array(fc.oneof(fc.anything({ withNullPrototype: true, withBigInt: true }), fc.record({ message: fc.string(), stack: fc.anything({ withNullPrototype: true }), name: fc.anything() }))), args => {
            expect(typeof cleanLog(args).text).toBe('string');
        }), { numRuns: 1_000 });
        const plain = fc.stringMatching(/^[a-z ]{0,20}$/);
        fc.assert(fc.property(plain, fc.string(), plain, (before, given, after) => {
            expect(cleanText(`${before}"${given}ZQX${given}"${after}`)).not.toContain('ZQX');
        }));
    });
});
