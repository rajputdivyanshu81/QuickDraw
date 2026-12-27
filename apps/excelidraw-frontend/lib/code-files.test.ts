import { expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { CODE_LANGUAGE_INFO } from '@repo/common/code';
import { addFile, addSharedFile, allCode, deleteFile, listFiles, renameFile, replaceCode, setLanguage, totalChars } from './code-files';

const names = (doc: Y.Doc) => listFiles(doc).map(f => f.name);

it('adds files with a starter and a free name, renames and deletes them', () => {
    const doc = new Y.Doc();
    const first = addFile(doc, 'java');
    const second = addFile(doc, 'java');
    expect(names(doc)).toEqual(expect.arrayContaining(['Main.java', 'Main2.java']));
    expect(totalChars(doc)).toBe(2 * CODE_LANGUAGE_INFO.java.starter.length);

    renameFile(doc, second, '  Cart\n.py ');
    expect(listFiles(doc).find(f => f.id === second)).toMatchObject({ name: 'Cart.py', language: 'python' });
    renameFile(doc, second, 'main.JAVA'); // same name in other capitals
    expect(listFiles(doc).find(f => f.id === second)!.name).toBe('main2.JAVA');
    renameFile(doc, second, '   ');
    expect(listFiles(doc).find(f => f.id === second)!.name).toBe('main2.JAVA');

    deleteFile(doc, first);
    expect(names(doc)).toEqual(['main2.JAVA']);
});

it('gives the AI every edited file, but no untouched starter', () => {
    const doc = new Y.Doc();
    addFile(doc, 'java');
    expect(allCode(doc)).toBe('');
    const id = addFile(doc, 'python');
    listFiles(doc).find(f => f.id === id)!.text.insert(0, 'class Lot: pass\n');
    expect(allCode(doc)).toMatch(/^\/\/ File: main\.py\nclass Lot: pass\n/);
    expect(allCode(doc)).not.toContain('Main.java');
});

it('changing the language swaps an untouched starter and keeps edited code', () => {
    const doc = new Y.Doc();
    const id = addFile(doc, 'java');
    setLanguage(doc, id, 'cpp');
    let file = listFiles(doc)[0]!;
    expect(file).toMatchObject({ name: 'main.cpp', language: 'cpp' });
    expect(file.text.toString()).toBe(CODE_LANGUAGE_INFO.cpp.starter);

    file.text.insert(0, '// mine\n');
    renameFile(doc, id, 'Lot.cpp');
    setLanguage(doc, id, 'typescript');
    file = listFiles(doc)[0]!;
    expect(file.name).toBe('Lot.ts');
    expect(file.text.toString()).toBe(`// mine\n${CODE_LANGUAGE_INFO.cpp.starter}`);
});

it('renaming a file while someone types in it keeps the typing', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const id = addFile(a, 'python');
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    renameFile(a, id, 'lot.py');
    listFiles(b)[0]!.text.insert(0, 'typed ');
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const doc of [a, b]) {
        expect(names(doc)).toEqual(['lot.py']);
        expect(listFiles(doc)[0]!.text.toString()).toMatch(/^typed /);
    }
});

it('adds a file with given text, and pseudocode starts empty', () => {
    const doc = new Y.Doc();
    addFile(doc, 'java', { name: 'Outline.java', text: 'class A {}' });
    addFile(doc, 'java', { name: 'Outline.java', text: 'class B {}' });
    addFile(doc, 'text');
    expect(listFiles(doc).map(f => [f.name, f.text.toString()]).sort()).toEqual([
        ['Outline.java', 'class A {}'], ['Outline2.java', 'class B {}'], ['pseudocode.txt', '']
    ]);
    // An unused pseudocode file is not sent to the AI
    expect(allCode(doc)).not.toContain('pseudocode');
});

it('puts an earlier answer into a file', () => {
    const doc = new Y.Doc();
    const id = addFile(doc, 'python', { name: 'two_sum.py', text: 'new work' });
    let changes = 0;
    doc.on('update', () => { changes++; });
    replaceCode(doc, id, 'def old(): pass');
    replaceCode(doc, 'gone', 'x');
    expect(listFiles(doc).map(f => [f.name, f.language, f.text.toString()])).toEqual([['two_sum.py', 'python', 'def old(): pass']]);
    expect(changes).toBe(1);
});

const twoSum = { name: 'TwoSum.java', text: 'class Solution {}\n' };
/** Both get what the other has, as over the drawing server. */
function meet(a: Y.Doc, b: Y.Doc) {
    const [fromA, fromB] = [Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b)];
    Y.applyUpdate(a, fromB);
    Y.applyUpdate(b, fromA);
}

it('a file that two people add at the same moment is one file, with what was written in it', () => {
    const candidate = new Y.Doc(), interviewer = new Y.Doc();
    const clientId = candidate.clientID;
    const id = addSharedFile(candidate, 'java', twoSum);
    expect(candidate.clientID).toBe(clientId); // the cursors of the others belong to it
    listFiles(candidate)[0]!.text.insert(0, '// my answer\n');
    expect(addSharedFile(interviewer, 'java', twoSum)).toBe(id);
    meet(candidate, interviewer);
    for (const doc of [candidate, interviewer]) {
        expect(listFiles(doc).map(f => [f.id, f.name, f.text.toString()])).toEqual([[id, 'TwoSum.java', '// my answer\nclass Solution {}\n']]);
    }
});

it('a shared file can come back after somebody deleted it, and never takes a name that is used', () => {
    const doc = new Y.Doc();
    deleteFile(doc, addSharedFile(doc, 'java', twoSum));
    addSharedFile(doc, 'java', twoSum);
    expect(names(doc)).toEqual(['TwoSum.java']);
    addSharedFile(doc, 'java', { ...twoSum, text: 'something else' });
    expect(names(doc).sort()).toEqual(['TwoSum.java', 'TwoSum2.java']);
});

it('shared files keep the order in which they were added', () => {
    const doc = new Y.Doc();
    let time = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => ++time); // Yjs asks for it too
    for (const name of ['B.java', 'C.java', 'A.java']) addSharedFile(doc, 'java', { ...twoSum, name });
    vi.restoreAllMocks();
    expect(names(doc)).toEqual(['B.java', 'C.java', 'A.java']);
});
