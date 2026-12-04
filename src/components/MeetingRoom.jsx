import React, { useState, useEffect, useRef } from 'react';
import { 
  Room, 
  RoomEvent, 
  Track, 
  VideoPresets, 
  ConnectionQuality 
} from 'livekit-client';
import { 
  Mic, 
  MicOff, 
  Video as VideoIcon, 
  VideoOff, 
  Monitor, 
  MonitorX, 
  PhoneOff, 
  MessageSquare, 
  Users, 
  Info, 
  Hand, 
  Smile, 
  Settings, 
  Maximize2, 
  Minimize2, 
  Copy, 
  Check, 
  Send, 
  X, 
  ShieldCheck, 
  Sparkles,
  Pin,
  MoreHorizontal,
  ChevronRight
} from 'lucide-react';
import ParticipantTile from './ParticipantTile';
import { getRoomToken } from '../services/api';
import brandLogo from '../assets/Violet_icon.png';

const EMOJIS = ['👍', '❤️', '👏', '🎉', '😂', '🔥', '😮'];

export default function MeetingRoom({
  roomName,
  userName,
  initialCamera = true,
  initialMic = true,
  avatarUrl = '',
  onLeaveMeeting
}) {
  const [room, setRoom] = useState(null);
  const [connecting, setConnecting] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  
  // Local state
  const [isMicOn, setIsMicOn] = useState(initialMic);
  const [isCameraOn, setIsCameraOn] = useState(initialCamera);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [activeTab, setActiveTab] = useState(null); // 'chat' | 'users' | 'info' | null
  const [pinnedId, setPinnedId] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showReactionsBar, setShowReactionsBar] = useState(false);

  // Participants & Tracks
  const [remoteParticipants, setRemoteParticipants] = useState([]);
  const [activeSpeakers, setActiveSpeakers] = useState([]);
  const [tracksRevision, setTracksRevision] = useState(0);

  // Chat & Reactions
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [floatingReactions, setFloatingReactions] = useState([]);
  const [raisedHands, setRaisedHands] = useState(new Set());
  const [notification, setNotification] = useState(null);

  const chatBottomRef = useRef(null);
  const drawerTabsNavRef = useRef(null);

  // Mobile responsive state & swipeable carousel pagination (4 per page)
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [currentMobilePage, setCurrentMobilePage] = useState(0);
  const mobileCarouselRef = useRef(null);

  useEffect(() => {
    function handleResize() {
      setIsMobile(window.innerWidth < 768);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Auto-scroll active tab into view in drawer header (e.g. when 'More' is clicked on mobile)
  useEffect(() => {
    if (activeTab && drawerTabsNavRef.current) {
      const activeBtn = drawerTabsNavRef.current.querySelector('.drawer-tab-btn.active');
      if (activeBtn) {
        activeBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }
  }, [activeTab]);

  function handleMobileScroll(e) {
    const container = e.target;
    if (container.clientWidth > 0) {
      const pageIndex = Math.round(container.scrollLeft / container.clientWidth);
      setCurrentMobilePage(pageIndex);
    }
  }

  function goToMobilePage(pageIndex) {
    if (mobileCarouselRef.current) {
      mobileCarouselRef.current.scrollTo({
        left: pageIndex * mobileCarouselRef.current.clientWidth,
        behavior: 'smooth'
      });
      setCurrentMobilePage(pageIndex);
    }
  }

  // Show Toast Notification
  function triggerNotification(text) {
    setNotification(text);
    setTimeout(() => {
      setNotification((curr) => (curr === text ? null : curr));
    }, 3500);
  }

  // Connect to LiveKit SFU Room
  useEffect(() => {
    let isCancelled = false;
    let lkRoom = null;

    // Use persistent userId per browser tab to prevent ghost duplicates on reload / remount
    let userId = sessionStorage.getItem('meet_userId');
    if (!userId) {
      userId = 'user_' + Math.random().toString(36).substring(2, 9);
      sessionStorage.setItem('meet_userId', userId);
    }

    async function initRoom() {
      setConnecting(true);
      setConnectionError('');

      try {
        // 1. Fetch token from PHP backend
        const tokenData = await getRoomToken(roomName, userName, userId, avatarUrl);
        if (isCancelled) return;

        const { token, serverUrl } = tokenData;
        if (!token || !serverUrl) {
          throw new Error('Invalid response from token gateway');
        }

        // 2. Initialize LiveKit Room instance
        // adaptiveStream and dynacast disabled so background/incognito tabs never pause video rendering
        lkRoom = new Room({
          adaptiveStream: false,
          dynacast: false,
          stopMicTrackOnMute: false,
          videoCaptureDefaults: {
            resolution: VideoPresets.h720.resolution
          },
          publishDefaults: {
            simulcast: false,
            videoCodec: 'vp8'
          }
        });

        if (isCancelled) {
          lkRoom.disconnect();
          return;
        }

        // Helper to update remote participants list without duplicates or self
        function updateParticipants() {
          if (!lkRoom) return;
          const currentLocalId = lkRoom.localParticipant?.identity;
          const remotes = Array.from(lkRoom.remoteParticipants.values()).filter(
            (p) => p.identity !== currentLocalId
          );
          setRemoteParticipants(remotes);
        }

        const bumpTracks = () => setTracksRevision((r) => r + 1);

        // Remote participant connected/disconnected
        lkRoom.on(RoomEvent.ParticipantConnected, (participant) => {
          updateParticipants();
          bumpTracks();
          triggerNotification(`${participant.name || 'A participant'} joined the meeting`);
        });

        lkRoom.on(RoomEvent.ParticipantDisconnected, (participant) => {
          updateParticipants();
          bumpTracks();
          triggerNotification(`${participant.name || 'A participant'} left the meeting`);
        });

        // Track events - Multi-screen share supported
        lkRoom.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          if (publication.source === Track.Source.ScreenShare) {
            triggerNotification(`${participant.name || 'Participant'} started sharing screen`);
          }
          updateParticipants();
          bumpTracks();
        });

        lkRoom.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
          if (publication.source === Track.Source.ScreenShare) {
            triggerNotification(`${participant.name || 'Participant'} stopped sharing screen`);
            setPinnedId((curr) => {
              if (curr && curr.startsWith('screen-') && curr.includes(participant.identity)) {
                return null;
              }
              return curr;
            });
          }
          updateParticipants();
          bumpTracks();
        });

        lkRoom.on(RoomEvent.LocalTrackPublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) {
            setIsScreenSharing(true);
          }
          bumpTracks();
        });

        lkRoom.on(RoomEvent.LocalTrackUnpublished, (publication) => {
          if (publication.source === Track.Source.ScreenShare) {
            setIsScreenSharing(false);
          }
          bumpTracks();
        });

        lkRoom.on(RoomEvent.TrackPublished, () => {
          updateParticipants();
          bumpTracks();
        });

        lkRoom.on(RoomEvent.TrackUnpublished, () => {
          updateParticipants();
          bumpTracks();
        });

        lkRoom.on(RoomEvent.TrackMuted, () => {
          updateParticipants();
          bumpTracks();
        });

        lkRoom.on(RoomEvent.TrackUnmuted, () => {
          updateParticipants();
          bumpTracks();
        });

        // Active speakers
        lkRoom.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          setActiveSpeakers(speakers.map((s) => s.identity));
        });

        // Data messages (Chat, Hand raise, Emoji reactions)
        lkRoom.on(RoomEvent.DataReceived, (payload, participant) => {
          try {
            const raw = new TextDecoder().decode(payload);
            const data = JSON.parse(raw);

            if (data.type === 'chat') {
              setMessages((prev) => [...prev, data]);
              setActiveTab((curr) => {
                if (curr !== 'chat') {
                  setUnreadChatCount((c) => c + 1);
                }
                return curr;
              });
            } else if (data.type === 'reaction') {
              spawnFloatingEmoji(data.emoji);
            } else if (data.type === 'hand_raise') {
              setRaisedHands((prev) => {
                const updated = new Set(prev);
                if (data.raised) {
                  updated.add(participant.identity);
                  triggerNotification(`✋ ${data.sender} raised their hand`);
                } else {
                  updated.delete(participant.identity);
                }
                return updated;
              });
            }
          } catch (e) {
            console.error('Data message parse error:', e);
          }
        });

        // 3. Connect to SFU
        await lkRoom.connect(serverUrl, token);
        if (isCancelled) {
          lkRoom.disconnect();
          return;
        }

        // 4. Publish initial tracks if enabled
        if (initialCamera) {
          try {
            await lkRoom.localParticipant.setCameraEnabled(true);
            setIsCameraOn(true);
          } catch (e) {
            console.warn('Initial camera enable failed:', e);
            setIsCameraOn(false);
          }
        } else {
          setIsCameraOn(false);
        }

        if (initialMic) {
          try {
            await lkRoom.localParticipant.setMicrophoneEnabled(true);
            setIsMicOn(true);
          } catch (e) {
            console.warn('Initial mic enable failed:', e);
            setIsMicOn(false);
          }
        } else {
          setIsMicOn(false);
        }

        setRoom(lkRoom);
        updateParticipants();
        setConnecting(false);
      } catch (err) {
        if (!isCancelled) {
          console.error('Room connection failure:', err);
          setConnectionError(err.message || 'Could not connect to video server');
          setConnecting(false);
        }
      }
    }

    initRoom();

    return () => {
      isCancelled = true;
      if (lkRoom) {
        lkRoom.localParticipant?.videoTrackPublications.forEach((pub) => {
          if (pub.track) pub.track.stop();
        });
        lkRoom.localParticipant?.audioTrackPublications.forEach((pub) => {
          if (pub.track) pub.track.stop();
        });
        lkRoom.disconnect();
      }
    };
  }, [roomName, userName]);

  // Scroll chat to bottom on new message
  useEffect(() => {
    if (chatBottomRef.current) {
      chatBottomRef.current.scrollTop = chatBottomRef.current.scrollHeight;
    }
  }, [messages, activeTab]);

  // Toggle Microphone
  async function toggleMic() {
    if (!room) return;
    try {
      const nextState = !isMicOn;
      await room.localParticipant.setMicrophoneEnabled(nextState);
      setIsMicOn(nextState);
      setTracksRevision((r) => r + 1);
    } catch (err) {
      console.error('Mic toggle error:', err);
    }
  }

  // Toggle Camera
  async function toggleCamera() {
    if (!room) return;
    try {
      const nextState = !isCameraOn;
      await room.localParticipant.setCameraEnabled(nextState);
      setIsCameraOn(nextState);
      setTracksRevision((r) => r + 1);
    } catch (err) {
      console.error('Camera toggle error:', err);
    }
  }

  // Toggle Screen Sharing (supports concurrent multi-user screen sharing)
  async function toggleScreenShare() {
    if (!room) return;
    try {
      const nextState = !isScreenSharing;
      await room.localParticipant.setScreenShareEnabled(nextState, { audio: true });
      setIsScreenSharing(nextState);
      if (!nextState) {
        setPinnedId((curr) => (curr && curr.startsWith('screen-') ? null : curr));
      }
      setTracksRevision((r) => r + 1);
    } catch (err) {
      console.warn('Screen share cancelled or failed:', err);
      setIsScreenSharing(false);
      setTracksRevision((r) => r + 1);
    }
  }

  // Synchronize local screen sharing with browser's native floating "Stop sharing" bar
  useEffect(() => {
    if (!room?.localParticipant) return;
    let localScreenTrack = null;

    room.localParticipant.videoTrackPublications.forEach((pub) => {
      if (pub.source === Track.Source.ScreenShare && pub.track) {
        localScreenTrack = pub.track;
      }
    });

    if (localScreenTrack) {
      const handleEnded = () => {
        setIsScreenSharing(false);
        setPinnedId((curr) => (curr && curr.startsWith('screen-') ? null : curr));
        setTracksRevision((r) => r + 1);
      };
      localScreenTrack.on('ended', handleEnded);
      return () => {
        localScreenTrack.off('ended', handleEnded);
      };
    }
  }, [room, tracksRevision, isScreenSharing]);

  // Toggle Hand Raise
  function toggleHandRaise() {
    if (!room) return;
    const nextState = !isHandRaised;
    setIsHandRaised(nextState);

    const payload = {
      type: 'hand_raise',
      raised: nextState,
      sender: userName,
      id: room.localParticipant.identity
    };

    setRaisedHands((prev) => {
      const updated = new Set(prev);
      if (nextState) updated.add(room.localParticipant.identity);
      else updated.delete(room.localParticipant.identity);
      return updated;
    });

    const data = new TextEncoder().encode(JSON.stringify(payload));
    room.localParticipant.publishData(data, { reliable: true });
  }

  // Send Floating Emoji Reaction
  function sendReaction(emoji) {
    if (!room) return;
    spawnFloatingEmoji(emoji);
    setShowReactionsBar(false);

    const payload = {
      type: 'reaction',
      emoji,
      sender: userName
    };
    const data = new TextEncoder().encode(JSON.stringify(payload));
    room.localParticipant.publishData(data, { reliable: true });
  }

  function spawnFloatingEmoji(emoji) {
    const id = Date.now() + Math.random();
    const left = Math.floor(20 + Math.random() * 60); // 20% to 80%
    setFloatingReactions((prev) => [...prev, { id, emoji, left }]);

    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2500);
  }

  // Send Chat Message
  function handleSendMessage(e) {
    e.preventDefault();
    if (!chatInput.trim() || !room) return;

    const newMsg = {
      type: 'chat',
      id: Date.now() + Math.random().toString(),
      sender: userName,
      senderId: room.localParticipant.identity,
      text: chatInput.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, newMsg]);
    setChatInput('');

    const data = new TextEncoder().encode(JSON.stringify(newMsg));
    room.localParticipant.publishData(data, { reliable: true });
  }

  // Copy Meeting URL
  function copyMeetingUrl() {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomName}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    triggerNotification('Meeting link copied to clipboard!');
    setTimeout(() => setCopiedLink(false), 2500);
  }



  // Leave Meeting
  function handleLeave() {
    if (room) {
      room.localParticipant?.videoTrackPublications.forEach((pub) => {
        if (pub.track) pub.track.stop();
      });
      room.localParticipant?.audioTrackPublications.forEach((pub) => {
        if (pub.track) pub.track.stop();
      });
      room.disconnect();
    }
    onLeaveMeeting();
  }

  // Consolidate all participants into unified list (local host + remote participants)
  const localItem = {
    participant: room?.localParticipant,
    isLocal: true,
    identity: room?.localParticipant?.identity || 'local-host',
    name: (userName || 'You').slice(0, 25)
  };

  const allParticipants = [
    localItem,
    ...remoteParticipants.map((p) => ({
      participant: p,
      isLocal: false,
      identity: p.identity,
      name: (p.name || p.identity).slice(0, 25)
    }))
  ];

  const allCount = allParticipants.length;
  let gridClass = 'grid-1';
  if (allCount === 2) gridClass = 'grid-2';
  else if (allCount === 3) gridClass = 'grid-3';
  else if (allCount === 4) gridClass = 'grid-4';
  else if (allCount <= 6) gridClass = 'grid-6';
  else gridClass = 'grid-many';

  // Derive all active screen shares across local host and remote participants
  const screenShares = [];
  if (room) {
    // 1. Local participant screen share
    if (room.localParticipant) {
      room.localParticipant.videoTrackPublications.forEach((pub) => {
        if (pub.source === Track.Source.ScreenShare && pub.track && !pub.isMuted) {
          screenShares.push({
            id: `screen-${room.localParticipant.identity}`,
            participant: room.localParticipant,
            track: pub.track,
            ownerName: userName || 'You',
            ownerIdentity: room.localParticipant.identity,
            isLocal: true
          });
        }
      });
    }

    // 2. Remote participants screen shares
    if (room.remoteParticipants) {
      room.remoteParticipants.forEach((p) => {
        p.videoTrackPublications.forEach((pub) => {
          if (pub.source === Track.Source.ScreenShare && pub.track && !pub.isMuted) {
            screenShares.push({
              id: `screen-${p.identity}`,
              participant: p,
              track: pub.track,
              ownerName: p.name || p.identity,
              ownerIdentity: p.identity,
              isLocal: false
            });
          }
        });
      });
    }
  }

  // Determine pinned screen or participant (only valid if they actually exist in the live call)
  const pinnedScreen = pinnedId ? screenShares.find((s) => s.id === pinnedId) : null;
  const pinnedParticipant = pinnedId && !pinnedScreen
    ? (pinnedId === localItem.identity ? localItem : allParticipants.find((p) => p.identity === pinnedId) || null)
    : null;

  // A pin is only valid if the screen or participant is active
  const hasValidPin = !!pinnedScreen || !!pinnedParticipant;

  // Strictly enter spotlight mode ONLY when active screens exist OR an active stream is pinned
  const isSpotlightMode = screenShares.length > 0 || hasValidPin;

  // Split participants into pages of 4 for mobile view when > 4
  const mobilePages = [];
  if (allParticipants.length > 4) {
    for (let i = 0; i < allParticipants.length; i += 4) {
      mobilePages.push(allParticipants.slice(i, i + 4));
    }
  }

  // Determine strip items (remaining screen shares and cameras)
  const stripScreenShares = pinnedScreen
    ? screenShares.filter((s) => s.id !== pinnedId)
    : (pinnedParticipant ? screenShares : []);

  const stripParticipants = pinnedParticipant
    ? allParticipants.filter((p) => p.identity !== pinnedId)
    : allParticipants;

  // Auto-cleanup: If a pinned screen or participant is no longer active in call, clear pinnedId
  useEffect(() => {
    if (pinnedId && !hasValidPin) {
      setPinnedId(null);
    }
  }, [pinnedId, hasValidPin]);

  if (connecting) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '24px',
          padding: '24px'
        }}
      >
        <div className="clay-avatar" style={{ width: '84px', height: '84px' }}>
          <div className="clay-avatar-pulse" />
          <Sparkles size={36} color="#60a5fa" />
        </div>
        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontSize: '24px', marginBottom: '8px' }}>Connecting to room...</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Connecting securely to meeting {roomName}...
          </p>
        </div>
      </div>
    );
  }

  if (connectionError) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '20px',
          padding: '24px'
        }}
      >
        <div className="clay-card-elevated" style={{ maxWidth: '440px', padding: '32px', textAlign: 'center' }}>
          <div
            className="clay-icon-btn clay-btn-danger"
            style={{ width: '56px', height: '56px', margin: '0 auto 20px' }}
          >
            <PhoneOff size={24} />
          </div>
          <h2 style={{ fontSize: '22px', marginBottom: '10px' }}>Connection Failed</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '24px' }}>
            {connectionError}
          </p>
          <button onClick={onLeaveMeeting} className="clay-btn clay-btn-primary" style={{ width: '100%' }}>
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        height: '100dvh',
        maxHeight: '100dvh',
        overflow: 'hidden',
        position: 'relative',
        boxSizing: 'border-box'
      }}
    >
      {/* Toast Notification Alert */}
      {notification && (
        <div
          className="clay-badge clay-badge-blue"
          style={{
            position: 'absolute',
            top: '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 150,
            padding: '10px 20px',
            fontSize: '14px',
            boxShadow: 'var(--clay-shadow-floating)',
            animation: 'fadeIn 0.2s ease'
          }}
        >
          <span>{notification}</span>
        </div>
      )}

      {/* Floating Animated Emojis */}
      {floatingReactions.map((r) => (
        <div
          key={r.id}
          className="floating-reaction"
          style={{ left: `${r.left}%`, bottom: '100px' }}
        >
          {r.emoji}
        </div>
      ))}

      {/* Top Meeting Information Header */}
      <div className="meeting-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <img
            src={brandLogo}
            alt="SyiMeet"
            style={{
              width: '20px',
              height: '20px',
              objectFit: 'contain',
              flexShrink: 0,
              filter: 'drop-shadow(0 2px 4px rgba(108, 92, 231, 0.4))'
            }}
          />
          <h2 style={{ fontSize: '15px', fontWeight: 700, color: '#ffffff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '170px' }}>{roomName}</h2>
          <button
            onClick={copyMeetingUrl}
            className="clay-badge hide-on-mobile"
            style={{ cursor: 'pointer', background: 'transparent' }}
            title="Copy invitation link"
          >
            {copiedLink ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
            <span>{copiedLink ? 'Copied' : 'Copy link'}</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {isHandRaised && (
            <div className="clay-badge clay-badge-blue" style={{ background: 'rgba(56, 119, 255, 0.25)', padding: '4px 10px', fontSize: '12px' }}>
              <Hand size={13} color="#60a5fa" />
              <span>Raised</span>
            </div>
          )}

          <div className="clay-badge clay-badge-emerald" style={{ fontSize: '11px', padding: '4px 10px' }}>
            <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#10b981' }} />
            <span>Secure HD</span>
          </div>


        </div>
      </div>

      {/* Middle Stage & Video Grid + Side Drawer */}
      <div style={{ flex: 1, display: 'flex', position: 'relative', overflow: 'hidden', minHeight: 0, minWidth: 0, boxSizing: 'border-box' }}>
        {/* Main Video Stage */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: 'relative',
            minHeight: 0,
            minWidth: 0,
            boxSizing: 'border-box'
          }}
        >
          {isSpotlightMode ? (
            /* Spotlight Layout (Concurrent Screen Shares or Pinned User) */
            <div className="spotlight-container">
              {/* Spotlight Centerpiece: Single Pinned Item OR Multi-Screen Presentation Grid */}
              <div className="spotlight-main">
                {pinnedScreen ? (
                  /* 1. Specifically Pinned Screen Share */
                  <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
                    <ParticipantTile
                      participant={pinnedScreen.participant}
                      isLocal={pinnedScreen.isLocal}
                      isScreenShare={true}
                      screenTrack={pinnedScreen.track}
                      screenOwnerName={pinnedScreen.ownerName}
                      isPinned={true}
                      onPin={() => setPinnedId(null)}
                      tracksRevision={tracksRevision}
                    />
                  </div>
                ) : pinnedParticipant ? (
                  /* 2. Specifically Pinned Participant Camera */
                  <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
                    <ParticipantTile
                      participant={pinnedParticipant.participant}
                      isLocal={pinnedParticipant.isLocal}
                      isSpeaking={activeSpeakers.includes(pinnedParticipant.identity)}
                      isPinned={true}
                      onPin={() => setPinnedId(null)}
                      tracksRevision={tracksRevision}
                      fallbackAvatarUrl={pinnedParticipant.isLocal ? avatarUrl : ''}
                    />
                  </div>
                ) : screenShares.length > 0 ? (
                  /* 3. All Active Screen Shares Rendered Simultaneously */
                  <div className={`spotlight-screens-grid screens-${Math.min(screenShares.length, 4)}`}>
                    {screenShares.map((screen) => (
                      <div key={screen.id} style={{ width: '100%', height: '100%', minHeight: 0, position: 'relative' }}>
                        <ParticipantTile
                          participant={screen.participant}
                          isLocal={screen.isLocal}
                          isScreenShare={true}
                          screenTrack={screen.track}
                          screenOwnerName={screen.ownerName}
                          isPinned={pinnedId === screen.id}
                          onPin={() => setPinnedId(screen.id === pinnedId ? null : screen.id)}
                          tracksRevision={tracksRevision}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  /* 4. Graceful fallback if no screen shares or pin active */
                  <div style={{ width: '100%', height: '100%', minHeight: 0 }}>
                    <ParticipantTile
                      participant={localItem.participant}
                      isLocal={true}
                      isSpeaking={activeSpeakers.includes(localItem.identity)}
                      isPinned={false}
                      tracksRevision={tracksRevision}
                      fallbackAvatarUrl={avatarUrl}
                    />
                  </div>
                )}
              </div>

              {/* Side Strip of other presentations and participant cameras */}
              <div className="spotlight-strip">
                {/* Secondary screen shares in strip if one is pinned */}
                {stripScreenShares.map((screen) => (
                  <div key={screen.id} className="spotlight-strip-item">
                    <ParticipantTile
                      participant={screen.participant}
                      isLocal={screen.isLocal}
                      isScreenShare={true}
                      screenTrack={screen.track}
                      screenOwnerName={screen.ownerName}
                      isPinned={pinnedId === screen.id}
                      onPin={() => setPinnedId(screen.id === pinnedId ? null : screen.id)}
                      tracksRevision={tracksRevision}
                    />
                  </div>
                ))}

                {/* Participant camera tiles in strip */}
                {stripParticipants.map((p) => (
                  <div key={p.identity} className="spotlight-strip-item">
                    <ParticipantTile
                      participant={p.participant}
                      isLocal={p.isLocal}
                      isSpeaking={activeSpeakers.includes(p.identity)}
                      isPinned={pinnedId === p.identity}
                      onPin={(id) => setPinnedId(id === pinnedId ? null : id)}
                      tracksRevision={tracksRevision}
                      fallbackAvatarUrl={p.isLocal ? avatarUrl : ''}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : isMobile && allCount > 4 ? (
            /* Mobile Paginated Carousel Grid (4 participants per page) */
            <div className="mobile-carousel-container">
              <div
                ref={mobileCarouselRef}
                className="mobile-paged-grid-container"
                onScroll={handleMobileScroll}
              >
                {mobilePages.map((pageParticipants, pageIndex) => (
                  <div key={pageIndex} className="mobile-grid-page">
                    {pageParticipants.map((item) => (
                      <ParticipantTile
                        key={item.identity}
                        participant={item.participant}
                        isLocal={item.isLocal}
                        isSpeaking={activeSpeakers.includes(item.identity)}
                        isPinned={pinnedId === item.identity}
                        onPin={(id) => setPinnedId(id === pinnedId ? null : id)}
                        tracksRevision={tracksRevision}
                        fallbackAvatarUrl={item.isLocal ? avatarUrl : ''}
                      />
                    ))}
                  </div>
                ))}
              </div>
              {/* Floating Page Indicator Dots */}
              {mobilePages.length > 1 && (
                <div className="mobile-page-indicator">
                  {mobilePages.map((_, idx) => (
                    <button
                      key={idx}
                      className={`page-dot ${currentMobilePage === idx ? 'active' : ''}`}
                      onClick={() => goToMobilePage(idx)}
                      aria-label={`Go to page ${idx + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : allCount === 1 ? (
            /* Solo 1-Participant Cinematic Full View */
            <div className="meeting-grid-container grid-1">
              <div className="solo-tile-container">
                <ParticipantTile
                  participant={localItem.participant}
                  isLocal={true}
                  isSpeaking={activeSpeakers.includes(localItem.identity)}
                  isPinned={pinnedId === localItem.identity}
                  onPin={(id) => setPinnedId(id === pinnedId ? null : id)}
                  tracksRevision={tracksRevision}
                  fallbackAvatarUrl={avatarUrl}
                />
              </div>
            </div>
          ) : allCount === 3 ? (
            /* 3-Participant Layout: 2 on top row, 3rd centered horizontally on bottom row */
            <div className="meeting-grid-container grid-3">
              {allParticipants.map((item, idx) => (
                <div key={item.identity} className={`grid-3-item item-${idx + 1}`}>
                  <ParticipantTile
                    participant={item.participant}
                    isLocal={item.isLocal}
                    isSpeaking={activeSpeakers.includes(item.identity)}
                    isPinned={pinnedId === item.identity}
                    onPin={(id) => setPinnedId(id === pinnedId ? null : id)}
                    tracksRevision={tracksRevision}
                    fallbackAvatarUrl={item.isLocal ? avatarUrl : ''}
                  />
                </div>
              ))}
            </div>
          ) : (
            /* Dynamic Grid Layout (2 participants split, 4 participants 2x2, 5/6 participants, etc.) */
            <div className={`meeting-grid-container ${gridClass}`}>
              {allParticipants.map((item) => (
                <ParticipantTile
                  key={item.identity}
                  participant={item.participant}
                  isLocal={item.isLocal}
                  isSpeaking={activeSpeakers.includes(item.identity)}
                  isPinned={pinnedId === item.identity}
                  onPin={(id) => setPinnedId(id === pinnedId ? null : id)}
                  tracksRevision={tracksRevision}
                  fallbackAvatarUrl={item.isLocal ? avatarUrl : ''}
                />
              ))}
            </div>
          )}
        </div>

        {/* Slide-out Clay Drawer (Chat, Participants, Meeting Info) */}
        {activeTab && (
          <>
            <div className="drawer-backdrop-mobile" onClick={() => setActiveTab(null)} />
            <div className="clay-drawer">
              <div className="mobile-sheet-handle" />
              {/* Drawer Header Bar: Scrollable Tabs Nav + Pinned Close Button */}
              <div className="drawer-header-bar">
                <div className="drawer-tabs-nav" ref={drawerTabsNavRef}>
                  <button
                    onClick={() => {
                      setActiveTab('chat');
                      setUnreadChatCount(0);
                    }}
                    className={`drawer-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
                  >
                    <MessageSquare size={15} />
                    <span>Chat</span>
                    {unreadChatCount > 0 && (
                      <span className="drawer-tab-badge">{unreadChatCount}</span>
                    )}
                  </button>

                  <button
                    onClick={() => setActiveTab('users')}
                    className={`drawer-tab-btn ${activeTab === 'users' ? 'active' : ''}`}
                  >
                    <Users size={15} />
                    <span>People ({1 + remoteParticipants.length})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('info')}
                    className={`drawer-tab-btn ${activeTab === 'info' ? 'active' : ''}`}
                  >
                    <Info size={15} />
                    <span>Details</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('more')}
                    className={`drawer-tab-btn ${activeTab === 'more' ? 'active' : ''} hide-on-desktop`}
                  >
                    <MoreHorizontal size={15} />
                    <span>More</span>
                  </button>
                </div>

                <button
                  onClick={() => setActiveTab(null)}
                  className="drawer-close-btn"
                  title="Close"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

            {/* Tab 1: Chat */}
            {activeTab === 'chat' && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                <div ref={chatBottomRef} className="chat-messages-area">
                  {messages.length === 0 ? (
                    <div style={{ textAlign: 'center', color: 'var(--text-dim)', marginTop: '40px' }}>
                      <MessageSquare size={32} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
                      <p>No messages yet.</p>
                      <p style={{ fontSize: '12px' }}>Send a message to everyone in the call.</p>
                    </div>
                  ) : (
                    messages.map((m) => {
                      const isOwn = m.senderId === room?.localParticipant?.identity;
                      return (
                        <div
                          key={m.id}
                          className={`chat-bubble-clay ${
                            isOwn ? 'chat-bubble-outgoing' : 'chat-bubble-incoming'
                          }`}
                        >
                          <div
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              marginBottom: '2px',
                              opacity: 0.8
                            }}
                          >
                            {isOwn ? 'You' : m.sender} • {m.time}
                          </div>
                          <div>{m.text}</div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Chat Send Input Box */}
                <form
                  onSubmit={handleSendMessage}
                  style={{
                    padding: '16px',
                    borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    gap: '10px'
                  }}
                >
                  <input
                    type="text"
                    placeholder="Send a message..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="clay-input"
                    style={{ padding: '10px 16px', fontSize: '14px' }}
                  />
                  <button
                    type="submit"
                    className="clay-icon-btn clay-btn-primary"
                    style={{ width: '44px', height: '44px' }}
                    disabled={!chatInput.trim()}
                  >
                    <Send size={18} />
                  </button>
                </form>
              </div>
            )}

            {/* Tab 2: Participants */}
            {activeTab === 'users' && (
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {/* Local User */}
                  <div
                    className="clay-card-subtle"
                    style={{
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div
                        className="clay-avatar"
                        style={{ width: '36px', height: '36px', fontSize: '14px' }}
                      >
                        {userName[0]?.toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '14px' }}>
                          {userName} (You)
                        </div>
                        <div style={{ fontSize: '12px', color: '#60a5fa' }}>Host / Presenter</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <div
                        className="tile-icon-badge"
                        style={{
                          width: '28px',
                          height: '28px',
                          color: isMicOn ? '#10b981' : '#f43f5e'
                        }}
                      >
                        {isMicOn ? <Mic size={13} /> : <MicOff size={13} />}
                      </div>
                    </div>
                  </div>

                  {/* Remote Users */}
                  {remoteParticipants.map((p) => (
                    <div
                      key={p.identity}
                      className="clay-card-subtle"
                      style={{
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div
                          className="clay-avatar"
                          style={{ width: '36px', height: '36px', fontSize: '14px' }}
                        >
                          {(p.name || 'P')[0]?.toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '14px' }}>
                            {p.name || p.identity}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                            Participant
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <button
                          onClick={() => setPinnedId(pinnedId === p.identity ? null : p.identity)}
                          className="clay-icon-btn clay-btn-dark"
                          style={{ width: '28px', height: '28px' }}
                          title={pinnedId === p.identity ? 'Unpin' : 'Pin'}
                        >
                          <Pin size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 3: Meeting Information */}
            {activeTab === 'info' && (
              <div style={{ flex: 1, padding: '20px', overflowY: 'auto' }}>
                <h3 style={{ fontSize: '16px', marginBottom: '16px' }}>Meeting Details</h3>

                <div className="clay-card-subtle" style={{ padding: '16px', marginBottom: '16px' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginBottom: '4px' }}>
                    Room Code
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '16px', color: '#60a5fa' }}>
                    {roomName}
                  </div>
                </div>

                <div className="clay-card-subtle" style={{ padding: '16px', marginBottom: '20px' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-dim)', marginBottom: '6px' }}>
                    Invitation Link
                  </div>
                  <div
                    style={{
                      fontSize: '13px',
                      color: 'var(--text-main)',
                      wordBreak: 'break-all',
                      marginBottom: '12px'
                    }}
                  >
                    {`${window.location.origin}${window.location.pathname}?room=${roomName}`}
                  </div>
                  <button
                    onClick={copyMeetingUrl}
                    className="clay-btn clay-btn-primary"
                    style={{ width: '100%', padding: '10px' }}
                  >
                    {copiedLink ? <Check size={16} /> : <Copy size={16} />}
                    <span>{copiedLink ? 'Link Copied!' : 'Copy Share Link'}</span>
                  </button>
                </div>

                <div
                  style={{
                    padding: '14px',
                    borderRadius: '14px',
                    background: 'rgba(56, 119, 255, 0.08)',
                    border: '1px solid rgba(56, 119, 255, 0.2)',
                    fontSize: '12px',
                    color: 'var(--text-muted)'
                  }}
                >
                  <ShieldCheck size={16} color="#60a5fa" style={{ marginBottom: '6px' }} />
                  <div>
                    Your meeting is protected with end-to-end encryption. Only people with this invitation link can join your conversation.
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: More Actions (Mobile Sheet) */}
            {activeTab === 'more' && (
              <div style={{ flex: 1, padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 2px', color: '#ffffff' }}>Quick Actions</h3>

                {/* Emojis Reaction Quick Bar */}
                <div className="clay-card-subtle" style={{ padding: '14px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '10px' }}>
                    Send Reaction
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center' }}>
                    {EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => {
                          sendReaction(emoji);
                          setActiveTab(null);
                        }}
                        style={{
                          fontSize: '26px',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: '6px',
                          borderRadius: '50%',
                          transition: 'transform 0.15s ease'
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Screen Share Card */}
                <button
                  onClick={() => {
                    toggleScreenShare();
                    setActiveTab(null);
                  }}
                  className="clay-card-subtle"
                  style={{
                    padding: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    background: isScreenSharing ? 'rgba(16, 185, 129, 0.12)' : 'var(--clay-bg-surface)',
                    border: isScreenSharing ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.08)',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      className="clay-avatar"
                      style={{
                        width: '38px',
                        height: '38px',
                        background: isScreenSharing ? 'rgba(16, 185, 129, 0.2)' : 'rgba(56, 119, 255, 0.15)'
                      }}
                    >
                      <Monitor size={18} color={isScreenSharing ? '#10b981' : '#60a5fa'} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#ffffff' }}>
                        {isScreenSharing ? 'Stop Screen Sharing' : 'Share Screen'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {isScreenSharing ? 'You are sharing your screen' : 'Present your screen to everyone'}
                      </div>
                    </div>
                  </div>
                </button>

                {/* People / Participants Card */}
                <button
                  onClick={() => setActiveTab('users')}
                  className="clay-card-subtle"
                  style={{
                    padding: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      className="clay-avatar"
                      style={{ width: '38px', height: '38px', background: 'rgba(56, 119, 255, 0.15)' }}
                    >
                      <Users size={18} color="#60a5fa" />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#ffffff' }}>
                        Participants
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {1 + remoteParticipants.length} people in this call
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={18} color="var(--text-muted)" />
                </button>

                {/* Meeting Info Card */}
                <button
                  onClick={() => setActiveTab('info')}
                  className="clay-card-subtle"
                  style={{
                    padding: '14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div
                      className="clay-avatar"
                      style={{ width: '38px', height: '38px', background: 'rgba(56, 119, 255, 0.15)' }}
                    >
                      <Info size={18} color="#60a5fa" />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px', color: '#ffffff' }}>
                        Meeting Details
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        Room: {roomName} • Copy link
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={18} color="var(--text-muted)" />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>

      {/* Floating Bottom Clay Controls Dock */}
      <div className="meeting-bottom-bar">
        {/* Animated Emoji Reaction Selector Bar */}
        {showReactionsBar && (
          <div
            className="clay-card-elevated"
            style={{
              position: 'absolute',
              bottom: '76px',
              display: 'flex',
              gap: '8px',
              padding: '10px 16px',
              borderRadius: '999px',
              zIndex: 110,
              boxShadow: 'var(--clay-shadow-floating)'
            }}
          >
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                onClick={() => sendReaction(emoji)}
                style={{
                  fontSize: '24px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px',
                  borderRadius: '50%',
                  transition: 'transform 0.15s ease'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.35)')}
                onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <div className="clay-dock">
          {/* Microphone */}
          <button
            onClick={toggleMic}
            className={`clay-icon-btn ${isMicOn ? 'clay-btn-dark' : 'clay-btn-danger'}`}
            title={isMicOn ? 'Turn microphone off' : 'Turn microphone on'}
          >
            {isMicOn ? <Mic size={20} color="#10b981" /> : <MicOff size={20} color="#ffffff" />}
          </button>

          {/* Camera */}
          <button
            onClick={toggleCamera}
            className={`clay-icon-btn ${isCameraOn ? 'clay-btn-dark' : 'clay-btn-danger'}`}
            title={isCameraOn ? 'Turn camera off' : 'Turn camera on'}
          >
            {isCameraOn ? <VideoIcon size={20} color="#60a5fa" /> : <VideoOff size={20} color="#ffffff" />}
          </button>

          {/* Screen Share (Desktop only) */}
          <button
            onClick={toggleScreenShare}
            className={`clay-icon-btn ${isScreenSharing ? 'clay-btn-success' : 'clay-btn-dark'} hide-on-mobile`}
            title={isScreenSharing ? 'Stop sharing screen' : 'Share your screen'}
          >
            <Monitor size={20} color={isScreenSharing ? '#ffffff' : '#94a3b8'} />
          </button>

          {/* Hand Raise */}
          <button
            onClick={toggleHandRaise}
            className={`clay-icon-btn ${isHandRaised ? 'clay-btn-blue' : 'clay-btn-dark'}`}
            style={isHandRaised ? { background: '#2563eb' } : {}}
            title={isHandRaised ? 'Lower hand' : 'Raise hand'}
          >
            <Hand size={20} color={isHandRaised ? '#ffffff' : '#94a3b8'} />
          </button>

          {/* Emoji Reactions (Desktop only) */}
          <button
            onClick={() => setShowReactionsBar(!showReactionsBar)}
            className="clay-icon-btn clay-btn-dark hide-on-mobile"
            title="Send reaction"
          >
            <Smile size={20} color="#f59e0b" />
          </button>

          {/* Chat Toggle */}
          <button
            onClick={() => {
              setActiveTab(activeTab === 'chat' ? null : 'chat');
              setUnreadChatCount(0);
            }}
            className={`clay-icon-btn ${activeTab === 'chat' ? 'clay-btn-primary' : 'clay-btn-dark'}`}
            style={{ position: 'relative' }}
            title="In-call messages"
          >
            <MessageSquare size={20} />
            {unreadChatCount > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '-3px',
                  right: '-3px',
                  background: '#ef4444',
                  color: '#fff',
                  borderRadius: '50%',
                  width: '18px',
                  height: '18px',
                  fontSize: '10px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 5px rgba(0,0,0,0.5)'
                }}
              >
                {unreadChatCount}
              </span>
            )}
          </button>

          {/* Participants Toggle (Desktop only) */}
          <button
            onClick={() => setActiveTab(activeTab === 'users' ? null : 'users')}
            className={`clay-icon-btn ${activeTab === 'users' ? 'clay-btn-primary' : 'clay-btn-dark'} hide-on-mobile`}
            title="Participants"
          >
            <Users size={20} />
          </button>

          {/* Meeting Info Toggle (Desktop only) */}
          <button
            onClick={() => setActiveTab(activeTab === 'info' ? null : 'info')}
            className={`clay-icon-btn ${activeTab === 'info' ? 'clay-btn-primary' : 'clay-btn-dark'} hide-on-mobile`}
            title="Meeting details"
          >
            <Info size={20} />
          </button>

          {/* More Options Toggle (Mobile only) */}
          <button
            onClick={() => setActiveTab(activeTab === 'more' ? null : 'more')}
            className={`clay-icon-btn ${activeTab === 'more' ? 'clay-btn-primary' : 'clay-btn-dark'} hide-on-desktop`}
            title="More options"
          >
            <MoreHorizontal size={20} />
          </button>

          {/* Red Action Button: Acts as 'Stop Sharing' when sharing screen; reverts to 'Leave' otherwise */}
          <button
            onClick={isScreenSharing ? toggleScreenShare : handleLeave}
            className="clay-btn clay-btn-danger hide-on-mobile"
            style={{ padding: '12px 22px' }}
            title={isScreenSharing ? 'Stop sharing screen' : 'Leave call'}
          >
            {isScreenSharing ? <MonitorX size={20} /> : <PhoneOff size={20} />}
            <span>{isScreenSharing ? 'Stop Sharing' : 'Leave'}</span>
          </button>

          {/* Mobile Red Action Button: Monitor with cross icon when sharing, phone off icon when normal */}
          <button
            onClick={isScreenSharing ? toggleScreenShare : handleLeave}
            className="clay-icon-btn clay-btn-danger hide-on-desktop"
            style={{ width: '42px', height: '42px' }}
            title={isScreenSharing ? 'Stop sharing screen' : 'Leave call'}
          >
            {isScreenSharing ? <MonitorX size={18} /> : <PhoneOff size={18} />}
          </button>
        </div>
      </div>
    </div>
  );
}
