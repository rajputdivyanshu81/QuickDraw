"use client";
import { useState, useEffect, useRef } from 'react';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  BarVisualizer,
  VoiceAssistantControlBar,
  useIsSpeaking,
  useLocalParticipant,
  useRoomContext,
  useVoiceAssistant
} from '@livekit/components-react';
import '@livekit/components-styles';
import { LoaderCircle, Mic, X } from 'lucide-react';
import { useAiSettings } from '@/hooks/useAiSettings';
import { useVoiceCall } from '@/hooks/useVoiceCall';
import { AI_KEY_TOPIC } from '@/lib/ai-settings';
import { SEND_INTERVAL_MS, WORKSPACE_TOPIC, packWork, type RoomWork } from '@/lib/ai-workspace';
import { boardToText } from '@/lib/diagram-to-text';
import { Notice } from './Notice';

/** Without the AI in the call, a person only uses up voice minutes. */
const NO_AI_MS = 60_000;
/** Whoever practises and does or says nothing for this long is asked, and then has a minute to answer. */
const QUIET_MS = 5 * 60_000, ANSWER_MS = 60_000;
/** How often to look whether the work changed. */
const LOOK_MS = 500;

interface VoiceInterviewerProps {
  roomId: string;
  /**
   * Whether the AI may be used in this room. In company interviews: it is turned on, and the interview is running.
   * false shows nothing. true also tells everyone in the room that the AI is on.
   * Leave it out in solo rooms. The server checks this too.
   */
  aiAvailable?: boolean;
  /**
   * false where the AI would talk about something else. It only takes the button away,
   * and only while the AI is off: everyone in the room must see that it is on.
   * A call that is running or starting stays until someone ends it.
   */
  offered?: boolean;
  /** Whether this person's own AI key runs the call. False for the candidate in a company interview. */
  bringsKey?: boolean;
  /** What the AI sees: the work in this room. Read while the call is open. Leave it out where the work of somebody else counts. */
  getWork?: () => RoomWork;
}

export function VoiceInterviewer(props: VoiceInterviewerProps) {
  // Unmounting ends the call and forgets the token, so turning the AI on again needs a new click.
  if (props.aiAvailable === false) return null;
  return <Interviewer {...props} />;
}

/** A button in the rail, and the call itself in a small panel beside it. */
function Interviewer({ roomId, aiAvailable, offered = true, bringsKey = true, getWork }: VoiceInterviewerProps) {
  const { call, isStarting, message, start, leave, onDisconnected } = useVoiceCall(roomId);
  const [showUI, setShowUI] = useState(true);
  const { active: ai } = useAiSettings();
  const [needsKey, setNeedsKey] = useState(false);
  const startInterview = () => {
    setNeedsKey(bringsKey && !ai);
    if (bringsKey && !ai) return;
    setShowUI(true);
    void start();
  };

  const inCall = call !== null;
  if (!offered && !aiAvailable && !inCall && !isStarting && !message) return null;

  return (
    <>
      <button
        type="button"
        onClick={inCall ? () => setShowUI(!showUI) : startInterview}
        disabled={isStarting}
        aria-pressed={inCall ? showUI : undefined}
        title={inCall ? 'Show or hide the AI panel. Use Disconnect to stop the AI.' : 'Start AI Interview'}
        className={`rm-rail-item ${aiAvailable ? '!text-marigold' : ''}`}
      >
        {isStarting ? <LoaderCircle className="motion-safe:animate-spin" /> : <Mic />}
        {aiAvailable ? 'AI is on' : 'AI voice'}
        {aiAvailable && <span role="status" className="sr-only">AI interviewer is on</span>}
      </button>

      {needsKey && !ai && (
        <Notice role="alert">
          <span>The AI interviewer uses your own AI key. <a href="/settings" target="_blank" className="rm-link">Add your AI key</a></span>
          <button type="button" onClick={() => setNeedsKey(false)} className="rm-btn">Dismiss</button>
        </Notice>
      )}
      {message && (
        <Notice role="alert">
          {message}
          <button type="button" onClick={() => leave()} className="rm-btn">Dismiss</button>
        </Notice>
      )}

      {call && (
        <div hidden={!showUI} className="rm-float absolute bottom-4 left-3 z-[62] w-80 p-4 md:left-[77px]">
          <LiveKitRoom
            serverUrl={call.url}
            token={call.token}
            connect={true}
            audio={true}
            video={false}
            data-lk-theme="default"
            onDisconnected={onDisconnected}
          >
            <RoomAudioRenderer />
            <LeaveWithoutAi onLeave={leave} />
            {aiAvailable === undefined && <StillThere onLeave={leave} />}
            {getWork && <WorkspaceSync getWork={getWork} />}
            {bringsKey && ai && <KeySync settings={JSON.stringify(ai)} />}
            <AgentUI endsAt={call.endsAt} onClose={() => setShowUI(false)} waitsForInterviewer={!bringsKey} />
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

/** The AI did not come, or it broke down. */
function LeaveWithoutAi({ onLeave }: { onLeave: (why: string) => void }) {
  const { agent } = useVoiceAssistant();
  const isThere = !!agent;
  useEffect(() => {
    if (isThere) return;
    // LiveKit keeps an empty call for a moment, and only calls the AI into a new one
    const timer = setTimeout(() => onLeave('The AI interviewer did not come. Start it again in half a minute.'), NO_AI_MS);
    return () => clearTimeout(timer);
  }, [isThere, onLeave]);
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

function AgentUI({ endsAt, onClose, waitsForInterviewer }: { endsAt: number; onClose: () => void; waitsForInterviewer: boolean }) {
  const { state, audioTrack } = useVoiceAssistant();
  const ready = state !== 'disconnected' && state !== 'initializing' && state !== 'connecting';

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between">
        <h2 className="rm-title">AI interviewer</h2>
        <button type="button" title="Hide" aria-label="Hide the AI panel" onClick={onClose} className="rm-icon"><X /></button>
      </div>
      <p role="status" className="text-[15px] text-muted">
        {ready ? 'It is listening. Talk as you would to a person.' : waitsForInterviewer ? 'Starting. An interviewer must be in this call too.' : 'Connecting to the AI'}
      </p>
      <div className="h-16 bg-raised">
        {audioTrack && <BarVisualizer state={state} trackRef={audioTrack} barCount={5} options={{ minHeight: 4 }} />}
      </div>
      <VoiceAssistantControlBar />
      <MinutesLeft endsAt={endsAt} />
    </div>
  );
}
