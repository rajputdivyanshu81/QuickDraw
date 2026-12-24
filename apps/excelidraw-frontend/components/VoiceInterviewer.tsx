"use client";
import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from "@clerk/nextjs";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  BarVisualizer,
  VoiceAssistantControlBar,
  useRoomContext,
  useVoiceAssistant
} from '@livekit/components-react';
import '@livekit/components-styles';
import { LoaderCircle, Mic, X } from 'lucide-react';
import { HTTP_BACKEND } from '@/config';
import { useAiSettings } from '@/hooks/useAiSettings';
import { AI_KEY_TOPIC } from '@/lib/ai-settings';
import { WORKSPACE_TOPIC, packWorkspace, waitBeforeSending } from '@/lib/ai-workspace';
import { Notice } from './Notice';

interface VoiceInterviewerProps {
  roomId: string;
  /**
   * Whether the AI may be used in this room. Pass Interview.aiEnabled in company interviews.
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
  /** The class diagram as text. Sent to the AI while the call is open. */
  diagramText?: string;
  /** The candidate's code. Sent to the AI while the call is open. */
  codeText?: string;
}

export function VoiceInterviewer(props: VoiceInterviewerProps) {
  // Unmounting ends the call and forgets the token, so turning the AI on again needs a new click.
  if (props.aiAvailable === false) return null;
  return <Interviewer {...props} />;
}

/** A button in the rail, and the call itself in a small panel beside it. */
function Interviewer({ roomId, aiAvailable, offered = true, bringsKey = true, diagramText, codeText }: VoiceInterviewerProps) {
  const [token, setToken] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [showUI, setShowUI] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { getToken } = useAuth();
  const { active: ai } = useAiSettings();
  const [needsKey, setNeedsKey] = useState(false);

  const startInterview = useCallback(async () => {
    setNeedsKey(bringsKey && !ai);
    if (bringsKey && !ai) return;
    setIsConnecting(true);
    setError(null);
    try {
      const authToken = await getToken();
      const res = await fetch(`${HTTP_BACKEND}/api/livekit/token`, {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({ roomName: `interview-${roomId}` })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Could not start the AI interviewer');
        return;
      }
      setToken(data.token);
      setUrl(data.url);
    } catch (e) {
      console.error(e);
      setError('Could not start the AI interviewer');
    } finally {
      setIsConnecting(false);
    }
  }, [roomId, getToken, bringsKey, ai]);

  const hasWorkspace = diagramText !== undefined || codeText !== undefined;
  const inCall = token !== null && url !== null;
  if (!offered && !aiAvailable && !inCall && !isConnecting && !error) return null;

  return (
    <>
      <button
        type="button"
        onClick={inCall ? () => setShowUI(!showUI) : startInterview}
        disabled={isConnecting}
        aria-pressed={inCall ? showUI : undefined}
        title={inCall ? 'Show or hide the AI panel. Use Disconnect to stop the AI.' : 'Start AI Interview'}
        className={`rm-rail-item ${aiAvailable ? '!text-marigold' : ''}`}
      >
        {isConnecting ? <LoaderCircle className="motion-safe:animate-spin" /> : <Mic />}
        {aiAvailable ? 'AI is on' : 'AI voice'}
        {aiAvailable && <span role="status" className="sr-only">AI interviewer is on</span>}
      </button>

      {needsKey && !ai && (
        <Notice role="alert">
          <span>The AI interviewer uses your own AI key. <a href="/settings" target="_blank" className="rm-link">Add your AI key</a></span>
          <button type="button" onClick={() => setNeedsKey(false)} className="rm-btn">Dismiss</button>
        </Notice>
      )}
      {error && (
        <Notice role="alert">
          {error}
          <button type="button" onClick={() => setError(null)} className="rm-btn">Dismiss</button>
        </Notice>
      )}

      {inCall && (
        <div hidden={!showUI} className="rm-float absolute bottom-4 left-3 z-[62] w-80 p-4 md:left-[77px]">
          <LiveKitRoom
            serverUrl={url}
            token={token}
            connect={true}
            audio={true}
            video={false}
            data-lk-theme="default"
            onDisconnected={() => {
              setToken(null);
              setShowUI(true);
            }}
          >
            <RoomAudioRenderer />
            {hasWorkspace && <WorkspaceSync diagram={diagramText ?? ''} code={codeText ?? ''} />}
            {bringsKey && ai && <KeySync settings={JSON.stringify(ai)} />}
            <AgentUI onClose={() => setShowUI(false)} waitsForInterviewer={!bringsKey} />
          </LiveKitRoom>
        </div>
      )}
    </>
  );
}

/** Keeps the agent up to date with the newest diagram and code. */
function WorkspaceSync({ diagram, code }: { diagram: string; code: string }) {
  const room = useRoomContext();
  const { agent } = useVoiceAssistant();
  const agentIdentity = agent?.identity;
  const lastSentAt = useRef(0);
  const payload = packWorkspace(diagram, code);

  useEffect(() => {
    if (!agentIdentity) return;
    const timer = setTimeout(() => {
      lastSentAt.current = Date.now();
      room.localParticipant
        .sendText(payload, { topic: WORKSPACE_TOPIC, destinationIdentities: [agentIdentity] })
        .catch((e) => console.error('Could not send the workspace to the AI:', e));
    }, waitBeforeSending(lastSentAt.current, Date.now()));
    return () => clearTimeout(timer);
  }, [room, agentIdentity, payload]);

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

function AgentUI({ onClose, waitsForInterviewer }: { onClose: () => void; waitsForInterviewer: boolean }) {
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
    </div>
  );
}
