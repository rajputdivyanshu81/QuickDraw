import { EventEmitter } from 'node:events';
import type { JobContext } from '@livekit/agents';
import { ParticipantKind, RoomEvent } from '@livekit/rtc-node';
import { beforeEach, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ start: vi.fn(), say: vi.fn() }));
vi.mock('@livekit/agents', async (load) => {
  const real = await load<typeof import('@livekit/agents')>();
  return { ...real, voice: { ...real.voice, AgentSession: class { start = session.start; say = session.say; } } };
});
vi.mock('@livekit/agents-plugin-deepgram', () => ({ STT: class {}, TTS: class {} }));
vi.mock('@livekit/agents-plugin-openai', () => ({ LLM: class {} }));

import { runInterview } from './interview.js';
import { HLD_GREETING, HLD_INSTRUCTIONS, LLD_GREETING } from './prompts.js';
import { LldInterviewer } from './workspace.js';

const ON = '{"aiEnabled":true}';
const person = (identity: string, info?: object) =>
  ({ identity, kind: ParticipantKind.STANDARD, metadata: info ? JSON.stringify(info) : '' });
const company = (identity: string, role: string) => person(identity, { track: 'LLD', problemId: 'elevator', private: true, role });

function fakeJob(people: ReturnType<typeof person>[], roomMetadata?: string) {
  const room = Object.assign(new EventEmitter(), {
    metadata: roomMetadata,
    remoteParticipants: new Map(people.map((p) => [p.identity, p])),
    registerTextStreamHandler: vi.fn(),
  });
  const ctx = {
    room, connect: vi.fn(), deleteRoom: vi.fn(async () => {}), shutdown: vi.fn(),
    waitForParticipant: vi.fn(async () => people[0]),
  };
  return { room, ctx, run: () => runInterview(ctx as unknown as JobContext) };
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
  const job = fakeJob([company('c', 'CANDIDATE')], ON);
  await job.run();
  expect(session.say).toHaveBeenCalledOnce();
  job.room.metadata = '{"aiEnabled":false}';
  job.room.emit(RoomEvent.RoomMetadataChanged, job.room.metadata);
  await flush();
  expect(job.ctx.deleteRoom).toHaveBeenCalledOnce();
  expect(job.ctx.shutdown).toHaveBeenCalledOnce();
});

it('turned off before it speaks: never speaks', async () => {
  const job = fakeJob([company('c', 'CANDIDATE')], ON);
  session.start.mockImplementationOnce(async () => { job.room.metadata = ''; });
  await job.run();
  expect(session.say).not.toHaveBeenCalled();
  expect(job.ctx.shutdown).toHaveBeenCalledOnce();
});
