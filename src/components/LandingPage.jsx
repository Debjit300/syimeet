import React, { useState } from 'react';
import { 
  Video, 
  Keyboard, 
  ArrowRight, 
  ShieldCheck, 
  Share2, 
  Mic, 
  Monitor, 
  MessageSquare, 
  Zap, 
  Sparkles,
  Users
} from 'lucide-react';
import { redirectToSyiChatLogin } from '../services/auth';

export default function LandingPage({ onStartMeeting, onJoinMeeting, currentUser }) {
  const [meetingCode, setMeetingCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Generate Google Meet-style room code (e.g., 'xyz-abcd-efg')
  function generateMeetingCode() {
    const chars = 'abcdefghijklmnopqrstuvwxyz';
    const segment = (len) =>
      Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    return `${segment(3)}-${segment(4)}-${segment(3)}`;
  }

  function handleCreateInstant() {
    if (!currentUser) {
      // User is not logged into SyiChat; redirect to SyiChat login with return URL
      redirectToSyiChatLogin('create');
      return;
    }
    const newCode = generateMeetingCode();
    onStartMeeting(newCode);
  }

  function handleJoinSubmit(e) {
    e.preventDefault();
    const cleaned = meetingCode.trim().replace(/^https?:\/\/[^\/]+\//, '');
    if (!cleaned) {
      setErrorMsg('Please enter a valid meeting code or link');
      return;
    }
    setErrorMsg('');
    onJoinMeeting(cleaned);
  }

  return (
    <div className="landing-container">
      {/* Hero Section */}
      <div className="landing-hero-grid">
        {/* Left Column: Headline and Call-to-actions */}
        <div>
          <div
            className="clay-badge clay-badge-blue"
            style={{ marginBottom: '18px', display: 'inline-flex' }}
          >
            <ShieldCheck size={14} color="#60a5fa" />
            <span>Secure, high-quality video meetings</span>
          </div>

          <h2
            style={{
              fontSize: 'clamp(28px, 5vw, 54px)',
              lineHeight: 1.15,
              fontWeight: 800,
              marginBottom: '20px',
              letterSpacing: '-0.03em'
            }}
          >
            Premium video meetings.{' '}
            <span
              style={{
                background: 'linear-gradient(135deg, #3877ff 0%, #a855f7 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent'
              }}
            >
              Simple and secure.
            </span>
          </h2>

          <p
            style={{
              fontSize: '17px',
              color: 'var(--text-muted)',
              marginBottom: '32px',
              maxWidth: '520px',
              lineHeight: 1.6
            }}
          >
            Connect, collaborate, and celebrate from anywhere in crystal clear HD quality.
            Fast, reliable, and built to work seamlessly across mobile and desktop.
          </p>

          {/* Action Row */}
          <div className="landing-actions-row">
            <button
              onClick={handleCreateInstant}
              className="clay-btn clay-btn-primary"
              style={{ padding: '15px 28px', fontSize: '16px' }}
            >
              <Video size={20} />
              <span>New Meeting</span>
            </button>

            <form
              onSubmit={handleJoinSubmit}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                flex: '1',
                minWidth: '220px',
                width: '100%'
              }}
            >
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <Keyboard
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
                  placeholder="Enter a code or link"
                  value={meetingCode}
                  onChange={(e) => setMeetingCode(e.target.value)}
                  className="clay-input"
                  style={{ paddingLeft: '44px', width: '100%' }}
                />
              </div>

              <button
                type="submit"
                className="clay-btn clay-btn-dark"
                disabled={!meetingCode.trim()}
                style={{
                  opacity: meetingCode.trim() ? 1 : 0.6,
                  cursor: meetingCode.trim() ? 'pointer' : 'not-allowed',
                  padding: '14px 20px',
                  flexShrink: 0
                }}
              >
                <span>Join</span>
                <ArrowRight size={16} />
              </button>
            </form>
          </div>

          {errorMsg && (
            <p style={{ color: '#fb7185', fontSize: '14px', marginBottom: '16px' }}>
              {errorMsg}
            </p>
          )}

        </div>

        {/* Right Column: Visual Dark Claymorphism Mockup */}
        <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
          <div className="clay-card-elevated landing-mock-card">
            {/* Ambient Decorative Clay Blobs */}
            <div
              style={{
                position: 'absolute',
                top: '-40px',
                right: '-40px',
                width: '180px',
                height: '180px',
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(56, 119, 255, 0.15) 0%, transparent 70%)',
                filter: 'blur(20px)',
                pointerEvents: 'none'
              }}
            />

            {/* Mock Meeting Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '14px'
              }}
            >
              <div className="clay-badge clay-badge-blue" style={{ fontSize: '12px' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#3b82f6' }} />
                <span>Live Preview HD</span>
              </div>
              <div className="clay-badge" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                <Users size={12} />
                <span>4 In Call</span>
              </div>
            </div>

            {/* Mock 2x2 Video Tile Grid */}
            <div className="landing-mock-grid">
              {/* Tile 1: Active Speaker */}
              <div className="participant-tile speaking landing-mock-tile">
                <div className="clay-avatar landing-mock-avatar">
                  <div className="clay-avatar-pulse" />
                  <span>AK</span>
                </div>
                <div className="landing-mock-overlay">
                  <div className="landing-mock-name">
                    <span>Alex Karim</span>
                  </div>
                  <div
                    className="landing-mock-mic"
                    style={{ color: '#10b981' }}
                  >
                    <Mic size={11} />
                  </div>
                </div>
              </div>

              {/* Tile 2: Second user */}
              <div className="participant-tile landing-mock-tile">
                <div
                  className="clay-avatar landing-mock-avatar"
                  style={{
                    background: 'linear-gradient(135deg, #2b1f40 0%, #17152c 100%)'
                  }}
                >
                  <span>SM</span>
                </div>
                <div className="landing-mock-overlay">
                  <div className="landing-mock-name">
                    <span>Sarah Moon</span>
                  </div>
                  <div
                    className="landing-mock-mic"
                    style={{ color: '#10b981' }}
                  >
                    <Mic size={11} />
                  </div>
                </div>
              </div>

              {/* Tile 3: Screen sharing showcase */}
              <div
                className="participant-tile screen-share landing-mock-tile"
                style={{ background: '#0a0d14' }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '4px',
                    color: '#60a5fa'
                  }}
                >
                  <Monitor size={24} />
                  <span style={{ fontSize: '10.5px', fontWeight: 600 }}>Screen 1080p</span>
                </div>
                <div className="landing-mock-overlay">
                  <div className="landing-mock-name solo">
                    <span>Presentation</span>
                  </div>
                </div>
              </div>

              {/* Tile 4: Local preview */}
              <div className="participant-tile landing-mock-tile">
                <div
                  className="clay-avatar landing-mock-avatar"
                  style={{
                    background: 'linear-gradient(135deg, #1b3830 0%, #13241d 100%)'
                  }}
                >
                  <span>YOU</span>
                </div>
                <div className="landing-mock-overlay">
                  <div className="landing-mock-name solo">
                    <span>You (Host)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Mock Floating Clay Dock */}
            <div className="clay-dock landing-mock-dock">
              <div
                className="clay-icon-btn clay-btn-dark"
              >
                <Mic size={16} color="#10b981" />
              </div>
              <div
                className="clay-icon-btn clay-btn-dark"
              >
                <Video size={16} color="#60a5fa" />
              </div>
              <div
                className="clay-icon-btn clay-btn-success"
              >
                <Monitor size={16} color="#ffffff" />
              </div>
              <div
                className="clay-icon-btn clay-btn-danger"
              >
                <Sparkles size={16} color="#ffffff" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Highlights Grid */}
      <div className="landing-features-grid">
        <div className="clay-card" style={{ padding: '24px' }}>
          <div
            className="clay-icon-btn clay-btn-primary"
            style={{ width: '48px', height: '48px', marginBottom: '16px' }}
          >
            <Video size={22} color="#ffffff" />
          </div>
          <h3 style={{ fontSize: '18px', marginBottom: '8px' }}>Crystal Clear HD Video</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.5 }}>
            High-definition video and audio that automatically adapts to your network
            connection for smooth, uninterrupted calls.
          </p>
        </div>

        <div className="clay-card" style={{ padding: '24px' }}>
          <div
            className="clay-icon-btn clay-btn-success"
            style={{ width: '48px', height: '48px', marginBottom: '16px' }}
          >
            <Monitor size={22} color="#ffffff" />
          </div>
          <h3 style={{ fontSize: '18px', marginBottom: '8px' }}>Instant Screen Sharing</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.5 }}>
            Share slides, documents, browser tabs, or full screens with smooth framerates
            and full system audio support.
          </p>
        </div>

        <div className="clay-card" style={{ padding: '24px' }}>
          <div
            className="clay-icon-btn clay-btn-purple"
            style={{ width: '48px', height: '48px', marginBottom: '16px' }}
          >
            <MessageSquare size={22} color="#ffffff" />
          </div>
          <h3 style={{ fontSize: '18px', marginBottom: '8px' }}>In-Meeting Chat & Reactions</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.5 }}>
            Send real-time messages to everyone in the room, raise your hand to speak,
            and express yourself with live emoji reactions.
          </p>
        </div>

        <div className="clay-card" style={{ padding: '24px' }}>
          <div
            className="clay-icon-btn clay-btn-amber"
            style={{ width: '48px', height: '48px', marginBottom: '16px' }}
          >
            <ShieldCheck size={22} color="#ffffff" />
          </div>
          <h3 style={{ fontSize: '18px', marginBottom: '8px' }}>Private & Encrypted</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: 1.5 }}>
            Your meetings are safe and confidential. Protected with end-to-end security
            safeguards so only invited participants can join.
          </p>
        </div>
      </div>
    </div>
  );
}
