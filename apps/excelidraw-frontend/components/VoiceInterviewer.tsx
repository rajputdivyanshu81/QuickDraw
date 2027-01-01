"use client";
import { useState, useEffect, useRef } from 'react';
import {
  AudioTrack,
  LiveKitRoom,
  MediaDeviceMenu,
  RoomAudioRenderer,
  BarVisualizer,
  TrackToggle,
  useAudioPlayback,
  useConnectionState,
  useIsSpeaking,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
  useRoomInfo,
  useVoiceAssistant
} from '@livekit/components-react';
import '@livekit/components-styles';
import { ConnectionState, RoomEvent, Track } from 'livekit-client';
import { LoaderCircle, Mic, X } from 'lucide-react';
import { DOCS_URL } from '@/config/links';
import { useAiSettings } from '@/hooks/useAiSettings';
import { useVoiceCall } from '@/hooks/useVoiceCall';
import { AI_KEY_TOPIC } from '@/lib/ai-settings';
import { PICTURE_TOPIC, SEND_INTERVAL_MS, WORKSPACE_TOPIC, boardPrint, packWork, type RoomWork } from '@/lib/ai-workspace';
import { boardToText } from '@/lib/diagram-to-text';
import { useRoomCall, type RoomCall } from './call/call-context';
import { deviceProblem, deviceText } from './call/call-logic';
import { PauseAi } from './interview/PauseAi';
import { Notice } from './Notice';

/** Without the AI in the call, a person only uses up voice minutes. */
const NO_AI_MS = 60_000;
/** Whoever practises and does or says nothing for this long is asked, and then has a minute to answer. */
const QUIET_MS = 5 * 60_000, ANSWER_MS = 60_000;
/** The end of a call is only shown when it is this near. Almost no call gets there. */
const NEAR_END_MS = 5 * 60_000;
/** How often to look whether the work changed. */
const LOOK_MS = 500;
/** A picture waits until nothing changed for this long. */
const PICTURE_LOOK_MS = 1_000;
/** Where the panel of the call is, and before it the question whether to join. */
const PLACE = 'rm-float absolute bottom-4 left-3 z-[62] w-80 p-4 md:left-[77px]';

/** Who uses this: somebody who practises alone, or a person in a company interview. */
type Who = 'practice' | 'interviewer' | 'candidate';

const TEXTS: Record<Who, { button: string; title: string; leave: string; ready: string; starting: string; paused: string; noAi: string }> = {
  practice: {
    button: 'AI voice', title: 'Start AI Interview', leave: 'Leave',
    ready: 'Talk as you would to a person.',
    starting: 'Connecting to the AI',
    paused: '',
    noAi: 'The AI interviewer did not come. Start it again in half a minute.'
  },
  interviewer: {
    button: 'Listen in', title: 'Hear the AI interviewer. It does not hear you.', leave: 'Stop listening',
    ready: 'It hears the candidate, and not you.',
    starting: 'Starting',
    paused: 'Paused. It hears and says nothing until you press Go on.',
    noAi: 'The AI interviewer did not come. Turn it off and on again in Interviewer tools.'
  },
  candidate: {
    button: 'Join AI', title: 'Join the AI interviewer', leave: 'Leave',
    ready: 'Talk as you would to a person.',
    starting: 'Starting. An interviewer must be in this call too.',
    paused: 'Paused. It hears and says nothing. Talk with your interviewer.',
    noAi: 'The AI interviewer did not come. Tell your interviewer.'
  }
};

/** Why the AI of the key does not answer: the attribute `trouble` of the agent. It only takes the first key that it gets. */
const TROUBLE: Record<string, string> = {
  key: 'The AI key does not work. Change it',
  model: 'The AI key cannot use this model. Change it',
  limit: 'The AI key has reached its limit. Wait a minute. If that does not help, change it',
  failed: 'The AI service does not answer. Wait a minute. If that does not help, change it'
};

/** In a company interview only interviewers can turn the AI on. */
interface AiInterview {
  role: 'interviewer' | 'candidate';
  /** false shows nothing and ends the call. true tells everyone in the room that the AI is on. The server checks this too. */
  runs: boolean;
  /** This window did the last thing that the AI was waiting for, so it joins by itself. */
  joins: boolean;
  /** It did, or the person does not want it. */
  onJoined: () => void;
  isPaused: boolean;
  onPause: (isPaused: boolean) => void;
}

interface VoiceInterviewerProps {
  roomId: string;
  /** Leave it out in practice. There a person talks with the AI alone, and it uses their own key. */
  interview?: AiInterview;
  /**
   * false where the AI would talk about something else. It only takes the button of practice away.
   * A call that is running or starting stays until someone ends it.
   */
  offered?: boolean;
  /** What the AI sees: the work in this room. Read while the call is open. Leave it out where the work of somebody else counts. */
  getWork?: () => RoomWork;
  /** The board as a small picture, null when it is empty. Only for an AI that can see. */
  getPicture?: () => Promise<Blob | null>;
}

export function VoiceInterviewer(props: VoiceInterviewerProps) {
  // Unmounting ends the call and forgets the token, so turning the AI on again needs a new one.
  if (props.interview?.runs === false) return null;
  return <Interviewer {...props} />;
}

/** A button in the rail, and beside it the call in a small panel. */
function Interviewer({ roomId, interview, offered = true, getWork, getPicture }: VoiceInterviewerProps) {
  const { call, isStarting, message, start, leave, onDisconnected, onError } = useVoiceCall(roomId);
  const [showUI, setShowUI] = useState(true);
  const { active: ai } = useAiSettings();
  const [needsKey, setNeedsKey] = useState(false);
  const videoCall = useRoomCall();
  const inVideoCall = videoCall.phase === 'in';
  const who = interview?.role ?? 'practice';
  const text = TEXTS[who];
  const startInterview = () => {
    interview?.onJoined();
    setNeedsKey(!interview && !ai);
    if (!interview && !ai) return;
    setShowUI(true);
    void start();
  };

  const inCall = call !== null;
  // A candidate is asked once. After the call, or after "Not now", the button in the rail asks again.
  const [asks, setAsks] = useState(who === 'candidate');
  useEffect(() => { if (inCall) setAsks(false); }, [inCall]);

  const joins = !!interview?.joins && !!ai;
  const join = useRef(startInterview);
  join.current = startInterview;
  useEffect(() => { if (joins) join.current(); }, [joins]);

  if (!offered && !interview && !inCall && !isStarting && !message) return null;

  /** What belongs to the button in the rail is on the screen. */
  const isOpen = inCall ? showUI : asks;
  const leaveButton = <button type="button" onClick={() => leave()} className="rm-btn">{text.leave}</button>;
  return (
    <>
      <button
        type="button"
        onClick={inCall ? () => setShowUI(!showUI) : who === 'candidate' ? () => setAsks(!asks) : startInterview}
        disabled={isStarting}
        aria-pressed={inCall || who === 'candidate' ? isOpen : undefined}
        title={inCall ? 'Show or hide the AI panel' : text.title}
        // A pressed button has the colors the other way round, and there nobody can read this one
        className={`rm-rail-item ${interview && !isOpen ? '!text-marigold' : ''}`}
      >
        {isStarting ? <LoaderCircle className="motion-safe:animate-spin" /> : <Mic />}
        {interview && inCall ? 'AI is on' : text.button}
      </button>
      {interview && <span role="status" className="sr-only">AI interviewer is on</span>}

      {asks && !inCall && (
        <section aria-label="Join the AI interviewer" className={PLACE}>
          <p role="status" className="text-[15px]">Your interviewer turned on an AI interviewer. It hears you and gets your board, notes and code.</p>
          <div className="my-3 flex flex-wrap gap-2">
            <button type="button" disabled={isStarting} onClick={startInterview} className="rm-btn rm-btn-main">Join with microphone</button>
            <button type="button" onClick={() => setAsks(false)} className="rm-btn">Not now</button>
          </div>
          <a href={`${DOCS_URL}/docs/privacy`} target="_blank" rel="noreferrer" className="rm-link text-[13px]">What happens with your data</a>
        </section>
      )}
      {!ai && (needsKey || interview?.joins) && (
        <Notice role="alert">
          <span>The AI interviewer uses your own AI key. <a href="/settings" target="_blank" className="rm-link">Add your AI key</a></span>
          <button type="button" onClick={() => { setNeedsKey(false); interview?.onJoined(); }} className="rm-btn">Dismiss</button>
        </Notice>
      )}
      {message && (
        <Notice role="alert">
          {message}
          <button type="button" onClick={() => leave()} className="rm-btn">Dismiss</button>
        </Notice>
      )}

      {call && (
        <div hidden={!showUI} className={PLACE}>
          <LiveKitRoom
            serverUrl={call.url}
            token={call.token}
            connect={true}
            audio={who !== 'interviewer' && !inVideoCall}
            video={false}
            data-lk-theme="default"
            onDisconnected={onDisconnected}
            onError={onError}
          >
            <Sound onlyAi={inVideoCall || videoCall.external} />
            {who !== 'interviewer' && inVideoCall && <SameMicrophone microphone={videoCall.microphone} />}
            <LeaveWithoutAi why={text.noAi} onLeave={leave} />
            {!interview && <StillThere onLeave={leave} />}
            {getWork && <WorkspaceSync getWork={getWork} />}
            {getWork && getPicture && <PictureSync getWork={getWork} getPicture={getPicture} />}
            {who !== 'candidate' && ai && <KeySync settings={JSON.stringify(ai)} />}
            <AgentUI who={who} hasKey={ai !== null} endsAt={call.endsAt} onHide={() => setShowUI(false)}>
              {interview?.role === 'interviewer'
                ? <div className="flex flex-wrap items-start gap-2"><PauseAi roomId={roomId} paused={interview.isPaused} onChange={interview.onPause} />{leaveButton}</div>
                : (
                  <div className="lk-agent-control-bar">
                    {inVideoCall
                      ? <p className="text-[13px] text-muted">{videoCall.microphone?.isMuted ? 'You are muted in the video call, so it does not hear you.' : 'It hears the microphone of the video call.'}</p>
                      : <Microphone />}
                    {leaveButton}
                  </div>
                )}
            </AgentUI>
          </LiveKitRoom>
        </div>
      )}
    </>
  );
}

/** Whoever is in a video call with the others hears only the AI from here, or every voice would come twice. */
function Sound({ onlyAi }: { onlyAi: boolean }) {
  const { audioTrack } = useVoiceAssistant();
  if (!onlyAi) return <RoomAudioRenderer />;
  return audioTrack ? <AudioTrack trackRef={audioTrack} /> : null;
}

/** In our video call the AI hears the microphone of that call, and nothing while it is muted there or not known yet. */
function SameMicrophone({ microphone }: { microphone: RoomCall['microphone'] }) {
  const room = useRoomContext();
  const connection = useConnectionState();
  const isOpen = microphone?.isMuted === false && connection !== ConnectionState.Connecting && connection !== ConnectionState.Disconnected;
  const deviceId = microphone?.deviceId;
  const wanted = useRef(isOpen);
  wanted.current = isOpen;

  useEffect(() => {
    const { localParticipant } = room;
    let isOld = false;
    const open = async () => {
      if (deviceId) await room.switchActiveDevice('audioinput', deviceId, false).catch(() => {});
      if (isOld) return;
      await localParticipant.setMicrophoneEnabled(true);
      // They were muted while the browser still asked for permission
      if (!wanted.current) await localParticipant.setMicrophoneEnabled(false);
    };
    // The panel says what went wrong
    (isOpen ? open() : localParticipant.setMicrophoneEnabled(false)).catch(() => {});
    return () => { isOld = true; };
  }, [room, isOpen, deviceId]);

  return null;
}

/** Somebody who only moves the mouse may be stuck. */
const DOES_SOMETHING = ['keydown', 'pointerdown', 'pointerup', 'pointermove'] as const;

/** Keeps the AI up to date with the work. A change after a quiet moment is sent at once, and more of them wait together. */
function WorkspaceSync({ getWork }: { getWork: () => RoomWork }) {
  const room = useRoomContext();
  const { agent } = useVoiceAssistant();
  const agentIdentity = agent?.identity;
  const videoCall = useRoomCall();
  const latestCall = useRef(videoCall);
  latestCall.current = videoCall;

  useEffect(() => {
    if (!agentIdentity) return;
    const board = { version: -1, at: 0, text: '' };
    let sent = '', sentAt = 0, activity = 0, isActive = false;
    const onSign = (event: Event) => {
      if (event.type !== 'pointermove' || (event as PointerEvent).buttons) isActive = true;
    };
    const look = () => {
      const now = Date.now(), { phase, othersSpeak } = latestCall.current;
      // The AI stays quiet while they talk with each other
      if (othersSpeak.current) isActive = true;
      if (now - sentAt < SEND_INTERVAL_MS) return;
      if (isActive) activity++;
      isActive = false;
      const { shapes, version, ...work } = getWork();
      // Describing a large board takes a moment, and only moving the view gives a new version too
      if (version !== board.version && now - board.at >= SEND_INTERVAL_MS) Object.assign(board, { version, at: now, text: boardToText(shapes) });
      const { text, same } = packWork(work, board.text, { activity, inCall: phase === 'in' }, now);
      if (same === sent) return;
      sentAt = now;
      room.localParticipant
        .sendText(text, { topic: WORKSPACE_TOPIC, destinationIdentities: [agentIdentity] })
        .then(() => { sent = same; }, () => console.error('Could not send the work to the AI interviewer'));
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    for (const sign of DOES_SOMETHING) window.addEventListener(sign, onSign, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      for (const sign of DOES_SOMETHING) window.removeEventListener(sign, onSign, { capture: true });
    };
  }, [room, agentIdentity, getWork]);

  return null;
}

/** Words cannot show handwriting, so an AI that can see also gets a picture of the board, after each change. */
function PictureSync({ getWork, getPicture }: { getWork: () => RoomWork; getPicture: () => Promise<Blob | null> }) {
  const room = useRoomContext();
  const { agent, agentAttributes } = useVoiceAssistant();
  const agentIdentity = agentAttributes?.pictures === 'yes' ? agent?.identity : undefined;

  useEffect(() => {
    if (!agentIdentity) return;
    let version = -1, print = '', sent = '', sentAt = 0, isBusy = false, isOver = false;
    const look = async () => {
      if (isBusy) return;
      const work = getWork();
      if (work.version !== version) {
        version = work.version;
        const before = print;
        print = boardPrint(work.shapes);
        if (print !== before) return; // they may still be drawing
      }
      if (print === sent || Date.now() - sentAt < SEND_INTERVAL_MS) return;
      const now = print;
      isBusy = true;
      sentAt = Date.now();
      try {
        const picture = await getPicture();
        if (isOver) return;
        if (picture) await room.localParticipant.sendFile(new File([picture], 'board.jpg'), { topic: PICTURE_TOPIC, mimeType: 'image/jpeg', destinationIdentities: [agentIdentity] });
        sent = now;
      } catch {
        console.error('Could not send the picture of the board to the AI interviewer');
      } finally {
        isBusy = false;
      }
    };
    void look();
    const timer = setInterval(look, PICTURE_LOOK_MS);
    return () => {
      isOver = true;
      clearInterval(timer);
    };
  }, [room, agentIdentity, getWork, getPicture]);

  return null;
}

/** Gives the person's AI key to the agent, and to nobody else in the call. */
function KeySync({ settings }: { settings: string }) {
  const room = useRoomContext();
  const { agent } = useVoiceAssistant();
  const agentIdentity = agent?.identity;

  useEffect(() => {
    if (!agentIdentity) return;
    let retry: ReturnType<typeof setTimeout> | undefined, isOver = false;
    const send = () => room.localParticipant
      .sendText(settings, { topic: AI_KEY_TOPIC, destinationIdentities: [agentIdentity] })
      .catch(() => {
        console.error('Could not send the AI settings to the interviewer');
        // Without a key the AI only waits
        if (!isOver) retry = setTimeout(send, SEND_INTERVAL_MS);
      });
    void send();
    return () => {
      isOver = true;
      clearTimeout(retry);
    };
  }, [room, agentIdentity, settings]);

  return null;
}

/** The AI did not come, or it broke down. LiveKit keeps an empty call for a moment, and only calls the AI into a new one. */
function LeaveWithoutAi({ why, onLeave }: { why: string; onLeave: (why: string) => void }) {
  const { agent } = useVoiceAssistant();
  const isThere = !!agent;
  useEffect(() => {
    if (isThere) return;
    const timer = setTimeout(() => onLeave(why), NO_AI_MS);
    return () => clearTimeout(timer);
  }, [isThere, onLeave, why]);
  return null;
}

/** Somebody who went away would use up the minutes of all people. Not in an interview, where people sit quiet and think. */
function StillThere({ onLeave }: { onLeave: (why: string) => void }) {
  const { localParticipant } = useLocalParticipant();
  const isSpeaking = useIsSpeaking(localParticipant);
  const speaks = useRef(isSpeaking);
  speaks.current = isSpeaking;
  const lastSign = useRef(0);
  const [asks, setAsks] = useState(false);

  useEffect(() => {
    lastSign.current = Date.now();
    const isHere = () => { lastSign.current = Date.now(); };
    const signs = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;
    for (const sign of signs) window.addEventListener(sign, isHere, { capture: true, passive: true });
    const timer = setInterval(() => {
      if (speaks.current) isHere();
      const quiet = Date.now() - lastSign.current;
      if (quiet >= QUIET_MS + ANSWER_MS) onLeave('It was quiet for a while, so the AI interviewer has left.');
      else setAsks(quiet >= QUIET_MS);
    }, 1_000);
    return () => {
      clearInterval(timer);
      for (const sign of signs) window.removeEventListener(sign, isHere, { capture: true });
    };
  }, [onLeave]);

  return asks && (
    <Notice role="alert">
      Are you still there? Otherwise the AI interviewer leaves in a minute.
      <button type="button" onClick={() => setAsks(false)} className="rm-btn">I am here</button>
    </Notice>
  );
}

function MinutesLeft({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  if (endsAt - now > NEAR_END_MS) return null;
  const minutes = Math.max(1, Math.ceil((endsAt - now) / 60_000));
  return <p className="text-[13px] text-muted">{minutes === 1 ? 'Less than a minute left' : `Up to ${minutes} minutes left`}</p>;
}

/** What the server wrote into the call: who a person is, and whether the AI is paused. */
function readMetadata(text: string | undefined): { role?: unknown; paused?: unknown } {
  try {
    return JSON.parse(text || '{}') ?? {};
  } catch {
    return {};
  }
}

function Microphone() {
  const { localParticipant, microphoneTrack } = useLocalParticipant();
  return (
    <div className="lk-button-group !h-9">
      <TrackToggle source={Track.Source.Microphone} aria-label="Microphone">
        <BarVisualizer trackRef={{ participant: localParticipant, source: Track.Source.Microphone, publication: microphoneTrack }} barCount={7} options={{ minHeight: 5 }} />
      </TrackToggle>
      <div className="lk-button-group-menu"><MediaDeviceMenu kind="audioinput" aria-label="Choose a microphone" /></div>
    </div>
  );
}

/** What the browser says when it gives no microphone. */
function useMicrophoneProblem() {
  const room = useRoomContext();
  const { isMicrophoneEnabled } = useLocalParticipant();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const onError = (error: Error) => setProblem(deviceText('microphone', deviceProblem(error)));
    room.on(RoomEvent.MediaDevicesError, onError);
    return () => { room.off(RoomEvent.MediaDevicesError, onError); };
  }, [room]);
  useEffect(() => { if (isMicrophoneEnabled) setProblem(null); }, [isMicrophoneEnabled]);
  return problem;
}

/** `children`: what this person can do in the call. */
function AgentUI({ who, hasKey, endsAt, onHide, children }: { who: Who; hasKey: boolean; endsAt: number; onHide: () => void; children: React.ReactNode }) {
  const { agent, state, audioTrack, agentAttributes } = useVoiceAssistant();
  const people = useRemoteParticipants();
  const { canPlayAudio, startAudio } = useAudioPlayback();
  const microphoneProblem = useMicrophoneProblem();
  const text = TEXTS[who];
  const trouble = agentAttributes?.trouble, pictures = agentAttributes?.pictures;
  const theBoard = who === 'interviewer' ? 'the board' : 'your board';
  // The AI goes by the same text, so this never says that it hears nothing when it does
  const isPaused = readMetadata(useRoomInfo().metadata).paused === true;
  const isReady = state !== 'disconnected' && state !== 'initializing' && state !== 'connecting';
  const waits = who === 'interviewer' && !people.some((person) => readMetadata(person.metadata).role === 'CANDIDATE');

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <h2 className="rm-title mr-auto">AI interviewer</h2>
        {/* Not a status: it changes with every sentence */}
        {isReady && !isPaused && !trouble && <span className="text-[13px] text-muted">{state === 'speaking' ? 'Speaking' : state === 'thinking' ? 'Thinking' : 'Listening'}</span>}
        <button type="button" title="Hide" aria-label="Hide the AI panel" onClick={onHide} className="rm-icon"><X /></button>
      </div>
      <p role="status" className="text-[15px] text-muted">
        {trouble && who === 'candidate' ? 'The AI interviewer has a technical problem. Please go on with your interviewer.'
          : trouble ? <>{TROUBLE[trouble] ?? TROUBLE.failed} in <a href="/settings" target="_blank" className="rm-link">AI settings</a>, then {who === 'practice' ? 'leave, and start the AI again half a minute later' : 'turn the AI interviewer off and on'}.</>
          : isPaused ? text.paused
          : waits ? 'Waiting for the candidate'
          : isReady ? text.ready
          : !agent ? 'Connecting to the AI'
          : who === 'interviewer' && !hasKey ? <>It needs an AI key from you or another interviewer. <a href="/settings" target="_blank" className="rm-link">Add your AI key</a></>
          : text.starting}
      </p>
      {microphoneProblem && <p role="alert" className="text-sm text-warn">{microphoneProblem}</p>}
      {!canPlayAudio && <button type="button" onClick={() => { startAudio().catch(() => {}); }} className="rm-btn rm-btn-main">Turn the sound on</button>}
      <div className="h-16 bg-raised">
        {audioTrack && <BarVisualizer state={state} trackRef={audioTrack} barCount={5} options={{ minHeight: 4 }} />}
      </div>
      {children}
      {/* Known a moment after the AI started to talk */}
      {pictures && (
        <p className="text-[13px] text-muted">
          {pictures === 'yes' ? `It sees ${theBoard}, and reads the notes and the code.` : `It reads ${theBoard}, the notes and the code. It cannot see handwriting and pictures.`}
        </p>
      )}
      <MinutesLeft endsAt={endsAt} />
    </div>
  );
}
