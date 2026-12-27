import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PLACES } from '#user-id-places';

const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
const TEXT = ['String', 'Json', 'Bytes'];

/** Columns that can hold text, without the ones that point to another table than User */
function columnsOf(text: string) {
    const columns = new Map<string, { isPerson: boolean }>();
    for (const [, model, body] of text.matchAll(/^model (\w+) \{\r?\n([\s\S]*?)^\}/gm)) {
        const lines = body!.split(/\r?\n/).map(line => line.replace(/\/\/.*$/, '').trim()).filter(line => line && !line.startsWith('@@'));
        const relations = new Map(lines.flatMap(line => {
            const found = /^\w+\s+(\w+)\??\s.*@relation\(.*fields:\s*\[([^\]]+)\]/.exec(line);
            return found ? found[2]!.split(',').map(field => [field.trim(), found[1]!] as const) : [];
        }));
        for (const line of lines) {
            const [name, type] = line.split(/\s+/);
            if (!TEXT.includes(type!.replace(/\?|\[\]/g, ''))) continue;
            const place = `${model}.${name}`;
            columns.set(place, { isPerson: place === 'User.id' || relations.get(name!) === 'User' });
        }
    }
    return columns;
}

it('knows of every column whether it holds the id of a person', () => {
    const columns = columnsOf(schema);
    expect(columns.size).toBeGreaterThan(50);
    expect([...columns.keys()].filter(place => !(place in PLACES)),
        'A column is new. Say in packages/db/scripts/user-id-places.ts what it holds, so that moving to other user ids does not miss it').toEqual([]);
    expect(Object.keys(PLACES).filter(place => !columns.has(place)), 'These are gone from schema.prisma, so take them out of user-id-places.ts').toEqual([]);
    expect([...columns].filter(([, { isPerson }]) => isPerson).map(([place]) => place).sort())
        .toEqual(Object.entries(PLACES).filter(([, holds]) => holds === 'person').map(([place]) => place).sort());
});

it('would notice a new column, with and without a relation', () => {
    const added = [...columnsOf('model Job {\n  id Int @id\n  payload Json\n  askedBy String? // who\n  ownerId String\n  tags String[]\n  owner User @relation(fields: [ownerId], references: [id])\n}\n')];
    expect(added).toEqual([['Job.payload', { isPerson: false }], ['Job.askedBy', { isPerson: false }], ['Job.ownerId', { isPerson: true }], ['Job.tags', { isPerson: false }]]);
});
