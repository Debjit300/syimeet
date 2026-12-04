/**
 * API Service to request room token from PHP backend
 */
export async function getRoomToken(roomName, userName, userId, avatarUrl = '') {
  // Determine endpoint dynamically to work across root, subfolders, dev server, and CWP hosting
  let endpoint = '/get_token.php';
  
  if (window.location.pathname.startsWith('/meet')) {
    endpoint = '/meet/get_token.php';
  } else if (window.location.pathname.length > 1) {
    const p = window.location.pathname;
    const baseDir = p.endsWith('/') ? p : p.substring(0, p.lastIndexOf('/') + 1);
    endpoint = `${baseDir}get_token.php`;
  }

  const payload = {
    roomName: (roomName || 'general-meeting').trim(),
    userName: (userName || 'Guest User').trim().replace(/\s+/g, ' ').slice(0, 25),
    userId: userId || ('user_' + Math.random().toString(36).substring(2, 9)),
    avatarUrl: avatarUrl || ''
  };

  const fetchOptions = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify(payload)
  };

  try {
    let res = await fetch(endpoint, fetchOptions);

    // If subpath returned 404, fallback to root /get_token.php or /api/token (Node.js)
    if (!res.ok && res.status === 404 && endpoint !== '/get_token.php') {
      res = await fetch('/get_token.php', fetchOptions);
    }
    if (!res.ok && res.status === 404) {
      res = await fetch('/api/token', fetchOptions);
    }

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Token request failed with status ${res.status}: ${errText}`);
    }

    const data = await res.json();
    return data;
  } catch (error) {
    console.error('Error fetching room token:', error);
    throw error;
  }
}
