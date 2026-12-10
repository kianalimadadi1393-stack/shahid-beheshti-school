import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Clock,
  Disc,
  Download,
  FileUp,
  Hand,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Pin,
  Radio,
  Send,
  Settings2,
  Trash2,
  Unlock,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAuthToken } from '../utils/api';
import {
  ClassroomChatMessage,
  ClassroomParticipant,
  ClassroomPoll,
  LiveSession,
  RoomSettings,
  UploadedSessionFile,
  WhiteboardPage,
} from '../types';
import { formatDurationPersian, roleLabelFa, toPersianDigits } from '../utils/jalali';
import { WhiteboardCanvas } from './WhiteboardCanvas';

interface OnlineClassroomProps {
  session: LiveSession;
  onExit: () => void;
}

type SideTab = 'chat' | 'participants' | 'files' | 'poll';
type BandwidthPreset = 'high' | 'balanced' | 'low' | 'audio_only';

interface RemoteStreamEntry {
  peerId: string;
  stream: MediaStream;
  rev: number;
}

interface ServerAttendanceEntry {
  id: string;
  uid: string;
  displayName: string;
  role: string;
  joinedAt: string;
  leftAt: string | null;
  durationSeconds: number;
}

export function OnlineClassroom({ session, onExit }: OnlineClassroomProps) {
  const { profile, effectiveRole } = useAuth();
  const isHost = effectiveRole === 'teacher' || effectiveRole === 'admin' || effectiveRole === 'deputy';

  // Connection & Room State
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'error'>('connecting');
  const [wsError, setWsError] = useState<string | null>(null);
  const [selfPeerId, setSelfPeerId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [chatMessages, setChatMessages] = useState<ClassroomChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [pages, setPages] = useState<WhiteboardPage[]>([
    { id: 'page-1', background: 'grid', elements: [] },
  ]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [poll, setPoll] = useState<ClassroomPoll | null>(null);
  const [files, setFiles] = useState<UploadedSessionFile[]>([]);
  const [attendanceLog, setAttendanceLog] = useState<ServerAttendanceEntry[]>([]);
  const [settings, setSettings] = useState<RoomSettings>({
    allowStudentMic: session.allowStudentMic,
    allowStudentCam: session.allowStudentCam,
    allowChat: session.allowChat,
    isLocked: false,
    teacherNotice: '',
    timerEndAt: null,
    isRecording: false,
  });

  // UI Layout State
  const [mainStageMode, setMainStageMode] = useState<'whiteboard' | 'video'>('whiteboard');
  const [sideTab, setSideTab] = useState<SideTab>('chat');
  const [mobileChatExpanded, setMobileChatExpanded] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [pollForm, setPollForm] = useState({ question: '', opt1: '', opt2: '', opt3: '' });
  const [noticeDraft, setNoticeDraft] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());

  // Local Media & WebRTC State
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [bandwidth, setBandwidth] = useState<BandwidthPreset>('high');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamId, setSelectedCamId] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState('');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [localVideoRev, setLocalVideoRev] = useState(0);
  const [recordingActive, setRecordingActive] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioTransceiversRef = useRef<Map<string, RTCRtpTransceiver>>(new Map());
  const videoTransceiversRef = useRef<Map<string, RTCRtpTransceiver>>(new Map());
  const iceCandidateQueueRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const outboundStreamRef = useRef<MediaStream>(new MediaStream());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioMixCtxRef = useRef<AudioContext | null>(null);
  const mixedAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const iceConfigRef = useRef<RTCConfiguration>({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });
  const iceConfigReadyRef = useRef<Promise<void> | null>(null);
  const selfPeerIdRef = useRef<string | null>(null);
  const micEnabledRef = useRef(false);
  const camEnabledRef = useRef(false);
  const screenSharingRef = useRef(false);
  const bandwidthRef = useRef<BandwidthPreset>('high');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    screenSharingRef.current = screenSharing;
  }, [screenSharing]);

  useEffect(() => {
    bandwidthRef.current = bandwidth;
  }, [bandwidth]);

  // Timer tick
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Load ICE servers (STUN + optional TURN) before WebRTC peers initialize
  useEffect(() => {
    iceConfigReadyRef.current = fetch('/api/ice-config')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceConfigRef.current = {
            iceServers: data.iceServers,
            iceCandidatePoolSize: 2,
          };
        }
      })
      .catch(() => {});
  }, []);

  // Enumerate Audio/Video devices
  async function refreshDevices() {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list);
      if (!selectedCamId) {
        const cam = list.find((d) => d.kind === 'videoinput');
        if (cam) setSelectedCamId(cam.deviceId);
      }
      if (!selectedMicId) {
        const mic = list.find((d) => d.kind === 'audioinput');
        if (mic) setSelectedMicId(mic.deviceId);
      }
      if (!selectedSpeakerId) {
        const spk = list.find((d) => d.kind === 'audiooutput');
        if (spk) setSelectedSpeakerId(spk.deviceId);
      }
    } catch {
      // Ignore if device enumeration is blocked before permissions
    }
  }

  useEffect(() => {
    refreshDevices();
  }, []);

  // Attach local video preview whenever active local video, camera switch, or stage updates
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    if (screenSharing && screenStreamRef.current) {
      el.srcObject = screenStreamRef.current;
      el.play().catch(() => {});
    } else if (camEnabled && localStreamRef.current) {
      el.srcObject = localStreamRef.current;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [camEnabled, screenSharing, mainStageMode, participants, localVideoRev]);

  // Compute active desired audio/video tracks (mixes mic + screen audio when both active)
  function getDesiredOutboundTracks(): {
    audioTrack: MediaStreamTrack | null;
    videoTrack: MediaStreamTrack | null;
  } {
    const micTrack =
      micEnabledRef.current
        ? localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') ?? null
        : null;
    const screenAudioTrack =
      screenSharingRef.current
        ? screenStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live') ?? null
        : null;

    let audioTrack: MediaStreamTrack | null = null;
    if (micTrack && screenAudioTrack) {
      try {
        if (audioMixCtxRef.current) {
          audioMixCtxRef.current.close().catch(() => {});
          audioMixCtxRef.current = null;
        }
        mixedAudioTrackRef.current?.stop();
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx({ sampleRate: 48000 });
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const dest = ctx.createMediaStreamDestination();
        ctx.createMediaStreamSource(new MediaStream([micTrack])).connect(dest);
        ctx.createMediaStreamSource(new MediaStream([screenAudioTrack])).connect(dest);
        audioMixCtxRef.current = ctx;
        mixedAudioTrackRef.current = dest.stream.getAudioTracks()[0] ?? null;
        audioTrack = mixedAudioTrackRef.current || micTrack;
      } catch {
        audioTrack = micTrack;
      }
    } else {
      if (audioMixCtxRef.current) {
        audioMixCtxRef.current.close().catch(() => {});
        audioMixCtxRef.current = null;
      }
      if (mixedAudioTrackRef.current) {
        mixedAudioTrackRef.current.stop();
        mixedAudioTrackRef.current = null;
      }
      audioTrack = screenAudioTrack ?? micTrack;
    }

    const screenVideoTrack =
      screenSharingRef.current
        ? screenStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ?? null
        : null;
    const camVideoTrack =
      camEnabledRef.current && bandwidthRef.current !== 'audio_only'
        ? localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') ?? null
        : null;

    const videoTrack = screenVideoTrack ?? camVideoTrack ?? null;
    if (videoTrack && 'contentHint' in videoTrack) {
      videoTrack.contentHint = screenVideoTrack ? 'detail' : 'motion';
    }

    return { audioTrack, videoTrack };
  }

  async function applySenderQuality(pc: RTCPeerConnection) {
    const isScreen = screenSharingRef.current;
    const preset = bandwidthRef.current;

    for (const sender of pc.getSenders()) {
      const track = sender.track;
      if (!track) continue;

      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }

        if (track.kind === 'video') {
          if ('contentHint' in track) {
            track.contentHint = isScreen ? 'detail' : 'motion';
          }
          const maxBitrate = isScreen
            ? 2_500_000
            : preset === 'high'
            ? 1_800_000
            : preset === 'balanced'
            ? 900_000
            : 350_000;
          const maxFramerate = isScreen
            ? 30
            : preset === 'high'
            ? 30
            : preset === 'balanced'
            ? 24
            : 15;

          params.encodings[0].maxBitrate = maxBitrate;
          params.encodings[0].maxFramerate = maxFramerate;
          (params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference =
            isScreen ? 'maintain-resolution' : preset === 'low' ? 'maintain-framerate' : 'balanced';

          await sender.setParameters(params).catch(async () => {
            delete (params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference;
            await sender.setParameters(params).catch(() => {});
          });
        } else if (track.kind === 'audio') {
          params.encodings[0].maxBitrate = 64_000;
          await sender.setParameters(params).catch(() => {});
        }
      } catch {
        // Ignore if browser rejects parameter update before DTLS completes
      }
    }
  }

  // WebRTC Peer Connection Management
  function closePeerConnection(remotePeerId: string) {
    const pc = peerConnectionsRef.current.get(remotePeerId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(remotePeerId);
    }
    audioTransceiversRef.current.delete(remotePeerId);
    videoTransceiversRef.current.delete(remotePeerId);
    iceCandidateQueueRef.current.delete(remotePeerId);
    makingOfferRef.current.delete(remotePeerId);
    ignoreOfferRef.current.delete(remotePeerId);
    setRemoteStreams((prev) => prev.filter((item) => item.peerId !== remotePeerId));
  }

  function sendWs(payload: Record<string, unknown>) {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }

  async function flushIceQueue(remotePeerId: string, pc: RTCPeerConnection) {
    const queued = iceCandidateQueueRef.current.get(remotePeerId);
    if (!queued || queued.length === 0) return;
    iceCandidateQueueRef.current.delete(remotePeerId);
    for (const cand of queued) {
      await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
    }
  }

  function createOrGetPeerConnection(remotePeerId: string): RTCPeerConnection {
    const existing = peerConnectionsRef.current.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(iceConfigRef.current);
    peerConnectionsRef.current.set(remotePeerId, pc);

    // Pre-allocate sendrecv audio + video transceivers so subsequent replaceTrack swaps are instant with zero glare
    const audioTx = pc.addTransceiver('audio', {
      direction: 'sendrecv',
      streams: [outboundStreamRef.current],
    });
    const videoTx = pc.addTransceiver('video', {
      direction: 'sendrecv',
      streams: [outboundStreamRef.current],
    });
    audioTransceiversRef.current.set(remotePeerId, audioTx);
    videoTransceiversRef.current.set(remotePeerId, videoTx);

    const { audioTrack, videoTrack } = getDesiredOutboundTracks();
    if (audioTrack) {
      audioTx.sender.replaceTrack(audioTrack).catch(() => {});
    }
    if (videoTrack) {
      videoTx.sender.replaceTrack(videoTrack).catch(() => {});
    }

    pc.onnegotiationneeded = async () => {
      try {
        makingOfferRef.current.set(remotePeerId, true);
        await pc.setLocalDescription();
        if (pc.localDescription) {
          sendWs({
            type: 'rtc:offer',
            targetPeerId: remotePeerId,
            payload: pc.localDescription,
          });
        }
      } catch (err) {
        console.warn('WebRTC negotiation error:', err);
      } finally {
        makingOfferRef.current.set(remotePeerId, false);
      }
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sendWs({
          type: 'rtc:ice',
          targetPeerId: remotePeerId,
          payload: ev.candidate,
        });
      }
    };

    pc.ontrack = (ev) => {
      const track = ev.track;
      setRemoteStreams((prev) => {
        const existingEntry = prev.find((r) => r.peerId === remotePeerId);
        const stream = existingEntry?.stream ?? ev.streams[0] ?? new MediaStream();
        if (!stream.getTracks().some((t) => t.id === track.id)) {
          stream.addTrack(track);
        }
        const nextRev = (existingEntry?.rev ?? 0) + 1;
        if (existingEntry) {
          return prev.map((r) =>
            r.peerId === remotePeerId ? { peerId: remotePeerId, stream, rev: nextRev } : r
          );
        }
        return [...prev, { peerId: remotePeerId, stream, rev: nextRev }];
      });

      const bumpRev = () => {
        setRemoteStreams((prev) =>
          prev.map((r) => (r.peerId === remotePeerId ? { ...r, rev: r.rev + 1 } : r))
        );
      };
      track.onunmute = bumpRev;
      track.onended = bumpRev;
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        applySenderQuality(pc);
      } else if (pc.connectionState === 'failed') {
        pc.restartIce();
      } else if (pc.connectionState === 'closed') {
        closePeerConnection(remotePeerId);
      }
    };

    return pc;
  }

  async function initiateOfferToPeer(remotePeerId: string) {
    try {
      const pc = createOrGetPeerConnection(remotePeerId);
      if (pc.signalingState !== 'stable') return;
      makingOfferRef.current.set(remotePeerId, true);
      await pc.setLocalDescription();
      if (pc.localDescription) {
        sendWs({
          type: 'rtc:offer',
          targetPeerId: remotePeerId,
          payload: pc.localDescription,
        });
      }
    } catch (err) {
      console.warn('WebRTC offer error:', err);
    } finally {
      makingOfferRef.current.set(remotePeerId, false);
    }
  }

  async function syncTracksToAllPeers() {
    const { audioTrack, videoTrack } = getDesiredOutboundTracks();

    for (const [remotePeerId, pc] of peerConnectionsRef.current.entries()) {
      const audioTx = audioTransceiversRef.current.get(remotePeerId);
      const videoTx = videoTransceiversRef.current.get(remotePeerId);
      if (audioTx) {
        await audioTx.sender.replaceTrack(audioTrack).catch(() => {});
      }
      if (videoTx) {
        await videoTx.sender.replaceTrack(videoTrack).catch(() => {});
      }
      await applySenderQuality(pc);
    }
  }

  // WebSocket Connection & Auto-Reconnect
  useEffect(() => {
    if (!profile?.uid) return;
    let unmounted = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1200;

    async function connectWs() {
      if (unmounted || !profile?.uid) return;
      setWsStatus((prev) => (prev === 'connected' ? 'reconnecting' : 'connecting'));

      try {
        // Ensure TURN/STUN config finishes loading (with 1500ms timeout guard) before WebRTC starts
        if (iceConfigReadyRef.current) {
          await Promise.race([
            iceConfigReadyRef.current,
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
        }
        if (unmounted) return;

        const token = getAuthToken();
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/classroom`);
        wsRef.current = ws;

        ws.onopen = () => {
          retryDelay = 1200;
          ws.send(
            JSON.stringify({
              type: 'room:join',
              ...(token ? { token } : {}),
              sessionId: session.id,
              displayName: profile.displayName || 'کاربر',
              role: effectiveRole,
            })
          );
        };

        ws.onmessage = async (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'room:error' || msg.type === 'room:kicked') {
              setWsError(msg.message || 'خطا در اتصال به کلاس');
              setWsStatus('error');
              return;
            }

            if (msg.type === 'room:init') {
              // Close any stale peer connections remaining from a dropped WebSocket session
              for (const existingPeerId of Array.from(peerConnectionsRef.current.keys())) {
                closePeerConnection(existingPeerId);
              }
              setWsStatus('connected');
              setWsError(null);
              setSelfPeerId(msg.selfPeerId);
              selfPeerIdRef.current = msg.selfPeerId;
              setParticipants(msg.participants || []);
              if (msg.whiteboard) {
                setPages(msg.whiteboard.pages || [{ id: 'page-1', background: 'grid', elements: [] }]);
                setActivePageIndex(msg.whiteboard.activePageIndex || 0);
              }
              setChatMessages(msg.chat || []);
              setPoll(msg.poll || null);
              setFiles(msg.files || []);
              setAttendanceLog(msg.attendance || []);
              if (msg.settings) setSettings(msg.settings);

              // Initiate WebRTC connections deterministically to existing peers
              for (const p of (msg.participants || []) as ClassroomParticipant[]) {
                if (p.peerId !== msg.selfPeerId && msg.selfPeerId < p.peerId) {
                  initiateOfferToPeer(p.peerId);
                }
              }
              return;
            }

            if (msg.type === 'peer:joined') {
              const p = msg.participant as ClassroomParticipant;
              setParticipants((prev) =>
                prev.some((x) => x.peerId === p.peerId) ? prev : [...prev, p]
              );
              if (msg.attendance) setAttendanceLog(msg.attendance);
              if (selfPeerIdRef.current && selfPeerIdRef.current < p.peerId) {
                initiateOfferToPeer(p.peerId);
              }
              return;
            }

            if (msg.type === 'peer:updated') {
              const p = msg.participant as ClassroomParticipant;
              setParticipants((prev) => prev.map((x) => (x.peerId === p.peerId ? p : x)));
              return;
            }

            if (msg.type === 'participants:sync') {
              const list = (msg.participants || []) as ClassroomParticipant[];
              setParticipants(list);
              const me = list.find((x) => x.peerId === selfPeerIdRef.current);
              if (me) {
                let mediaChanged = false;
                if (!me.micEnabled && micEnabledRef.current) {
                  localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
                  micEnabledRef.current = false;
                  setMicEnabled(false);
                  mediaChanged = true;
                }
                if (!me.camEnabled && camEnabledRef.current) {
                  localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = false));
                  camEnabledRef.current = false;
                  setCamEnabled(false);
                  mediaChanged = true;
                }
                if (mediaChanged) {
                  syncTracksToAllPeers();
                }
              }
              return;
            }

            if (msg.type === 'peer:left') {
              setParticipants((prev) => prev.filter((x) => x.peerId !== msg.peerId));
              if (msg.attendance) setAttendanceLog(msg.attendance);
              closePeerConnection(msg.peerId);
              return;
            }

            if (msg.type === 'rtc:offer') {
              const fromPeerId = msg.fromPeerId as string;
              const pc = createOrGetPeerConnection(fromPeerId);
              const description = msg.payload as RTCSessionDescriptionInit;
              const polite = (selfPeerIdRef.current ?? '') > fromPeerId;
              const makingOffer = makingOfferRef.current.get(fromPeerId) ?? false;
              const offerCollision =
                description.type === 'offer' && (makingOffer || pc.signalingState !== 'stable');
              const ignoreOffer = !polite && offerCollision;
              ignoreOfferRef.current.set(fromPeerId, ignoreOffer);
              if (ignoreOffer) return;

              await pc.setRemoteDescription(new RTCSessionDescription(description));
              await flushIceQueue(fromPeerId, pc);
              await pc.setLocalDescription();
              if (pc.localDescription) {
                sendWs({
                  type: 'rtc:answer',
                  targetPeerId: fromPeerId,
                  payload: pc.localDescription,
                });
              }
              return;
            }

            if (msg.type === 'rtc:answer') {
              const fromPeerId = msg.fromPeerId as string;
              const pc = peerConnectionsRef.current.get(fromPeerId);
              if (pc && msg.payload) {
                await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
                await flushIceQueue(fromPeerId, pc);
                await applySenderQuality(pc);
              }
              return;
            }

            if (msg.type === 'rtc:ice') {
              const fromPeerId = msg.fromPeerId as string;
              if (ignoreOfferRef.current.get(fromPeerId)) return;
              const pc = peerConnectionsRef.current.get(fromPeerId);
              if (!msg.payload) return;
              if (!pc || !pc.remoteDescription) {
                const queue = iceCandidateQueueRef.current.get(fromPeerId) || [];
                queue.push(msg.payload);
                iceCandidateQueueRef.current.set(fromPeerId, queue);
              } else {
                await pc.addIceCandidate(new RTCIceCandidate(msg.payload)).catch(() => {});
              }
              return;
            }

            if (msg.type === 'wb:sync' && msg.whiteboard) {
              setPages(msg.whiteboard.pages || []);
              setActivePageIndex(msg.whiteboard.activePageIndex || 0);
              return;
            }

            if (msg.type === 'chat:new' && msg.message) {
              setChatMessages((prev) =>
                prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]
              );
              return;
            }

            if (msg.type === 'chat:sync') {
              setChatMessages(msg.chat || []);
              return;
            }

            if (msg.type === 'poll:updated') {
              setPoll(msg.poll || null);
              return;
            }

            if (msg.type === 'file:added' && msg.file) {
              setFiles((prev) =>
                prev.some((f) => f.id === msg.file.id) ? prev : [msg.file, ...prev]
              );
              return;
            }

            if (msg.type === 'settings:updated' && msg.settings) {
              setSettings(msg.settings);
            }
          } catch (err) {
            console.error('WS parse error:', err);
          }
        };

        ws.onclose = () => {
          if (unmounted) return;
          setWsStatus('reconnecting');
          reconnectTimer = setTimeout(() => {
            retryDelay = Math.min(retryDelay * 1.6, 10000);
            connectWs();
          }, retryDelay);
        };
      } catch {
        if (!unmounted) {
          setWsStatus('reconnecting');
          reconnectTimer = setTimeout(connectWs, 3000);
        }
      }
    }

    connectWs();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      for (const pc of peerConnectionsRef.current.values()) {
        pc.close();
      }
      peerConnectionsRef.current.clear();
      audioTransceiversRef.current.clear();
      videoTransceiversRef.current.clear();
      iceCandidateQueueRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      mixedAudioTrackRef.current?.stop();
      audioMixCtxRef.current?.close().catch(() => {});
    };
  }, [profile?.uid, session.id]);

  // Self participant record
  const selfParticipant = participants.find((p) => p.peerId === selfPeerId);
  const canSpeak = isHost || Boolean(selfParticipant?.speakApproved) || settings.allowStudentMic;
  const canCam = isHost || Boolean(selfParticipant?.speakApproved) || settings.allowStudentCam;
  const canDrawOnBoard = isHost || Boolean(selfParticipant?.speakApproved);

  async function ensureAudioTrack(forceReacquire = false): Promise<MediaStreamTrack> {
    if (!localStreamRef.current) {
      localStreamRef.current = new MediaStream();
    }
    const existing = localStreamRef.current
      .getAudioTracks()
      .find((t) => t.readyState === 'live');
    if (existing && !forceReacquire) {
      return existing;
    }

    localStreamRef.current.getAudioTracks().forEach((t) => {
      localStreamRef.current?.removeTrack(t);
      t.stop();
    });

    const audioConstraints: MediaTrackConstraints = {
      ...(selectedMicId ? { deviceId: { exact: selectedMicId } } : {}),
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      sampleRate: 48000,
      channelCount: 1,
    };

    const captured = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
    const newTrack = captured.getAudioTracks()[0];
    if (!newTrack) throw new Error('Audio track unavailable');
    localStreamRef.current.addTrack(newTrack);
    await refreshDevices();
    return newTrack;
  }

  async function ensureVideoTrack(forceReacquire = false): Promise<MediaStreamTrack> {
    if (!localStreamRef.current) {
      localStreamRef.current = new MediaStream();
    }
    const existing = localStreamRef.current
      .getVideoTracks()
      .find((t) => t.readyState === 'live');
    if (existing && !forceReacquire) {
      return existing;
    }

    localStreamRef.current.getVideoTracks().forEach((t) => {
      localStreamRef.current?.removeTrack(t);
      t.stop();
    });

    const preset = bandwidthRef.current;
    const videoConstraints: MediaTrackConstraints = {
      ...(selectedCamId ? { deviceId: { exact: selectedCamId } } : {}),
      width: { ideal: preset === 'high' ? 1280 : preset === 'balanced' ? 854 : 426 },
      height: { ideal: preset === 'high' ? 720 : preset === 'balanced' ? 480 : 240 },
      frameRate: { ideal: preset === 'high' ? 30 : preset === 'balanced' ? 24 : 15, max: 30 },
    };

    const captured = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: videoConstraints,
    });
    const newTrack = captured.getVideoTracks()[0];
    if (!newTrack) throw new Error('Video track unavailable');
    localStreamRef.current.addTrack(newTrack);
    setLocalVideoRev((v) => v + 1);
    await refreshDevices();
    return newTrack;
  }

  async function toggleMic() {
    setMediaNotice(null);
    if (!micEnabled && !canSpeak) {
      setMediaNotice('میکروفون شما توسط مدرس بسته است. از دکمه «اجازه صحبت» استفاده کنید.');
      return;
    }
    try {
      const next = !micEnabled;
      if (next) {
        const track = await ensureAudioTrack();
        track.enabled = true;
      } else {
        localStreamRef.current?.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      micEnabledRef.current = next;
      setMicEnabled(next);
      await syncTracksToAllPeers();
      sendWs({ type: 'media:update', micEnabled: next });
    } catch {
      setMediaNotice('دسترسی به میکروفون توسط مرورگر مسدود شد یا دستگاه یافت نشد.');
    }
  }

  async function toggleCam() {
    setMediaNotice(null);
    if (!camEnabled && !canCam) {
      setMediaNotice('دسترسی دوربین برای دانش‌آموزان فعلاً غیرفعال است.');
      return;
    }
    if (!camEnabled && bandwidth === 'audio_only') {
      setMediaNotice('حالت «فقط صوتی» فعال است. برای روشن کردن دوربین، کیفیت را تغییر دهید.');
      return;
    }
    try {
      const next = !camEnabled;
      if (next) {
        const track = await ensureVideoTrack();
        track.enabled = true;
      } else {
        localStreamRef.current?.getVideoTracks().forEach((t) => {
          localStreamRef.current?.removeTrack(t);
          t.stop();
        });
      }
      camEnabledRef.current = next;
      setCamEnabled(next);
      await syncTracksToAllPeers();
      sendWs({ type: 'media:update', camEnabled: next });
    } catch {
      setMediaNotice('دسترسی به دوربین در مرورگر امکان‌پذیر نیست.');
    }
  }

  async function stopScreenShareInternal() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    screenSharingRef.current = false;
    setScreenSharing(false);
    sendWs({ type: 'media:update', screenSharing: false });
    await syncTracksToAllPeers();
  }

  async function toggleScreenShare() {
    if (!isHost) return;
    setMediaNotice(null);
    if (screenSharing) {
      await stopScreenShareInternal();
      return;
    }

    try {
      let display: MediaStream;
      try {
        display = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: 1920, max: 1920 },
            height: { ideal: 1080, max: 1080 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: true,
        });
      } catch {
        display = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: 1920, max: 1920 },
            height: { ideal: 1080, max: 1080 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
      }

      screenStreamRef.current = display;
      screenSharingRef.current = true;
      setScreenSharing(true);
      setMainStageMode('video');
      sendWs({ type: 'media:update', screenSharing: true });
      await syncTracksToAllPeers();

      const screenVideo = display.getVideoTracks()[0];
      if (screenVideo) {
        screenVideo.onended = () => {
          stopScreenShareInternal().catch(() => {});
        };
      }
    } catch {
      setMediaNotice('اشتراک‌گذاری صفحه لغو شد یا در این دستگاه پشتیبانی نمی‌شود.');
    }
  }

  function toggleHandRaise() {
    const next = !handRaised;
    setHandRaised(next);
    sendWs({ type: 'media:update', handRaised: next });
  }

  function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    sendWs({ type: 'chat:send', text });
    setChatInput('');
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile?.uid) return;
    if (file.size > 15 * 1024 * 1024) {
      setMediaNotice('حداکثر حجم فایل مجاز ۱۵ مگابایت است.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const token = getAuthToken();
        const res = await fetch('/api/files/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            base64Data: reader.result,
            sessionId: session.id,
            uploaderName: profile?.displayName || 'مدرس',
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setMediaNotice(errData.error || 'خطا در ارسال فایل');
        }
      } catch {
        setMediaNotice('خطا در ارسال فایل به سرور');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function toggleRecording() {
    if (!isHost) return;
    if (recordingActive && recorderRef.current) {
      recorderRef.current.stop();
      setRecordingActive(false);
      sendWs({ type: 'mod:action', action: 'update_settings', value: { isRecording: false } });
      return;
    }

    const { audioTrack, videoTrack } = getDesiredOutboundTracks();
    const recordTracks = [videoTrack, audioTrack].filter((t): t is MediaStreamTrack => Boolean(t));
    const stream = recordTracks.length > 0 ? new MediaStream(recordTracks) : screenStreamRef.current || localStreamRef.current;
    if (!stream || stream.getTracks().length === 0) {
      setMediaNotice('برای ضبط جلسه ابتدا میکروفون، دوربین یا اشتراک صفحه را فعال کنید.');
      return;
    }
    try {
      recordedChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
      };
      rec.start(1000);
      recorderRef.current = rec;
      setRecordingActive(true);
      sendWs({ type: 'mod:action', action: 'update_settings', value: { isRecording: true } });
    } catch {
      setMediaNotice('ضبط رسانه در این مرورگر پشتیبانی نمی‌شود.');
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      rootRef.current?.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  }

  const remainingTimerSec =
    settings.timerEndAt && settings.timerEndAt > nowTick
      ? Math.floor((settings.timerEndAt - nowTick) / 1000)
      : null;

  const speakRequests = participants.filter((p) => p.handRaised && !p.speakApproved);
  const visibleRemoteStreams = remoteStreams.filter((remote) => {
    const p = participants.find((x) => x.peerId === remote.peerId);
    const hasLiveVideo = remote.stream.getVideoTracks().some((t) => t.readyState === 'live');
    return Boolean((p?.camEnabled || p?.screenSharing) && hasLiveVideo);
  });
  const hasAnyActiveVideo = camEnabled || screenSharing || visibleRemoteStreams.length > 0;
  const pinnedMessage = [...chatMessages].reverse().find((m) => m.isPinned);

  return (
    <div
      ref={rootRef}
      className="h-[100dvh] w-full bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none"
      dir="rtl"
    >
      {/* Persistent Remote Audio Players (Ensures voice & screen audio always play even on Whiteboard) */}
      {remoteStreams.map((remote) => (
        <RemoteAudioPlayer
          key={`audio-${remote.peerId}`}
          stream={remote.stream}
          rev={remote.rev}
          speakerId={selectedSpeakerId}
        />
      ))}
      {/* Calm Skyroom-Style Top Header */}
      <header className="h-12 bg-slate-900 border-b border-slate-800 px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              wsStatus === 'connected'
                ? 'bg-emerald-400'
                : wsStatus === 'error'
                ? 'bg-red-500'
                : 'bg-amber-400 animate-pulse'
            }`}
            title={
              wsStatus === 'connected'
                ? 'متصل'
                : wsStatus === 'reconnecting'
                ? 'در حال اتصال مجدد...'
                : wsStatus === 'error'
                ? 'قطع ارتباط'
                : 'در حال اتصال...'
            }
          />
          <div className="min-w-0 flex items-baseline gap-2">
            <h1 className="text-xs sm:text-sm font-bold text-white truncate">
              {session.title}
            </h1>
            <span className="hidden md:inline text-xs text-slate-400 truncate">
              {session.subject} · مدرس: {session.teacherName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {remainingTimerSec !== null && (
            <div className="px-2.5 py-1 rounded-md bg-amber-950/60 border border-amber-700/50 text-amber-200 text-xs font-mono-num flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatDurationPersian(remainingTimerSec)}</span>
            </div>
          )}

          {settings.isRecording && (
            <div className="px-2 py-1 rounded-md bg-red-950/70 border border-red-700/60 text-red-200 text-xs flex items-center gap-1">
              <Disc className="w-3.5 h-3.5 text-red-400 animate-pulse" />
              <span className="hidden sm:inline">در حال ضبط</span>
            </div>
          )}

          <span className="hidden sm:inline text-xs text-slate-400 tabular-nums px-1">
            {toPersianDigits(participants.length)} نفر
          </span>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="تمام‌صفحه"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-red-700/90 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {/* Alerts & Pinned Notice (Shown only when active) */}
      {(wsError || mediaNotice || settings.teacherNotice || recordedUrl) && (
        <div className="bg-slate-900/90 border-b border-slate-800 px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          {wsError && <span className="text-red-300 font-medium">{wsError}</span>}
          {mediaNotice && <span className="text-amber-300">{mediaNotice}</span>}
          {settings.teacherNotice && (
            <span className="text-blue-200 font-medium">
              اعلان مدرس: {settings.teacherNotice}
            </span>
          )}
          {recordedUrl && (
            <a
              href={recordedUrl}
              download={`class-recording-${session.id}.webm`}
              className="text-emerald-300 underline flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>دانلود ویدئوی ضبط‌شده جلسه</span>
            </a>
          )}
        </div>
      )}

      {/* Main Skyroom Workspace: RTL Right = Always-Open Chat/Sidebar, RTL Left = Whiteboard & Video Stage */}
      <div className="flex-1 flex flex-col-reverse sm:flex-row overflow-hidden min-h-0">
        {/* RIGHT SIDEBAR (First child in dir="rtl" -> Right on sm+; Bottom always-open panel on portrait phone) */}
        <aside
          className={`${
            mobileChatExpanded ? 'h-[43%] sm:h-auto flex' : 'hidden sm:flex'
          } w-full sm:w-64 md:w-72 lg:w-80 xl:w-[340px] bg-slate-900 border-t sm:border-t-0 sm:border-l border-slate-800 flex-col shrink-0 min-h-0`}
        >
          <div className="flex border-b border-slate-800 text-[11px] sm:text-xs font-medium shrink-0">
            {(
              [
                ['chat', 'گفت‌وگو', MessageSquare],
                ['participants', `حاضرین (${toPersianDigits(participants.length)})`, Users],
                ['files', 'فایل‌ها', FileUp],
                ['poll', 'نظرسنجی', BarChart3],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSideTab(id)}
                className={`flex-1 py-2.5 flex items-center justify-center gap-1 border-b-2 transition-colors whitespace-nowrap px-1 ${
                  sideTab === id
                    ? 'border-blue-500 text-white bg-slate-800/50'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 space-y-2.5 min-h-0">
            {/* Chat Tab */}
            {sideTab === 'chat' && (
              <div className="flex flex-col h-full min-h-0">
                {isHost && (
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800/80 text-[11px] shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        sendWs({
                          type: 'mod:action',
                          action: 'update_settings',
                          value: { allowChat: !settings.allowChat },
                        })
                      }
                      className="text-slate-300 hover:text-white flex items-center gap-1"
                    >
                      {settings.allowChat ? (
                        <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>{settings.allowChat ? 'چت آزاد است' : 'چت بسته شد'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'chat:moderate', action: 'clear' })}
                      className="text-slate-400 hover:text-red-400 transition-colors"
                    >
                      پاک‌سازی چت
                    </button>
                  </div>
                )}

                {pinnedMessage && (
                  <div className="mb-2 p-2 rounded-lg bg-blue-950/50 border border-blue-800/70 text-[11px] text-blue-100 flex items-start gap-1.5 shrink-0">
                    <Pin className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="font-semibold">{pinnedMessage.senderName}: </span>
                      <span className="text-blue-100/90">{pinnedMessage.text}</span>
                    </div>
                  </div>
                )}

                <div className="flex-1 space-y-2 overflow-y-auto min-h-0 pl-0.5">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">
                      گفت‌وگو آماده است. پیام یا سؤال خود را بنویسید.
                    </p>
                  ) : (
                    chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`group px-2.5 py-2 rounded-lg text-xs space-y-0.5 ${
                          msg.isPinned
                            ? 'bg-blue-950/50 border border-blue-800/60'
                            : 'bg-slate-800/45 hover:bg-slate-800/70 transition-colors'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                          <span className="font-semibold text-slate-200 truncate">
                            {msg.senderName}
                            {msg.senderRole !== 'student' && (
                              <span className="text-blue-400 font-normal mr-1">
                                · {roleLabelFa(msg.senderRole)}
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono-num text-[10px] text-slate-500">{msg.timestamp}</span>
                            {isHost && (
                              <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  title="سنجاق پیام"
                                  onClick={() =>
                                    sendWs({ type: 'chat:moderate', action: 'pin', messageId: msg.id })
                                  }
                                  className="hover:text-blue-400"
                                >
                                  <Pin className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="حذف پیام"
                                  onClick={() =>
                                    sendWs({ type: 'chat:moderate', action: 'delete', messageId: msg.id })
                                  }
                                  className="hover:text-red-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                        <p className="text-slate-100 leading-relaxed whitespace-pre-wrap break-words">
                          {msg.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {/* Clean Chat Input */}
                <form onSubmit={handleSendChat} className="pt-2 border-t border-slate-800 space-y-1.5 mt-2 shrink-0">
                  <div className="flex items-center gap-1">
                    {['✋', '✅', '❓', '👏'].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setChatInput((prev) => `${prev}${em}`)}
                        className="px-1.5 py-0.5 rounded hover:bg-slate-800 text-xs transition-colors"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={chatInput}
                      disabled={!settings.allowChat && !isHost}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        !settings.allowChat && !isHost
                          ? 'چت موقتاً بسته است'
                          : 'پیام خود را بنویسید...'
                      }
                      className="flex-1 bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={!settings.allowChat && !isHost}
                      aria-label="ارسال پیام"
                      className="px-3 py-2 bg-blue-700 hover:bg-blue-600 rounded-lg text-white disabled:opacity-40 transition-colors"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Participants & Moderation Tab */}
            {sideTab === 'participants' && (
              <div className="space-y-3">
                {isHost && (
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2 text-xs">
                    <p className="font-semibold text-slate-200">مدیریت کلاس توسط مدرس</p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'mod:action', action: 'mute_all' })}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                      >
                        قطع میکروفون همه
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendWs({
                            type: 'mod:action',
                            action: 'update_settings',
                            value: { isLocked: !settings.isLocked },
                          })
                        }
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                      >
                        {settings.isLocked ? 'باز کردن ورود کلاس' : 'قفل کردن کلاس'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendWs({
                            type: 'mod:action',
                            action: 'update_settings',
                            value: { timerEndAt: Date.now() + 15 * 60 * 1000 },
                          })
                        }
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                      >
                        تایمر ۱۵ دقیقه
                      </button>
                    </div>
                    <div className="flex gap-1.5 pt-1">
                      <input
                        value={noticeDraft}
                        onChange={(e) => setNoticeDraft(e.target.value)}
                        placeholder="پیام مهم بالای صفحه..."
                        className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          sendWs({
                            type: 'mod:action',
                            action: 'update_settings',
                            value: { teacherNotice: noticeDraft },
                          });
                        }}
                        className="px-2.5 py-1 bg-blue-700 rounded text-white"
                      >
                        نمایش
                      </button>
                    </div>
                  </div>
                )}

                {speakRequests.length > 0 && isHost && (
                  <div className="bg-amber-950/40 border border-amber-800 rounded-lg p-2.5 space-y-2">
                    <p className="text-xs font-semibold text-amber-200">درخواست‌های صحبت</p>
                    {speakRequests.map((req) => (
                      <div key={req.peerId} className="flex items-center justify-between gap-2 text-xs">
                        <span>{req.displayName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            sendWs({
                              type: 'mod:action',
                              action: 'approve_speak',
                              targetPeerId: req.peerId,
                            })
                          }
                          className="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>اجازه صحبت</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {participants.map((p) => (
                    <div
                      key={p.peerId}
                      className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">
                          {p.displayName} {p.peerId === selfPeerId ? '(شما)' : ''}
                        </p>
                        <p className="text-slate-400 text-[11px]">
                          {roleLabelFa(p.role)}
                          {p.speakApproved && p.role === 'student' ? ' · مجاز به صحبت' : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                        {p.micEnabled ? (
                          <Mic className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <MicOff className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        {p.camEnabled ? (
                          <Video className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <VideoOff className="w-3.5 h-3.5 text-slate-500" />
                        )}

                        {isHost && p.peerId !== selfPeerId && (
                          <div className="flex items-center gap-1 mr-1">
                            <button
                              type="button"
                              title={p.speakApproved ? 'لغو اجازه صحبت' : 'تأیید اجازه صحبت'}
                              onClick={() =>
                                sendWs({
                                  type: 'mod:action',
                                  action: p.speakApproved ? 'revoke_speak' : 'approve_speak',
                                  targetPeerId: p.peerId,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px]"
                            >
                              {p.speakApproved ? 'لغو' : 'اجازه'}
                            </button>
                            <button
                              type="button"
                              title="خروج از کلاس"
                              onClick={() =>
                                sendWs({
                                  type: 'mod:action',
                                  action: 'kick_peer',
                                  targetPeerId: p.peerId,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-red-900/60 hover:bg-red-800 text-red-200 text-[11px]"
                            >
                              اخراج
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Files & Attendance Tab */}
            {sideTab === 'files' && (
              <div className="space-y-4 text-xs">
                {isHost && (
                  <label className="block w-full p-3 border border-dashed border-slate-700 rounded-lg text-center cursor-pointer hover:border-blue-500 transition-colors">
                    <input type="file" className="hidden" onChange={handleFileUpload} />
                    <FileUp className="w-5 h-5 mx-auto mb-1 text-blue-400" />
                    <span className="text-slate-200 font-medium">ارسال جزوه، PDF یا اسلاید به کلاس</span>
                  </label>
                )}

                <div className="space-y-2">
                  <p className="font-semibold text-slate-300">فایل‌های آموزشی جلسه</p>
                  {files.length === 0 ? (
                    <p className="text-slate-500">فایلی در این جلسه ارسال نشده است.</p>
                  ) : (
                    files.map((f) => (
                      <div
                        key={f.id}
                        className="p-2.5 bg-slate-950 border border-slate-800 rounded-lg flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">{f.name}</p>
                          <p className="text-slate-400 text-[11px]">
                            {f.uploaderName} · {f.uploadedAt}
                          </p>
                        </div>
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 bg-blue-700 hover:bg-blue-800 text-white rounded shrink-0"
                        >
                          دریافت
                        </a>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2 pt-3 border-t border-slate-800">
                  <p className="font-semibold text-slate-300">ثبت لحظه‌ای حضور و غیاب</p>
                  <div className="space-y-1.5">
                    {attendanceLog.map((att) => (
                      <div
                        key={att.id}
                        className="p-2 bg-slate-950 border border-slate-800 rounded flex items-center justify-between text-[11px]"
                      >
                        <span>{att.displayName}</span>
                        <span className="font-mono-num text-slate-400">
                          ورود: {att.joinedAt}
                          {att.leftAt ? ` · خروج: ${att.leftAt}` : ' · حاضر'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Quick Poll Tab */}
            {sideTab === 'poll' && (
              <div className="space-y-4 text-xs">
                {isHost && (
                  <button
                    type="button"
                    onClick={() => setShowPollCreator((v) => !v)}
                    className="w-full py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg"
                  >
                    ایجاد نظرسنجی / سؤال سریع
                  </button>
                )}

                {showPollCreator && isHost && (
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
                    <input
                      value={pollForm.question}
                      onChange={(e) => setPollForm((p) => ({ ...p, question: e.target.value }))}
                      placeholder="متن سؤال..."
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                    />
                    <input
                      value={pollForm.opt1}
                      onChange={(e) => setPollForm((p) => ({ ...p, opt1: e.target.value }))}
                      placeholder="گزینه اول"
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                    />
                    <input
                      value={pollForm.opt2}
                      onChange={(e) => setPollForm((p) => ({ ...p, opt2: e.target.value }))}
                      placeholder="گزینه دوم"
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                    />
                    <input
                      value={pollForm.opt3}
                      onChange={(e) => setPollForm((p) => ({ ...p, opt3: e.target.value }))}
                      placeholder="گزینه سوم (اختیاری)"
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const opts = [pollForm.opt1, pollForm.opt2, pollForm.opt3].filter((x) =>
                          x.trim()
                        );
                        if (!pollForm.question.trim() || opts.length < 2) return;
                        sendWs({
                          type: 'poll:create',
                          question: pollForm.question,
                          options: opts,
                        });
                        setShowPollCreator(false);
                        setPollForm({ question: '', opt1: '', opt2: '', opt3: '' });
                      }}
                      className="w-full py-1.5 bg-emerald-700 text-white rounded"
                    >
                      انتشار در کلاس
                    </button>
                  </div>
                )}

                {!poll ? (
                  <p className="text-slate-500 text-center py-6">نظرسنجی فعالی در کلاس وجود ندارد.</p>
                ) : (
                  <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-3">
                    <p className="font-bold text-sm text-white">{poll.question}</p>
                    <div className="space-y-2">
                      {poll.options.map((opt) => {
                        const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0);
                        const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                        const voted = Boolean(
                          profile && poll.voterUids.includes(profile.uid)
                        );
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={!poll.isOpen || voted}
                            onClick={() => sendWs({ type: 'poll:vote', optionId: opt.id })}
                            className="w-full text-right p-2 rounded border border-slate-700 hover:border-blue-500 relative overflow-hidden"
                          >
                            <div
                              className="absolute inset-y-0 right-0 bg-blue-800/30"
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between">
                              <span>{opt.label}</span>
                              <span className="font-mono-num">
                                {toPersianDigits(opt.votes)} ({toPersianDigits(pct)}٪)
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {isHost && poll.isOpen && (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'poll:close' })}
                        className="text-amber-400 hover:underline"
                      >
                        بستن نظرسنجی
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* LEFT MAIN STAGE (Second child in dir="rtl" -> Left on sm+; Top on portrait phone) */}
        <div className="flex-1 flex flex-col p-2 sm:p-3 gap-2 overflow-hidden min-w-0 min-h-0 bg-slate-950">
          {/* Calm Stage Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setMainStageMode('whiteboard')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  mainStageMode === 'whiteboard'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                تخته هوشمند
              </button>
              <button
                type="button"
                onClick={() => setMainStageMode('video')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  mainStageMode === 'video'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                تصویر و اشتراک صفحه
              </button>
            </div>

            {isHost && speakRequests.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSideTab('participants');
                  setMobileChatExpanded(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600/90 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Hand className="w-3.5 h-3.5" />
                <span>{toPersianDigits(speakRequests.length)} درخواست صحبت</span>
              </button>
            )}
          </div>

          {/* Primary Stage */}
          <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-2.5">
            <div className="flex-1 min-h-0 min-w-0">
              {mainStageMode === 'whiteboard' ? (
                <WhiteboardCanvas
                  pages={pages}
                  activePageIndex={activePageIndex}
                  canDraw={canDrawOnBoard}
                  authorUid={profile?.uid || 'anon'}
                  onOp={(payload) => sendWs({ type: 'wb:op', ...payload })}
                  onLocalUpdate={(nextPages, nextIdx) => {
                    setPages(nextPages);
                    setActivePageIndex(nextIdx);
                  }}
                />
              ) : (
                <div className="h-full bg-slate-900 border border-slate-800 rounded-xl p-3 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-auto">
                  {/* Local Video Tile */}
                  <div className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex items-center justify-center min-h-[200px]">
                    {camEnabled || screenSharing ? (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className={`w-full h-full ${screenSharing ? 'object-contain bg-black' : 'object-cover scale-x-[-1]'}`}
                      />
                    ) : (
                      <div className="text-center space-y-2">
                        <div className="w-12 h-12 mx-auto rounded-full bg-blue-900/60 border border-blue-700 flex items-center justify-center text-base font-bold">
                          {(profile?.displayName || 'ک').slice(0, 1)}
                        </div>
                        <p className="text-sm font-medium text-slate-300">
                          {profile?.displayName} (شما)
                        </p>
                        <p className="text-xs text-slate-500">دوربین خاموش است</p>
                      </div>
                    )}
                    <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-900/85 text-xs text-white flex items-center gap-1.5">
                      <span>{profile?.displayName} (شما)</span>
                      {micEnabled ? (
                        <Mic className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <MicOff className="w-3 h-3 text-red-400" />
                      )}
                    </div>
                  </div>

                  {/* Remote Video / Active Speaker Tiles */}
                  {remoteStreams.map((remote) => {
                    const p = participants.find((x) => x.peerId === remote.peerId);
                    const hasRemoteVideo = Boolean(
                      (p?.camEnabled || p?.screenSharing) &&
                        remote.stream.getVideoTracks().some((t) => t.readyState === 'live')
                    );
                    if (!hasRemoteVideo) {
                      return (
                        <div
                          key={remote.peerId}
                          className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col items-center justify-center min-h-[200px] gap-2"
                        >
                          <div
                            className={`w-12 h-12 rounded-full flex items-center justify-center text-base font-bold border ${
                              p?.micEnabled
                                ? 'bg-emerald-900/50 border-emerald-500 text-emerald-200'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            {(p?.displayName || 'ک').slice(0, 1)}
                          </div>
                          <p className="text-sm font-medium text-slate-200">
                            {p?.displayName || 'شرکت‌کننده'}
                          </p>
                          <span className="text-xs text-slate-500">
                            {p?.micEnabled ? 'در حال صحبت (صدا روشن)' : 'دوربین خاموش'}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <RemoteVideoTile
                        key={remote.peerId}
                        stream={remote.stream}
                        rev={remote.rev}
                        label={p?.displayName || 'شرکت‌کننده'}
                        micEnabled={Boolean(p?.micEnabled)}
                        isScreenSharing={Boolean(p?.screenSharing)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clean Video Strip ONLY shown beside Whiteboard when at least one camera/screen is active */}
            {mainStageMode === 'whiteboard' && hasAnyActiveVideo && (
              <div className="xl:w-48 flex xl:flex-col gap-2 overflow-x-auto xl:overflow-y-auto shrink-0">
                {(camEnabled || screenSharing) && (
                  <div className="w-32 sm:w-40 xl:w-full aspect-video bg-slate-900 border border-slate-800 rounded-lg overflow-hidden relative shrink-0 flex items-center justify-center">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`w-full h-full ${screenSharing ? 'object-contain bg-black' : 'object-cover scale-x-[-1]'}`}
                    />
                    <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-[10px] flex items-center gap-1">
                      <span>شما</span>
                      {micEnabled ? (
                        <Mic className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <MicOff className="w-3 h-3 text-red-400" />
                      )}
                    </div>
                  </div>
                )}

                {visibleRemoteStreams.map((remote) => {
                  const p = participants.find((x) => x.peerId === remote.peerId);
                  return (
                    <div key={remote.peerId} className="w-32 sm:w-40 xl:w-full aspect-video shrink-0">
                      <RemoteVideoTile
                        stream={remote.stream}
                        rev={remote.rev}
                        label={p?.displayName || 'کاربر'}
                        micEnabled={Boolean(p?.micEnabled)}
                        isScreenSharing={Boolean(p?.screenSharing)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Control Dock (Centered, Clean, Uncluttered) */}
      <footer className="min-h-14 bg-slate-900 border-t border-slate-800 px-2.5 sm:px-4 py-1.5 flex flex-wrap items-center justify-between sm:justify-center gap-2 shrink-0 no-print">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleMic}
            className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              micEnabled
                ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span>{micEnabled ? 'صدا روشن' : 'میکروفون'}</span>
          </button>

          <button
            type="button"
            onClick={toggleCam}
            className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              camEnabled
                ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            <span className="hidden sm:inline">{camEnabled ? 'دوربین روشن' : 'دوربین'}</span>
          </button>

          {isHost ? (
            <>
              <button
                type="button"
                onClick={toggleScreenShare}
                title="اشتراک صفحه"
                className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  screenSharing
                    ? 'bg-blue-700 hover:bg-blue-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <MonitorUp className="w-4 h-4" />
                <span className="hidden md:inline">
                  {screenSharing ? 'توقف صفحه' : 'اشتراک صفحه'}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleRecording}
                title="ضبط کلاس"
                className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  recordingActive
                    ? 'bg-red-700 hover:bg-red-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                <Radio className="w-4 h-4" />
                <span className="hidden md:inline">
                  {recordingActive ? 'توقف ضبط' : 'ضبط کلاس'}
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={toggleHandRaise}
              className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                handRaised
                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              <Hand className="w-4 h-4" />
              <span>{handRaised ? 'لغو اجازه' : 'اجازه صحبت'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowMediaModal(true)}
            title="تنظیمات صدا و کیفیت"
            className="px-2.5 sm:px-3 py-2 min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1.5"
          >
            <Settings2 className="w-4 h-4" />
            <span className="hidden sm:inline">تنظیمات</span>
          </button>
        </div>

        {/* Optional Portrait Mobile Toggle (Chat stays open by default) */}
        <button
          type="button"
          onClick={() => setMobileChatExpanded((v) => !v)}
          className="sm:hidden px-2.5 py-2 min-h-[38px] rounded-lg bg-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5"
        >
          <MessageSquare className="w-4 h-4" />
          <span>{mobileChatExpanded ? 'تخته تمام‌صفحه' : 'نمایش چت'}</span>
        </button>
      </footer>

      {/* Device & Iran Bandwidth Settings Modal */}
      {showMediaModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 text-sm">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-white">تنظیمات دستگاه‌ها و مصرف اینترنت</h3>
              <button
                type="button"
                onClick={() => setShowMediaModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">کیفیت تصویر و مصرف پهنای باند</label>
                <select
                  value={bandwidth}
                  onChange={(e) => setBandwidth(e.target.value as BandwidthPreset)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="high">کیفیت بالا (HD 720p — پیشنهادی برای تصویر شفاف)</option>
                  <option value="balanced">متعادل (480p — مصرف متعادل پهنای باند)</option>
                  <option value="low">مصرف اینترنت کم (240p — مناسب اینترنت ضعیف)</option>
                  <option value="audio_only">فقط صوتی (بدون تصویر — حداقل مصرف اینترنت)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">میکروفون</label>
                <select
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  {devices
                    .filter((d) => d.kind === 'audioinput')
                    .map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `میکروفون ${toPersianDigits(i + 1)}`}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">دوربین</label>
                <select
                  value={selectedCamId}
                  onChange={(e) => setSelectedCamId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  {devices
                    .filter((d) => d.kind === 'videoinput')
                    .map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `دوربین ${toPersianDigits(i + 1)}`}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">بلندگو / خروجی صدا</label>
                <select
                  value={selectedSpeakerId}
                  onChange={(e) => setSelectedSpeakerId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  {devices
                    .filter((d) => d.kind === 'audiooutput')
                    .map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `بلندگو ${toPersianDigits(i + 1)}`}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  setShowMediaModal(false);
                  bandwidthRef.current = bandwidth;
                  if (bandwidth === 'audio_only' && camEnabled) {
                    localStreamRef.current?.getVideoTracks().forEach((t) => {
                      localStreamRef.current?.removeTrack(t);
                      t.stop();
                    });
                    camEnabledRef.current = false;
                    setCamEnabled(false);
                    sendWs({ type: 'media:update', camEnabled: false });
                  }
                  if (micEnabled) {
                    await ensureAudioTrack(true).catch(() => {});
                  }
                  if (camEnabled && bandwidth !== 'audio_only') {
                    await ensureVideoTrack(true).catch(() => {});
                  }
                  await syncTracksToAllPeers();
                }}
                className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                اعمال تنظیمات
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RemoteAudioPlayer({
  stream,
  rev,
  speakerId,
}: {
  stream: MediaStream;
  rev: number;
  speakerId: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (speakerId && typeof el.setSinkId === 'function') {
      el.setSinkId(speakerId).catch(() => {});
    }
    el.play().catch(() => {});
  }, [stream, rev, speakerId]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function RemoteVideoTile({
  stream,
  rev,
  label,
  micEnabled,
  isScreenSharing,
}: {
  stream: MediaStream;
  rev: number;
  label: string;
  micEnabled: boolean;
  isScreenSharing: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream, rev]);

  return (
    <div className="relative w-full h-full bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex items-center justify-center min-h-[72px] sm:min-h-[120px]">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={`w-full h-full ${isScreenSharing ? 'object-contain bg-black' : 'object-cover'}`}
      />
      <div className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-slate-950/80 text-xs text-white flex items-center gap-1.5">
        <span>{label}</span>
        {micEnabled ? (
          <Volume2 className="w-3 h-3 text-emerald-400" />
        ) : (
          <MicOff className="w-3 h-3 text-slate-400" />
        )}
      </div>
    </div>
  );
}
