import { readdirSync, readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Node 22 has it, and older type packages do not know it yet
const { stripTypeScriptTypes } = nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string };

// The servers load these files without a build. Node only takes the types away, so an enum, or a constructor
// that declares fields, stops them at the start. Tests and the type check do not notice that.
const files = ['db', 'common', 'monitoring'].flatMap(name => {
    const folder = join(__dirname, '../..', name, 'src');
    return readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts')).map(f => join(folder, f));
});

it('Node can run every shared file as it is', () => {
    expect(files.length).toBeGreaterThan(10);
    const refused = files.filter(file => {
        try {
            stripTypeScriptTypes(readFileSync(file, 'utf8'));
            return false;
        } catch {
            return true;
        }
    });
    expect(refused).toEqual([]);
});
