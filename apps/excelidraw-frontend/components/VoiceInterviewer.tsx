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
import { HTTP_BACKEND } from '@/config';
import { useAiSettings } from '@/hooks/useAiSettings';
import { AI_KEY_TOPIC } from '@/lib/ai-settings';
import { WORKSPACE_TOPIC, packWorkspace, waitBeforeSending } from '@/lib/ai-workspace';

interface VoiceInterviewerProps {
  roomId: string;
  inline?: boolean;
  /**
   * Whether the AI may be used in this room. Pass Interview.aiEnabled in company interviews.
   * false shows nothing. true also tells everyone in the room that the AI is on.
   * Leave it out in solo rooms. The server checks this too.
   */
  aiAvailable?: boolean;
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

function Interviewer({ roomId, inline = false, aiAvailable, bringsKey = true, diagramText, codeText }: VoiceInterviewerProps) {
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
  const keySync = bringsKey && ai && <KeySync settings={JSON.stringify(ai)} />;
  const notice = needsKey && !ai ? (
    <span role="alert" className="rounded-lg border border-[#3a3a3a] bg-[#1e1e1e] px-3 py-2 text-xs text-gray-200 whitespace-nowrap">
      The AI interviewer uses your own AI key. <a href="/settings" target="_blank" className="text-indigo-300 underline">Add your AI key</a>
    </span>
  ) : (error || aiAvailable) && (
    <span role="status" className={`text-xs whitespace-nowrap ${error ? 'text-red-400' : 'text-indigo-400'}`}>
      {error ?? 'AI interviewer is on'}
    </span>
  );

  if (!token || !url) {
    if (inline) {
      return (
        <div className="flex items-center gap-2">
        <button
          onClick={startInterview}
          disabled={isConnecting}
          className={`p-2 rounded-lg flex items-center justify-center transition-colors ${isConnecting ? 'text-indigo-400 bg-[#2a2a2a]' : 'text-gray-400 hover:text-indigo-400 hover:bg-[#2a2a2a]/50'}`}
          title="Start AI Interview"
        >
          {isConnecting ? (
            <svg className="animate-spin w-5 h-5 text-indigo-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
          )}
        </button>
        {notice}
        </div>
      );
    }

    return (
      <div className="absolute bottom-6 left-6 z-50">
        <button
          onClick={startInterview}
          disabled={isConnecting}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-6 rounded-full shadow-lg transition-all hover:scale-105 active:scale-95"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
          {isConnecting ? "Connecting to AI..." : hasWorkspace ? "Start AI Interview" : "Start HLD AI Interview"}
        </button>
        {notice}
      </div>
    );
  }

  if (inline) {
    return (
      <div className="relative flex items-center justify-center gap-2">
        <button
          onClick={() => setShowUI(!showUI)}
          className={`p-2 rounded-lg flex items-center justify-center transition-colors ${showUI ? 'bg-[#2a2a2a] text-indigo-400 border border-[#3a3a3a]' : 'text-gray-400 hover:text-indigo-400 hover:bg-[#2a2a2a]/50'}`}
          title="Show or hide the AI panel. Use Disconnect to stop the AI."
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
        </button>
        {notice}
        <div className={`fixed bottom-6 left-6 md:left-24 w-80 bg-[#1e1e1e] rounded-xl shadow-2xl p-5 border border-[#2a2a2a] z-50 ${showUI ? 'block' : 'hidden'}`}>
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
            {keySync}
            <AgentUI onClose={() => setShowUI(false)} waitsForInterviewer={!bringsKey} />
          </LiveKitRoom>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute bottom-6 left-6 z-50 w-80 bg-[#1e1e1e] rounded-xl shadow-2xl p-5 border border-gray-800">
      <LiveKitRoom
        serverUrl={url}
        token={token}
        connect={true}
        audio={true}
        video={false}
        data-lk-theme="default"
        onDisconnected={() => setToken(null)}
      >
        <RoomAudioRenderer />
        {hasWorkspace && <WorkspaceSync diagram={diagramText ?? ''} code={codeText ?? ''} />}
        {keySync}
        <AgentUI onClose={() => setToken(null)} waitsForInterviewer={!bringsKey} />
      </LiveKitRoom>
    </div>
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
  
  return (
    <div className="flex flex-col items-center space-y-4">
      <div className="flex justify-between w-full items-center">
        <div className="text-white font-semibold flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${state !== 'disconnected' && state !== 'initializing' && state !== 'connecting' ? 'bg-green-500 animate-pulse' : 'bg-yellow-500'}`}></div>
            AI Interviewer
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      </div>
      
      <div className="text-sm text-gray-400 text-center">
        {state !== 'disconnected' && state !== 'initializing' && state !== 'connecting' ? 'Listening and thinking...' : waitsForInterviewer ? 'Starting. An interviewer must be in this call too.' : 'Connecting to AI model...'}
      </div>
      
      <style>{`
        .lk-device-menu {
          max-width: 280px !important;
          left: 0 !important;
          transform: translateY(calc(-100% - 0.5rem)) !important;
        }
        .lk-device-menu > li {
          white-space: nowrap !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }
      `}</style>

      <div className="h-16 w-full flex items-center justify-center bg-[#121212] rounded-lg overflow-hidden relative">
        {audioTrack ? (
          <BarVisualizer
            state={state}
            trackRef={audioTrack}
            className="w-full h-full text-indigo-500"
            barCount={5}
            options={{ minHeight: 4 }}
          />
        ) : (
            <div className="animate-pulse flex space-x-2">
                <div className="w-1.5 h-4 bg-indigo-500/50 rounded-full"></div>
                <div className="w-1.5 h-6 bg-indigo-500/50 rounded-full"></div>
                <div className="w-1.5 h-4 bg-indigo-500/50 rounded-full"></div>
            </div>
        )}
      </div>
      <VoiceAssistantControlBar />
    </div>
  );
}
