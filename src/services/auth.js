/**
 * SyiMeet Authentication Service — SyiChat SSO Integration
 * Supports cross-domain SSO tokens, silent iframe handshakes, and SyiChat mother site login.
 */

export const SYICHAT_URL = import.meta.env.VITE_SYICHAT_URL || 'https://syichat.com';

// ------------------------------------------------------------------------------
// Initial Check: Capture SSO token from URL parameters on callback
// ------------------------------------------------------------------------------
(function captureUrlSSOToken() {
  if (typeof window === 'undefined') return;
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('sso_token') || urlParams.get('token');
    if (token) {
      localStorage.setItem('syimeet_sso_token', token);
      sessionStorage.setItem('syimeet_sso_token', token);
      // Clean token from visible URL query while preserving other params like room or create
      urlParams.delete('sso_token');
      urlParams.delete('token');
      const cleanSearch = urlParams.toString() ? '?' + urlParams.toString() : '';
      const cleanUrl = window.location.pathname + cleanSearch + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    }
  } catch (e) {
    console.warn('Capture SSO token error:', e);
  }
})();

/**
 * Perform silent background SSO check using hidden iframe to syichat.com/api/sso_silent.php
 */
function checkSilentSSO(timeoutMs = 2500) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let resolved = false;
    let iframe = null;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        cleanup();
        resolve(null);
      }
    }, timeoutMs);

    function onMessage(e) {
      try {
        if (e.origin && !e.origin.includes('syichat.com')) return;
        if (e.data && e.data.type === 'SYICHAT_SSO_PAYLOAD') {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            cleanup();
            if (e.data.authenticated && e.data.user) {
              if (e.data.token) {
                localStorage.setItem('syimeet_sso_token', e.data.token);
                sessionStorage.setItem('syimeet_sso_token', e.data.token);
              }
              resolve(e.data);
            } else {
              resolve(null);
            }
          }
        }
      } catch (err) {
        // Ignored
      }
    }

    function cleanup() {
      try {
        window.removeEventListener('message', onMessage);
        if (iframe && iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      } catch(e) {}
    }

    window.addEventListener('message', onMessage);

    try {
      iframe = document.createElement('iframe');
      iframe.id = 'ssoSilentFrame';
      iframe.style.cssText = 'position:absolute;width:1px;height:1px;top:-9999px;left:-9999px;opacity:0.001;pointer-events:none;border:none;';
      iframe.src = `${SYICHAT_URL}/api/sso_silent.php`;
      document.body.appendChild(iframe);
    } catch (e) {
      cleanup();
      resolve(null);
    }
  });
}

/**
 * Checks current user authentication state from SyiChat.
 * Multi-tier verification: Stored SSO Token -> Local PHP/Node bridge -> Direct SyiChat API -> Silent iframe check.
 */
export async function checkAuthStatus() {
  const storedToken = (typeof localStorage !== 'undefined' ? localStorage.getItem('syimeet_sso_token') : '')
    || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('syimeet_sso_token') : '');

  // Tier 1: If we have a stored SSO Token, verify via local endpoint or direct SyiChat verify
  if (storedToken) {
    try {
      const res = await fetch(`./auth_status.php?token=${encodeURIComponent(storedToken)}`, {
        method: 'GET',
        headers: { 
          'Accept': 'application/json',
          'Authorization': `Bearer ${storedToken}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.authenticated && data.user) {
          return {
            authenticated: true,
            user: data.user,
            loginUrl: data.login_url || `${SYICHAT_URL}/auth/login`,
            logoutUrl: data.logout_url || `${SYICHAT_URL}/auth/logout`
          };
        }
      }
    } catch (err) {
      console.warn('Local token auth_status check:', err);
    }

    // Direct verify fallback
    try {
      const res = await fetch(`${SYICHAT_URL}/api/sso_verify.php?token=${encodeURIComponent(storedToken)}`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.authenticated && data.user) {
          return {
            authenticated: true,
            user: data.user,
            loginUrl: `${SYICHAT_URL}/auth/login`,
            logoutUrl: `${SYICHAT_URL}/auth/logout`
          };
        }
      }
    } catch (err) {
      console.warn('Direct sso_verify check:', err);
    }
  }

  // Tier 2: Try local PHP/Node bridge endpoint (with local cookies)
  try {
    const res = await fetch('./auth_status.php', {
      method: 'GET',
      credentials: 'include',
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.authenticated && data.user) {
        return {
          authenticated: true,
          user: data.user,
          loginUrl: data.login_url || `${SYICHAT_URL}/auth/login`,
          logoutUrl: data.logout_url || `${SYICHAT_URL}/auth/logout`
        };
      }
    }
  } catch (err) {
    console.warn('Local auth_status check:', err);
  }

  // Tier 3: Try direct SyiChat SSO endpoint (cross-origin CORS)
  try {
    const ssoUrl = `${SYICHAT_URL}/api/sso_user.php`;
    const res = await fetch(ssoUrl, {
      method: 'GET',
      credentials: 'include',
      headers: { 'Accept': 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.authenticated && data.user) {
        return {
          authenticated: true,
          user: data.user,
          loginUrl: data.login_url || `${SYICHAT_URL}/auth/login`,
          logoutUrl: data.logout_url || `${SYICHAT_URL}/auth/logout`
        };
      }
    }
  } catch (err) {
    console.warn('Direct SyiChat SSO check:', err);
  }

  // Tier 4: Background Silent SSO check via hidden iframe
  try {
    const silentResult = await checkSilentSSO(2000);
    if (silentResult && silentResult.authenticated && silentResult.user) {
      return {
        authenticated: true,
        user: silentResult.user,
        loginUrl: `${SYICHAT_URL}/auth/login`,
        logoutUrl: `${SYICHAT_URL}/auth/logout`
      };
    }
  } catch (err) {
    console.warn('Silent SSO check:', err);
  }

  return {
    authenticated: false,
    user: null,
    loginUrl: `${SYICHAT_URL}/auth/login`,
    logoutUrl: `${SYICHAT_URL}/auth/logout`
  };
}

/**
 * Redirects user to SyiChat login page with return URL to syimeet.com
 * @param {string} action - e.g. 'create' to auto-create meeting after returning
 */
export function redirectToSyiChatLogin(action = '') {
  const currentUrl = new URL(window.location.href);
  if (action) {
    currentUrl.searchParams.set(action, '1');
  }
  const returnUrl = encodeURIComponent(currentUrl.toString());
  window.location.href = `${SYICHAT_URL}/auth/login?redirect=${returnUrl}`;
}

/**
 * Redirects user to SyiChat logout with return URL
 */
export function redirectToSyiChatLogout() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('syimeet_sso_token');
  }
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem('syimeet_sso_token');
  }
  const returnUrl = encodeURIComponent(window.location.origin + window.location.pathname);
  window.location.href = `${SYICHAT_URL}/auth/logout?redirect=${returnUrl}`;
}
