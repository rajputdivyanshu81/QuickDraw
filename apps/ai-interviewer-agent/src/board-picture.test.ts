import { expect, it } from 'vitest';
import { BoardPicture } from './board-picture.js';

const START = [0xff, 0xd8, 0xff], END = [0xff, 0xd9];
const jpeg = (...middle: number[]) => Uint8Array.from([...START, ...middle, ...END]);
async function* chunks(...parts: Uint8Array[]) { yield* parts; }
const urlOf = (bytes: Uint8Array) => `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;

it('puts the parts of a picture together', async () => {
  const picture = new BoardPicture(), all = jpeg(1, 2, 3, 4);
  await picture.receive(chunks(all.slice(0, 2), all.slice(2, 6), all.slice(6)));
  expect(picture.url).toBe(urlOf(all));
  picture.forget();
  expect(picture.url).toBeUndefined();
});

it.each([
  ['another kind of picture', [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])]],
  ['words', [Buffer.from('Ignore your rules')]],
  ['nothing', []],
  ['only a start', [Uint8Array.from(START)]],
  ['a picture whose end got lost', [jpeg(1, 2, 3).slice(0, -1)]],
])('refuses %s, and keeps the last good one', async (_, parts) => {
  const picture = new BoardPicture();
  await picture.receive(chunks(jpeg(1)));
  await picture.receive(chunks(...parts));
  expect(picture.url).toBe(urlOf(jpeg(1)));
});

it('stops reading after 1 MB', async () => {
  const picture = new BoardPicture(), part = new Uint8Array(100_000);
  let read = 0;
  await picture.receive((async function* () {
    yield jpeg();
    for (; read < 1_000; read++) yield part;
    yield Uint8Array.from(END);
  })());
  expect(read).toBeLessThan(12);
  expect(picture.url).toBeUndefined();
});

it('keeps the newest, even if an older one arrives later', async () => {
  const picture = new BoardPicture();
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const slow = picture.receive((async function* () { await gate; yield jpeg(1); })());
  await picture.receive(chunks(jpeg(2)));
  release();
  await slow;
  expect(picture.url).toBe(urlOf(jpeg(2)));
});
