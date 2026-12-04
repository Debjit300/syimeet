import React, { useState, useEffect, useRef } from 'react';
import { 
  Camera, 
  CameraOff, 
  Mic, 
  MicOff, 
  User, 
  ArrowLeft, 
  Copy, 
  Check, 
  Sparkles, 
  Settings,
  Volume2,
  AlertCircle
} from 'lucide-react';

export default function PreJoinLobby({
  roomName,
  initialUserName = '',
  currentUser = null,
  onJoin,
  onBack
}) {
  const [userName, setUserName] = useState(() => {
    const defaultName = currentUser?.full_name || currentUser?.username || initialUserName || localStorage.getItem('meet_userName') || '';
    return defaultName ? defaultName.slice(0, 25) : 'Participant ' + Math.floor(100 + Math.random() * 900);
  });

  // Sync username if currentUser loads asynchronously
  useEffect(() => {
    if (currentUser && !initialUserName) {
      const name = currentUser.full_name || currentUser.username || '';
      if (name) setUserName(name.slice(0, 25));
    }
  }, [currentUser, initialUserName]);
  const [nameError, setNameError] = useState('');
  const [isCameraEnabled, setIsCameraEnabled] = useState(true);
  const [isMicEnabled, setIsMicEnabled] = useState(true);
  const [localStream, setLocalStream] = useState(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [copied, setCopied] = useState(false);
  const [mediaError, setMediaError] = useState('');

  const videoPreviewRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const animFrameRef = useRef(null);

  // Initialize camera and mic preview
  useEffect(() => {
    let stream = null;

    async function startPreview() {
      try {
        setMediaError('');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true }
        });

        setLocalStream(stream);

        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
        }

        // Setup audio analyzer for volume meter
        try {
          const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          audioContextRef.current = audioCtx;
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 64;
          analyserRef.current = analyser;

          const source = audioCtx.createMediaStreamSource(stream);
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          function checkVolume() {
            if (!analyserRef.current) return;
            analyserRef.current.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            const average = sum / dataArray.length;
            setAudioLevel(Math.min(100, Math.round((average / 128) * 100)));
            animFrameRef.current = requestAnimationFrame(checkVolume);
          }
          checkVolume();
        } catch (e) {
          console.warn('AudioContext visualization note:', e);
        }
      } catch (err) {
        console.warn('Media preview error:', err);
        setMediaError('Camera or microphone access denied or not available. You can still join as listener.');
        setIsCameraEnabled(false);
        setIsMicEnabled(false);
      }
    }

    startPreview();

    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Keep video preview srcObject synchronized whenever stream or camera state changes
  useEffect(() => {
    const el = videoPreviewRef.current;
    if (el && localStream && isCameraEnabled && !mediaError) {
      if (el.srcObject !== localStream) {
        el.srcObject = localStream;
      }
      el.play().catch(() => {});
    }
  }, [localStream, isCameraEnabled, mediaError]);

  // Handle camera toggle
  async function toggleCamera() {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        const nextState = !isCameraEnabled;
        videoTrack.enabled = nextState;
        setIsCameraEnabled(nextState);
        if (nextState && videoPreviewRef.current) {
          if (videoPreviewRef.current.srcObject !== localStream) {
            videoPreviewRef.current.srcObject = localStream;
          }
          videoPreviewRef.current.play().catch(() => {});
        }
      } else {
        // Track was missing or ended, acquire new video track
        try {
          const newStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } }
          });
          const newTrack = newStream.getVideoTracks()[0];
          localStream.addTrack(newTrack);
          setIsCameraEnabled(true);
        } catch (err) {
          console.error('Camera re-acquisition error:', err);
        }
      }
    } else {
      setIsCameraEnabled(!isCameraEnabled);
    }
  }

  // Handle mic toggle
  function toggleMic() {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        const nextState = !isMicEnabled;
        audioTrack.enabled = nextState;
        setIsMicEnabled(nextState);
      }
    } else {
      setIsMicEnabled(!isMicEnabled);
    }
  }

  function handleJoinSubmit(e) {
    e.preventDefault();
    const cleanName = userName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setNameError('Name must be between 2 and 25 characters.');
      return;
    }
    const finalName = cleanName.slice(0, 25);
    localStorage.setItem('meet_userName', finalName);

    // Stop local preview stream before passing controls to Room
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }

    onJoin({
      roomName,
      userName: finalName,
      initialCamera: isCameraEnabled,
      initialMic: isMicEnabled,
      avatarUrl: currentUser?.profile_image_url || ''
    });
  }

  function copyMeetingLink() {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomName}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="lobby-container">
      <div className="clay-card-elevated lobby-card-grid">
        {/* Left Column: Live Camera & Mic Preview Box */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            className="lobby-preview-box"
            style={{
              position: 'relative',
              width: '100%',
              height: '320px',
              borderRadius: '24px',
              overflow: 'hidden',
              background: '#0d111a',
              boxShadow: 'var(--clay-shadow-md)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {/* Live Video Element - always mounted to prevent srcObject dissociation */}
            <video
              ref={videoPreviewRef}
              autoPlay
              playsInline
              muted
              className="video-mirrored"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: isCameraEnabled && !mediaError ? 'block' : 'none'
              }}
            />

            {/* Avatar Fallback shown when Camera is Off */}
            {(!isCameraEnabled || mediaError) && (
              <>
                {currentUser?.profile_image_url ? (
                  <img
                    src={currentUser.profile_image_url}
                    alt={userName}
                    style={{
                      width: '100px',
                      height: '100px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '3px solid rgba(168, 85, 247, 0.5)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.6)'
                    }}
                    onError={(e) => {
                      e.target.style.display = 'none';
                      if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                    }}
                  />
                ) : null}
                <div 
                  className="clay-avatar" 
                  style={{ 
                    width: '100px', 
                    height: '100px', 
                    fontSize: '32px',
                    display: currentUser?.profile_image_url ? 'none' : 'flex' 
                  }}
                >
                  {userName.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase() || <User size={48} />}
                </div>
              </>
            )}

            {/* In-Preview Floating Controls (Mic / Camera) */}
            <div
              style={{
                position: 'absolute',
                bottom: '16px',
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                gap: '12px',
                zIndex: 20
              }}
            >
              <button
                type="button"
                onClick={toggleMic}
                className={`clay-icon-btn ${isMicEnabled ? 'clay-btn-dark' : 'clay-btn-danger'}`}
                title={isMicEnabled ? 'Turn mic off' : 'Turn mic on'}
              >
                {isMicEnabled ? <Mic size={20} color="#10b981" /> : <MicOff size={20} color="#ffffff" />}
              </button>

              <button
                type="button"
                onClick={toggleCamera}
                className={`clay-icon-btn ${isCameraEnabled ? 'clay-btn-dark' : 'clay-btn-danger'}`}
                title={isCameraEnabled ? 'Turn camera off' : 'Turn camera on'}
              >
                {isCameraEnabled ? <Camera size={20} color="#60a5fa" /> : <CameraOff size={20} color="#ffffff" />}
              </button>
            </div>

            {/* Audio Level Visualizer Pill in Top Corner */}
            {isMicEnabled && (
              <div
                style={{
                  position: 'absolute',
                  top: '16px',
                  left: '16px',
                  background: 'rgba(14, 18, 28, 0.85)',
                  backdropFilter: 'blur(8px)',
                  borderRadius: '999px',
                  padding: '4px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: 'var(--clay-shadow-sm)',
                  border: '1px solid rgba(255, 255, 255, 0.08)'
                }}
              >
                <Volume2 size={14} color="#10b981" />
                <div style={{ width: '48px', height: '6px', background: 'rgba(255, 255, 255, 0.1)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${audioLevel}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #10b981, #3b82f6)',
                      transition: 'width 0.1s ease'
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {mediaError && (
            <div
              style={{
                padding: '10px 16px',
                background: 'rgba(225, 29, 72, 0.15)',
                border: '1px solid rgba(225, 29, 72, 0.3)',
                borderRadius: '12px',
                fontSize: '13px',
                color: '#fb7185'
              }}
            >
              {mediaError}
            </div>
          )}
        </div>

        {/* Right Column: Name input, room info, join buttons */}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={onBack}
            className="clay-btn clay-btn-dark"
            style={{
              alignSelf: 'flex-start',
              marginBottom: '20px',
              padding: '8px 16px',
              borderRadius: '12px',
              fontSize: '13px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer'
            }}
          >
            <ArrowLeft size={15} />
            <span>Back to Home</span>
          </button>

          <h2 style={{ fontSize: '28px', marginBottom: '8px' }}>Ready to join?</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '15px', marginBottom: '24px' }}>
            Meeting room: <strong style={{ color: '#60a5fa' }}>{roomName}</strong>
          </p>

          <form onSubmit={handleJoinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    color: 'var(--text-muted)'
                  }}
                >
                  Your Name
                </label>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: userName.length >= 25 ? '#f43f5e' : 'var(--text-dim)'
                  }}
                >
                  {userName.length}/25 characters
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <User
                  size={18}
                  style={{
                    position: 'absolute',
                    left: '16px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-dim)'
                  }}
                />
                <input
                  type="text"
                  required
                  maxLength={25}
                  placeholder="Enter your name (e.g. Ibrahim)"
                  value={userName}
                  onChange={(e) => {
                    const val = e.target.value.slice(0, 25);
                    setUserName(val);
                    if (val.trim().length >= 2) {
                      setNameError('');
                    }
                  }}
                  className="clay-input"
                  style={{
                    paddingLeft: '44px',
                    paddingRight: '16px',
                    borderColor: nameError ? '#f43f5e' : undefined
                  }}
                />
              </div>
              {nameError && (
                <div style={{ color: '#f43f5e', fontSize: '12px', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <AlertCircle size={14} />
                  <span>{nameError}</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button
                type="submit"
                className="clay-btn clay-btn-primary"
                style={{ flex: 1, padding: '16px 28px', fontSize: '16px' }}
              >
                <Sparkles size={18} />
                <span>Join Now</span>
              </button>

              <button
                type="button"
                onClick={copyMeetingLink}
                className="clay-btn clay-btn-dark"
                title="Copy meeting link"
                style={{ padding: '16px' }}
              >
                {copied ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
              </button>
            </div>
          </form>


        </div>
      </div>
    </div>
  );
}
