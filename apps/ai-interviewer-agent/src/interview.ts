import { type JobContext, voice } from '@livekit/agents';
import * as deepgram from '@livekit/agents-plugin-deepgram';
import { ParticipantKind, type RemoteParticipant, type Room, RoomEvent } from '@livekit/rtc-node';
import { AI_KEY_TOPIC, createLlm, KeyInbox, mayBeTheLength, mayBeThePicture, type Trouble, troubleFrom } from './ai-key.js';
import { BoardMemory } from './board-memory.js';
import { BoardPicture, PICTURE_TOPIC } from './board-picture.js';
import { CallClock } from './call-clock.js';
import { GO_ON, greetingFor, instructionsFor, PROBLEM_TEXTS, speakFirstText, TIME_TEXTS } from './prompts.js';
import { race } from './race.js';
import { isPaused, mayTakePart, readRoomInfo, readTopic, type Topic } from './room-info.js';
import { seesPictures } from './sees-pictures.js';
import { SpeakFirst } from './speak-first.js';
import { describeWork, isAnswer, Workspace, WORKSPACE_TOPIC, WorkspaceInterviewer } from './workspace.js';

// Otherwise every piece of sound stays in memory until the call ends
Promise.race = race;

/** The browser sends the key as soon as it sees the agent. */
const SOLO_KEY_WAIT_MS = 30_000;
/** The browser sends the work together with the key. An older site sends none in some rooms. */
const WORK_WAIT_MS = 3_000;
/** What somebody sends can be here before LiveKit says that they came in. */
const SENDER_WAIT_MS = 10_000;
/** In a company interview. Whoever waits in the call uses up voice minutes. */
const PATIENCE_MS = 15 * 60_000;
/**
 * LiveKit ends the session after more failures than this in a row. A key that reached its limit works again a minute
 * later, and one question can fail several times until the talk is short enough.
 */
const FAILURES_IN_A_ROW = 100;
/** LiveKit has only one limit for the AI and the voice. Without a voice nobody notices that it is there. */
const VOICE_FAILURES_IN_A_ROW = 3;

/** Somebody in the call, or the next one who comes in. null: nobody did. */
function waitFor(room: Room, isWanted: (p: RemoteParticipant) => boolean, ms: number): Promise<RemoteParticipant | null> {
  const present = [...room.remoteParticipants.values()].find(isWanted);
  if (present) return Promise.resolve(present);

  return new Promise((resolve) => {
    const finish = (person: RemoteParticipant | null) => {
      clearTimeout(timer);
      room.off(RoomEvent.ParticipantConnected, onJoin);
      room.off(RoomEvent.Disconnected, onEnd);
      resolve(person);
    };
    const onJoin = (p: RemoteParticipant) => { if (isWanted(p)) finish(p); };
    const onEnd = () => finish(null);
    const timer = setTimeout(onEnd, ms);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    room.on(RoomEvent.Disconnected, onEnd);
  });
}

/** In a company interview the interviewer may join first, but the AI must listen to the candidate. */
const isCandidate = (p: RemoteParticipant) => p.kind !== ParticipantKind.AGENT && readRoomInfo(p.metadata).role === 'CANDIDATE';

export async function runInterview(ctx: JobContext): Promise<void> {
  /** Whoever the AI listens to. */
  let participant: RemoteParticipant | undefined;
  /** They do nothing until the AI talks. */
  let followWork = () => {}, followTopic = () => {}, followPause = () => {};
  let speakFirst: SpeakFirst | undefined;
  const workspace = new Workspace((identity) => { if (identity === participant?.identity) followWork(); });
  ctx.room.registerTextStreamHandler(WORKSPACE_TOPIC, (reader, { identity }) => {
    workspace.receive(reader, identity).catch((e) => console.error('Could not read the workspace:', e));
  });
  /** Known after a moment. The browser sends pictures only when it is true. */
  let canSee = false;
  const boardPicture = new BoardPicture();
  ctx.room.registerByteStreamHandler(PICTURE_TOPIC, (reader, { identity }) => {
    if (canSee && identity === participant?.identity) boardPicture.receive(reader).catch((e) => console.error('Could not read the picture of the board:', e));
  });

  const keys = new KeyInbox(async (identity) => {
    const person = await waitFor(ctx.room, (p) => p.identity === identity, SENDER_WAIT_MS);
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
    canSpeak = false;
    clock.stop();
    speakFirst?.stop();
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

  const session = new voice.AgentSession({
    turnHandling: {
      // An answer that is prepared while somebody still speaks is often thrown away, and their key pays for each one
      preemptiveGeneration: { maxRetries: 1 },
      // As on a server. On a computer at home LiveKit would ask its cloud about every interruption, and keep the sound for that.
      interruption: { mode: 'vad' },
    },
    connOptions: { maxUnrecoverableErrors: FAILURES_IN_A_ROW },
  });
  /** The session runs, and the AI has not said goodbye. */
  let canSpeak = false;
  /** Returns whether it was said. A paused AI says nothing. */
  const say = (text: string): boolean => {
    if (!canSpeak || agent.isSilent) return false;
    session.say(text);
    return true;
  };
  const kind = info.private ? 'interview' : 'practice';
  const clock = new CallClock({
    warn: () => say(TIME_TEXTS[kind].warning),
    goodbye: () => {
      if (!canSpeak) return;
      canSpeak = false;
      if (agent.isSilent) return;
      agent.isSilent = true; // otherwise the AI would answer to a goodbye, and be cut off
      session.interrupt();
      session.say(TIME_TEXTS[kind].goodbye, { allowInterruptions: false });
    },
    end: () => void leave('The time of this call is over'),
  });
  if (info.endsAt !== undefined) clock.set(info.endsAt);
  ctx.room.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
    const { endsAt } = readRoomInfo(p.metadata);
    // After a reload there is a new token, and the time of someone who practises can be another one then
    if (!left && endsAt !== undefined && (info.private || p.identity === participant?.identity)) clock.set(endsAt);
  });

  /** Attributes of our participant. LiveKit changes only the ones it gets, and '' removes one. */
  const tellBrowsers = (attributes: { trouble: Trouble } | { pictures: 'yes' | 'no' }) => {
    ctx.room.localParticipant?.setAttributes(attributes).catch(() => console.error('Could not tell the browsers about the AI'));
  };

  if (await leaveIfOff()) return;
  if (info.private) {
    ctx.room.on(RoomEvent.RoomMetadataChanged, () => void leaveIfOff().then((isOff) => {
      if (isOff) return;
      followTopic();
      followPause();
    }));
    const candidate = await waitFor(ctx.room, isCandidate, PATIENCE_MS);
    if (!candidate) return leave('The candidate did not come');
    participant = candidate;
    if (await leaveIfOff()) return;
  }

  // In a company interview the candidate may be here long before the interviewer who has the key.
  const settings = await keys.wait(info.private ? PATIENCE_MS : SOLO_KEY_WAIT_MS);
  if (!settings) return leave('No AI key arrived');
  if (await leaveIfOff()) return;

  const { identity } = participant;
  await workspace.first(identity, WORK_WAIT_MS);
  /** In an interview the server decides, in practice the room or else the screen that the person has open. */
  const topicNow = (): Topic => {
    const fromServer = info.private ? readTopic(ctx.room.metadata) : undefined;
    return fromServer ?? { round: info.round ?? (info.private ? undefined : workspace.of(identity)?.work.round) ?? 'hld', problemId: info.problemId };
  };
  let topic = topicNow();
  const startedAt = Date.now();
  console.log(`Starting AI ${topic.round} interview for ${identity}`);

  const boardMemory = new BoardMemory();
  const describe = (isBrief: boolean) => {
    const snapshot = workspace.of(identity);
    if (snapshot) boardMemory.look(snapshot.work.diagram);
    const changes = snapshot && boardMemory.changes(snapshot.work.diagram);
    return describeWork(snapshot, { topic, info, minutes: Math.floor((Date.now() - startedAt) / 60_000), changes, isBrief });
  };
  // The last picture of an empty board is from before it was empty
  const picture = () => (workspace.of(identity)?.work.diagram ? boardPicture.url : undefined);
  const agent = new WorkspaceInterviewer({
    instructions: instructionsFor(topic, info),
    stt: new deepgram.STT({ apiKey: process.env.DEEPGRAM_API_KEY }),
    tts: new deepgram.TTS({ apiKey: process.env.DEEPGRAM_API_KEY }),
    llm: createLlm(settings),
  }, describe, picture);
  const updateInstructions = () => {
    agent.updateInstructions(instructionsFor(topic, info, canSee)).catch((e) => console.error('Could not change the instructions:', e));
  };
  followTopic = () => {
    const next = topicNow();
    if (next.round === topic.round && next.problemId === topic.problemId) return;
    topic = next;
    updateInstructions();
  };

  let greeted = false;
  const greet = () => {
    const snapshot = workspace.of(identity);
    boardMemory.start(snapshot?.work.diagram);
    greeted = say(greetingFor(topic.round, !!snapshot));
  };
  followPause = () => {
    const paused = isPaused(info, ctx.room.metadata);
    if (!canSpeak || paused === agent.isSilent) return;
    agent.isSilent = paused;
    if (paused) {
      session.interrupt();
      session.clearUserTurn(); // or half a sentence from before would be answered after the pause
    } else if (greeted) session.generateReply({ instructions: GO_ON });
    else greet();
  };

  let trouble: Trouble = '', toldAboutTrouble = false, voiceFailures = 0;
  const setTrouble = (next: Trouble) => {
    if (next === trouble) return;
    trouble = next;
    tellBrowsers({ trouble });
  };
  session.on(voice.AgentSessionEventTypes.Error, ({ error }) => {
    // Only the type: a provider's message can repeat the key.
    console.error('AI interviewer error:', error.type);
    // LiveKit tries again by itself after a recoverable one
    if (error.recoverable) return;
    if (error.type === 'tts_error' && ++voiceFailures >= VOICE_FAILURES_IN_A_ROW) void leave('The voice service failed');
    if (error.type !== 'llm_error') return;
    // The same question is asked again by itself then
    if (mayBeTheLength(error.error) && agent.useLess()) return;
    if (mayBeThePicture(error.error)) boardPicture.forget();
    setTrouble(troubleFrom(error.error));
    toldAboutTrouble ||= say(PROBLEM_TEXTS[kind]);
  });
  session.on(voice.AgentSessionEventTypes.ConversationItemAdded, ({ item }) => {
    if (!isAnswer(item)) return;
    boardMemory.spoke(item.createdAt);
    setTrouble('');
    toldAboutTrouble = false;
  });

  session.on(voice.AgentSessionEventTypes.AgentStateChanged, ({ newState }) => { if (newState === 'speaking') voiceFailures = 0; });

  let offer: ReturnType<typeof session.generateReply> | undefined;
  speakFirst = new SpeakFirst({
    isInterview: info.private,
    work: () => workspace.of(identity)?.work,
    isNew: (board) => boardMemory.changes(board).length > 0,
    mayTalk: () => canSpeak && greeted && !agent.isSilent && !trouble && ctx.room.remoteParticipants.has(identity),
    isBusy: () => session.userState === 'speaking' || session.agentState !== 'listening',
    speak: (reason) => { offer = session.generateReply({ instructions: speakFirstText(reason, kind) }); },
    takeBack: () => {
      if (!offer || offer.done() || session.agentState === 'speaking') return false;
      offer.interrupt();
      return true;
    },
  });
  session.on(voice.AgentSessionEventTypes.UserStateChanged, ({ oldState, newState }) => {
    if (oldState === 'speaking' || newState === 'speaking') speakFirst?.personSpoke();
  });
  session.on(voice.AgentSessionEventTypes.UserInputTranscribed, () => speakFirst?.personSpoke());
  followWork = () => {
    const { work } = workspace.of(identity)!;
    followTopic();
    boardMemory.first(work.diagram);
    speakFirst?.received(work);
  };
  session.on(voice.AgentSessionEventTypes.Close, ({ reason }) => {
    canSpeak = false;
    // It would stay in the call, deaf and silent, and use up voice minutes
    if (reason === voice.CloseReason.ERROR) void leave('The voice session failed');
  });

  agent.isSilent = isPaused(info, ctx.room.metadata);
  await session.start({
    agent,
    room: ctx.room,
    // Keep going if the candidate reloads the page or stops and starts again quickly.
    inputOptions: { participantIdentity: identity, closeOnDisconnect: false },
  });
  if (await leaveIfOff()) return;
  // Both can have changed while the session started
  followTopic();
  agent.isSilent = isPaused(info, ctx.room.metadata);

  canSpeak = true;
  greet();

  canSee = await seesPictures(createLlm(settings)).catch(() => false);
  if (left) return;
  tellBrowsers({ pictures: canSee ? 'yes' : 'no' });
  if (canSee) updateInstructions();
}
