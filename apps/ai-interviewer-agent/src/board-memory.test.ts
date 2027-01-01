import { expect, it } from 'vitest';
import { BoardMemory, changesBetween } from './board-memory.js';
import { shorten } from './shorten.js';

it('says what is new and what is gone, and no titles', () => {
  expect(changesBetween('', '')).toEqual([]);
  expect(changesBetween('', 'Arrows:\nAPI -> Cache')).toEqual(['+ API -> Cache']);
  expect(changesBetween('Arrows:\nAPI -> Database\nAPI -> Queue', 'Arrows:\nAPI -> Queue\nAPI -> Cache')).toEqual(['+ API -> Cache', '- API -> Database']);
  // Two of the same kind
  expect(changesBetween('Lines:\nA - B', 'Lines:\nA - B\nA - B')).toEqual(['+ A - B']);
});

it('another order is no change', () => {
  expect(changesBetween('Arrows:\nA -> B\nC -> D\n\nNot joined to anything:\nE', 'Not joined to anything:\nE\n\nArrows:\nC -> D\nA -> B')).toEqual([]);
});

it('takes a class as one thing', () => {
  const lot = (fields: string) => `Classes:\nclass Lot\n  fields: ${fields}\n  methods: park()\nclass Car`;
  expect(changesBetween(lot('a'), lot('a; b'))).toEqual(['+ class Lot | fields: a; b | methods: park()', '- class Lot | fields: a | methods: park()']);
});

it('says nothing about a board that is too long, because nobody knows what was in the rest', () => {
  const long = (first: string) => shorten(`${first}\n${'x\n'.repeat(100)}`, 100);
  expect(changesBetween(long('A'), long('B'))).toEqual([]);
  expect(changesBetween('A', long('A'))).toEqual([]);
});

it('counts from what the AI had seen when it last spoke', () => {
  const memory = new BoardMemory();
  // Nothing arrived yet
  expect(memory.changes('old drawing')).toEqual([]);
  memory.start(undefined);
  memory.first('old drawing');
  memory.first('old drawing\nbox');
  expect(memory.changes('old drawing')).toEqual([]);
  expect(memory.changes('old drawing\nbox')).toEqual(['+ box']);

  memory.start('A');
  // It thought of an answer three times, and threw the first and the last away
  memory.look('A\nB');
  memory.look('A\nB\nC');
  const spokeAt = Date.now();
  while (Date.now() === spokeAt);
  memory.look('A\nB\nC\nD');
  expect(memory.changes('A\nB\nC\nD')).toHaveLength(3);
  memory.spoke(spokeAt);
  expect(memory.changes('A\nB\nC\nD')).toEqual(['+ D']);
  // The same answer again, or one without a look
  memory.spoke(spokeAt);
  expect(memory.changes('A\nB\nC\nD')).toEqual(['+ D']);
});
