import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import LandingPage from './components/LandingPage';
import PreJoinLobby from './components/PreJoinLobby';
import MeetingRoom from './components/MeetingRoom';
import { Video, ArrowLeft, RefreshCw, Sparkles, CheckCircle2 } from 'lucide-react';
import { checkAuthStatus, redirectToSyiChatLogin, redirectToSyiChatLogout } from './services/auth';

export default function App() {
  const [view, setView] = useState('landing'); // 'landing' | 'lobby' | 'meeting' | 'post-call'
  const [roomName, setRoomName] = useState('');
  const [userName, setUserName] = useState('');
  const [initialCamera, setInitialCamera] = useState(true);
  const [initialMic, setInitialMic] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [userAvatarUrl, setUserAvatarUrl] = useState('');
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  // Check URL query params for ?room=xxx or ?create=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryRoom = params.get('room');
    if (queryRoom) {
      setRoomName(queryRoom);
      setView('lobby');
    }
  }, []);

  // Check SyiChat Single Sign-On (SSO) Status on Mount
  useEffect(() => {
    async function initAuth() {
      try {
        const authData = await checkAuthStatus();
        if (authData.authenticated && authData.user) {
          setCurrentUser(authData.user);
          setUserAvatarUrl(authData.user.profile_image_url || '');
          if (authData.user.full_name) {
            setUserName(authData.user.full_name);
          }

          // If user was redirected back after logging into SyiChat to create a meeting
          const params = new URLSearchParams(window.location.search);
          if (params.get('create') === '1' || params.get('action') === 'create') {
            params.delete('create');
            params.delete('action');
            const cleanUrl = window.location.pathname + (params.toString() ? '?' + params.toString() : '');
            window.history.replaceState({}, '', cleanUrl);

            // Generate Google Meet-style room code and launch lobby
            const chars = 'abcdefghijklmnopqrstuvwxyz';
            const segment = (len) => Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
            const newCode = `${segment(3)}-${segment(4)}-${segment(3)}`;
            handleStartMeeting(newCode);
          }
        }
      } catch (err) {
        console.warn('SSO auth initialization warning:', err);
      } finally {
        setIsCheckingAuth(false);
      }
    }
    initAuth();
  }, []);

  // Lock document scroll ONLY during active meeting calls
  useEffect(() => {
    if (view === 'meeting') {
      document.documentElement.classList.add('in-meeting');
      document.body.classList.add('in-meeting');
    } else {
      document.documentElement.classList.remove('in-meeting');
      document.body.classList.remove('in-meeting');
    }
    return () => {
      document.documentElement.classList.remove('in-meeting');
      document.body.classList.remove('in-meeting');
    };
  }, [view]);

  function handleStartMeeting(generatedCode) {
    setRoomName(generatedCode);
    // Update URL without reload for easy sharing
    const newUrl = `${window.location.pathname}?room=${generatedCode}`;
    window.history.pushState({ path: newUrl }, '', newUrl);
    setView('lobby');
  }

  function handleJoinMeeting(enteredCode) {
    setRoomName(enteredCode);
    const newUrl = `${window.location.pathname}?room=${enteredCode}`;
    window.history.pushState({ path: newUrl }, '', newUrl);
    setView('lobby');
  }

  function handleEnterCall({ roomName, userName, initialCamera, initialMic, avatarUrl }) {
    setRoomName(roomName);
    setUserName(userName);
    setInitialCamera(initialCamera);
    setInitialMic(initialMic);
    if (avatarUrl) {
      setUserAvatarUrl(avatarUrl);
    }
    setView('meeting');
  }

  function handleLeaveCall() {
    setView('post-call');
  }

  function handleBackToHome() {
    window.history.pushState({}, '', window.location.pathname);
    setRoomName('');
    setView('landing');
  }

  function handleRejoin() {
    setView('lobby');
  }

  return (
    <div
      style={{
        height: view === 'meeting' ? '100dvh' : 'auto',
        minHeight: '100vh',
        maxHeight: view === 'meeting' ? '100dvh' : 'none',
        overflow: view === 'meeting' ? 'hidden' : 'visible',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {/* Show Navbar on Landing, Lobby, and Post-call views */}
      {view !== 'meeting' && (
        <Navbar 
          currentRoom={roomName} 
          currentUser={currentUser}
          onHomeClick={handleBackToHome}
          onLoginClick={() => redirectToSyiChatLogin()}
          onLogoutClick={() => redirectToSyiChatLogout()}
        />
      )}

      {/* Main Views */}
      {view === 'landing' && (
        <LandingPage
          onStartMeeting={handleStartMeeting}
          onJoinMeeting={handleJoinMeeting}
          currentUser={currentUser}
        />
      )}

      {view === 'lobby' && (
        <PreJoinLobby
          roomName={roomName}
          initialUserName={userName}
          currentUser={currentUser}
          onJoin={handleEnterCall}
          onBack={handleBackToHome}
        />
      )}

      {view === 'meeting' && (
        <MeetingRoom
          roomName={roomName}
          userName={userName}
          initialCamera={initialCamera}
          initialMic={initialMic}
          avatarUrl={userAvatarUrl}
          onLeaveMeeting={handleLeaveCall}
        />
      )}

      {view === 'post-call' && (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px'
          }}
        >
          <div
            className="clay-card-elevated"
            style={{
              maxWidth: '460px',
              width: '100%',
              padding: '36px',
              textAlign: 'center'
            }}
          >
            <div
              className="clay-avatar"
              style={{
                width: '72px',
                height: '72px',
                margin: '0 auto 20px',
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
              }}
            >
              <CheckCircle2 size={36} color="#ffffff" />
            </div>

            <h2 style={{ fontSize: '26px', marginBottom: '8px' }}>You left the meeting</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '15px', marginBottom: '28px' }}>
              Thanks for using SyiMeet. Your connection was securely closed.
            </p>

            <div style={{ display: 'flex', gap: '14px', flexDirection: 'column' }}>
              <button
                onClick={handleRejoin}
                className="clay-btn clay-btn-primary"
                style={{ width: '100%', padding: '14px' }}
              >
                <RefreshCw size={18} />
                <span>Rejoin Meeting</span>
              </button>

              <button
                onClick={handleBackToHome}
                className="clay-btn clay-btn-dark"
                style={{ width: '100%', padding: '14px' }}
              >
                <ArrowLeft size={18} />
                <span>Return to Home</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
