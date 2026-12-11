import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Check,
  Clock,
  Disc,
  Download,
  FileText,
  FileUp,
  Hand,
  ImagePlus,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorUp,
  PenTool,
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
  VolumeX,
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
  SharedStageMedia,
  StageMode,
  UploadedSessionFile,
  WhiteboardPage,
} from '../types';
import { formatDurationPersian, roleLabelFa, toPersianDigits } from '../utils/jalali';
import { WhiteboardCanvas } from './WhiteboardCanvas';

interface OnlineClassroomProps {
  session: LiveSession;
  onExit: () => void;
}

type TopSideTab = 'participants' | 'files' | 'poll';
type MobileSideTab = 'chat' | 'participants' | 'files' | 'poll';
type BandwidthPreset = 'high' | 'balanced' | 'low' | 'audio_only';

interface RemoteStreamEntry {
  peerId: string;
  stream: MediaStream;
  rev: number;
}

interface FallbackFrameEntry {
  dataUrl: string;
  isScreen: boolean;
  updatedAt: number;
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

function downsampleToInt16Base64(
  input: Float32Array,
  fromRate: number,
  toRate: number
): string {
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, input[srcIdx]));
    pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Int16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm = new Int16Array(bytes.buffer);
  const out = new Float32Array(new ArrayBuffer(pcm.length * 4));
  for (let i = 0; i < pcm.length; i++) {
    out[i] = pcm[i] / 0x8000;
  }
  return out;
}

export function OnlineClassroom({ session, onExit }: OnlineClassroomProps) {
  const { profile, effectiveRole } = useAuth();
  const isHost =
    effectiveRole === 'teacher' || effectiveRole === 'admin' || effectiveRole === 'deputy';

  // Connection & Room State
  const [wsStatus, setWsStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'error'>(
    'connecting'
  );
  const [wsError, setWsError] = useState<string | null>(null);
  const [selfPeerId, setSelfPeerId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<ClassroomParticipant[]>([]);
  const [chatMessages, setChatMessages] = useState<ClassroomChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [pages, setPages] = useState<WhiteboardPage[]>([
    { id: 'page-1', background: 'grid', backgroundImageUrl: null, elements: [] },
  ]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [poll, setPoll] = useState<ClassroomPoll | null>(null);
  const [files, setFiles] = useState<UploadedSessionFile[]>([]);
  const [attendanceLog, setAttendanceLog] = useState<ServerAttendanceEntry[]>([]);
  const [settings, setSettings] = useState<RoomSettings>({
    allowStudentMic: session.allowStudentMic,
    allowStudentCam: session.allowStudentCam,
    allowStudentDraw: false,
    allowStudentUpload: false,
    allowChat: session.allowChat,
    isLocked: false,
    teacherNotice: '',
    timerEndAt: null,
    isRecording: false,
  });

  // UI & Stage State
  const [mainStageMode, setMainStageMode] = useState<StageMode>('video');
  const [activeDocument, setActiveDocument] = useState<SharedStageMedia | null>(null);
  const [topSideTab, setTopSideTab] = useState<TopSideTab>('participants');
  const [mobileSideTab, setMobileSideTab] = useState<MobileSideTab>('chat');
  const [mobileStageOnly, setMobileStageOnly] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [pollForm, setPollForm] = useState({ question: '', opt1: '', opt2: '', opt3: '' });
  const [noticeDraft, setNoticeDraft] = useState('');
  const [nowTick, setNowTick] = useState(Date.now());
  const [uploadingBook, setUploadingBook] = useState(false);

  // Local Media & WebRTC State
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [bandwidth, setBandwidth] = useState<BandwidthPreset>('high');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamId, setSelectedCamId] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState('');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [peerConnStates, setPeerConnStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [fallbackFrames, setFallbackFrames] = useState<Record<string, FallbackFrameEntry>>({});
  const [localVideoRev, setLocalVideoRev] = useState(0);
  const [audioUnlockTick, setAudioUnlockTick] = useState(0);
  const [recordingActive, setRecordingActive] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerCreatedAtRef = useRef<Map<string, number>>(new Map());
  const audioTransceiversRef = useRef<Map<string, RTCRtpTransceiver>>(new Map());
  const videoTransceiversRef = useRef<Map<string, RTCRtpTransceiver>>(new Map());
  const iceCandidateQueueRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const pendingNegotiationRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const outboundStreamRef = useRef<MediaStream>(new MediaStream());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const audioMixCtxRef = useRef<AudioContext | null>(null);
  const mixedAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const peerAudioPlayCursorRef = useRef<Map<string, number>>(new Map());
  const iceConfigRef = useRef<RTCConfiguration>({
    iceServers: [
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:stun.nextcloud.com:443' },
    ],
    iceCandidatePoolSize: 4,
  });
  const iceConfigReadyRef = useRef<Promise<void> | null>(null);
  const selfPeerIdRef = useRef<string | null>(null);
  const participantsRef = useRef<ClassroomParticipant[]>([]);
  const settingsRef = useRef<RoomSettings>(settings);
  const micEnabledRef = useRef(false);
  const camEnabledRef = useRef(false);
  const screenSharingRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const bandwidthRef = useRef<BandwidthPreset>('high');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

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
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  useEffect(() => {
    bandwidthRef.current = bandwidth;
  }, [bandwidth]);

  useEffect(() => {
    const t = setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      setFallbackFrames((prev) => {
        let changed = false;
        const next: Record<string, FallbackFrameEntry> = {};
        for (const [pid, entry] of Object.entries(prev)) {
          if (now - entry.updatedAt < 4500) {
            next[pid] = entry;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  function ensurePlaybackAudioUnlocked() {
    try {
      if (!playbackCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          playbackCtxRef.current = new AudioCtx();
        }
      }
      const ctx = playbackCtxRef.current;
      if (ctx && ctx.state === 'suspended') {
        ctx
          .resume()
          .then(() => {
            setAudioBlocked(false);
          })
          .catch(() => {});
      } else if (ctx && ctx.state === 'running') {
        setAudioBlocked(false);
      }
    } catch {
      // ignore
    }
    setAudioUnlockTick((t) => t + 1);
  }

  // Automatically unlock browser audio playback on any user interaction
  useEffect(() => {
    const unlock = () => {
      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'suspended') {
        ensurePlaybackAudioUnlocked();
      } else if (audioBlocked || remoteStreams.length > 0) {
        setAudioUnlockTick((t) => t + 1);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [audioBlocked, remoteStreams.length]);

  useEffect(() => {
    iceConfigReadyRef.current = fetch('/api/ice-config')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceConfigRef.current = {
            iceServers: data.iceServers,
            iceCandidatePoolSize: 4,
          };
        }
      })
      .catch(() => {});
  }, []);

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

  // Attach local video preview whenever active local video, camera switch, or stage changes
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
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  function closePeerConnection(remotePeerId: string) {
    const pc = peerConnectionsRef.current.get(remotePeerId);
    if (pc) {
      pc.close();
      peerConnectionsRef.current.delete(remotePeerId);
    }
    peerCreatedAtRef.current.delete(remotePeerId);
    audioTransceiversRef.current.delete(remotePeerId);
    videoTransceiversRef.current.delete(remotePeerId);
    iceCandidateQueueRef.current.delete(remotePeerId);
    makingOfferRef.current.delete(remotePeerId);
    pendingNegotiationRef.current.delete(remotePeerId);
    ignoreOfferRef.current.delete(remotePeerId);
    peerAudioPlayCursorRef.current.delete(remotePeerId);
    setPeerConnStates((prev) => {
      if (!(remotePeerId in prev)) return prev;
      const next = { ...prev };
      delete next[remotePeerId];
      return next;
    });
    setFallbackFrames((prev) => {
      if (!(remotePeerId in prev)) return prev;
      const next = { ...prev };
      delete next[remotePeerId];
      return next;
    });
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

  // Create base PeerConnection WITHOUT pre-creating transceivers on Answerer
  function createBasePeerConnection(remotePeerId: string): RTCPeerConnection {
    const existing = peerConnectionsRef.current.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(iceConfigRef.current);
    peerConnectionsRef.current.set(remotePeerId, pc);
    peerCreatedAtRef.current.set(remotePeerId, Date.now());
    setPeerConnStates((prev) => ({ ...prev, [remotePeerId]: pc.connectionState }));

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
        const stream = existingEntry?.stream ?? new MediaStream();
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
      track.onmute = bumpRev;
      track.onended = bumpRev;
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      setPeerConnStates((prev) => ({ ...prev, [remotePeerId]: state }));
      if (state === 'connected') {
        applySenderQuality(pc);
        setFallbackFrames((prev) => {
          if (!(remotePeerId in prev)) return prev;
          const next = { ...prev };
          delete next[remotePeerId];
          return next;
        });
      } else if (state === 'failed') {
        pc.restartIce();
      } else if (state === 'closed') {
        closePeerConnection(remotePeerId);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        pc.restartIce();
      }
    };

    return pc;
  }

  function ensureOffererTransceivers(remotePeerId: string, pc: RTCPeerConnection) {
    if (
      audioTransceiversRef.current.has(remotePeerId) &&
      videoTransceiversRef.current.has(remotePeerId)
    ) {
      return;
    }
    const existingTx = pc.getTransceivers();
    let audioTx = existingTx.find((t) => t.receiver.track?.kind === 'audio');
    let videoTx = existingTx.find((t) => t.receiver.track?.kind === 'video');
    const { audioTrack, videoTrack } = getDesiredOutboundTracks();

    if (!audioTx) {
      audioTx = pc.addTransceiver(audioTrack ?? 'audio', {
        direction: 'sendrecv',
        streams: [outboundStreamRef.current],
      });
    } else {
      audioTx.direction = 'sendrecv';
      audioTx.sender.replaceTrack(audioTrack).catch(() => {});
    }

    if (!videoTx) {
      videoTx = pc.addTransceiver(videoTrack ?? 'video', {
        direction: 'sendrecv',
        streams: [outboundStreamRef.current],
      });
    } else {
      videoTx.direction = 'sendrecv';
      videoTx.sender.replaceTrack(videoTrack).catch(() => {});
    }

    audioTransceiversRef.current.set(remotePeerId, audioTx);
    videoTransceiversRef.current.set(remotePeerId, videoTx);
  }

  async function negotiatePeer(remotePeerId: string) {
    const pc = peerConnectionsRef.current.get(remotePeerId);
    if (!pc || pc.connectionState === 'closed') return;

    if (pc.signalingState !== 'stable' || makingOfferRef.current.get(remotePeerId)) {
      pendingNegotiationRef.current.set(remotePeerId, true);
      return;
    }

    try {
      makingOfferRef.current.set(remotePeerId, true);
      ensureOffererTransceivers(remotePeerId, pc);
      const offer = await pc.createOffer();
      if (pc.signalingState !== 'stable') {
        pendingNegotiationRef.current.set(remotePeerId, true);
        return;
      }
      await pc.setLocalDescription(offer);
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
  }

  async function initiateOfferToPeer(remotePeerId: string) {
    createBasePeerConnection(remotePeerId);
    await negotiatePeer(remotePeerId);
  }

  async function syncTracksToAllPeers() {
    const { audioTrack, videoTrack } = getDesiredOutboundTracks();

    for (const [remotePeerId, pc] of peerConnectionsRef.current.entries()) {
      const audioTx = audioTransceiversRef.current.get(remotePeerId);
      const videoTx = videoTransceiversRef.current.get(remotePeerId);

      const prevHadAudio = Boolean(audioTx?.sender.track);
      const prevHadVideo = Boolean(videoTx?.sender.track);

      if (audioTx) {
        audioTx.direction = 'sendrecv';
        await audioTx.sender.replaceTrack(audioTrack).catch(() => {});
      }
      if (videoTx) {
        videoTx.direction = 'sendrecv';
        await videoTx.sender.replaceTrack(videoTrack).catch(() => {});
      }

      await applySenderQuality(pc);

      const presenceChanged =
        prevHadAudio !== Boolean(audioTrack) || prevHadVideo !== Boolean(videoTrack);
      if (presenceChanged || !audioTx || !videoTx) {
        await negotiatePeer(remotePeerId);
      }
    }
  }

  function getRelayTargetPeerIds(): string[] {
    const selfId = selfPeerIdRef.current;
    const now = Date.now();
    const targets: string[] = [];

    for (const p of participantsRef.current) {
      if (p.peerId === selfId) continue;
      const pc = peerConnectionsRef.current.get(p.peerId);
      if (pc && pc.connectionState === 'connected') continue;
      const createdAt = peerCreatedAtRef.current.get(p.peerId) ?? now;
      if (
        !pc ||
        pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected' ||
        now - createdAt >= 2000
      ) {
        targets.push(p.peerId);
      }
    }
    return targets;
  }

  // Fallback Live Audio Relay Sender (only transmits to peers whose direct WebRTC P2P is not connected)
  useEffect(() => {
    const activeAudio = micEnabled || screenSharing;
    if (!activeAudio) return;

    const { audioTrack } = getDesiredOutboundTracks();
    if (!audioTrack) return;

    let stopped = false;
    let ctx: AudioContext | null = null;
    let processor: ScriptProcessorNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let sinkGain: GainNode | null = null;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
      processor = ctx.createScriptProcessor(2048, 1, 1);
      sinkGain = ctx.createGain();
      sinkGain.gain.value = 0;

      const sampleRate = 16000;
      processor.onaudioprocess = (ev) => {
        if (stopped || !ctx) return;
        if (
          !wsRef.current ||
          wsRef.current.readyState !== WebSocket.OPEN ||
          wsRef.current.bufferedAmount > 256_000
        ) {
          return;
        }
        const targetPeerIds = getRelayTargetPeerIds();
        if (targetPeerIds.length === 0) return;
        const input = ev.inputBuffer.getChannelData(0);
        const pcmBase64 = downsampleToInt16Base64(input, ctx.sampleRate, sampleRate);
        sendWs({
          type: 'media:audio',
          targetPeerIds,
          sampleRate,
          pcmBase64,
        });
      };

      source.connect(processor);
      processor.connect(sinkGain);
      sinkGain.connect(ctx.destination);
    } catch {
      // Ignore if AudioContext unavailable
    }

    return () => {
      stopped = true;
      try {
        processor?.disconnect();
        source?.disconnect();
        sinkGain?.disconnect();
        ctx?.close().catch(() => {});
      } catch {
        // ignore
      }
    };
  }, [micEnabled, screenSharing]);

  // Fallback Live Video / Screen Share Relay Sender (only transmits to peers whose WebRTC is not connected)
  useEffect(() => {
    const activeVideo = camEnabled || screenSharing;
    if (!activeVideo) return;

    const { videoTrack } = getDesiredOutboundTracks();
    if (!videoTrack) return;

    const hiddenVideo = document.createElement('video');
    hiddenVideo.muted = true;
    hiddenVideo.playsInline = true;
    hiddenVideo.srcObject = new MediaStream([videoTrack]);
    hiddenVideo.play().catch(() => {});

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const intervalMs = 280;
    const timer = setInterval(() => {
      if (!ctx || hiddenVideo.readyState < 2) return;
      if (
        !wsRef.current ||
        wsRef.current.readyState !== WebSocket.OPEN ||
        wsRef.current.bufferedAmount > 256_000
      ) {
        return;
      }
      const targetPeerIds = getRelayTargetPeerIds();
      if (targetPeerIds.length === 0) return;

      const srcW = hiddenVideo.videoWidth || 640;
      const srcH = hiddenVideo.videoHeight || 360;
      const maxW = screenSharing ? 960 : 480;
      const scale = Math.min(1, maxW / srcW);
      canvas.width = Math.max(160, Math.round(srcW * scale));
      canvas.height = Math.max(90, Math.round(srcH * scale));
      ctx.drawImage(hiddenVideo, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/jpeg', screenSharing ? 0.68 : 0.6);
      if (dataUrl.length <= 215000) {
        sendWs({
          type: 'media:video',
          targetPeerIds,
          dataUrl,
        });
      }
    }, intervalMs);

    return () => {
      clearInterval(timer);
      hiddenVideo.srcObject = null;
    };
  }, [camEnabled, screenSharing, localVideoRev]);

  function handleIncomingRelayAudio(fromPeerId: string, pcmBase64: string, sampleRate: number) {
    if (speakerMutedRef.current) return;
    const pc = peerConnectionsRef.current.get(fromPeerId);
    if (pc && pc.connectionState === 'connected') return;

    try {
      if (!playbackCtxRef.current) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        playbackCtxRef.current = new AudioCtx();
      }
      const ctx = playbackCtxRef.current;
      if (ctx.state === 'suspended') {
        setAudioBlocked(true);
        ctx
          .resume()
          .then(() => {
            setAudioBlocked(false);
          })
          .catch(() => {
            setAudioBlocked(true);
          });
        if (ctx.state === 'suspended') return;
      }

      const samples = base64Int16ToFloat32(pcmBase64);
      const buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples, 0);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);

      const now = ctx.currentTime;
      const prevCursor = peerAudioPlayCursorRef.current.get(fromPeerId) ?? now;
      const startAt = prevCursor < now || prevCursor - now > 0.4 ? now + 0.04 : prevCursor;
      src.start(startAt);
      peerAudioPlayCursorRef.current.set(fromPeerId, startAt + buffer.duration);
    } catch {
      // ignore decode error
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
              for (const existingPeerId of Array.from(peerConnectionsRef.current.keys())) {
                closePeerConnection(existingPeerId);
              }
              setWsStatus('connected');
              setWsError(null);
              setSelfPeerId(msg.selfPeerId);
              selfPeerIdRef.current = msg.selfPeerId;
              setParticipants(msg.participants || []);
              if (msg.whiteboard) {
                setPages(
                  msg.whiteboard.pages || [
                    { id: 'page-1', background: 'grid', backgroundImageUrl: null, elements: [] },
                  ]
                );
                setActivePageIndex(msg.whiteboard.activePageIndex || 0);
              }
              if (msg.stage) {
                if (msg.stage.stageMode) setMainStageMode(msg.stage.stageMode);
                setActiveDocument(msg.stage.activeDocument || null);
              }
              setChatMessages(msg.chat || []);
              setPoll(msg.poll || null);
              setFiles(msg.files || []);
              setAttendanceLog(msg.attendance || []);
              if (msg.settings) setSettings(msg.settings);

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
              if (!p.camEnabled && !p.screenSharing) {
                setFallbackFrames((prev) => {
                  if (!(p.peerId in prev)) return prev;
                  const next = { ...prev };
                  delete next[p.peerId];
                  return next;
                });
              }
              return;
            }

            if (msg.type === 'participants:sync') {
              const list = (msg.participants || []) as ClassroomParticipant[];
              setParticipants(list);
              const me = list.find((x) => x.peerId === selfPeerIdRef.current);
              if (me) {
                const curSettings = settingsRef.current;
                const allowMic = isHost || me.speakApproved || curSettings.allowStudentMic;
                const allowCam = isHost || me.speakApproved || curSettings.allowStudentCam;
                let mediaChanged = false;
                if ((!me.micEnabled || !allowMic) && micEnabledRef.current) {
                  localStreamRef.current?.getAudioTracks().forEach((t) => {
                    t.enabled = false;
                  });
                  micEnabledRef.current = false;
                  setMicEnabled(false);
                  mediaChanged = true;
                }
                if ((!me.camEnabled || !allowCam) && camEnabledRef.current) {
                  localStreamRef.current?.getVideoTracks().forEach((t) => {
                    localStreamRef.current?.removeTrack(t);
                    t.stop();
                  });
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
              const pc = createBasePeerConnection(fromPeerId);
              const description = msg.payload as RTCSessionDescriptionInit;
              const polite = (selfPeerIdRef.current ?? '') > fromPeerId;
              const makingOffer = makingOfferRef.current.get(fromPeerId) ?? false;
              const offerCollision =
                description.type === 'offer' && (makingOffer || pc.signalingState !== 'stable');
              const ignoreOffer = !polite && offerCollision;
              ignoreOfferRef.current.set(fromPeerId, ignoreOffer);
              if (ignoreOffer) return;

              if (offerCollision && polite) {
                await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
              }

              await pc.setRemoteDescription(new RTCSessionDescription(description));

              // Bind matched m-line transceivers AFTER setRemoteDescription so answerer sends & receives on the exact same m-lines
              const { audioTrack, videoTrack } = getDesiredOutboundTracks();
              const transceivers = pc.getTransceivers();
              const audioTx = transceivers.find((t) => t.receiver.track?.kind === 'audio');
              const videoTx = transceivers.find((t) => t.receiver.track?.kind === 'video');
              if (audioTx) {
                audioTx.direction = 'sendrecv';
                audioTransceiversRef.current.set(fromPeerId, audioTx);
                await audioTx.sender.replaceTrack(audioTrack).catch(() => {});
              }
              if (videoTx) {
                videoTx.direction = 'sendrecv';
                videoTransceiversRef.current.set(fromPeerId, videoTx);
                await videoTx.sender.replaceTrack(videoTrack).catch(() => {});
              }

              await flushIceQueue(fromPeerId, pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              if (pc.localDescription) {
                sendWs({
                  type: 'rtc:answer',
                  targetPeerId: fromPeerId,
                  payload: pc.localDescription,
                });
              }
              await applySenderQuality(pc);

              if (pendingNegotiationRef.current.get(fromPeerId)) {
                pendingNegotiationRef.current.delete(fromPeerId);
                negotiatePeer(fromPeerId);
              }
              return;
            }

            if (msg.type === 'rtc:answer') {
              const fromPeerId = msg.fromPeerId as string;
              const pc = peerConnectionsRef.current.get(fromPeerId);
              if (pc && msg.payload && pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
                await flushIceQueue(fromPeerId, pc);
                await applySenderQuality(pc);
                if (pendingNegotiationRef.current.get(fromPeerId)) {
                  pendingNegotiationRef.current.delete(fromPeerId);
                  negotiatePeer(fromPeerId);
                }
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

            if (msg.type === 'media:audio' && typeof msg.pcmBase64 === 'string') {
              handleIncomingRelayAudio(
                String(msg.fromPeerId || ''),
                msg.pcmBase64,
                typeof msg.sampleRate === 'number' ? msg.sampleRate : 16000
              );
              return;
            }

            if (msg.type === 'media:video' && typeof msg.dataUrl === 'string') {
              const fromPeerId = String(msg.fromPeerId || '');
              const pc = peerConnectionsRef.current.get(fromPeerId);
              if (!pc || pc.connectionState !== 'connected') {
                setFallbackFrames((prev) => ({
                  ...prev,
                  [fromPeerId]: {
                    dataUrl: msg.dataUrl,
                    isScreen: Boolean(msg.isScreen),
                    updatedAt: Date.now(),
                  },
                }));
              }
              return;
            }

            if (msg.type === 'wb:sync' && msg.whiteboard) {
              setPages(msg.whiteboard.pages || []);
              setActivePageIndex(msg.whiteboard.activePageIndex || 0);
              return;
            }

            if (msg.type === 'stage:sync' && msg.stage) {
              if (msg.stage.stageMode) setMainStageMode(msg.stage.stageMode);
              setActiveDocument(msg.stage.activeDocument || null);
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
      peerCreatedAtRef.current.clear();
      audioTransceiversRef.current.clear();
      videoTransceiversRef.current.clear();
      iceCandidateQueueRef.current.clear();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      mixedAudioTrackRef.current?.stop();
      audioMixCtxRef.current?.close().catch(() => {});
      playbackCtxRef.current?.close().catch(() => {});
    };
  }, [profile?.uid, session.id]);

  const selfParticipant = participants.find((p) => p.peerId === selfPeerId);
  const canSpeak = isHost || Boolean(selfParticipant?.speakApproved) || settings.allowStudentMic;
  const canCam = isHost || Boolean(selfParticipant?.speakApproved) || settings.allowStudentCam;
  const canDrawOnBoard =
    isHost || Boolean(selfParticipant?.drawApproved) || Boolean(settings.allowStudentDraw);
  const canUploadInClass =
    isHost || Boolean(selfParticipant?.uploadApproved) || Boolean(settings.allowStudentUpload);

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
    ensurePlaybackAudioUnlocked();
    setMediaNotice(null);
    if (!micEnabled && !canSpeak) {
      setMediaNotice('میکروفون شما قفل است. برای صحبت دکمه «اجازه صحبت» را بزنید.');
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
    ensurePlaybackAudioUnlocked();
    setMediaNotice(null);
    if (!camEnabled && !canCam) {
      setMediaNotice('دسترسی دوربین فقط با اجازه مدرس فعال می‌شود.');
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
    ensurePlaybackAudioUnlocked();
    const next = !handRaised;
    setHandRaised(next);
    sendWs({ type: 'media:update', handRaised: next });
  }

  function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    ensurePlaybackAudioUnlocked();
    const text = chatInput.trim();
    if (!text) return;
    sendWs({ type: 'chat:send', text });
    setChatInput('');
  }

  function shareFileOnStage(f: { id: string; name: string; mimeType: string; url: string }) {
    if (!isHost) return;
    const lowerName = f.name.toLowerCase();
    const isImage =
      f.mimeType.startsWith('image/') ||
      /\.(png|jpe?g|webp)$/i.test(lowerName);
    const isPdf = f.mimeType === 'application/pdf' || lowerName.endsWith('.pdf');

    if (isImage) {
      setMainStageMode('whiteboard');
      sendWs({
        type: 'wb:op',
        op: 'set_bg_image',
        imageUrl: f.url,
        title: f.name,
        pageIndex: activePageIndex,
      });
      return;
    }

    if (isPdf) {
      const doc: SharedStageMedia = {
        id: f.id,
        name: f.name,
        url: f.url,
        mimeType: f.mimeType || 'application/pdf',
        kind: 'pdf',
      };
      setActiveDocument(doc);
      setMainStageMode('document');
      sendWs({ type: 'stage:set', stageMode: 'document', activeDocument: doc });
      return;
    }

    setMediaNotice('فایل در بخش فایل‌های جلسه ذخیره شد. تصویر (JPG/PNG/WEBP) و PDF مستقیماً داخل صفحه نمایش داده می‌شوند.');
  }

  async function uploadBookOrFile(file: File, autoOpenInStage = true) {
    if (!profile?.uid || !canUploadInClass) {
      setMediaNotice('آپلود فایل فقط با اجازه مدرس مجاز است.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setMediaNotice('حداکثر حجم فایل مجاز ۱۵ مگابایت است.');
      return;
    }
    setUploadingBook(true);
    setMediaNotice(null);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(file);
      });

      const token = getAuthToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/files/upload', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Data,
          sessionId: session.id,
          uploaderName: profile?.displayName || 'کاربر',
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setMediaNotice(errData.error || 'خطا در ارسال فایل');
        return;
      }

      const uploaded = (await res.json()) as { id: string; name: string; url: string };
      if (autoOpenInStage && isHost) {
        shareFileOnStage({
          id: uploaded.id,
          name: uploaded.name || file.name,
          mimeType: file.type || '',
          url: uploaded.url,
        });
      }
    } catch {
      setMediaNotice('خطا در ارسال فایل به سرور');
    } finally {
      setUploadingBook(false);
    }
  }

  function handleStageSwitch(nextMode: StageMode) {
    if (!isHost) return;
    setMainStageMode(nextMode);
    sendWs({ type: 'stage:set', stageMode: nextMode });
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
    const stream =
      recordTracks.length > 0
        ? new MediaStream(recordTracks)
        : screenStreamRef.current || localStreamRef.current;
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
  const remotePeersList = participants.filter((p) => p.peerId !== selfPeerId);

  const visibleRemoteVideoPeers = remotePeersList.filter((p) => {
    const remote = remoteStreams.find((r) => r.peerId === p.peerId);
    const hasWebRtcVideo = Boolean(
      remote?.stream.getVideoTracks().some((t) => t.readyState === 'live')
    );
    const hasFallbackVideo = Boolean(fallbackFrames[p.peerId]);
    return Boolean((p.camEnabled || p.screenSharing) && (hasWebRtcVideo || hasFallbackVideo));
  });

  const activeScreenPeer = remotePeersList.find((p) => {
    if (!p.screenSharing) return false;
    const remote = remoteStreams.find((r) => r.peerId === p.peerId);
    const hasWebRtcVideo = Boolean(
      remote?.stream.getVideoTracks().some((t) => t.readyState === 'live')
    );
    return hasWebRtcVideo || Boolean(fallbackFrames[p.peerId]);
  });
  const activeScreenRemote = activeScreenPeer
    ? remoteStreams.find((r) => r.peerId === activeScreenPeer.peerId)
    : undefined;
  const activeScreenFallback = activeScreenPeer ? fallbackFrames[activeScreenPeer.peerId] : undefined;

  const hasAnyActiveVideo = camEnabled || screenSharing || visibleRemoteVideoPeers.length > 0;
  const pinnedMessage = [...chatMessages].reverse().find((m) => m.isPinned);

  // Reusable Sidebar Sub-Views
  const renderParticipantsContent = () => (
    <div className="space-y-2.5 text-xs">
      {isHost && (
        <div className="bg-[#1b1e22] border border-white/10 rounded-lg p-2.5 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => sendWs({ type: 'mod:action', action: 'mute_all' })}
              className="px-2 py-1 rounded-md bg-[#2f343a] hover:bg-[#3c4249] text-slate-100 text-[11px] whitespace-nowrap"
            >
              قطع میکروفون همه
            </button>
            <button
              type="button"
              onClick={() =>
                sendWs({
                  type: 'mod:action',
                  action: 'update_settings',
                  value: { allowStudentMic: !settings.allowStudentMic },
                })
              }
              className={`px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors ${
                settings.allowStudentMic
                  ? 'bg-emerald-700/80 text-white'
                  : 'bg-[#2f343a] text-slate-300 hover:bg-[#3c4249]'
              }`}
            >
              {settings.allowStudentMic ? 'صدا: باز' : 'صدا: با اجازه'}
            </button>
            <button
              type="button"
              onClick={() =>
                sendWs({
                  type: 'mod:action',
                  action: 'update_settings',
                  value: { allowStudentCam: !settings.allowStudentCam },
                })
              }
              className={`px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors ${
                settings.allowStudentCam
                  ? 'bg-emerald-700/80 text-white'
                  : 'bg-[#2f343a] text-slate-300 hover:bg-[#3c4249]'
              }`}
            >
              {settings.allowStudentCam ? 'دوربین: باز' : 'دوربین: با اجازه'}
            </button>
            <button
              type="button"
              onClick={() =>
                sendWs({
                  type: 'mod:action',
                  action: 'update_settings',
                  value: { allowStudentDraw: !settings.allowStudentDraw },
                })
              }
              className={`px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors ${
                settings.allowStudentDraw
                  ? 'bg-sky-700 text-white'
                  : 'bg-[#2f343a] text-slate-300 hover:bg-[#3c4249]'
              }`}
            >
              {settings.allowStudentDraw ? 'تخته: باز' : 'تخته: بسته'}
            </button>
            <button
              type="button"
              onClick={() =>
                sendWs({
                  type: 'mod:action',
                  action: 'update_settings',
                  value: { allowStudentUpload: !settings.allowStudentUpload },
                })
              }
              className={`px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors ${
                settings.allowStudentUpload
                  ? 'bg-sky-700 text-white'
                  : 'bg-[#2f343a] text-slate-300 hover:bg-[#3c4249]'
              }`}
            >
              {settings.allowStudentUpload ? 'آپلود: باز' : 'آپلود: بسته'}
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
              className={`px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors ${
                settings.isLocked
                  ? 'bg-amber-700 text-white'
                  : 'bg-[#2f343a] text-slate-200 hover:bg-[#3c4249]'
              }`}
            >
              {settings.isLocked ? 'باز کردن ورود' : 'قفل ورود'}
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
              className="px-2 py-1 rounded-md bg-[#2f343a] hover:bg-[#3c4249] text-slate-100 text-[11px] whitespace-nowrap"
            >
              تایمر ۱۵د
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              value={noticeDraft}
              onChange={(e) => setNoticeDraft(e.target.value)}
              placeholder="پیام اعلان بالای صفحه..."
              className="flex-1 bg-[#141619] border border-white/10 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={() =>
                sendWs({
                  type: 'mod:action',
                  action: 'update_settings',
                  value: { teacherNotice: noticeDraft },
                })
              }
              className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 rounded-md text-white text-[11px] whitespace-nowrap"
            >
              نمایش
            </button>
          </div>
        </div>
      )}

      {speakRequests.length > 0 && isHost && (
        <div className="bg-amber-950/50 border border-amber-700/60 rounded-lg p-2 space-y-1.5">
          <p className="text-[11px] font-semibold text-amber-200">درخواست‌های اجازه صحبت</p>
          {speakRequests.map((req) => (
            <div key={req.peerId} className="flex items-center justify-between gap-2">
              <span className="truncate text-slate-100">{req.displayName}</span>
              <button
                type="button"
                onClick={() =>
                  sendWs({
                    type: 'mod:action',
                    action: 'approve_speak',
                    targetPeerId: req.peerId,
                  })
                }
                className="px-2 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] flex items-center gap-1 shrink-0"
              >
                <Check className="w-3 h-3" />
                <span>اجازه</span>
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        {participants.map((p) => (
          <div
            key={p.peerId}
            className="px-2.5 py-2 rounded-lg bg-[#1b1e22] border border-white/10 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-slate-100 truncate text-xs">
                  {p.displayName} {p.peerId === selfPeerId ? '(شما)' : ''}
                </p>
                <p className="text-slate-400 text-[10px] truncate">
                  {roleLabelFa(p.role)}
                  {p.role === 'student' && p.speakApproved ? ' · صدا/تصویر مجاز' : ''}
                  {p.role === 'student' && p.drawApproved ? ' · تخته مجاز' : ''}
                  {p.role === 'student' && p.uploadApproved ? ' · آپلود مجاز' : ''}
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
              </div>
            </div>

            {isHost && p.peerId !== selfPeerId && (
              <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/5">
                <button
                  type="button"
                  onClick={() =>
                    sendWs({
                      type: 'mod:action',
                      action: p.speakApproved ? 'revoke_speak' : 'approve_speak',
                      targetPeerId: p.peerId,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] transition-colors ${
                    p.speakApproved
                      ? 'bg-emerald-700/80 text-white'
                      : 'bg-[#2f343a] hover:bg-[#3f454d] text-slate-200'
                  }`}
                >
                  {p.speakApproved ? 'لغو صحبت' : 'اجازه صحبت'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    sendWs({
                      type: 'mod:action',
                      action: p.drawApproved ? 'revoke_draw' : 'approve_draw',
                      targetPeerId: p.peerId,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] transition-colors ${
                    p.drawApproved
                      ? 'bg-sky-700 text-white'
                      : 'bg-[#2f343a] hover:bg-[#3f454d] text-slate-200'
                  }`}
                >
                  {p.drawApproved ? 'لغو تخته' : 'اجازه تخته'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    sendWs({
                      type: 'mod:action',
                      action: p.uploadApproved ? 'revoke_upload' : 'approve_upload',
                      targetPeerId: p.peerId,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] transition-colors ${
                    p.uploadApproved
                      ? 'bg-sky-700 text-white'
                      : 'bg-[#2f343a] hover:bg-[#3f454d] text-slate-200'
                  }`}
                >
                  {p.uploadApproved ? 'لغو آپلود' : 'اجازه آپلود'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    sendWs({
                      type: 'mod:action',
                      action: 'kick_peer',
                      targetPeerId: p.peerId,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-red-900/70 hover:bg-red-800 text-red-100 text-[10px] mr-auto"
                >
                  اخراج
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const renderFilesContent = () => (
    <div className="space-y-3 text-xs">
      {canUploadInClass && (
        <div className={`grid gap-2 ${isHost ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {isHost && (
            <label className="p-2.5 border border-dashed border-sky-500/60 bg-sky-950/30 hover:bg-sky-950/50 rounded-lg text-center cursor-pointer transition-colors">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploadingBook}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadBookOrFile(file, true);
                  e.target.value = '';
                }}
              />
              <ImagePlus className="w-4 h-4 mx-auto mb-1 text-sky-400" />
              <span className="text-sky-100 font-semibold block text-[11px]">
                {uploadingBook ? 'در حال آپلود...' : 'آپلود عکس کتاب'}
              </span>
            </label>
          )}

          <label className="p-2.5 border border-dashed border-white/20 bg-[#1b1e22] hover:border-sky-400 rounded-lg text-center cursor-pointer transition-colors">
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.pptx,.docx,.txt"
              className="hidden"
              disabled={uploadingBook}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadBookOrFile(file, isHost);
                e.target.value = '';
              }}
            />
            <FileUp className="w-4 h-4 mx-auto mb-1 text-slate-300" />
            <span className="text-slate-200 font-medium block text-[11px]">
              {isHost ? 'ارسال PDF / جزوه' : 'ارسال فایل (با اجازه معلم)'}
            </span>
          </label>
        </div>
      )}

      <div className="space-y-1.5">
        <p className="font-semibold text-slate-300 text-[11px]">فایل‌ها و صفحات کتاب جلسه</p>
        {files.length === 0 ? (
          <p className="text-slate-500 py-2">فایل یا تصویر کتابی هنوز ارسال نشده است.</p>
        ) : (
          files.map((f) => {
            const canPreviewOnStage =
              f.mimeType.startsWith('image/') ||
              f.mimeType === 'application/pdf' ||
              /\.(png|jpe?g|webp|pdf)$/i.test(f.name);
            return (
              <div
                key={f.id}
                className="p-2 bg-[#1b1e22] border border-white/10 rounded-lg flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-medium text-white truncate">{f.name}</p>
                  <p className="text-slate-400 text-[10px]">
                    {f.uploaderName} · {f.uploadedAt}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isHost && canPreviewOnStage && (
                    <button
                      type="button"
                      onClick={() => shareFileOnStage(f)}
                      className="px-2 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-md text-[11px] font-medium"
                    >
                      نمایش
                    </button>
                  )}
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2 py-1 bg-[#2f343a] hover:bg-[#3f454d] text-slate-100 rounded-md text-[11px]"
                  >
                    دریافت
                  </a>
                </div>
              </div>
            );
          })
        )}
      </div>

      {isHost && (
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <p className="font-semibold text-slate-300 text-[11px]">گزارش لحظه‌ای حضور و غیاب</p>
          <div className="space-y-1">
            {attendanceLog.map((att) => (
              <div
                key={att.id}
                className="p-2 bg-[#1b1e22] rounded-md flex items-center justify-between text-[11px]"
              >
                <span className="truncate">{att.displayName}</span>
                <span className="font-mono-num text-slate-400 shrink-0">
                  ورود: {att.joinedAt}
                  {att.leftAt ? ` · خروج: ${att.leftAt}` : ' · حاضر'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderPollContent = () => (
    <div className="space-y-3 text-xs">
      {isHost && (
        <button
          type="button"
          onClick={() => setShowPollCreator((v) => !v)}
          className="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg transition-colors"
        >
          ایجاد نظرسنجی / سؤال سریع
        </button>
      )}

      {showPollCreator && isHost && (
        <div className="p-2.5 bg-[#1b1e22] border border-white/10 rounded-lg space-y-2">
          <input
            value={pollForm.question}
            onChange={(e) => setPollForm((p) => ({ ...p, question: e.target.value }))}
            placeholder="متن سؤال..."
            className="w-full bg-[#121417] border border-white/10 rounded px-2 py-1.5 text-white"
          />
          <input
            value={pollForm.opt1}
            onChange={(e) => setPollForm((p) => ({ ...p, opt1: e.target.value }))}
            placeholder="گزینه اول"
            className="w-full bg-[#121417] border border-white/10 rounded px-2 py-1.5 text-white"
          />
          <input
            value={pollForm.opt2}
            onChange={(e) => setPollForm((p) => ({ ...p, opt2: e.target.value }))}
            placeholder="گزینه دوم"
            className="w-full bg-[#121417] border border-white/10 rounded px-2 py-1.5 text-white"
          />
          <input
            value={pollForm.opt3}
            onChange={(e) => setPollForm((p) => ({ ...p, opt3: e.target.value }))}
            placeholder="گزینه سوم (اختیاری)"
            className="w-full bg-[#121417] border border-white/10 rounded px-2 py-1.5 text-white"
          />
          <button
            type="button"
            onClick={() => {
              const opts = [pollForm.opt1, pollForm.opt2, pollForm.opt3].filter((x) => x.trim());
              if (!pollForm.question.trim() || opts.length < 2) return;
              sendWs({
                type: 'poll:create',
                question: pollForm.question,
                options: opts,
              });
              setShowPollCreator(false);
              setPollForm({ question: '', opt1: '', opt2: '', opt3: '' });
            }}
            className="w-full py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded font-semibold"
          >
            انتشار در کلاس
          </button>
        </div>
      )}

      {!poll ? (
        <p className="text-slate-500 text-center py-4">نظرسنجی فعالی در کلاس وجود ندارد.</p>
      ) : (
        <div className="p-2.5 bg-[#1b1e22] border border-white/10 rounded-lg space-y-2.5">
          <p className="font-bold text-white">{poll.question}</p>
          <div className="space-y-1.5">
            {poll.options.map((opt) => {
              const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0);
              const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
              const voted = Boolean(profile && poll.voterUids.includes(profile.uid));
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!poll.isOpen || voted}
                  onClick={() => sendWs({ type: 'poll:vote', optionId: opt.id })}
                  className="w-full text-right p-2 rounded border border-white/10 hover:border-sky-500 relative overflow-hidden"
                >
                  <div
                    className="absolute inset-y-0 right-0 bg-sky-600/30"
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
  );

  const renderChatContent = () => (
    <div className="flex flex-col h-full min-h-0">
      {isHost && (
        <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/10 text-[11px] shrink-0">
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
              <Unlock className="w-3 h-3 text-emerald-400" />
            ) : (
              <Lock className="w-3 h-3 text-amber-400" />
            )}
            <span>{settings.allowChat ? 'چت باز است' : 'چت بسته است'}</span>
          </button>
          <button
            type="button"
            onClick={() => sendWs({ type: 'chat:moderate', action: 'clear' })}
            className="text-slate-400 hover:text-red-400 transition-colors"
          >
            پاک‌سازی
          </button>
        </div>
      )}

      {pinnedMessage && (
        <div className="mb-1.5 p-2 rounded-md bg-sky-950/60 border border-sky-700/60 text-[11px] text-sky-100 flex items-start gap-1.5 shrink-0">
          <Pin className="w-3 h-3 text-sky-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold">{pinnedMessage.senderName}: </span>
            <span>{pinnedMessage.text}</span>
          </div>
        </div>
      )}

      <div className="flex-1 space-y-1.5 overflow-y-auto min-h-0 pl-0.5">
        {chatMessages.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-6">
            گفت‌وگو آماده است. پیام خود را وارد کنید.
          </p>
        ) : (
          chatMessages.map((msg) => {
            const fromTeacher = msg.senderRole !== 'student' && msg.senderRole !== 'parent';
            return (
              <div
                key={msg.id}
                className={`group px-2.5 py-2 rounded-lg text-xs space-y-0.5 border transition-colors ${
                  msg.isPinned
                    ? 'bg-sky-900/45 border-sky-500/50'
                    : fromTeacher
                    ? 'bg-[#263544] border-sky-500/25'
                    : 'bg-[#2c3035] border-white/5 hover:bg-[#343940]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-white truncate">
                    {msg.senderName}
                    {fromTeacher && (
                      <span className="text-sky-300 font-normal mr-1">
                        · {roleLabelFa(msg.senderRole)}
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {msg.timestamp}
                    </span>
                    {isHost && (
                      <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          title="سنجاق"
                          onClick={() =>
                            sendWs({ type: 'chat:moderate', action: 'pin', messageId: msg.id })
                          }
                          className="hover:text-sky-300"
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="حذف"
                          onClick={() =>
                            sendWs({ type: 'chat:moderate', action: 'delete', messageId: msg.id })
                          }
                          className="hover:text-red-300"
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
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSendChat}
        className="pt-2 border-t border-white/10 space-y-1.5 mt-1.5 shrink-0"
      >
        <div className="flex items-center gap-1">
          {['✋', '✅', '❓', '👏'].map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setChatInput((prev) => `${prev}${em}`)}
              className="px-1.5 py-0.5 rounded hover:bg-white/10 text-xs transition-colors"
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
              !settings.allowChat && !isHost ? 'چت موقتاً بسته است' : 'پیام خود را وارد کنید...'
            }
            className="flex-1 bg-[#141619] border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={!settings.allowChat && !isHost}
            aria-label="ارسال پیام"
            className="px-3 py-2 bg-sky-600 hover:bg-sky-500 rounded-lg text-white disabled:opacity-40 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="h-[100dvh] w-full bg-[#15171a] text-slate-100 flex flex-col overflow-hidden select-none"
      dir="rtl"
    >
      {/* Persistent Remote Audio Players across all stage modes */}
      {remoteStreams.map((remote) => (
        <RemoteAudioPlayer
          key={`audio-${remote.peerId}`}
          stream={remote.stream}
          rev={remote.rev}
          speakerId={selectedSpeakerId}
          muted={speakerMuted}
          unlockTick={audioUnlockTick}
          onAutoplayBlocked={() => setAudioBlocked(true)}
          onAutoplaySucceeded={() => setAudioBlocked(false)}
        />
      ))}

      {/* Skyroom Blue Header Bar */}
      <header className="h-11 bg-[#1684d4] text-white px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              wsStatus === 'connected'
                ? 'bg-emerald-300'
                : wsStatus === 'error'
                ? 'bg-red-300'
                : 'bg-amber-300 animate-pulse'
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
          <h1 className="text-xs sm:text-sm font-bold truncate">{session.title}</h1>
          <span className="hidden md:inline text-xs text-sky-100 truncate">
            · {session.subject} ({session.teacherName})
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleFullscreen}
            title="تمام‌صفحه"
            className="hidden sm:inline-flex p-1.5 rounded-md hover:bg-white/15 text-white transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {/* Skyroom Dark Action Toolbar */}
      <div className="bg-[#2c3035] border-b border-black/40 px-2 sm:px-3 py-1.5 flex items-center justify-between gap-2 overflow-x-auto shrink-0 no-print">
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSpeakerMuted((m) => !m);
              ensurePlaybackAudioUnlocked();
            }}
            title={speakerMuted ? 'وصل صدای خروجی' : 'قطع صدای خروجی'}
            className={`p-2 rounded-md text-xs flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
              speakerMuted ? 'bg-red-600/85 text-white' : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {(isHost || canSpeak) && (
            <button
              type="button"
              onClick={toggleMic}
              title={micEnabled ? 'قطع میکروفون' : 'روشن کردن میکروفون'}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                micEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-[#3c4147] hover:bg-[#494f56] text-slate-100'
              }`}
            >
              {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{micEnabled ? 'صدا روشن' : 'میکروفون'}</span>
            </button>
          )}

          {(isHost || canCam) && (
            <button
              type="button"
              onClick={toggleCam}
              title={camEnabled ? 'خاموش کردن دوربین' : 'روشن کردن دوربین'}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                camEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-[#3c4147] hover:bg-[#494f56] text-slate-100'
              }`}
            >
              {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{camEnabled ? 'تصویر روشن' : 'دوربین'}</span>
            </button>
          )}

          {isHost && (
            <>
              <div className="w-px h-5 bg-white/15 mx-0.5" />

              <button
                type="button"
                onClick={() => handleStageSwitch('video')}
                title="نمای دوربین و اشتراک صفحه"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  mainStageMode === 'video'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Monitor className="w-4 h-4" />
                <span className="hidden md:inline">تصویر</span>
              </button>

              <button
                type="button"
                onClick={() => handleStageSwitch('whiteboard')}
                title="تخته هوشمند و کتاب"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  mainStageMode === 'whiteboard'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <PenTool className="w-4 h-4" />
                <span className="hidden md:inline">تخته / کتاب</span>
              </button>

              {activeDocument && (
                <button
                  type="button"
                  onClick={() => handleStageSwitch('document')}
                  title="نمایش سند یا PDF"
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    mainStageMode === 'document'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span className="hidden md:inline">فایل صفحه</span>
                </button>
              )}

              <label
                title="آپلود و باز کردن عکس کتاب در صفحه"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  uploadingBook
                    ? 'bg-sky-700 text-sky-100 opacity-75'
                    : 'bg-[#3c4147] hover:bg-sky-600 text-white'
                }`}
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.pdf"
                  className="hidden"
                  disabled={uploadingBook}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadBookOrFile(file, true);
                    e.target.value = '';
                  }}
                />
                <BookOpen className="w-4 h-4" />
                <span className="hidden lg:inline">
                  {uploadingBook ? 'در حال آپلود...' : 'آپلود کتاب'}
                </span>
              </label>

              <button
                type="button"
                onClick={toggleScreenShare}
                title="اشتراک‌گذاری صفحه نمایش"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  screenSharing
                    ? 'bg-sky-600 hover:bg-sky-500 text-white'
                    : 'bg-[#3c4147] hover:bg-[#494f56] text-slate-100'
                }`}
              >
                <MonitorUp className="w-4 h-4" />
                <span className="hidden lg:inline">
                  {screenSharing ? 'توقف صفحه' : 'اشتراک صفحه'}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleRecording}
                title="ضبط جلسه"
                className={`p-2 rounded-md text-xs transition-colors shrink-0 ${
                  recordingActive ? 'bg-red-600 text-white' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Radio className="w-4 h-4" />
              </button>
            </>
          )}

          {!isHost && (
            <>
              {!canSpeak && !canCam && (
                <span className="text-[11px] text-slate-300 px-2 py-1 rounded bg-[#22252a] border border-white/10 hidden md:inline whitespace-nowrap">
                  میکروفون و دوربین با اجازه مدرس فعال می‌شود
                </span>
              )}
              <button
                type="button"
                onClick={toggleHandRaise}
                title="درخواست اجازه صحبت"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  handRaised
                    ? 'bg-amber-600 text-white'
                    : 'bg-[#3c4147] hover:bg-[#494f56] text-slate-100'
                }`}
              >
                <Hand className="w-4 h-4" />
                <span>{handRaised ? 'لغو اجازه' : 'اجازه صحبت'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowMediaModal(true)}
            title="تنظیمات صدا، دوربین و کیفیت"
            className="p-2 rounded-md text-slate-200 hover:bg-white/10 transition-colors shrink-0"
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>

        {/* Left Status & Clock */}
        <div className="flex items-center gap-2 shrink-0 text-xs text-slate-200">
          {isHost && speakRequests.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTopSideTab('participants');
                setMobileSideTab('participants');
                setMobileStageOnly(false);
              }}
              className="px-2 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1"
            >
              <Hand className="w-3.5 h-3.5" />
              <span>{toPersianDigits(speakRequests.length)}</span>
            </button>
          )}

          {settings.isRecording && (
            <span className="flex items-center gap-1 text-red-300 font-medium whitespace-nowrap">
              <Disc className="w-3.5 h-3.5 animate-pulse" />
              <span className="hidden sm:inline">در حال ضبط</span>
            </span>
          )}

          {remainingTimerSec !== null && (
            <span className="font-mono-num flex items-center gap-1 bg-black/25 px-2 py-1 rounded">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>{formatDurationPersian(remainingTimerSec)}</span>
            </span>
          )}

          <span className="hidden sm:inline font-mono-num text-slate-300 whitespace-nowrap">
            {toPersianDigits(participants.length)} نفر
          </span>

          <button
            type="button"
            onClick={() => setMobileStageOnly((v) => !v)}
            className="sm:hidden px-2 py-1 rounded bg-[#3c4147] text-white text-[11px] whitespace-nowrap"
          >
            {mobileStageOnly ? 'نمایش چت' : 'تمام‌صفحه'}
          </button>
        </div>
      </div>

      {/* Notices / Autoplay Audio Unlock / Recording Download */}
      {(wsError || mediaNotice || settings.teacherNotice || recordedUrl || audioBlocked) && (
        <div className="bg-[#23262a] border-b border-black/40 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            {wsError && <span className="text-red-300 font-medium">{wsError}</span>}
            {mediaNotice && <span className="text-amber-300">{mediaNotice}</span>}
            {settings.teacherNotice && (
              <span className="text-sky-200 font-medium">اعلان مدرس: {settings.teacherNotice}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {audioBlocked && (
              <button
                type="button"
                onClick={() => {
                  setAudioBlocked(false);
                  ensurePlaybackAudioUnlocked();
                }}
                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                فعال‌سازی پخش صدای کلاس
              </button>
            )}
            {recordedUrl && (
              <a
                href={recordedUrl}
                download={`class-recording-${session.id}.webm`}
                className="text-emerald-300 underline flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود ضبط جلسه</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Main Skyroom Split Workspace */}
      <div className="flex-1 flex flex-col-reverse sm:flex-row overflow-hidden min-h-0">
        {/* RIGHT SIDEBAR */}
        <aside
          className={`${
            mobileStageOnly ? 'hidden sm:flex' : 'h-[47%] sm:h-auto flex'
          } w-full sm:w-64 md:w-72 lg:w-80 xl:w-[330px] bg-[#22252a] border-t sm:border-t-0 sm:border-l border-black/40 flex-col shrink-0 min-h-0`}
        >
          {/* Desktop Top Box: Participants / Files & Book / Poll */}
          <div className="hidden sm:flex flex-col h-[44%] min-h-[160px] border-b border-black/40">
            <div className="flex bg-[#2c3035] border-b border-black/30 text-[11px] font-medium shrink-0">
              {(
                [
                  ['participants', `کاربران (${toPersianDigits(participants.length)})`, Users],
                  ['files', `کتاب و فایل (${toPersianDigits(files.length)})`, FileUp],
                  ['poll', 'نظرسنجی', BarChart3],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTopSideTab(id)}
                  className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors whitespace-nowrap px-1 ${
                    topSideTab === id
                      ? 'border-sky-400 text-white bg-[#22252a]'
                      : 'border-transparent text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 min-h-0">
              {topSideTab === 'participants' && renderParticipantsContent()}
              {topSideTab === 'files' && renderFilesContent()}
              {topSideTab === 'poll' && renderPollContent()}
            </div>
          </div>

          {/* Desktop Bottom Box: Always-Open Chat */}
          <div className="hidden sm:flex flex-col flex-1 min-h-0">
            <div className="px-3 py-2 bg-[#2c3035] border-b border-black/30 flex items-center justify-between text-xs font-semibold text-white shrink-0">
              <span className="flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                <span>گفت‌وگو</span>
              </span>
            </div>
            <div className="flex-1 p-2.5 min-h-0 flex flex-col">{renderChatContent()}</div>
          </div>

          {/* Mobile Tabs */}
          <div className="flex sm:hidden bg-[#2c3035] border-b border-black/30 text-[11px] font-medium shrink-0">
            {(
              [
                ['chat', 'گفت‌وگو', MessageSquare],
                ['participants', `کاربران (${toPersianDigits(participants.length)})`, Users],
                ['files', 'کتاب و فایل', FileUp],
                ['poll', 'نظرسنجی', BarChart3],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobileSideTab(id)}
                className={`flex-1 py-2 flex items-center justify-center gap-1 border-b-2 transition-colors whitespace-nowrap px-1 ${
                  mobileSideTab === id
                    ? 'border-sky-400 text-white bg-[#22252a]'
                    : 'border-transparent text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 min-h-0 sm:hidden">
            {mobileSideTab === 'chat' && renderChatContent()}
            {mobileSideTab === 'participants' && renderParticipantsContent()}
            {mobileSideTab === 'files' && renderFilesContent()}
            {mobileSideTab === 'poll' && renderPollContent()}
          </div>
        </aside>

        {/* LEFT MAIN STAGE */}
        <main className="flex-1 flex flex-col p-1.5 sm:p-2.5 gap-2 overflow-hidden min-w-0 min-h-0 bg-[#111316]">
          <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-2">
            {/* Primary Frame */}
            <div className="flex-1 min-h-0 min-w-0">
              {mainStageMode === 'whiteboard' && (
                <WhiteboardCanvas
                  pages={pages}
                  activePageIndex={activePageIndex}
                  canDraw={canDrawOnBoard}
                  isHost={isHost}
                  authorUid={profile?.uid || 'anon'}
                  onOp={(payload) => sendWs({ type: 'wb:op', ...payload })}
                  onLocalUpdate={(nextPages, nextIdx) => {
                    setPages(nextPages);
                    setActivePageIndex(nextIdx);
                  }}
                  onUploadBookImage={isHost ? (file) => uploadBookOrFile(file, true) : undefined}
                  uploadingBook={uploadingBook}
                />
              )}

              {mainStageMode === 'document' && activeDocument && (
                <div className="h-full bg-[#0d0f12] border border-white/10 rounded-xl overflow-hidden flex flex-col">
                  <div className="px-3 py-2 bg-[#22252a] border-b border-black/40 flex items-center justify-between gap-2 text-xs shrink-0">
                    <span className="font-semibold text-white truncate">{activeDocument.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={activeDocument.url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-md bg-[#3c4147] hover:bg-[#494f56] text-slate-100"
                      >
                        دانلود PDF
                      </a>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => {
                            setMainStageMode('whiteboard');
                            sendWs({
                              type: 'stage:set',
                              stageMode: 'whiteboard',
                              activeDocument: null,
                            });
                          }}
                          className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white"
                        >
                          بازگشت به تخته
                        </button>
                      )}
                    </div>
                  </div>
                  <iframe
                    src={activeDocument.url}
                    title={activeDocument.name}
                    className="w-full flex-1 bg-white border-0"
                  />
                </div>
              )}

              {mainStageMode === 'video' && (
                <div className="h-full bg-[#0c0e11] border border-white/10 rounded-xl p-2 sm:p-3 flex flex-col gap-2.5 overflow-auto">
                  {/* Featured Screen Share Hero */}
                  {(screenSharing || activeScreenPeer) && (
                    <div className="flex-1 min-h-[200px] bg-black rounded-xl overflow-hidden border border-white/10 relative">
                      {screenSharing ? (
                        <video
                          ref={localVideoRef}
                          autoPlay
                          muted
                          playsInline
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : activeScreenPeer ? (
                        <RemoteVideoTile
                          stream={activeScreenRemote?.stream}
                          rev={activeScreenRemote?.rev ?? 0}
                          fallbackImageUrl={activeScreenFallback?.dataUrl}
                          webrtcConnected={peerConnStates[activeScreenPeer.peerId] === 'connected'}
                          label={activeScreenPeer.displayName || 'اشتراک صفحه مدرس'}
                          micEnabled={activeScreenPeer.micEnabled}
                          isScreenSharing
                        />
                      ) : null}
                      <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md bg-sky-600/90 text-[11px] font-medium text-white">
                        اشتراک‌گذاری صفحه زنده
                      </span>
                    </div>
                  )}

                  {/* Skyroom Clean Camera Grid */}
                  <div
                    className={`grid gap-2 sm:gap-3 ${
                      screenSharing || activeScreenPeer
                        ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 h-32 sm:h-36 shrink-0'
                        : 'grid-cols-2 flex-1 content-center'
                    }`}
                  >
                    {/* Local Tile */}
                    {!screenSharing && (
                      <div
                        className={`relative bg-[#171a1f] rounded-xl overflow-hidden flex items-center justify-center aspect-video max-h-full transition-shadow ${
                          micEnabled
                            ? 'ring-2 ring-emerald-500/80 border border-emerald-400/50'
                            : 'border border-white/10'
                        }`}
                      >
                        {camEnabled ? (
                          <video
                            ref={localVideoRef}
                            autoPlay
                            muted
                            playsInline
                            className="w-full h-full object-cover scale-x-[-1]"
                          />
                        ) : (
                          <div className="text-center space-y-1.5 p-2">
                            <div
                              className={`w-11 h-11 sm:w-14 sm:h-14 mx-auto rounded-full flex items-center justify-center text-base sm:text-lg font-bold text-white border ${
                                micEnabled
                                  ? 'bg-emerald-700/40 border-emerald-400'
                                  : 'bg-sky-700/35 border-sky-500/50'
                              }`}
                            >
                              {(profile?.displayName || 'ک').slice(0, 1)}
                            </div>
                            <p className="text-xs sm:text-sm font-medium text-slate-200 truncate">
                              {profile?.displayName} (شما)
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {micEnabled ? 'در حال صحبت' : 'دوربین خاموش است'}
                            </p>
                          </div>
                        )}
                        <div className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/70 text-[11px] text-white flex items-center gap-1">
                          <span className="truncate max-w-[110px]">{profile?.displayName}</span>
                          {micEnabled ? (
                            <Mic className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <MicOff className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </div>
                      </div>
                    )}

                    {/* Remote Participant Tiles (Rendered cleanly for ALL room peers, whether via WebRTC, Relay, or Audio/Avatar) */}
                    {remotePeersList
                      .filter((p) => p.peerId !== activeScreenPeer?.peerId)
                      .map((p) => {
                        const remote = remoteStreams.find((r) => r.peerId === p.peerId);
                        const fallback = fallbackFrames[p.peerId];
                        const hasWebRtcVideo = Boolean(
                          remote?.stream.getVideoTracks().some((t) => t.readyState === 'live')
                        );
                        const showVideo = Boolean(
                          (p.camEnabled || p.screenSharing) &&
                            (hasWebRtcVideo || Boolean(fallback?.dataUrl))
                        );

                        if (!showVideo) {
                          return (
                            <div
                              key={p.peerId}
                              className={`relative bg-[#171a1f] rounded-xl overflow-hidden flex flex-col items-center justify-center aspect-video max-h-full gap-1.5 p-2 transition-shadow ${
                                p.micEnabled
                                  ? 'ring-2 ring-emerald-500/80 border border-emerald-400/50'
                                  : 'border border-white/10'
                              }`}
                            >
                              <div
                                className={`w-11 h-11 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-base font-bold border ${
                                  p.micEnabled
                                    ? 'bg-emerald-800/40 border-emerald-400 text-emerald-100'
                                    : 'bg-slate-800 border-slate-600 text-slate-200'
                                }`}
                              >
                                {(p.displayName || 'ک').slice(0, 1)}
                              </div>
                              <p className="text-xs sm:text-sm font-medium text-slate-200 truncate max-w-full">
                                {p.displayName}
                              </p>
                              <span className="text-[11px] text-slate-400">
                                {p.micEnabled ? 'در حال صحبت' : roleLabelFa(p.role)}
                              </span>
                            </div>
                          );
                        }

                        return (
                          <div key={p.peerId} className="aspect-video max-h-full">
                            <RemoteVideoTile
                              stream={remote?.stream}
                              rev={remote?.rev ?? 0}
                              fallbackImageUrl={fallback?.dataUrl}
                              webrtcConnected={peerConnStates[p.peerId] === 'connected'}
                              label={p.displayName}
                              micEnabled={p.micEnabled}
                              isScreenSharing={p.screenSharing}
                            />
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            {/* Slim Video Filmstrip beside Whiteboard/Document ONLY when cameras/screens are active */}
            {mainStageMode !== 'video' && hasAnyActiveVideo && (
              <div className="xl:w-44 flex xl:flex-col gap-2 overflow-x-auto xl:overflow-y-auto shrink-0">
                {(camEnabled || screenSharing) && (
                  <div className="w-32 sm:w-40 xl:w-full aspect-video bg-[#111214] border border-white/10 rounded-lg overflow-hidden relative shrink-0 flex items-center justify-center">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`w-full h-full ${
                        screenSharing ? 'object-contain bg-black' : 'object-cover scale-x-[-1]'
                      }`}
                    />
                    <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] flex items-center gap-1">
                      <span>شما</span>
                      {micEnabled ? (
                        <Mic className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <MicOff className="w-3 h-3 text-red-400" />
                      )}
                    </div>
                  </div>
                )}

                {visibleRemoteVideoPeers.map((p) => {
                  const remote = remoteStreams.find((r) => r.peerId === p.peerId);
                  const fallback = fallbackFrames[p.peerId];
                  return (
                    <div key={p.peerId} className="w-32 sm:w-40 xl:w-full aspect-video shrink-0">
                      <RemoteVideoTile
                        stream={remote?.stream}
                        rev={remote?.rev ?? 0}
                        fallbackImageUrl={fallback?.dataUrl}
                        webrtcConnected={peerConnStates[p.peerId] === 'connected'}
                        label={p.displayName}
                        micEnabled={p.micEnabled}
                        isScreenSharing={p.screenSharing}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Audio / Video / Quality Settings Modal */}
      {showMediaModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#22252a] border border-white/15 rounded-xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 text-sm">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-bold text-white">تنظیمات صدا، دوربین و کیفیت</h3>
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
                <label className="block text-xs text-slate-300 mb-1">
                  کیفیت تصویر و مصرف پهنای باند
                </label>
                <select
                  value={bandwidth}
                  onChange={(e) => setBandwidth(e.target.value as BandwidthPreset)}
                  className="w-full bg-[#15171a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="high">کیفیت بالا (HD 720p — پیشنهادی)</option>
                  <option value="balanced">متعادل (480p — مصرف متعادل)</option>
                  <option value="low">مصرف کم (240p — مناسب اینترنت ضعیف)</option>
                  <option value="audio_only">فقط صوتی (بدون تصویر)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">میکروفون</label>
                <select
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                  className="w-full bg-[#15171a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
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
                <label className="block text-xs text-slate-300 mb-1">دوربین</label>
                <select
                  value={selectedCamId}
                  onChange={(e) => setSelectedCamId(e.target.value)}
                  className="w-full bg-[#15171a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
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
                <label className="block text-xs text-slate-300 mb-1">بلندگو / خروجی صدا</label>
                <select
                  value={selectedSpeakerId}
                  onChange={(e) => setSelectedSpeakerId(e.target.value)}
                  className="w-full bg-[#15171a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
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
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg"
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
  muted,
  unlockTick,
  onAutoplayBlocked,
  onAutoplaySucceeded,
}: {
  stream: MediaStream;
  rev: number;
  speakerId: string;
  muted: boolean;
  unlockTick: number;
  onAutoplayBlocked: () => void;
  onAutoplaySucceeded: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const audioOnlyStream = useMemo(() => {
    const tracks = stream.getAudioTracks().filter((t) => t.readyState === 'live');
    return new MediaStream(tracks);
  }, [stream, rev]);

  useEffect(() => {
    const el = audioRef.current as
      | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (!el) return;
    el.muted = muted;
    el.volume = 1;
    if (el.srcObject !== audioOnlyStream) {
      el.srcObject = audioOnlyStream;
    }
    if (speakerId && typeof el.setSinkId === 'function') {
      el.setSinkId(speakerId).catch(() => {});
    }
    if (audioOnlyStream.getAudioTracks().length === 0) return;

    el.play()
      .then(() => {
        onAutoplaySucceeded();
      })
      .catch((err) => {
        if (err && (err.name === 'NotAllowedError' || String(err).includes('NotAllowed'))) {
          onAutoplayBlocked();
        }
      });
  }, [audioOnlyStream, speakerId, muted, unlockTick]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function RemoteVideoTile({
  stream,
  rev,
  fallbackImageUrl,
  webrtcConnected,
  label,
  micEnabled,
  isScreenSharing,
}: {
  stream?: MediaStream;
  rev: number;
  fallbackImageUrl?: string;
  webrtcConnected: boolean;
  label: string;
  micEnabled: boolean;
  isScreenSharing: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const videoOnlyStream = useMemo(() => {
    if (!stream) return null;
    const tracks = stream.getVideoTracks().filter((t) => t.readyState === 'live');
    return tracks.length > 0 ? new MediaStream(tracks) : null;
  }, [stream, rev]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !videoOnlyStream) return;
    if (el.srcObject !== videoOnlyStream) {
      el.srcObject = videoOnlyStream;
    }
    el.play().catch(() => {});
  }, [videoOnlyStream]);

  const hasUnmutedLiveVideo = Boolean(
    webrtcConnected && videoOnlyStream && videoOnlyStream.getVideoTracks().some((t) => !t.muted)
  );
  const showFallbackFrame = Boolean(fallbackImageUrl && !hasUnmutedLiveVideo);

  return (
    <div
      className={`relative w-full h-full bg-[#111214] rounded-xl overflow-hidden flex items-center justify-center min-h-[72px] sm:min-h-[120px] ${
        micEnabled
          ? 'ring-2 ring-emerald-500/80 border border-emerald-400/50'
          : 'border border-white/10'
      }`}
    >
      {showFallbackFrame ? (
        <img
          src={fallbackImageUrl}
          alt={label}
          className={`w-full h-full ${isScreenSharing ? 'object-contain bg-black' : 'object-cover'}`}
        />
      ) : (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`w-full h-full ${isScreenSharing ? 'object-contain bg-black' : 'object-cover'}`}
        />
      )}
      <div className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/75 text-xs text-white flex items-center gap-1.5">
        <span className="truncate max-w-[120px]">{label}</span>
        {micEnabled ? (
          <Volume2 className="w-3 h-3 text-emerald-400 shrink-0" />
        ) : (
          <MicOff className="w-3 h-3 text-slate-400 shrink-0" />
        )}
      </div>
    </div>
  );
}
