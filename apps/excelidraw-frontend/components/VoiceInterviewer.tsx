"use client";
import { useState, useEffect, useRef } from 'react';
import {
  LiveKitRoom,
  MediaDeviceMenu,
  RoomAudioRenderer,
  BarVisualizer,
  TrackToggle,
  useIsSpeaking,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
  useRoomInfo,
  useVoiceAssistant
} from '@livekit/components-react';
import '@livekit/components-styles';
import { Track } from 'livekit-client';
import { LoaderCircle, Mic, X } from 'lucide-react';
import { DOCS_URL } from '@/config/links';
import { useAiSettings } from '@/hooks/useAiSettings';
import { useVoiceCall } from '@/hooks/useVoiceCall';
import { AI_KEY_TOPIC } from '@/lib/ai-settings';
import { SEND_INTERVAL_MS, WORKSPACE_TOPIC, packWork, type RoomWork } from '@/lib/ai-workspace';
import { boardToText } from '@/lib/diagram-to-text';
import { PauseAi } from './interview/PauseAi';
import { Notice } from './Notice';

/** Without the AI in the call, a person only uses up voice minutes. */
const NO_AI_MS = 60_000;
/** Whoever practises and does or says nothing for this long is asked, and then has a minute to answer. */
const QUIET_MS = 5 * 60_000, ANSWER_MS = 60_000;
/** How often to look whether the work changed. */
const LOOK_MS = 500;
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
}

export function VoiceInterviewer(props: VoiceInterviewerProps) {
  // Unmounting ends the call and forgets the token, so turning the AI on again needs a new one.
  if (props.interview?.runs === false) return null;
  return <Interviewer {...props} />;
}

/** A button in the rail, and beside it the call in a small panel. */
function Interviewer({ roomId, interview, offered = true, getWork }: VoiceInterviewerProps) {
  const { call, isStarting, message, start, leave, onDisconnected } = useVoiceCall(roomId);
  const [showUI, setShowUI] = useState(true);
  const { active: ai } = useAiSettings();
  const [needsKey, setNeedsKey] = useState(false);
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

  const leaveButton = <button type="button" onClick={() => leave()} className="rm-btn">{text.leave}</button>;
  return (
    <>
      <button
        type="button"
        onClick={inCall ? () => setShowUI(!showUI) : who === 'candidate' ? () => setAsks(!asks) : startInterview}
        disabled={isStarting}
        aria-pressed={inCall ? showUI : who === 'candidate' ? asks : undefined}
        title={inCall ? 'Show or hide the AI panel' : text.title}
        className={`rm-rail-item ${interview ? '!text-marigold' : ''}`}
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
            audio={who !== 'interviewer'}
            video={false}
            data-lk-theme="default"
            onDisconnected={onDisconnected}
          >
            <RoomAudioRenderer />
            <LeaveWithoutAi why={text.noAi} onLeave={leave} />
            {!interview && <StillThere onLeave={leave} />}
            {getWork && <WorkspaceSync getWork={getWork} />}
            {who !== 'candidate' && ai && <KeySync settings={JSON.stringify(ai)} />}
            <AgentUI who={who} hasKey={ai !== null} endsAt={call.endsAt} onHide={() => setShowUI(false)}>
              {interview?.role === 'interviewer'
                ? <div className="flex flex-wrap items-start gap-2"><PauseAi roomId={roomId} paused={interview.isPaused} onChange={interview.onPause} />{leaveButton}</div>
                : <div className="lk-agent-control-bar"><Microphone />{leaveButton}</div>}
            </AgentUI>
          </LiveKitRoom>
        </div>
      )}
    </>
  );
}

/** Keeps the AI up to date with the work. A change after a quiet moment is sent at once, and more of them wait together. */
function WorkspaceSync({ getWork }: { getWork: () => RoomWork }) {
  const room = useRoomContext();
  const { agent } = useVoiceAssistant();
  const agentIdentity = agent?.identity;

  useEffect(() => {
    if (!agentIdentity) return;
    const board = { version: -1, at: 0, text: '' };
    let sent = '', sentAt = 0;
    const look = () => {
      const now = Date.now();
      if (now - sentAt < SEND_INTERVAL_MS) return;
      const { shapes, version, ...work } = getWork();
      // Describing a large board takes a moment, and only moving the view gives a new version too
      if (version !== board.version && now - board.at >= SEND_INTERVAL_MS) Object.assign(board, { version, at: now, text: boardToText(shapes) });
      const { text, same } = packWork(work, board.text, { activity: 0, inCall: false }, now);
      if (same === sent) return;
      sentAt = now;
      room.localParticipant
        .sendText(text, { topic: WORKSPACE_TOPIC, destinationIdentities: [agentIdentity] })
        .then(() => { sent = same; }, () => console.error('Could not send the work to the AI interviewer'));
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [room, agentIdentity, getWork]);

  return null;
}

/** Gives the person's AI key to the agent, and to nobody else in the call. */
function KeySync({ settings }: { settings: string }) {
  const room = useRoomContext();
  const { agent } = useVoiceAssistant();
  const agentIdentity = agent?.identity;

  useEffect(() => {
    if (!agentIdentity) return;
    room.localParticipant
      .sendText(settings, { topic: AI_KEY_TOPIC, destinationIdentities: [agentIdentity] })
      .catch(() => console.error('Could not send the AI settings to the interviewer'));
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

/** Somebody who went away would use up the minutes of all people. Not in an interview, where a person watches the time. */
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

/** `children`: what this person can do in the call. */
function AgentUI({ who, hasKey, endsAt, onHide, children }: { who: Who; hasKey: boolean; endsAt: number; onHide: () => void; children: React.ReactNode }) {
  const { agent, state, audioTrack } = useVoiceAssistant();
  const people = useRemoteParticipants();
  const text = TEXTS[who];
  // The AI goes by the same text, so this never says that it hears nothing when it does
  const isPaused = readMetadata(useRoomInfo().metadata).paused === true;
  const isReady = state !== 'disconnected' && state !== 'initializing' && state !== 'connecting';
  const waits = who === 'interviewer' && !people.some((person) => readMetadata(person.metadata).role === 'CANDIDATE');

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <h2 className="rm-title mr-auto">AI interviewer</h2>
        {/* Not a status: it changes with every sentence */}
        {isReady && !isPaused && <span className="text-[13px] text-muted">{state === 'speaking' ? 'Speaking' : state === 'thinking' ? 'Thinking' : 'Listening'}</span>}
        <button type="button" title="Hide" aria-label="Hide the AI panel" onClick={onHide} className="rm-icon"><X /></button>
      </div>
      <p role="status" className="text-[15px] text-muted">
        {isPaused ? text.paused
          : waits ? 'Waiting for the candidate'
          : isReady ? text.ready
          : !agent ? 'Connecting to the AI'
          : who === 'interviewer' && !hasKey ? <>It needs an AI key from you or another interviewer. <a href="/settings" target="_blank" className="rm-link">Add your AI key</a></>
          : text.starting}
      </p>
      <div className="h-16 bg-raised">
        {audioTrack && <BarVisualizer state={state} trackRef={audioTrack} barCount={5} options={{ minHeight: 4 }} />}
      </div>
      {children}
      <MinutesLeft endsAt={endsAt} />
    </div>
  );
}
