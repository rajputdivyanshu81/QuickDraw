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
import { HLD_GREETING, HLD_INSTRUCTIONS, LLD_GREETING, TIME_TEXTS } from './prompts.js';
import { LldInterviewer } from './workspace.js';

const ON = '{"aiEnabled":true}';
const person = (identity: string, info?: object) =>
  ({ identity, kind: ParticipantKind.STANDARD, metadata: info ? JSON.stringify(info) : '' });
const company = (identity: string, role: string) => person(identity, { track: 'LLD', problemId: 'elevator', private: true, role });

const KEY = JSON.stringify({ provider: 'groq', apiKey: 'gsk_users-own-key', model: 'openai/gpt-oss-20b' });

/** `keyFrom` sends their AI key as soon as the agent connects, as the browser does. */
function fakeJob(people: ReturnType<typeof person>[], roomMetadata?: string, keyFrom: string | null = people[0]!.identity) {
  const room = Object.assign(new EventEmitter(), {
    metadata: roomMetadata,
    remoteParticipants: new Map(people.map((p) => [p.identity, p])),
    registerTextStreamHandler: vi.fn(),
  });
  const sendKey = (identity: string) => {
    const handler = room.registerTextStreamHandler.mock.calls.find(([topic]) => topic === AI_KEY_TOPIC)![1];
    handler((async function* () { yield KEY; })(), { identity });
  };
  const ctx = {
    room, connect: vi.fn(async () => { if (keyFrom) sendKey(keyFrom); }), deleteRoom: vi.fn(async () => {}), shutdown: vi.fn(),
    waitForParticipant: vi.fn(async () => people[0]),
  };
  return { room, ctx, sendKey, run: () => runInterview(ctx as unknown as JobContext) };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'log').mockImplementation(() => {}); });

it('a room with no track runs the HLD interview exactly as before', async () => {
  const job = fakeJob([person('u')]);
  await job.run();
  const options = session.start.mock.calls[0]![0];
  expect(Object.keys(options)).toEqual(['agent', 'room']);
  expect(options.agent.instructions).toBe(HLD_INSTRUCTIONS);
  expect(options.agent).not.toBeInstanceOf(LldInterviewer);
  expect(session.say).toHaveBeenCalledExactlyOnceWith(HLD_GREETING);
});

it('solo LLD needs no permission from the room', async () => {
  await fakeJob([person('u', { track: 'LLD', problemId: 'elevator', private: false, role: 'OWNER' })]).run();
  expect(session.start.mock.calls[0]![0].agent).toBeInstanceOf(LldInterviewer);
  expect(session.say).toHaveBeenCalledExactlyOnceWith(LLD_GREETING);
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
