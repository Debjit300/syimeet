import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, Pin, PinOff, Monitor, User, FlipHorizontal, Maximize2, Minimize2, MoreVertical, X } from 'lucide-react';
import { Track } from 'livekit-client';

export default function ParticipantTile({
  participant,
  isLocal = false,
  isSpeaking = false,
  isPinned = false,
  onPin,
  isScreenShare = false,
  screenTrack = null,
  screenOwnerName = '',
  tracksRevision = 0,
  defaultMirrored = true,
  fallbackAvatarUrl = ''
}) {
  const tileContainerRef = useRef(null);
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const [videoTrack, setVideoTrack] = useState(null);
  const [audioTrack, setAudioTrack] = useState(null);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isMicOn, setIsMicOn] = useState(false);
  // Local webcam is mirrored by default like Google Meet / Zoom; remote users are unmirrored
  const [isMirrored, setIsMirrored] = useState(isLocal && !isScreenShare ? defaultMirrored : false);
  const [isTileFullscreen, setIsTileFullscreen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Synchronize fullscreen state with browser Fullscreen API
  useEffect(() => {
    function handleFullscreenChange() {
      const isFs =
        document.fullscreenElement === tileContainerRef.current ||
        document.webkitFullscreenElement === tileContainerRef.current;
      setIsTileFullscreen(!!isFs);
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Individual Fullscreen Toggle for this specific video or screen share tile
  async function toggleTileFullscreen(e) {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const elem = tileContainerRef.current;
    if (!elem) return;

    try {
      const isCurrentFs =
        document.fullscreenElement === elem ||
        document.webkitFullscreenElement === elem;

      if (!isCurrentFs) {
        if (elem.requestFullscreen) {
          await elem.requestFullscreen();
        } else if (elem.webkitRequestFullscreen) {
          await elem.webkitRequestFullscreen();
        } else if (elem.msRequestFullscreen) {
          await elem.msRequestFullscreen();
        } else if (videoRef.current && videoRef.current.webkitEnterFullscreen) {
          // iOS Safari video fallback
          videoRef.current.webkitEnterFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        } else if (document.msExitFullscreen) {
          await document.msExitFullscreen();
        }
      }
    } catch (err) {
      console.warn('Tile fullscreen toggle warning:', err);
    }
  }

  // Monitor and synchronize tracks
  useEffect(() => {
    if (!participant) return;

    function syncTracks() {
      if (isScreenShare) {
        setVideoTrack(screenTrack);
        setIsCameraOn(!!screenTrack);
        return;
      }

      let camTrack = null;
      let micTrack = null;

      if (participant.videoTrackPublications) {
        participant.videoTrackPublications.forEach((pub) => {
          if (pub.source === Track.Source.Camera) {
            if (!pub.isSubscribed && typeof pub.setSubscribed === 'function') {
              pub.setSubscribed(true);
            }
            if (pub.track && !pub.isMuted) {
              camTrack = pub.track;
            }
          }
        });
      }

      if (participant.audioTrackPublications) {
        participant.audioTrackPublications.forEach((pub) => {
          if (pub.source === Track.Source.Microphone && pub.track) {
            micTrack = pub.track;
          }
        });
      }

      setVideoTrack(camTrack);
      setIsCameraOn(!!camTrack);
      setAudioTrack(micTrack);
      setIsMicOn(participant.isMicrophoneEnabled ?? false);
    }

    syncTracks();

    // Listen to ALL relevant track subscription and publication events on participant
    const onTrackSubscribed = () => syncTracks();
    const onTrackUnsubscribed = () => syncTracks();
    const onTrackPublished = () => syncTracks();
    const onTrackUnpublished = () => syncTracks();
    const onTrackMuted = () => syncTracks();
    const onTrackUnmuted = () => syncTracks();
    const onIsSpeakingChanged = () => syncTracks();

    participant.on('trackSubscribed', onTrackSubscribed);
    participant.on('trackUnsubscribed', onTrackUnsubscribed);
    participant.on('trackPublished', onTrackPublished);
    participant.on('trackUnpublished', onTrackUnpublished);
    participant.on('trackMuted', onTrackMuted);
    participant.on('trackUnmuted', onTrackUnmuted);
    participant.on('isSpeakingChanged', onIsSpeakingChanged);

    return () => {
      participant.off('trackSubscribed', onTrackSubscribed);
      participant.off('trackUnsubscribed', onTrackUnsubscribed);
      participant.off('trackPublished', onTrackPublished);
      participant.off('trackUnpublished', onTrackUnpublished);
      participant.off('trackMuted', onTrackMuted);
      participant.off('trackUnmuted', onTrackUnmuted);
      participant.off('isSpeakingChanged', onIsSpeakingChanged);
    };
  }, [participant, isScreenShare, screenTrack, tracksRevision]);

  // Video track attachment (videoRef is always mounted so attachment is instant and reliable)
  useEffect(() => {
    const videoEl = videoRef.current;
    if (videoTrack && videoEl) {
      videoTrack.attach(videoEl);
      videoEl.play().catch(() => {});

      const ensurePlaying = () => {
        if (videoTrack && videoEl.paused) {
          videoEl.play().catch(() => {});
        }
      };

      videoEl.addEventListener('pause', ensurePlaying);
      videoEl.addEventListener('suspend', ensurePlaying);
      videoEl.addEventListener('stalled', ensurePlaying);

      return () => {
        videoEl.removeEventListener('pause', ensurePlaying);
        videoEl.removeEventListener('suspend', ensurePlaying);
        videoEl.removeEventListener('stalled', ensurePlaying);
        videoTrack.detach(videoEl);
      };
    }
  }, [videoTrack]);

  // Remote audio track attachment
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!isLocal && audioTrack && audioEl) {
      audioTrack.attach(audioEl);
      audioEl.play().catch(() => {});
      return () => {
        audioTrack.detach(audioEl);
      };
    }
  }, [audioTrack, isLocal]);

  const rawName = participant?.name || participant?.identity || 'Participant';
  const name = rawName.slice(0, 25);
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  // Extract avatar URL from LiveKit participant metadata or local fallback
  let avatarUrl = fallbackAvatarUrl || '';
  if (!avatarUrl && participant?.metadata) {
    try {
      const meta = typeof participant.metadata === 'string' ? JSON.parse(participant.metadata) : participant.metadata;
      if (meta && meta.avatar) {
        avatarUrl = meta.avatar;
      }
    } catch (e) {
      // metadata was not valid JSON
    }
  }

  return (
    <div
      ref={tileContainerRef}
      className={`participant-tile ${isSpeaking ? 'speaking' : ''} ${
        isScreenShare ? 'screen-share' : ''
      } ${isTileFullscreen ? 'tile-fullscreen' : ''}`}
      style={{ position: 'relative', width: '100%', height: '100%' }}
    >
      {/* Remote Audio Player */}
      {!isLocal && <audio ref={audioRef} autoPlay />}

      {/* Video element always mounted in DOM to prevent ref race conditions. Always muted=true so Chrome never pauses background playback */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={true}
        className={isMirrored ? 'video-mirrored' : ''}
        style={{
          display: videoTrack ? 'block' : 'none',
          width: '100%',
          height: '100%',
          objectFit: isScreenShare ? 'contain' : 'cover'
        }}
      />

      {/* Dark Clay Avatar Fallback when Camera is Off */}
      {!videoTrack && (
        <div className="clay-avatar" style={{ overflow: 'hidden', position: 'relative' }}>
          {isSpeaking && <div className="clay-avatar-pulse" />}
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              style={{
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                objectFit: 'cover'
              }}
              onError={(e) => {
                e.target.style.display = 'none';
                if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
              }}
            />
          ) : null}
          <span style={{ display: avatarUrl ? 'none' : 'flex' }}>
            {initials || <User size={36} />}
          </span>
        </div>
      )}

      {/* Mobile 3-Dot Options Trigger (Discreet 28px pill in top right corner) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsMenuOpen(true);
        }}
        className="tile-mobile-menu-btn"
        title="More tile options"
        aria-label="More tile options"
      >
        <MoreVertical size={14} />
      </button>

      {/* Desktop Hover Controls (Mirror toggle for local, Pin for all, Fullscreen for all) */}
      <div className="tile-hover-controls tile-desktop-controls">
        {/* Mirror toggle for local webcam only */}
        {isLocal && !isScreenShare && (
          <button
            onClick={() => setIsMirrored(!isMirrored)}
            className="clay-icon-btn clay-btn-dark"
            style={{ width: '38px', height: '38px' }}
            title={isMirrored ? 'Disable Mirror View (Normal)' : 'Enable Mirror View (Selfie)'}
          >
            <FlipHorizontal size={16} />
          </button>
        )}

        {/* Pin button (if onPin provided) */}
        {onPin && (
          <button
            onClick={() => onPin(participant?.identity || 'tile', isScreenShare)}
            className="clay-icon-btn clay-btn-dark"
            style={{ width: '38px', height: '38px' }}
            title={isPinned ? 'Unpin' : 'Pin to spotlight'}
          >
            {isPinned ? <PinOff size={16} color="#60a5fa" /> : <Pin size={16} />}
          </button>
        )}

        {/* Dedicated Fullscreen Toggle for this specific camera or screen share */}
        <button
          onClick={toggleTileFullscreen}
          className="clay-icon-btn clay-btn-dark"
          style={{ width: '38px', height: '38px' }}
          title={isTileFullscreen ? 'Exit Fullscreen' : (isScreenShare ? 'Fullscreen Screen Share' : 'Fullscreen Video')}
        >
          {isTileFullscreen ? <Minimize2 size={16} color="#60a5fa" /> : <Maximize2 size={16} />}
        </button>
      </div>

      {/* Mobile Tile Actions Bottom Sheet Portal */}
      {isMenuOpen && typeof document !== 'undefined' && createPortal(
        <>
          <div
            className="tile-action-backdrop"
            onClick={(e) => {
              e.stopPropagation();
              setIsMenuOpen(false);
            }}
          />
          <div
            className="tile-action-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="tile-action-sheet-handle" />
            <div className="tile-action-sheet-header">
              <div className="tile-action-sheet-title">
                {isScreenShare
                  ? (screenOwnerName ? `Presenting: ${screenOwnerName}` : `${name} (Screen)`)
                  : `${name} ${isLocal ? '(You)' : ''}`
                }
              </div>
              <button
                type="button"
                className="drawer-close-btn"
                onClick={() => setIsMenuOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="tile-action-sheet-body">
              {/* Pin to Spotlight Option */}
              {onPin && (
                <button
                  type="button"
                  className="tile-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPin(participant?.identity || 'tile', isScreenShare);
                    setIsMenuOpen(false);
                  }}
                >
                  <div className="tile-action-icon">
                    {isPinned ? <PinOff size={18} color="#60a5fa" /> : <Pin size={18} />}
                  </div>
                  <div className="tile-action-label">
                    <span>{isPinned ? 'Unpin from spotlight' : 'Pin to spotlight'}</span>
                    <small>{isPinned ? 'Return to normal meeting grid' : 'Focus this stream as center stage'}</small>
                  </div>
                </button>
              )}

              {/* Fullscreen Option */}
              <button
                type="button"
                className="tile-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleTileFullscreen(e);
                  setIsMenuOpen(false);
                }}
              >
                <div className="tile-action-icon">
                  {isTileFullscreen ? <Minimize2 size={18} color="#60a5fa" /> : <Maximize2 size={18} />}
                </div>
                <div className="tile-action-label">
                  <span>{isTileFullscreen ? 'Exit Fullscreen' : (isScreenShare ? 'Fullscreen Presentation' : 'Fullscreen Video')}</span>
                  <small>{isTileFullscreen ? 'Return to regular layout' : 'Expand stream to full device screen'}</small>
                </div>
              </button>

              {/* Flip Camera Mirror Option (Local webcam only) */}
              {isLocal && !isScreenShare && (
                <button
                  type="button"
                  className="tile-action-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMirrored(!isMirrored);
                    setIsMenuOpen(false);
                  }}
                >
                  <div className="tile-action-icon">
                    <FlipHorizontal size={18} />
                  </div>
                  <div className="tile-action-label">
                    <span>{isMirrored ? 'Normal Camera View' : 'Mirror Camera View (Selfie)'}</span>
                    <small>{isMirrored ? 'Display camera as others see you' : 'Flip camera preview horizontally'}</small>
                  </div>
                </button>
              )}
            </div>

            <button
              type="button"
              className="tile-action-cancel-btn"
              onClick={() => setIsMenuOpen(false)}
            >
              Cancel
            </button>
          </div>
        </>,
        document.body
      )}

      {/* Bottom Information Overlay */}
      <div className="tile-overlay-bottom">
        <div
          className="tile-name-badge"
          title={
            isScreenShare
              ? (screenOwnerName ? `Presenting: ${screenOwnerName}` : `${name} (Screen)`)
              : `${name} ${isLocal ? '(You)' : ''}`
          }
        >
          {isScreenShare && <Monitor size={14} style={{ color: '#3877ff', flexShrink: 0 }} />}
          <span className="tile-name-text">
            {isScreenShare
              ? (screenOwnerName ? `Presenting: ${screenOwnerName}` : `${name} (Screen)`)
              : `${name} ${isLocal ? '(You)' : ''}`
            }
          </span>
        </div>

        <div className="tile-status-icons">
          {!isScreenShare && (
            <div
              className="tile-icon-badge"
              style={{
                color: isMicOn ? '#10b981' : '#f43f5e',
                background: isMicOn
                  ? 'rgba(16, 185, 129, 0.15)'
                  : 'rgba(244, 63, 94, 0.15)',
                borderColor: isMicOn
                  ? 'rgba(16, 185, 129, 0.3)'
                  : 'rgba(244, 63, 94, 0.3)'
              }}
              title={isMicOn ? 'Microphone on' : 'Microphone muted'}
            >
              {isMicOn ? <Mic size={14} /> : <MicOff size={14} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
