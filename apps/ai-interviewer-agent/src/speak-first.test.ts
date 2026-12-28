import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardMemory } from './board-memory.js';
import { speakFirstText } from './prompts.js';
import { type Reason, SpeakFirst } from './speak-first.js';
import type { Work } from './workspace.js';

const SECOND = 1_000, MINUTE = 60 * SECOND;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** A call in which the AI just greeted, with an old drawing on the board. */
function call({ isInterview = false, ...about }: Partial<Work> & { isInterview?: boolean } = {}) {
  let work: Work = { diagram: 'API', code: '', activity: 1, inCall: true, isOld: false, ...about };
  const state = { mayTalk: true, isBusy: false, isHeard: true, isThinking: false };
  const spoken: Reason[] = [], memory = new BoardMemory();
  memory.start(work.diagram);
  const first = new SpeakFirst({
    isInterview,
    work: () => work,
    isNew: (board) => memory.changes(board).length > 0,
    mayTalk: () => state.mayTalk,
    isBusy: () => state.isBusy,
    takeBack: () => state.isThinking,
    speak: (reason) => {
      spoken.push(reason);
      memory.look(work.diagram);
      if (state.isHeard) memory.spoke(Date.now());
    },
  });
  const send = (news: Partial<Work>) => first.received(work = { ...work, ...news });
  /** They do something, and with it change what is given. */
  const act = (news: Partial<Work> = {}) => send({ ...news, activity: work.activity + 1 });
  first.received(work);
  return { spoken, state, first, send, act };
}

describe.each([['practice', false], ['interview', true]])('%s', (_, isInterview) => {
  it('asks once about a change, after 8 quiet seconds', async () => {
    const { spoken, act } = call({ isInterview });
    act({ diagram: 'API\nCache' });
    await pass(7 * SECOND);
    expect(spoken).toEqual([]);
    await pass(2 * SECOND);
    expect(spoken).toEqual(['change']);
    await pass(100 * SECOND);
    expect(spoken).toHaveLength(1);
  });

  it('never asks about an old drawing, or about code', async () => {
    const { spoken, act } = call({ isInterview });
    act({ code: 'class Lot {}' });
    await pass(100 * SECOND);
    act({ code: 'class Lot { park() {} }', notes: 'Many readers' });
    await pass(100 * SECOND);
    expect(spoken).toEqual([]);
  });

  it('waits while they go on, and says nothing about a change that is undone', async () => {
    const { spoken, act } = call({ isInterview });
    act({ diagram: 'API\nCache' });
    for (let i = 0; i < 20; i++) {
      await pass(3 * SECOND);
      act();
    }
    act({ diagram: 'API' });
    await pass(100 * SECOND);
    expect(spoken).toEqual([]);
  });

  it('speaks twice after 2 quiet minutes, and then waits until they do something', async () => {
    const { spoken, act } = call({ isInterview });
    await pass(2 * MINUTE - 2 * SECOND);
    expect(spoken).toEqual([]);
    await pass(3 * SECOND);
    expect(spoken).toEqual(['quiet']);
    await pass(2 * MINUTE + SECOND);
    expect(spoken).toEqual(['quiet', 'stuck']);
    await pass(30 * MINUTE);
    expect(spoken).toHaveLength(2);
    act();
    await pass(2 * MINUTE + SECOND);
    expect(spoken).toEqual(['quiet', 'stuck', 'stuck']);
  });

  it('counts a question about a change as one of the two', async () => {
    const { spoken, act } = call({ isInterview });
    act({ diagram: 'API\nCache' });
    await pass(30 * MINUTE);
    expect(spoken).toEqual(['change', 'quiet']);
  });

  it.each<[string, Partial<Work>, Reason[]]>([
    ['the code', { code: 'class Lot {}' }, ['quiet', 'stuck']], ['the notes', { notes: 'Many readers' }, ['quiet', 'stuck']],
    ['the board', { diagram: 'API\nCache' }, ['change', 'quiet']],
  ])('knows from %s that they are not stuck any more', async (_, news, then) => {
    const { spoken, act } = call({ isInterview });
    await pass(2 * MINUTE + SECOND);
    act(news);
    await pass(5 * MINUTE);
    expect(spoken).toEqual(['quiet', ...then]);
  });

  it('takes an offer back that nobody has heard yet when somebody goes on or speaks, and makes it again later', async () => {
    const { spoken, act, state } = call({ isInterview });
    state.isHeard = false;
    act({ diagram: 'API\nCache' });
    await pass(9 * SECOND);
    expect(spoken).toEqual(['change']);
    state.isThinking = true;
    act();
    state.isThinking = false;
    // At most one question a minute, also then
    await pass(50 * SECOND);
    expect(spoken).toEqual(['change']);
    await pass(10 * SECOND);
    expect(spoken).toEqual(['change', 'change']);
  });

  it('only answers while the timer of the round is paused', async () => {
    const { spoken, act, send } = call({ isInterview });
    act({ diagram: 'API\nCache', stage: { paused: true } });
    await pass(10 * MINUTE);
    expect(spoken).toEqual([]);
    send({ stage: { paused: false } });
    await pass(7 * SECOND);
    expect(spoken).toEqual([]);
    await pass(2 * SECOND);
    expect(spoken).toEqual(['change']);
  });

  it('says nothing before the greeting, during a pause and after an error, and counts anew after that', async () => {
    const { spoken, act, state } = call({ isInterview });
    state.mayTalk = false;
    act({ diagram: 'API\nCache' });
    await pass(10 * MINUTE);
    state.mayTalk = true;
    await pass(7 * SECOND);
    expect(spoken).toEqual([]);
    await pass(2 * SECOND);
    expect(spoken).toEqual(['change']);
  });

  it('does not speak into the words of somebody, and counts from their end', async () => {
    const { spoken, act, state } = call({ isInterview });
    act({ diagram: 'API\nCache' });
    state.isBusy = true;
    await pass(5 * MINUTE);
    state.isBusy = false;
    await pass(7 * SECOND);
    expect(spoken).toEqual([]);
    await pass(2 * SECOND);
    expect(spoken).toEqual(['change']);
  });

  it('asks at most one question a minute, and stops after two without an answer', async () => {
    const { spoken, act, first } = call({ isInterview });
    let diagram = 'API';
    const draw = async (times: number) => {
      for (let i = 0; i < times; i++) {
        act({ diagram: diagram += '\nBox' });
        await pass(10 * SECOND);
      }
    };
    await draw(6);
    expect(spoken).toEqual(['change']);
    await draw(30);
    expect(spoken).toEqual(['change', 'change']);
    first.personSpoke();
    await draw(1);
    expect(spoken).toHaveLength(3);
  });

  it('does not ask a second time about the same board when it was cut off', async () => {
    const { spoken, act, state } = call({ isInterview });
    state.isHeard = false;
    act({ diagram: 'API\nCache' });
    await pass(10 * SECOND);
    act();
    await pass(100 * SECOND);
    expect(spoken).toEqual(['change']);
    act({ diagram: 'API\nCache\nQueue' });
    await pass(10 * SECOND);
    expect(spoken).toEqual(['change', 'change']);
  });

  it('asks about the drawing of somebody else too, when that person is done', async () => {
    const { spoken, send } = call({ isInterview });
    for (let i = 1; i <= 20; i++) {
      await pass(3 * SECOND);
      send({ diagram: `API\n${'Box\n'.repeat(i)}` });
    }
    expect(spoken).toEqual([]);
    await pass(9 * SECOND);
    expect(spoken).toEqual(['change']);
  });

  it('does nothing without work, with an older site, and after the end', async () => {
    const old = call({ isInterview, isOld: true });
    old.act({ diagram: 'API\nCache' });
    await pass(10 * MINUTE);
    expect(old.spoken).toEqual([]);

    const speak = vi.fn();
    const none = new SpeakFirst({ isInterview, work: () => undefined, isNew: () => true, mayTalk: () => true, isBusy: () => false, takeBack: () => false, speak });
    await pass(10 * MINUTE);
    none.stop();
    expect(speak).not.toHaveBeenCalled();

    const over = call({ isInterview });
    over.act({ diagram: 'API\nCache' });
    over.first.stop();
    await pass(10 * MINUTE);
    expect(over.spoken).toEqual([]);
  });
});

it('interview: only answers when the candidate is not in our own video call, because it cannot know who speaks', async () => {
  const { spoken, act, send } = call({ isInterview: true, inCall: false });
  act({ diagram: 'API\nCache' });
  await pass(10 * MINUTE);
  expect(spoken).toEqual([]);
  send({ inCall: true });
  await pass(10 * SECOND);
  expect(spoken).toEqual(['change']);

  const alone = call({ inCall: false });
  alone.act({ diagram: 'API\nCache' });
  await pass(10 * SECOND);
  expect(alone.spoken).toEqual(['change']);
});

it('interview: stays quiet while somebody else speaks in our video call', async () => {
  const { spoken, act } = call({ isInterview: true });
  act({ diagram: 'API\nCache' });
  // The browser counts that as activity
  for (let i = 0; i < 100; i++) {
    await pass(3 * SECOND);
    act();
  }
  expect(spoken).toEqual([]);
});

it('gives help only in practice, and only when they are still at the same point', () => {
  for (const reason of ['quiet', 'stuck'] as const) {
    const text = speakFirstText(reason, 'interview');
    expect(text).toMatch(/what they are thinking[^]*Do not give a hint/);
    expect(text).not.toMatch(/help|stuck/);
  }
  expect(speakFirstText('change', 'interview')).toBe(speakFirstText('change', 'practice'));
  expect(speakFirstText('quiet', 'practice')).toContain('what they are thinking');
  expect(speakFirstText('quiet', 'practice')).not.toMatch(/help|stuck|hint/);
  expect(speakFirstText('stuck', 'practice')).toContain('one small step further');
});
