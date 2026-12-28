import { type JobContext, voice } from '@livekit/agents';
import * as deepgram from '@livekit/agents-plugin-deepgram';
import { ParticipantKind, type RemoteParticipant, type Room, RoomEvent } from '@livekit/rtc-node';
import { AI_KEY_TOPIC, createLlm, KeyInbox } from './ai-key.js';
import { CallClock } from './call-clock.js';
import { greetingFor, instructionsFor, TIME_TEXTS } from './prompts.js';
import { mayTakePart, readRoomInfo, readTopic, type Topic } from './room-info.js';
import { describeWork, Workspace, WORKSPACE_TOPIC, WorkspaceInterviewer } from './workspace.js';

/** The browser sends the key as soon as it sees the agent. */
const SOLO_KEY_WAIT_MS = 30_000;
/** The browser sends the work together with the key. An older site sends none in some rooms. */
const WORK_WAIT_MS = 3_000;
/** In a company interview. Whoever waits in the call uses up voice minutes. */
const PATIENCE_MS = 15 * 60_000;
const AI_PROBLEM = 'I could not reach your AI provider. Please check your key and credit in AI settings, then start me again.';

/** In a company interview the interviewer may join first, but the AI must listen to the candidate. null: nobody came. */
function waitForCandidate(room: Room): Promise<RemoteParticipant | null> {
  const isCandidate = (p: RemoteParticipant) =>
    p.kind !== ParticipantKind.AGENT && readRoomInfo(p.metadata).role === 'CANDIDATE';
  const present = [...room.remoteParticipants.values()].find(isCandidate);
  if (present) return Promise.resolve(present);

  return new Promise((resolve) => {
    const finish = (person: RemoteParticipant | null) => {
      clearTimeout(timer);
      room.off(RoomEvent.ParticipantConnected, onJoin);
      room.off(RoomEvent.Disconnected, onEnd);
      resolve(person);
    };
    const onJoin = (p: RemoteParticipant) => { if (isCandidate(p)) finish(p); };
    const onEnd = () => finish(null);
    const timer = setTimeout(onEnd, PATIENCE_MS);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    room.on(RoomEvent.Disconnected, onEnd);
  });
}

export async function runInterview(ctx: JobContext): Promise<void> {
  /** Whoever the AI listens to. */
  let participant: RemoteParticipant | undefined;
  /** Does nothing until the AI talks. */
  let followTopic = () => {};
  const workspace = new Workspace((identity) => { if (identity === participant?.identity) followTopic(); });
  ctx.room.registerTextStreamHandler(WORKSPACE_TOPIC, (reader, { identity }) => {
    workspace.receive(reader, identity).catch((e) => console.error('Could not read the workspace:', e));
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
  let isClosed = false;
  ctx.room.on(RoomEvent.Disconnected, () => {
    isClosed = true;
    keys.close(); // ends the wait
  });

  await ctx.connect();
  console.log('Agent connected to room, waiting for participant...');

  participant = await ctx.waitForParticipant();
  const info = readRoomInfo(participant.metadata);

  let left = false;
  // Closing the room, not just leaving, lets a new one with an agent start if the AI is turned on again.
  const leave = async (why: string): Promise<void> => {
    if (left) return;
    left = true;
    clock.stop();
    keys.close();
    console.log(`${why}, leaving`);
    // A closed room can be open again already, with another agent in it
    if (!isClosed) await ctx.deleteRoom();
    ctx.shutdown(why);
  };
  const leaveIfOff = async (): Promise<boolean> => {
    if (!mayTakePart(info, ctx.room.metadata)) await leave('The AI interviewer is off for this room');
    return left;
  };

  // An answer that is prepared while somebody still speaks is often thrown away, and their key pays for each one
  const session = new voice.AgentSession({ turnHandling: { preemptiveGeneration: { maxRetries: 1 } } });
  let canSpeak = false;
  const texts = info.private ? TIME_TEXTS.interview : TIME_TEXTS.practice;
  const clock = new CallClock({
    warn: () => { if (canSpeak) session.say(texts.warning); },
    goodbye: () => {
      if (!canSpeak) return;
      session.interrupt();
      // Otherwise the AI would answer to a goodbye, and be cut off
      session.input.setAudioEnabled(false);
      session.say(texts.goodbye, { allowInterruptions: false });
    },
    end: () => void leave('The time of this call is over'),
  });
  if (info.endsAt !== undefined) clock.set(info.endsAt);
  ctx.room.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
    const { endsAt } = readRoomInfo(p.metadata);
    // After a reload there is a new token, and the time of someone who practises can be another one then
    if (!left && endsAt !== undefined && (info.private || p.identity === participant?.identity)) clock.set(endsAt);
  });

  if (await leaveIfOff()) return;
  if (info.private) {
    ctx.room.on(RoomEvent.RoomMetadataChanged, () => void leaveIfOff().then((isOff) => { if (!isOff) followTopic(); }));
    const candidate = await waitForCandidate(ctx.room);
    if (!candidate) return leave('The candidate did not come');
    participant = candidate;
    if (await leaveIfOff()) return;
  }

  // In a company interview the candidate may be here long before the interviewer who has the key.
  const settings = await keys.wait(info.private ? PATIENCE_MS : SOLO_KEY_WAIT_MS);
  if (!settings) return leave('No AI key arrived');
  if (await leaveIfOff()) return;

  const { identity } = participant;
  const seesWork = !!(await workspace.first(identity, WORK_WAIT_MS));
  /** In an interview the server decides, in practice the room or else the screen that the person has open. */
  const topicNow = (): Topic => {
    const fromServer = info.private ? readTopic(ctx.room.metadata) : undefined;
    return fromServer ?? { round: info.round ?? (info.private ? undefined : workspace.of(identity)?.work.round) ?? 'hld', problemId: info.problemId };
  };
  let topic = topicNow();
  const startedAt = Date.now();
  console.log(`Starting AI ${topic.round} interview for ${identity}`);

  const agent = new WorkspaceInterviewer({
    instructions: instructionsFor(topic, info),
    stt: new deepgram.STT({ apiKey: process.env.DEEPGRAM_API_KEY }),
    tts: new deepgram.TTS({ apiKey: process.env.DEEPGRAM_API_KEY }),
    llm: createLlm(settings),
  }, () => describeWork(workspace.of(identity), { topic, info, minutes: Math.floor((Date.now() - startedAt) / 60_000) }));
  followTopic = () => {
    const next = topicNow();
    if (next.round === topic.round && next.problemId === topic.problemId) return;
    topic = next;
    agent.updateInstructions(instructionsFor(topic, info)).catch((e) => console.error('Could not change the topic:', e));
  };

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
    inputOptions: { participantIdentity: identity, closeOnDisconnect: false },
  });
  if (await leaveIfOff()) return;
  followTopic(); // another problem may have been shown while the session started

  canSpeak = true;
  session.say(greetingFor(topic.round, seesWork));
}
