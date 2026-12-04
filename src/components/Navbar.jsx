import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  Clock, 
  User, 
  LogIn, 
  LogOut, 
  ChevronDown, 
  ExternalLink, 
  MessageSquare 
} from 'lucide-react';
import brandLogo from '../assets/Violet_icon.png';
import { SYICHAT_URL } from '../services/auth';

export default function Navbar({ 
  currentRoom, 
  currentUser, 
  onHomeClick, 
  onLoginClick, 
  onLogoutClick 
}) {
  const [time, setTime] = useState('');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function updateClock() {
      const now = new Date();
      setTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    }
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // Close dropdown menu on click outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsMenuOpen(false);
      }
    }
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isMenuOpen]);

  // Compute initials if profile image isn't available
  function getInitials(name) {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  return (
    <header className="navbar-header">
      {/* Brand */}
      <div
        onClick={onHomeClick}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          cursor: 'pointer',
          userSelect: 'none'
        }}
      >
        <img
          src={brandLogo}
          alt="SyiMeet"
          style={{
            height: '38px',
            width: 'auto',
            objectFit: 'contain',
            filter: 'drop-shadow(0 2px 10px rgba(124, 93, 250, 0.45))',
            flexShrink: 0,
            display: 'block'
          }}
        />
        <div>
          <h1
            style={{
              fontSize: '20px',
              fontWeight: 800,
              background: 'linear-gradient(135deg, #ffffff 40%, #c4b5fd 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              display: 'flex',
              alignItems: 'center',
              letterSpacing: '-0.02em',
              margin: 0
            }}
          >
            SyiMeet
          </h1>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px', margin: 0 }}>
            Secure Video Meetings
          </p>
        </div>
      </div>

      {/* Middle Status / Room Code */}
      {currentRoom && (
        <div className="clay-badge clay-badge-blue hide-on-mobile">
          <ShieldCheck size={14} />
          <span>Room: {currentRoom}</span>
        </div>
      )}

      {/* Right side Info, Clock & Google Meet-style User Profile */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          className="clay-badge hide-on-mobile"
          style={{ color: 'var(--text-muted)', fontSize: '13px' }}
        >
          <Clock size={14} color="#60a5fa" />
          <span>{time}</span>
        </div>

        {currentUser ? (
          /* Google Meet-Style Logged In Profile Pill & Dropdown */
          <div style={{ position: 'relative' }} ref={menuRef}>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="clay-user-pill"
              title={currentUser.full_name || currentUser.username}
            >
              {currentUser.profile_image_url ? (
                <img
                  src={currentUser.profile_image_url}
                  alt={currentUser.full_name}
                  className="navbar-user-avatar-img"
                  onError={(e) => {
                    // Fallback to initials avatar on broken image
                    e.target.style.display = 'none';
                    if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                  }}
                />
              ) : null}
              <div 
                className="navbar-user-avatar-initials"
                style={{ display: currentUser.profile_image_url ? 'none' : 'flex' }}
              >
                {getInitials(currentUser.full_name || currentUser.username)}
              </div>
              <span className="navbar-user-name hide-on-mobile">
                {currentUser.full_name || currentUser.username}
              </span>
              <ChevronDown 
                size={14} 
                style={{ 
                  color: 'var(--text-muted)',
                  transform: isMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.2s ease'
                }} 
              />
            </button>

            {/* Profile Dropdown Menu */}
            {isMenuOpen && (
              <div className="navbar-profile-dropdown">
                {/* User Header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '6px 4px 14px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                  {currentUser.profile_image_url ? (
                    <img
                      src={currentUser.profile_image_url}
                      alt={currentUser.full_name}
                      style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '2px solid rgba(168, 85, 247, 0.4)' }}
                      onError={(e) => {
                        e.target.style.display = 'none';
                        if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                      }}
                    />
                  ) : null}
                  <div 
                    className="navbar-user-avatar-initials" 
                    style={{ width: '44px', height: '44px', fontSize: '16px', display: currentUser.profile_image_url ? 'none' : 'flex' }}
                  >
                    {getInitials(currentUser.full_name || currentUser.username)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p style={{ fontWeight: 700, fontSize: '14px', color: '#ffffff', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {currentUser.full_name || currentUser.username}
                    </p>
                    <p style={{ fontSize: '11px', color: '#a855f7', margin: '2px 0 0', fontWeight: 600 }}>
                      @{currentUser.username}
                    </p>
                    {currentUser.email && (
                      <p style={{ fontSize: '11px', color: 'var(--text-dim)', margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {currentUser.email}
                      </p>
                    )}
                  </div>
                </div>

                {/* Menu Links */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '10px' }}>
                  <a
                    href={`${SYICHAT_URL}/pages/dashboard`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="navbar-dropdown-item"
                  >
                    <MessageSquare size={15} color="#a855f7" />
                    <span>Open SyiChat</span>
                    <ExternalLink size={12} style={{ marginLeft: 'auto', opacity: 0.6 }} />
                  </a>

                  <a
                    href={`${SYICHAT_URL}/pages/profile`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="navbar-dropdown-item"
                  >
                    <User size={15} color="#60a5fa" />
                    <span>My Profile</span>
                    <ExternalLink size={12} style={{ marginLeft: 'auto', opacity: 0.6 }} />
                  </a>

                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      onLogoutClick();
                    }}
                    className="navbar-dropdown-item logout"
                  >
                    <LogOut size={15} color="#fb7185" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Not Logged In: Sleek SyiChat Sign In Button */
          <button
            onClick={onLoginClick}
            className="clay-btn clay-btn-primary"
            style={{ 
              padding: '7px 14px', 
              fontSize: '12.5px', 
              borderRadius: '12px',
              gap: '6px'
            }}
          >
            <LogIn size={14} />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
