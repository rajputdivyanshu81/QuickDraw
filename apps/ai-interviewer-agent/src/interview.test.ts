import { EventEmitter } from 'node:events';
import type { JobContext } from '@livekit/agents';
import { ParticipantKind, RoomEvent } from '@livekit/rtc-node';
import { beforeEach, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ start: vi.fn(), say: vi.fn(), on: vi.fn() }));
vi.mock('@livekit/agents', async (load) => {
  const real = await load<typeof import('@livekit/agents')>();
  return { ...real, voice: { ...real.voice, AgentSession: class { start = session.start; say = session.say; on = session.on; } } };
});
vi.mock('@livekit/agents-plugin-deepgram', () => ({ STT: class {}, TTS: class {} }));

import { AI_KEY_TOPIC } from './ai-key.js';
import { runInterview } from './interview.js';
import { HLD_GREETING, HLD_INSTRUCTIONS, LLD_GREETING } from './prompts.js';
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
