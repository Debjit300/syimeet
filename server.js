import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ------------------------------------------------------------------------------
// 1. Load Environment Configuration (.env)
// ------------------------------------------------------------------------------
const possibleEnvPaths = [
  path.join(__dirname, '.env'),
  path.resolve(process.cwd(), '.env'),
  path.join(__dirname, '..', '.env')
];
const envPath = possibleEnvPaths.find(p => fs.existsSync(p));
if (envPath) {
  dotenv.config({ path: envPath });
  console.log(`[SyiMeet Server] Loaded .env configuration from: ${envPath}`);
} else {
  dotenv.config();
  console.log(`[SyiMeet Server] No explicit .env found, using system environment variables`);
}

const app = express();

// Parse JSON and form bodies
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ------------------------------------------------------------------------------
// 2. Port Binding (CWP NodeJS Applications Manager / Passenger / Standalone)
// ------------------------------------------------------------------------------
const rawPort = process.env.PORT || process.env.APP_PORT || 50002;
const PORT = (!isNaN(Number(rawPort))) ? Number(rawPort) : rawPort;

// ------------------------------------------------------------------------------
// 3. Static Asset Resolution (dist)
// ------------------------------------------------------------------------------
const possibleDistPaths = [
  path.join(__dirname, 'dist'),
  path.resolve(process.cwd(), 'dist'),
  path.join(__dirname, 'public')
];
const distPath = possibleDistPaths.find(p => fs.existsSync(p)) || path.join(__dirname, 'dist');
console.log(`[SyiMeet Server] Serving static build from: ${distPath}`);

// Universal CORS Header Middleware
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  next();
});

// Serve assets with 1-day caching and ETags
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath, {
    maxAge: '1d',
    etag: true,
    index: false
  }));
  // Also alias /dist and /meet/dist if requested by Apache rewrites
  app.use('/dist', express.static(distPath, { maxAge: '1d', etag: true, index: false }));
  app.use('/meet/dist', express.static(distPath, { maxAge: '1d', etag: true, index: false }));
}

// ------------------------------------------------------------------------------
// 4. Token Gateway Endpoint (/get_token.php, /meet/get_token.php, /api/token)
// ------------------------------------------------------------------------------
// Natively generates LiveKit tokens via Kynitik API without requiring PHP CLI on CWP
async function handleTokenRequest(req, res) {
  try {
    const input = req.method === 'POST' ? req.body : req.query;

    const roomName = (input.roomName || 'default-room').trim();
    const userId = (input.userId || ('user_' + Math.random().toString(36).substring(2, 10))).trim();
    const rawUserName = (input.userName || 'Guest User').trim();
    const cleanUserName = rawUserName.replace(/\s+/g, ' ').substring(0, 25).trim() || 'Guest User';
    const userName = cleanUserName;

    const apiKey = process.env.KYNITIK_API_KEY || 'kt_live_16931dfe72229ff21604d1f12ce7291a';
    const apiSecret = process.env.KYNITIK_API_SECRET || 'kt_sec_54bb1b30fa5fa5c8acc28dc0cb6cd24466cc7b978c6da486';
    const apiUrl = process.env.KYNITIK_API_URL || 'https://kynitik.com/api/v1/rooms/token';

    const avatarUrl = (input.avatarUrl || '').trim();
    const metadata = {};
    if (avatarUrl) {
      metadata.avatar = avatarUrl;
    }

    const payload = {
      roomName,
      identity: userId,
      name: userName,
      canPublish: true,
      canSubscribe: true
    };
    if (Object.keys(metadata).length > 0) {
      payload.metadata = JSON.stringify(metadata);
    }

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
        'X-API-SECRET': apiSecret
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (error) {
    console.error('[SyiMeet Token Gateway Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to generate meeting room token.',
      details: error.message
    });
  }
}

// Express 5 compliant routes and subpath fallback
const tokenRoutes = ['/get_token.php', '/meet/get_token.php', '/api/token', '/api/get_token'];
tokenRoutes.forEach(r => app.all(r, handleTokenRequest));
app.use((req, res, next) => {
  if (req.path.endsWith('/get_token.php')) {
    return handleTokenRequest(req, res);
  }
  next();
});

// ------------------------------------------------------------------------------
// 4.1 SSO Auth Status Endpoint Proxy (/auth_status.php, /api/auth_status)
// ------------------------------------------------------------------------------
async function handleAuthStatusRequest(req, res) {
  const syichatUrl = (process.env.SYICHAT_URL || 'https://syichat.com').replace(/\/$/, '');
  try {
    const incomingToken = req.query.sso_token || req.query.token || req.body?.sso_token || req.body?.token
      || (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '')
      || (req.headers.cookie ? (req.headers.cookie.match(/syimeet_sso_token=([^;]+)/) || [])[1] : '');

    // Fast cryptographic verification if token with embedded user exists
    if (incomingToken && incomingToken.includes('.')) {
      try {
        const [b64, sig] = incomingToken.split('.');
        const secret = process.env.KYNITIK_API_SECRET || 'kt_sec_54bb1b30fa5fa5c8acc28dc0cb6cd24466cc7b978c6da486';
        const crypto = await import('crypto');
        const expectedSig = crypto.createHmac('sha256', secret).update(b64).digest('hex');
        if (sig === expectedSig) {
          const payloadJson = Buffer.from(b64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
          const payload = JSON.parse(payloadJson);
          if (payload && payload.uid && payload.exp && (Date.now() / 1000) <= payload.exp && payload.user) {
            res.setHeader('Set-Cookie', `syimeet_sso_token=${incomingToken}; Path=/; Max-Age=${86400 * 30}; SameSite=Lax; HttpOnly; Secure`);
            return res.status(200).json({
              authenticated: true,
              user: payload.user,
              login_url: `${syichatUrl}/auth/login`,
              logout_url: `${syichatUrl}/auth/logout`
            });
          }
        }
      } catch (cryptoErr) {
        // Fall through to remote verify
      }
    }

    const cookieHeader = req.headers.cookie || '';
    const fetchUrl = incomingToken 
      ? `${syichatUrl}/api/sso_verify.php?token=${encodeURIComponent(incomingToken)}`
      : `${syichatUrl}/api/sso_user.php`;

    const response = await fetch(fetchUrl, {
      method: 'GET',
      headers: {
        'Cookie': cookieHeader,
        'User-Agent': 'SyiMeet-Node-SSO-Client',
        'Accept': 'application/json'
      }
    });

    if (response.ok) {
      const data = await response.json();
      if (data && data.user) {
        const u = data.user;
        const rawImg = u.profile_image || '';
        if (rawImg && rawImg !== 'default_avatar.png' && rawImg !== 'default_avatar.svg') {
          if (rawImg.startsWith('http://') || rawImg.startsWith('https://')) {
            u.profile_image_url = rawImg.replace('/uploads/profile_images/', '/uploads/profiles/');
          } else {
            const clean = rawImg.replace(/^\/+/, '').replace(/^uploads\/(profile_images|profiles)\//, '');
            u.profile_image_url = `${syichatUrl}/uploads/profiles/${clean}`;
          }
        } else if (u.profile_image_url) {
          u.profile_image_url = u.profile_image_url.replace('/uploads/profile_images/', '/uploads/profiles/');
        }

        if (incomingToken) {
          res.setHeader('Set-Cookie', `syimeet_sso_token=${incomingToken}; Path=/; Max-Age=${86400 * 30}; SameSite=Lax; HttpOnly; Secure`);
        }
        return res.status(200).json(data);
      }
    }
  } catch (err) {
    console.error('[SyiMeet Auth Status Proxy Error]:', err);
  }

  return res.status(200).json({
    authenticated: false,
    user: null,
    login_url: `${syichatUrl}/auth/login`,
    logout_url: `${syichatUrl}/auth/logout`
  });
}

const authRoutes = ['/auth_status.php', '/meet/auth_status.php', '/api/auth_status', '/api/auth'];
authRoutes.forEach(r => app.all(r, handleAuthStatusRequest));
app.use((req, res, next) => {
  if (req.path.endsWith('/auth_status.php')) {
    return handleAuthStatusRequest(req, res);
  }
  next();
});

// ------------------------------------------------------------------------------
// 5. Health Check Endpoint (/health)
// ------------------------------------------------------------------------------
app.get('/health', (req, res) => {
  res.json({
    status: 'online',
    app: process.env.APP_NAME || 'SyiMeet',
    version: '1.5.0',
    port: PORT,
    nodeVersion: process.version,
    platform: process.platform,
    envLoaded: !!process.env.KYNITIK_API_KEY,
    distFound: fs.existsSync(distPath),
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// ------------------------------------------------------------------------------
// 6. SPA Catch-All Route -> index.html
// ------------------------------------------------------------------------------
app.use((req, res) => {
  const indexPath = path.join(distPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    // Prevent stale caching on main index HTML
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(indexPath);
  }

  // Fallback splash page if dist/ has not been built yet
  res.status(200).send(`
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>SyiMeet Server Live</title>
        <style>
          body {
            margin: 0;
            padding: 24px;
            background: #080b11;
            color: #f8fafc;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            box-sizing: border-box;
          }
          .card {
            background: #131826;
            border-radius: 20px;
            padding: 36px 32px;
            max-width: 480px;
            width: 100%;
            text-align: center;
            box-shadow: 0 14px 28px rgba(0,0,0,0.5), inset 1px 1px 1px rgba(255,255,255,0.08);
          }
          h1 { margin-top: 0; font-size: 26px; color: #3877ff; }
          p { color: #94a3b8; font-size: 15px; line-height: 1.6; }
          code {
            background: #080b11;
            padding: 4px 8px;
            border-radius: 6px;
            color: #10b981;
            font-family: monospace;
          }
        </style>
      </head>
      <body>
        <div class="card">
          <h1>SyiMeet Node.js Server is Running</h1>
          <p>The backend server is online and operational on CWP Panel.</p>
          <p>To view the full application, please ensure you have run <code>npm run build</code> and uploaded the <code>dist/</code> directory.</p>
        </div>
      </body>
    </html>
  `);
});

// ------------------------------------------------------------------------------
// 7. Start HTTP Server
// ------------------------------------------------------------------------------
app.listen(PORT, '0.0.0.0', () => {
  console.log(`=======================================================`);
  console.log(`🚀 SyiMeet Node.js Server listening on port ${PORT} (0.0.0.0)`);
  console.log(`📡 Environment: ${process.env.APP_ENV || 'production'}`);
  console.log(`🌐 Live URL: ${process.env.APP_URL || 'http://localhost:' + PORT}`);
  console.log(`=======================================================`);
});
