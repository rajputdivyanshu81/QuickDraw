"use client";
import React, { useEffect, useRef, useState, useCallback } from "react";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Notice } from "./Notice";
import { Popover } from "./Popover";

interface Peer {
    id: string;
    name: string;
    pc: RTCPeerConnection;
    stream?: MediaStream;
    status: RTCIceConnectionState;
}

interface VoiceChatProps {
    roomId: string;
    socket: WebSocket;
    userId: string;
    userName: string;
}

export function VoiceChat({ roomId, socket, userId, userName }: VoiceChatProps) {
    const [isInVoice, setIsInVoice] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [peers, setPeers] = useState<{ [key: string]: Peer }>({});
    const [othersInVoice, setOthersInVoice] = useState<{ id: string; name: string }[]>([]);
    const [isRequesting, setIsRequesting] = useState(false);
    const [pendingRequest, setPendingRequest] = useState<{ userId: string; name: string } | null>(null);
    const [micRefused, setMicRefused] = useState(false);
    const [invited, setInvited] = useState(false);
    /** Who was in the call when this person chose not to join. */
    const [dismissed, setDismissed] = useState(0);
    const localStreamRef = useRef<MediaStream | null>(null);
    const peersRef = useRef<{ [key: string]: Peer }>({});

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const safeSend = useCallback((data: any) => {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(data));
        } else {
            console.warn("VoiceChat socket not open, message dropped:", data.type);
        }
    }, [socket]);

    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            const data = JSON.parse(event.data);
            console.log("VoiceChat signal received:", data.type);

            if (data.type === "voice_signal") {
                handleVoiceSignal(data);
            }

            if (data.type === "voice_ready") {
                if (isInVoice) {
                    if (data.userId !== userId) {
                        // Tie-breaker: existing people with higher ID initiate to avoid gliding
                        const isInitiator = userId > data.userId;
                        console.log(`Peer ready: ${data.name}. I am initiator? ${isInitiator}`);
                        createPeerConnection(data.userId, data.name, isInitiator);
                    }
                } else {
                    // Someone is in voice, but we aren't. Keep track of them
                    setOthersInVoice(prev => {
                        if (!prev.find(p => p.id === data.userId)) {
                            console.log("Adding to othersInVoice:", data.name, "userId:", data.userId);
                            return [...prev, { id: data.userId, name: data.name }];
                        }
                        return prev;
                    });
                }
            }

            if (data.type === "voice_left") {
                handlePeerLeft(data.userId);
            }

            if (data.type === "voice_query") {
                if (isInVoice) {
                    console.log("Responding to voice_query");
                    safeSend({
                        type: "voice_ready",
                        roomId,
                        userId,
                        name: userName
                    });
                }
            }

            if (data.type === "voice_request" && isInVoice) {
                console.log("Setting pending request from", data.name);
                setPendingRequest({ userId: data.userId, name: data.name });
            }

            if (data.type === "voice_accept" && isRequesting) {
                console.log("Voice request accepted, starting voice...");
                startVoice();
            }
        };

        socket.addEventListener("message", handleMessage);
        return () => socket.removeEventListener("message", handleMessage);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [socket, isInVoice, userId, roomId, isRequesting]);

    useEffect(() => {
        // Query if anyone is in voice on mount ONLY
        if (socket.readyState === WebSocket.OPEN) {
            console.log("Querying for voice participants...");
            safeSend({
                type: "voice_query",
                roomId
            });
        }
    }, [roomId, socket, safeSend]); // Run only on room/socket change

    const handleJoinClick = () => {
        if (othersInVoice.length === 0) {
            startVoice();
        } else {
            setIsRequesting(true);
            safeSend({
                type: "voice_request",
                roomId,
                userId
            });
        }
    };

    const startVoice = async () => {
        setMicRefused(false);
        try {
            console.log("Requesting microphone access...");
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                } 
            });
            localStreamRef.current = stream;
            setIsInVoice(true);
            setIsRequesting(false);

            // Add tracks to any existing peer connections created while waiting for mic
            Object.values(peersRef.current).forEach(peer => {
                const pc = peer.pc;
                if (pc.getSenders().length === 0) {
                    console.log(`Late track addition to existing peer: ${peer.name}`);
                    stream.getTracks().forEach(track => {
                        pc.addTrack(track, stream);
                    });
                }
            });

            // Notify others
            safeSend({
                type: "voice_ready",
                roomId,
                userId,
                name: userName
            });

            console.log("Voice chat started. My ID:", userId, "Tracks:", stream.getTracks().length);
        } catch (err) {
            console.error("Failed to get microphone access:", err);
            setMicRefused(true);
            setIsRequesting(false);
        }
    };

    const stopVoice = () => {
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach(track => track.stop());
            localStreamRef.current = null;
        }

        // Close all peer connections
        Object.values(peersRef.current).forEach(peer => {
            peer.pc.close();
        });
        peersRef.current = {};
        setPeers({});
        setIsInVoice(false);

        // Notify others
        safeSend({
            type: "voice_left",
            roomId,
            userId
        });
    };

    const handlePeerLeft = (peerId: string) => {
        console.log("Peer left identification:", peerId);
        const peer = peersRef.current[peerId];
        if (peer) {
            peer.pc.close();
            delete peersRef.current[peerId];
            setPeers({ ...peersRef.current });
        }
        setOthersInVoice(prev => prev.filter(p => p.id !== peerId));
    };

    const inviteToVoice = () => {
        socket.send(JSON.stringify({
            type: "group_message",
            message: "Join the voice call: open Voice, then choose Join voice.",
            roomId
        }));
        setInvited(true);
    };

    const acceptRequest = () => {
        if (pendingRequest) {
            safeSend({
                type: "voice_accept",
                roomId,
                targetUserId: pendingRequest.userId,
                name: userName
            });
            setPendingRequest(null);
        }
    };

    const declineRequest = () => {
        setPendingRequest(null);
    };

    useEffect(() => {
        if (pendingRequest) {
            const timer = setTimeout(() => {
                setPendingRequest(null);
            }, 30000); // 30s timeout
            return () => clearTimeout(timer);
        }
    }, [pendingRequest]);

    useEffect(() => { if (othersInVoice.length === 0) setDismissed(0); }, [othersInVoice.length]);

    const toggleMute = () => {
        if (localStreamRef.current) {
            const audioTrack = localStreamRef.current.getAudioTracks()[0];
            if (audioTrack) {
                audioTrack.enabled = !audioTrack.enabled;
                setIsMuted(!audioTrack.enabled);
            }
        }
    };

    const createPeerConnection = async (remoteUserId: string, remoteName: string, isInitiator: boolean) => {
        if (peersRef.current[remoteUserId]) return;

        console.log(`Creating PeerConnection for ${remoteName} (Initiator: ${isInitiator})`);
        const pc = new RTCPeerConnection({
            iceServers: [
                { urls: "stun:stun.l.google.com:19302" },
                { urls: "stun:stun1.l.google.com:19302" },
                { urls: "stun:stun2.l.google.com:19302" },
                { urls: "stun:stun3.l.google.com:19302" },
                { urls: "stun:stun4.l.google.com:19302" },
                // Port 53 is often open for DNS
                { urls: "stun:stun.l.google.com:53" }, 
                // Port 19305 is an alternate STUN port
                { urls: "stun:stun.l.google.com:19305" }
            ],
            iceCandidatePoolSize: 2 // Reduced to avoid network congestion
        });

        const peer: Peer = { id: remoteUserId, name: remoteName, pc, status: 'new' };
        peersRef.current[remoteUserId] = peer;
        setPeers({ ...peersRef.current });

        // Add local stream
        if (localStreamRef.current) {
            console.log(`Adding ${localStreamRef.current.getAudioTracks().length} tracks to PC for ${remoteName}`);
            localStreamRef.current.getTracks().forEach(track => {
                pc.addTrack(track, localStreamRef.current!);
            });
        }

        // Handle remote stream
        pc.ontrack = (event) => {
            console.log("Received remote track from %s", remoteName, event.streams);
            // Fallback for browsers that don't provide streams[0]
            const stream = event.streams[0] || new MediaStream([event.track]);
            peer.stream = stream;
            setPeers({ ...peersRef.current });
        };

        pc.oniceconnectionstatechange = () => {
            console.log("ICE State with %s:", remoteName, pc.iceConnectionState);
            peer.status = pc.iceConnectionState;
            setPeers({ ...peersRef.current });
        };

        pc.onconnectionstatechange = () => {
            console.log("Connection State with %s:", remoteName, pc.connectionState);
        };

        pc.onicecandidateerror = (event) => {
            // Error 701 is common and often non-fatal (just one candidate failed)
            if (event.errorCode === 701) {
                console.warn(`ICE Warning (701) with ${remoteName}: STUN binding timeout (likely a blocked path, harmless if other candidates work).`);
            } else {
                console.error("ICE Candidate Error with %s:", remoteName, event.errorCode, event.errorText);
            }
        };

        // Handle ICE candidates
        pc.onicecandidate = (event) => {
            if (event.candidate) {
                safeSend({
                    type: "voice_signal",
                    roomId,
                    targetUserId: remoteUserId,
                    signal: { type: "candidate", candidate: event.candidate },
                    senderName: userName
                });
            }
        };

        if (isInitiator) {
            try {
                console.log(`Creating offer for ${remoteName}`);
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                safeSend({
                    type: "voice_signal",
                    roomId,
                    targetUserId: remoteUserId,
                    signal: offer,
                    senderName: userName
                });
            } catch (err) {
                console.error("Error creating offer:", err);
            }
        }

        return pc;
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handleVoiceSignal = async (data: any) => {
        const { senderId, signal, senderName } = data;
        let peer = peersRef.current[senderId];

        if (!peer) {
            // If someone sends an offer and we don't have a peer, create one
            if (signal.type === "offer") {
                await createPeerConnection(senderId, senderName || "Remote User", false);
                peer = peersRef.current[senderId];
            } else {
                return; // Ignore candidates if we don't have a connection yet
            }
        }

        const pc = peer.pc;

        try {
            if (signal.type === "offer") {
                await pc.setRemoteDescription(new RTCSessionDescription(signal));
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                safeSend({
                    type: "voice_signal",
                    roomId,
                    targetUserId: senderId,
                    signal: answer,
                    senderName: userName
                });
            } else if (signal.type === "answer") {
                console.log(`Setting remote answer from ${senderName}`);
                await pc.setRemoteDescription(new RTCSessionDescription(signal));
            } else if (signal.type === "candidate") {
                console.log(`Adding ICE candidate from ${senderName}`);
                await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            }
        } catch (err) {
            console.error("Error handling voice signal:", err);
        }
    };

    const people = Object.values(peers);
    const names = othersInVoice.map((p) => p.name).join(", ");

    return (
        <>
            {/* Outside the menu, so closing it does not end the sound */}
            {people.map((peer) => peer.stream && <RemoteAudio key={peer.id} stream={peer.stream} />)}

            {isInVoice && (
                <button type="button" title={isMuted ? "Unmute" : "Mute"} aria-pressed={isMuted} onClick={toggleMute} className="rm-rail-item">
                    {isMuted ? <MicOff /> : <Mic />}{isMuted ? "Muted" : "Mute"}
                </button>
            )}
            <Popover
                title="Voice call"
                beside
                className={`rm-rail-item ${isInVoice ? "!text-live" : ""}`}
                panelClassName="w-[280px] p-4"
                button={<><Phone />{isInVoice ? "In call" : "Voice"}{(isInVoice ? people.length + 1 : othersInVoice.length) > 0 && <span className="rm-badge">{isInVoice ? people.length + 1 : othersInVoice.length}</span>}</>}
            >
                {(close) => isInVoice ? (
                    <div className="grid gap-3">
                        <ul className="grid gap-2 text-[15px]">
                            <li className="flex justify-between gap-3"><span>You</span><span className="text-muted">{isMuted ? "Muted" : "Talking"}</span></li>
                            {people.map((peer) => (
                                <li key={peer.id} className="flex justify-between gap-3">
                                    <span className="truncate">{peer.name}</span>
                                    <span className={peer.status === "failed" ? "text-warn" : "text-muted"}>{PEER_STATUS[peer.status] ?? "Waiting"}</span>
                                </li>
                            ))}
                        </ul>
                        <button type="button" title="Leave Voice" onClick={() => { stopVoice(); close(); }} className="rm-btn"><PhoneOff />Leave the call</button>
                    </div>
                ) : (
                    <div className="grid gap-3 text-[15px]">
                        <p>{names ? <><b>{names}</b> {othersInVoice.length > 1 ? "are" : "is"} in the call.</> : "Talk with the people in this room. Your browser asks for the microphone first."}</p>
                        <button type="button" disabled={isRequesting} onClick={() => { handleJoinClick(); close(); }} className="rm-btn rm-btn-main">{isRequesting ? "Asking to join" : "Join voice"}</button>
                        <button type="button" title="Invite others to voice" disabled={invited} onClick={inviteToVoice} className="rm-btn">{invited ? "Sent to the chat" : "Invite everyone in the chat"}</button>
                    </div>
                )}
            </Popover>

            {!isInVoice && !isRequesting && othersInVoice.length > dismissed && (
                <Notice>
                    <span><b>{names}</b> {othersInVoice.length > 1 ? "are" : "is"} in a voice call</span>
                    <span className="flex gap-2">
                        <button type="button" onClick={handleJoinClick} className="rm-btn rm-btn-main">Join voice</button>
                        <button type="button" onClick={() => setDismissed(othersInVoice.length)} className="rm-btn">Not now</button>
                    </span>
                </Notice>
            )}
            {isRequesting && (
                <Notice>
                    Asking to join the call
                    <button type="button" onClick={() => setIsRequesting(false)} className="rm-btn">Cancel</button>
                </Notice>
            )}
            {isInVoice && pendingRequest && (
                <Notice role="alert">
                    <span><b>{pendingRequest.name}</b> wants to join the voice call</span>
                    <span className="flex gap-2">
                        <button type="button" onClick={acceptRequest} className="rm-btn rm-btn-main">Accept</button>
                        <button type="button" onClick={declineRequest} className="rm-btn">Decline</button>
                    </span>
                </Notice>
            )}
            {micRefused && (
                <Notice role="alert">
                    The microphone is blocked. Allow it for this site in your browser, then join again.
                    <button type="button" onClick={() => setMicRefused(false)} className="rm-btn">Dismiss</button>
                </Notice>
            )}
        </>
    );
}

const PEER_STATUS: Partial<Record<RTCIceConnectionState, string>> = {
    connected: "Connected",
    completed: "Connected",
    checking: "Connecting",
    failed: "No connection",
};

// Sub-component to handle audio element
function RemoteAudio({ stream }: { stream: MediaStream }) {
    const audioRef = useRef<HTMLAudioElement>(null);

    useEffect(() => {
        if (audioRef.current && stream) {
            console.log(`Attaching stream ${stream.id} to audio element. Tracks:`, stream.getAudioTracks().length);
            audioRef.current.srcObject = stream;
            audioRef.current.onloadedmetadata = () => {
                console.log(`Audio metadata loaded for ${stream.id}, attempting play...`);
                audioRef.current?.play().catch(e => console.error("Play failed:", e));
            };
        }
    }, [stream]);

    return <audio ref={audioRef} autoPlay />;
}
