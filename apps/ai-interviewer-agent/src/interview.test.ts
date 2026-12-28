import { EventEmitter } from 'node:events';
import type { JobContext } from '@livekit/agents';
import { ParticipantKind, RoomEvent } from '@livekit/rtc-node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ start: vi.fn(), say: vi.fn(), on: vi.fn(), interrupt: vi.fn(), input: { setAudioEnabled: vi.fn() } }));
vi.mock('@livekit/agents', async (load) => {
  const real = await load<typeof import('@livekit/agents')>();
  return { ...real, voice: { ...real.voice, AgentSession: class { constructor() { return session; } } } };
});
vi.mock('@livekit/agents-plugin-deepgram', () => ({ STT: class {}, TTS: class {} }));

import { AI_KEY_TOPIC } from './ai-key.js';
import { runInterview } from './interview.js';
import { greetingFor, instructionsFor, TIME_TEXTS } from './prompts.js';
import { WORKSPACE_TOPIC, WorkspaceInterviewer } from './workspace.js';

const ON = '{"aiEnabled":true}';
const person = (identity: string, info?: object) =>
  ({ identity, kind: ParticipantKind.STANDARD, metadata: info ? JSON.stringify(info) : '' });
const company = (identity: string, role: string) => person(identity, { track: 'LLD', problemId: 'elevator', private: true, role });

const HLD_GREETING = greetingFor('hld', true), LLD_GREETING = greetingFor('lld', true);

const KEY = JSON.stringify({ provider: 'groq', apiKey: 'gsk_users-own-key', model: 'openai/gpt-oss-20b' });

/** Everybody sends their work as soon as the agent connects, and `keyFrom` the AI key, as the browsers do. */
function fakeJob(people: ReturnType<typeof person>[], roomMetadata?: string, keyFrom: string | null = people[0]!.identity) {
  const room = Object.assign(new EventEmitter(), {
    metadata: roomMetadata,
    remoteParticipants: new Map(people.map((p) => [p.identity, p])),
    registerTextStreamHandler: vi.fn(),
  });
  const send = (to: string, identity: string, text: string) => {
    const handler = room.registerTextStreamHandler.mock.calls.find(([topic]) => topic === to)![1];
    handler((async function* () { yield text; })(), { identity });
  };
  const sendKey = (identity: string) => send(AI_KEY_TOPIC, identity, KEY);
  const sendWork = (identity: string, work: object = {}) => send(WORKSPACE_TOPIC, identity, JSON.stringify({ diagram: '', code: '', problem: null, ...work }));
  const ctx = {
    room,
    connect: vi.fn(async () => {
      if (keyFrom) sendKey(keyFrom);
      for (const { identity } of people) sendWork(identity);
    }), deleteRoom: vi.fn(async () => {}), shutdown: vi.fn(),
    waitForParticipant: vi.fn(async () => people[0]),
  };
  return { room, ctx, sendKey, sendWork, run: () => runInterview(ctx as unknown as JobContext) };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'log').mockImplementation(() => {}); });

const agent = () => session.start.mock.calls[0]![0].agent as WorkspaceInterviewer;

it('sees the work in every room, and a reload does not end it', async () => {
  await fakeJob([person('u')]).run();
  expect(agent()).toBeInstanceOf(WorkspaceInterviewer);
  expect(session.start.mock.calls[0]![0].inputOptions).toEqual({ participantIdentity: 'u', closeOnDisconnect: false });
  expect(agent().instructions).toBe(instructionsFor({ round: 'hld' }, { private: false }));
  expect(session.say).toHaveBeenCalledExactlyOnceWith(HLD_GREETING);
});

it('solo LLD needs no permission from the room', async () => {
  await fakeJob([person('u', { track: 'LLD', problemId: 'elevator', private: false, role: 'OWNER' })]).run();
  expect(agent().instructions).toBe(instructionsFor({ round: 'lld', problemId: 'elevator' }, { private: false }));
  expect(session.say).toHaveBeenCalledExactlyOnceWith(LLD_GREETING);
});

it('practice: follows the screen that is open, unless the room itself has a round', async () => {
  vi.useFakeTimers();
  try {
    const job = fakeJob([person('u')]);
    job.ctx.connect.mockImplementationOnce(async () => job.sendKey('u'));
    const running = job.run();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(session.start).not.toHaveBeenCalled();
    job.sendWork('u', { round: 'lld' });
    await running;
    expect(session.say).toHaveBeenCalledExactlyOnceWith(LLD_GREETING);

    const change = vi.spyOn(agent(), 'updateInstructions').mockResolvedValue();
    job.sendWork('u', { round: 'lld', diagram: 'class Lot' });
    job.sendWork('somebody else', { round: 'hld' });
    await vi.advanceTimersByTimeAsync(0);
    expect(change).not.toHaveBeenCalled();
    job.sendWork('u', { round: 'hld' });
    await vi.advanceTimersByTimeAsync(0);
    expect(change).toHaveBeenCalledExactlyOnceWith(instructionsFor({ round: 'hld' }, { private: false }));

    session.start.mockClear();
    const fixed = fakeJob([person('u', { track: 'HLD', problemId: 'url-shortener', private: false })]);
    await fixed.run();
    fixed.sendWork('u', { round: 'lld' });
    expect(agent().instructions).toBe(instructionsFor({ round: 'hld', problemId: 'url-shortener' }, { private: false }));
  } finally {
    vi.useRealTimers();
  }
});

it('starts after three seconds without any work, and does not claim to see it', async () => {
  vi.useFakeTimers();
  try {
    const job = fakeJob([person('u')]);
    job.ctx.connect.mockImplementationOnce(async () => job.sendKey('u'));
    const running = job.run();
    await vi.advanceTimersByTimeAsync(2_900);
    expect(session.say).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    await running;
    expect(session.say).toHaveBeenCalledExactlyOnceWith(greetingFor('hld', false));
  } finally {
    vi.useRealTimers();
  }
});

it('interview: the server says what it is about, also when the problem changes', async () => {
  const about = (round: string, problemId: string) => JSON.stringify({ aiEnabled: true, round, problemId });
  const guest = (identity: string, role: string) => person(identity, { track: null, private: true, role });
  const job = fakeJob([guest('c', 'CANDIDATE'), guest('boss', 'OWNER')], about('dsa', 'two-sum'), 'boss');
  await job.run();
  expect(agent().instructions).toBe(instructionsFor({ round: 'dsa', problemId: 'two-sum' }, { private: true }));
  expect(session.say).toHaveBeenCalledExactlyOnceWith(greetingFor('dsa', true));

  const change = vi.spyOn(agent(), 'updateInstructions').mockResolvedValue();
  // A candidate can open any screen, and that changes nothing
  job.sendWork('c', { round: 'hld' });
  await flush();
  expect(change).not.toHaveBeenCalled();
  job.room.metadata = about('hld', 'url-shortener');
  job.room.emit(RoomEvent.RoomMetadataChanged, job.room.metadata);
  await flush();
  expect(change).toHaveBeenCalledExactlyOnceWith(instructionsFor({ round: 'hld', problemId: 'url-shortener' }, { private: true }));
});

it('off: an old token cannot bring the AI back', async () => {
  const job = fakeJob([company('c', 'CANDIDATE')]);
  await job.run();
  expect(session.start).not.toHaveBeenCalled();
  expect(session.say).not.toHaveBeenCalled();
  expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
  expect(job.ctx.shutdown).toHaveBeenCalledOnce();
});

it('on: waits for the candidate and listens to them, not the interviewer', async () => {
  const job = fakeJob([company('boss', 'INTERVIEWER')], ON);
  const running = job.run();
  await flush();
  expect(session.start).not.toHaveBeenCalled();
  job.room.emit(RoomEvent.ParticipantConnected, company('c', 'CANDIDATE'));
  job.sendWork('c');
  await running;
  expect(session.start.mock.calls[0]![0].inputOptions).toEqual({ participantIdentity: 'c', closeOnDisconnect: false });
  expect(session.say).toHaveBeenCalledExactlyOnceWith(LLD_GREETING);
});

it('turned off midway: leaves at once', async () => {
  const job = fakeJob([company('c', 'CANDIDATE'), company('boss', 'INTERVIEWER')], ON, 'boss');
  await job.run();
  expect(session.say).toHaveBeenCalledOnce();
  job.room.metadata = '{"aiEnabled":false}';
  job.room.emit(RoomEvent.RoomMetadataChanged, job.room.metadata);
  await flush();
  expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
  expect(job.ctx.shutdown).toHaveBeenCalledOnce();
});

it('turned off before it speaks: never speaks', async () => {
  const job = fakeJob([company('c', 'CANDIDATE'), company('boss', 'INTERVIEWER')], ON, 'boss');
  session.start.mockImplementationOnce(async () => { job.room.metadata = ''; });
  await job.run();
  expect(session.say).not.toHaveBeenCalled();
  expect(job.ctx.shutdown).toHaveBeenCalledOnce();
});

it('company interview: waits for the interviewer\'s key and ignores the candidate\'s', async () => {
  const job = fakeJob([company('c', 'CANDIDATE'), company('boss', 'OWNER')], ON, 'c');
  const running = job.run();
  await flush();
  job.sendKey('someone-unknown');
  await flush();
  expect(session.start).not.toHaveBeenCalled();
  job.sendKey('boss');
  await running;
  expect(session.start).toHaveBeenCalledOnce();
});

it('leaves if the room closes while it waits for a key', async () => {
  const job = fakeJob([company('c', 'CANDIDATE')], ON, null);
  const running = job.run();
  await flush();
  job.room.emit(RoomEvent.Disconnected);
  await running;
  expect(session.start).not.toHaveBeenCalled();
  expect(job.ctx.shutdown).toHaveBeenCalledOnce();
});

it('solo: gives up without a key, even if the server has one', async () => {
  vi.stubEnv('GROQ_API_KEY', 'the-owners-key');
  vi.useFakeTimers();
  const job = fakeJob([person('u')], undefined, null);
  const running = job.run();
  await vi.advanceTimersByTimeAsync(30_000);
  await running;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  expect(session.start).not.toHaveBeenCalled();
  expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
});

it('says once that the AI provider failed', async () => {
  await fakeJob([person('u')]).run();
  const onError = session.on.mock.calls.find(([event]) => event === 'error')![1];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  session.say.mockClear();
  onError({ error: { type: 'llm_error' } });
  onError({ error: { type: 'llm_error' } });
  expect(session.say).toHaveBeenCalledOnce();
});

describe('the time of a call', () => {
  const MINUTE = 60_000;
  const endingIn = (minutes: number) => ({ endsAt: new Date(Date.now() + minutes * MINUTE).toISOString() });
  const said = () => session.say.mock.calls.map(([text]) => text);
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('warns, says goodbye, and closes the call at the signed moment', async () => {
    const job = fakeJob([person('u', endingIn(45))]);
    await job.run();
    await pass(43 * MINUTE - 1);
    expect(said()).toEqual([HLD_GREETING]);
    await pass(1);
    expect(said()).toEqual([HLD_GREETING, TIME_TEXTS.practice.warning]);
    await pass(2 * MINUTE - 12_001);
    expect(session.interrupt).not.toHaveBeenCalled();
    await pass(1);
    expect(session.input.setAudioEnabled).toHaveBeenCalledExactlyOnceWith(false);
    expect(session.say).toHaveBeenLastCalledWith(TIME_TEXTS.practice.goodbye, { allowInterruptions: false });
    expect(job.ctx.deleteRoom).not.toHaveBeenCalled();
    await pass(12_000);
    expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
    expect(job.ctx.shutdown).toHaveBeenCalledOnce();
  });

  it('a very short call gets no warning, only the goodbye', async () => {
    await fakeJob([person('u', endingIn(3))]).run();
    await pass(3 * MINUTE);
    expect(said()).toEqual([HLD_GREETING, TIME_TEXTS.practice.goodbye]);
  });

  it('a second agent does not start the time again, and an old token gets no call', async () => {
    const { endsAt } = endingIn(1);
    await pass(MINUTE);
    const job = fakeJob([person('u', { endsAt })]);
    await job.run();
    await pass(0);
    expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
  });

  it('follows the new token of the same person after a reload, and not somebody else', async () => {
    const job = fakeJob([person('u', endingIn(10))]);
    await job.run();
    job.room.emit(RoomEvent.ParticipantConnected, person('friend', endingIn(40)));
    job.room.emit(RoomEvent.ParticipantConnected, person('u', endingIn(20)));
    job.room.emit(RoomEvent.ParticipantConnected, person('u'));
    await pass(20 * MINUTE - 1);
    expect(job.ctx.deleteRoom).not.toHaveBeenCalled();
    await pass(1);
    expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
  });

  it('without a moment in the token it goes on, as with an older server', async () => {
    const job = fakeJob([person('u', { endsAt: 'soon' })]);
    await job.run();
    await pass(600 * MINUTE);
    expect(job.ctx.deleteRoom).not.toHaveBeenCalled();
  });

  it('interview: other words, because the interviewer goes on', async () => {
    const until = endingIn(90);
    const job = fakeJob([
      person('c', { track: 'HLD', private: true, role: 'CANDIDATE', ...until }), person('boss', { track: 'HLD', private: true, role: 'OWNER', ...until }),
    ], ON, 'boss');
    await job.run();
    await pass(90 * MINUTE);
    expect(said().slice(1)).toEqual([TIME_TEXTS.interview.warning, TIME_TEXTS.interview.goodbye]);
  });

  it.each([['the candidate', [company('boss', 'OWNER')], 'boss'], ['the key', [company('c', 'CANDIDATE')], null]] as const)(
    'interview: waits 15 minutes for %s, and then closes the call', async (_, people, keyFrom) => {
      const job = fakeJob([...people], ON, keyFrom);
      const running = job.run();
      await pass(15 * MINUTE - 1);
      expect(job.ctx.deleteRoom).not.toHaveBeenCalled();
      await pass(1);
      await running;
      expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
      expect(session.start).not.toHaveBeenCalled();
    });

  it('nobody came and the time is over: closes, and says nothing', async () => {
    const job = fakeJob([person('boss', { track: 'LLD', private: true, role: 'OWNER', ...endingIn(5) })], ON);
    void job.run();
    await pass(5 * MINUTE);
    expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
    expect(session.say).not.toHaveBeenCalled();
    expect(session.interrupt).not.toHaveBeenCalled();
  });

  it('a call that closed is not closed again, because a new one can have its name', async () => {
    const job = fakeJob([company('boss', 'OWNER')], ON);
    const running = job.run();
    await pass(1);
    job.room.emit(RoomEvent.Disconnected);
    await running;
    expect(job.ctx.deleteRoom).not.toHaveBeenCalled();
    expect(job.ctx.shutdown).toHaveBeenCalledOnce();
  });
});
