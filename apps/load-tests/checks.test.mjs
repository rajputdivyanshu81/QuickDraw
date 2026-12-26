// node --test apps/load-tests/checks.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { checkAddress } from './lib/address.js';
import { peopleBefore, roomsFor, sizeOf } from './lib/habits.js';
import { cursor, newClientId, readStateVector, typed, whatIsIn, writeStateVector } from './lib/yjs.js';

const fromServer = createRequire(new URL('../ws-backend/package.json', import.meta.url));
const Y = fromServer('yjs');

test('the guard only opens this computer and what was named', () => {
    const ws = ['ws', 'wss'];
    for (const fine of ['ws://localhost:1', 'ws://127.0.0.1:8080', 'WS://LOCALHOST', 'ws://[::1]:5']) assert.equal(checkAddress(fine, ws), fine);
    assert.ok(checkAddress('wss://ws.load.example.com', ws, ['ws.load.example.com']));
    for (const wrong of [
        'wss://ws.load.example.com', 'wss://other.load.example.com', 'ws://10.0.0.1', 'ws://127.0.0.1.example.com', 'ws://localhost@example.com',
        'ws://localhost:80@example.com', 'ws://localhost\\@example.com', 'ws://localhost/x', 'ws://localhost?x', 'http://localhost', 'localhost', ''
    ]) assert.throws(() => checkAddress(wrong, ws, ['ws.load.example.com/other']), undefined, wrong);
});

test('the live app stays closed, also when somebody names it', () => {
    for (const live of ['quickdraw.onrender.com', 'QuickDraw.OnRender.com', 'x.vercel.app', 'x.vercel.app.', 'onrender.com']) {
        assert.throws(() => checkAddress(`https://${live}`, ['https'], [live, live.toLowerCase()]), /live app/, live);
    }
});

test('the code that people type is what the real Yjs makes of it', () => {
    const server = new Y.Doc(), file = new Y.Map();
    server.clientID = 1; // as SEED_CLIENT_ID of code-rooms.ts
    server.transact(() => {
        file.set('name', 'main.py'); file.set('language', 'python'); file.set('createdAt', 0);
        file.set('text', new Y.Text('start\n'));
        server.getMap('files').set('starter', file);
    });
    const known = readStateVector(Y.encodeStateVector(server));
    const end = [1, known.get(1) - 1], ann = 4_000_000_000, bob = newClientId();
    const updates = [];
    server.on('update', update => updates.push(...whatIsIn(update)));
    Y.applyUpdate(server, typed(ann, 0, end, 'ab'));
    Y.applyUpdate(server, typed(ann, 2, [ann, 1], 'c'));
    Y.applyUpdate(server, typed(bob, 0, end, 'x'));
    // After a lost connection all of it comes again, and only the end of it is new
    Y.applyUpdate(server, typed(ann, 0, end, 'abcd'));
    assert.match(file.get('text').toString(), /^start\n(abcdx|xabcd)$/);
    assert.equal(server.store.pendingStructs, null);
    assert.deepEqual(updates, [{ client: ann, from: 0, to: 2 }, { client: ann, from: 2, to: 3 }, { client: bob, from: 0, to: 1 }, { client: ann, from: 3, to: 4 }]);
    const after = readStateVector(Y.encodeStateVector(server));
    assert.equal(after.get(ann), 4);
    assert.deepEqual(Y.decodeStateVector(writeStateVector(after)), after);
    // The cursor points at the text that the server made
    assert.equal(file.get('text')._item.id.clock, 4);
    assert.ok(cursor(ann, 1, 'Ann', [ann, 3]).length > 100);
});

test('the rooms are as large as the plan says', () => {
    const sizes = Array.from({ length: 400 }, (_, i) => sizeOf(i));
    assert.equal(sizes.filter(size => size === 30).length, 10);
    assert.ok(sizes.every(size => size === 30 || (size >= 2 && size <= 5)));
    for (const people of [1, 20, 1_000, 10_000]) assert.ok(peopleBefore(roomsFor(people)) >= people && peopleBefore(roomsFor(people) - 1) < people);
});
