import { type JobContext, voice } from '@livekit/agents';
import * as deepgram from '@livekit/agents-plugin-deepgram';
import { ParticipantKind, type RemoteParticipant, type Room, RoomEvent } from '@livekit/rtc-node';
import { AI_KEY_TOPIC, createLlm, KeyInbox } from './ai-key.js';
import { promptFor } from './prompts.js';
import { mayTakePart, readRoomInfo } from './room-info.js';
import { LldInterviewer, Workspace, WORKSPACE_TOPIC } from './workspace.js';

/** The browser sends the key as soon as it sees the agent. */
const SOLO_KEY_WAIT_MS = 30_000;
const AI_PROBLEM = 'I could not reach your AI provider. Please check your key and credit in AI settings, then start me again.';

/** In a company interview the interviewer may join first, but the AI must listen to the candidate. */
function waitForCandidate(room: Room): Promise<RemoteParticipant> {
  const isCandidate = (p: RemoteParticipant) =>
    p.kind !== ParticipantKind.AGENT && readRoomInfo(p.metadata).role === 'CANDIDATE';
  const present = [...room.remoteParticipants.values()].find(isCandidate);
  if (present) return Promise.resolve(present);

  return new Promise((resolve, reject) => {
    const cleanUp = () => {
      room.off(RoomEvent.ParticipantConnected, onJoin);
      room.off(RoomEvent.Disconnected, onEnd);
    };
    const onJoin = (p: RemoteParticipant) => {
      if (!isCandidate(p)) return;
      cleanUp();
      resolve(p);
    };
    const onEnd = () => {
      cleanUp();
      reject(new Error('Room closed before the candidate joined'));
    };
    room.on(RoomEvent.ParticipantConnected, onJoin);
    room.on(RoomEvent.Disconnected, onEnd);
  });
}

export async function runInterview(ctx: JobContext): Promise<void> {
  const workspace = new Workspace();
  ctx.room.registerTextStreamHandler(WORKSPACE_TOPIC, (reader) => {
    workspace.receive(reader).catch((e) => console.error('Could not read the workspace:', e));
  });

  const keys = new KeyInbox((identity) => {
    const person = ctx.room.remoteParticipants.get(identity);
    if (!person) return false;
    const sender = readRoomInfo(person.metadata);
    // A candidate must never pay for, or choose, the AI that interviews them.
    return !sender.private || sender.role === 'OWNER' || sender.role === 'INTERVIEWER';
  });
  ctx.room.registerTextStreamHandler(AI_KEY_TOPIC, (reader, { identity }) => {
    keys.receive(reader, identity).catch(() => console.error('Could not read the AI settings'));
  });
  // The room closing ends the wait
  ctx.room.on(RoomEvent.Disconnected, () => keys.close());

  await ctx.connect();
  console.log('Agent connected to room, waiting for participant...');

  let participant = await ctx.waitForParticipant();
  const info = readRoomInfo(participant.metadata);

  let left = false;
  // Closing the room, not just leaving, lets a new one with an agent start if the AI is turned on again.
  const leaveIfOff = async (): Promise<boolean> => {
    if (!left && !mayTakePart(info, ctx.room.metadata)) {
      left = true;
      console.log('The AI interviewer is off for this room, leaving');
      await ctx.deleteRoom();
      ctx.shutdown('AI interviewer is off');
    }
    return left;
  };

  if (await leaveIfOff()) return;
  if (info.private) {
    ctx.room.on(RoomEvent.RoomMetadataChanged, () => void leaveIfOff());
    participant = await waitForCandidate(ctx.room);
    if (await leaveIfOff()) return;
  }

  // In a company interview the candidate may be here long before the interviewer who has the key.
  const settings = await keys.wait(info.private ? undefined : SOLO_KEY_WAIT_MS);
  if (!settings) {
    console.log('No AI key arrived, leaving');
    if (!left) await ctx.deleteRoom();
    ctx.shutdown('No AI key');
    return;
  }
  if (await leaveIfOff()) return;
  console.log(`Starting AI ${info.track} interview for ${participant.identity}`);

  const { instructions, greeting } = promptFor(info.track, info.problemId, info.brief);
  const options = {
    instructions,
    stt: new deepgram.STT({ apiKey: process.env.DEEPGRAM_API_KEY }),
    tts: new deepgram.TTS({ apiKey: process.env.DEEPGRAM_API_KEY }),
    llm: createLlm(settings),
  };
  const isLld = info.track === 'LLD';
  const agent = isLld ? new LldInterviewer(options, workspace) : new voice.Agent(options);

  const session = new voice.AgentSession();
  let toldAboutProblem = false;
  session.on(voice.AgentSessionEventTypes.Error, ({ error }) => {
    // Only the type: a provider's message can repeat the key.
    console.error('AI interviewer error:', error.type);
    if (error.type !== 'llm_error' || toldAboutProblem) return;
    toldAboutProblem = true;
    session.say(AI_PROBLEM);
  });
  await session.start({
    agent,
    room: ctx.room,
    // Keep going if the candidate reloads the page or stops and starts again quickly.
    ...((isLld || info.private) && {
      inputOptions: { participantIdentity: participant.identity, closeOnDisconnect: false },
    }),
  });
  if (await leaveIfOff()) return;

  session.say(greeting);
}
