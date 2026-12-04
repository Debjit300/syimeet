<?php
/**
 * SyiMeet - Single Sign-On (SSO) Status & Profile Verification
 * Connects with SyiChat Mother Site (Cookie, Session, & Database Bridge)
 */

if (session_status() === PHP_SESSION_NONE) {
    session_name('syichat_session');
    @session_start();
}

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

// Determine allowed origins for CORS
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (!empty($origin)) {
    header("Access-Control-Allow-Origin: $origin");
    header("Access-Control-Allow-Credentials: true");
    header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
    header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");
}

if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// ------------------------------------------------------------------------------
// Load Environment Variables (.env)
// ------------------------------------------------------------------------------
function loadEnv($filePath) {
    if (!file_exists($filePath)) {
        return;
    }
    $lines = file($filePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || strpos($line, '#') === 0) {
            continue;
        }
        if (strpos($line, '=') !== false) {
            list($key, $value) = explode('=', $line, 2);
            $key = trim($key);
            $value = trim($value);
            if ((substr($value, 0, 1) === '"' && substr($value, -1) === '"') ||
                (substr($value, 0, 1) === "'" && substr($value, -1) === "'")) {
                $value = substr($value, 1, -1);
            }
            if (!array_key_exists($key, $_ENV)) {
                $_ENV[$key] = $value;
                putenv("$key=$value");
            }
        }
    }
}

// Load .env
loadEnv(__DIR__ . '/.env');
if (empty($_ENV['SYICHAT_URL'])) {
    loadEnv(dirname(__DIR__) . '/syichat/.env');
}

$syichatUrl = rtrim($_ENV['SYICHAT_URL'] ?? getenv('SYICHAT_URL') ?: 'https://syichat.com', '/');
$dbHost     = $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?: 'localhost';
$dbName     = $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?: 'syichat_newchat';
$dbUser     = $_ENV['DB_USER'] ?? getenv('DB_USER') ?: 'syichat_new';
$dbPass     = $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?: 'NDyL889Pjey1';
$dbCharset  = $_ENV['DB_CHARSET'] ?? getenv('DB_CHARSET') ?: 'utf8mb4';

/**
 * Get PDO connection to SyiChat Database
 */
function getSyiChatDB($host, $name, $user, $pass, $charset) {
    static $pdo = null;
    if ($pdo === null) {
        try {
            $dsn = "mysql:host={$host};dbname={$name};charset={$charset}";
            $options = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
                PDO::ATTR_TIMEOUT            => 3
            ];
            $pdo = new PDO($dsn, $user, $pass, $options);
        } catch (Exception $e) {
            $pdo = false;
        }
    }
    return $pdo;
}

/**
 * Helper to build full profile image URL
 */
function formatProfileImageUrl($filename, $baseUrl) {
    if (empty($filename) || $filename === 'default_avatar.png' || $filename === 'default_avatar.svg') {
        return '';
    }
    if (filter_var($filename, FILTER_VALIDATE_URL)) {
        return str_replace('/uploads/profile_images/', '/uploads/profiles/', $filename);
    }
    $clean = ltrim($filename, '/');
    $clean = preg_replace('#^uploads/(profile_images|profiles)/#', '', $clean);
    return $baseUrl . '/uploads/profiles/' . $clean;
}

$currentUser = null;

// ------------------------------------------------------------------------------
// Tier 0: Check Cross-Domain SSO Token (via ?sso_token=, ?token=, Header, or Cookie)
// ------------------------------------------------------------------------------
$incomingToken = $_GET['sso_token'] ?? $_GET['token'] ?? $_POST['sso_token'] ?? $_POST['token'] ?? ($_COOKIE['syimeet_sso_token'] ?? '');
if (empty($incomingToken) && !empty($_SERVER['HTTP_AUTHORIZATION'])) {
    if (preg_match('/Bearer\s+(\S+)/i', $_SERVER['HTTP_AUTHORIZATION'], $matches)) {
        $incomingToken = $matches[1];
    }
}

if (!$currentUser && !empty($incomingToken) && strpos($incomingToken, '.') !== false) {
    list($b64, $sig) = explode('.', $incomingToken, 2);
    $secret = $_ENV['KYNITIK_API_SECRET'] ?? getenv('KYNITIK_API_SECRET') ?: 'kt_sec_54bb1b30fa5fa5c8acc28dc0cb6cd24466cc7b978c6da486';
    $expectedSig = hash_hmac('sha256', $b64, $secret);
    if (hash_equals($expectedSig, $sig)) {
        $json = base64_decode(strtr($b64, '-_', '+/'));
        $payload = json_decode($json, true);
        if ($payload && !empty($payload['uid']) && !empty($payload['exp']) && time() <= $payload['exp']) {
            $tokenUserId = (int)$payload['uid'];
            $pdo = getSyiChatDB($dbHost, $dbName, $dbUser, $dbPass, $dbCharset);
            if ($pdo) {
                try {
                    $stmt = $pdo->prepare("SELECT id, username, full_name, email, role, is_guest, profile_image, status FROM users WHERE id = ? LIMIT 1");
                    $stmt->execute([$tokenUserId]);
                    $row = $stmt->fetch();
                    if ($row && $row['status'] === 'active') {
                        $currentUser = [
                            'id'                => (int)$row['id'],
                            'username'          => $row['username'],
                            'full_name'         => $row['full_name'],
                            'email'             => $row['email'] ?? '',
                            'role'              => $row['role'] ?? 'user',
                            'is_guest'          => (bool)($row['is_guest'] ?? 0),
                            'profile_image'     => $row['profile_image'] ?? '',
                            'profile_image_url' => formatProfileImageUrl($row['profile_image'] ?? '', $syichatUrl)
                        ];

                        // Persist in SyiMeet PHP session & set syimeet_sso_token cookie for syimeet.com
                        $_SESSION['user_id'] = $row['id'];
                        $_SESSION['username'] = $row['username'];
                        $_SESSION['full_name'] = $row['full_name'];
                        $_SESSION['email'] = $row['email'] ?? '';
                        $_SESSION['role'] = $row['role'];
                        $_SESSION['profile_image'] = $row['profile_image'];
                        $_SESSION['logged_in'] = true;
                        
                        $isSecure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (isset($_SERVER['SERVER_PORT']) && $_SERVER['SERVER_PORT'] == 443);
                        @setcookie('syimeet_sso_token', $incomingToken, time() + 86400 * 30, '/', '', $isSecure, true);
                    }
                } catch (Exception $e) {}
            }

            // Fast Fallback: If DB is unreachable or query fails, use cryptographically verified payload user
            if (!$currentUser && !empty($payload['user'])) {
                $currentUser = $payload['user'];
                $_SESSION['user_id'] = $currentUser['id'] ?? $payload['uid'];
                $_SESSION['username'] = $currentUser['username'] ?? '';
                $_SESSION['full_name'] = $currentUser['full_name'] ?? '';
                $_SESSION['email'] = $currentUser['email'] ?? '';
                $_SESSION['role'] = $currentUser['role'] ?? 'user';
                $_SESSION['logged_in'] = true;
                $isSecure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (isset($_SERVER['SERVER_PORT']) && $_SERVER['SERVER_PORT'] == 443);
                @setcookie('syimeet_sso_token', $incomingToken, time() + 86400 * 30, '/', '', $isSecure, true);
            }
        }
    }
}

// ------------------------------------------------------------------------------
// Tier 1: Check Current Session
// ------------------------------------------------------------------------------
if (!$currentUser && !empty($_SESSION['logged_in']) && !empty($_SESSION['user_id'])) {
    $currentUser = [
        'id'                => (int)$_SESSION['user_id'],
        'username'          => $_SESSION['username'] ?? '',
        'full_name'         => $_SESSION['full_name'] ?? '',
        'email'             => $_SESSION['email'] ?? '',
        'role'              => $_SESSION['role'] ?? 'user',
        'is_guest'          => (bool)($_SESSION['is_guest'] ?? 0),
        'profile_image'     => $_SESSION['profile_image'] ?? '',
        'profile_image_url' => formatProfileImageUrl($_SESSION['profile_image'] ?? '', $syichatUrl)
    ];
}

// ------------------------------------------------------------------------------
// Tier 2: Check Remember-Me Token via Database (sessions table)
// ------------------------------------------------------------------------------
if (!$currentUser && !empty($_COOKIE['remember_token']) && !empty($_COOKIE['remember_user'])) {
    $pdo = getSyiChatDB($dbHost, $dbName, $dbUser, $dbPass, $dbCharset);
    if ($pdo) {
        try {
            $hashedToken = hash('sha256', $_COOKIE['remember_token']);
            $stmt = $pdo->prepare("
                SELECT u.id, u.username, u.full_name, u.email, u.role, u.is_guest, u.profile_image, u.status
                FROM sessions s
                JOIN users u ON s.user_id = u.id
                WHERE s.token = ? AND s.user_id = ? AND s.expires_at > NOW()
                LIMIT 1
            ");
            $stmt->execute([$hashedToken, $_COOKIE['remember_user']]);
            $row = $stmt->fetch();

            if ($row && $row['status'] === 'active') {
                $currentUser = [
                    'id'                => (int)$row['id'],
                    'username'          => $row['username'],
                    'full_name'         => $row['full_name'],
                    'email'             => $row['email'] ?? '',
                    'role'              => $row['role'] ?? 'user',
                    'is_guest'          => (bool)($row['is_guest'] ?? 0),
                    'profile_image'     => $row['profile_image'] ?? '',
                    'profile_image_url' => formatProfileImageUrl($row['profile_image'] ?? '', $syichatUrl)
                ];

                // Sync back to current PHP session for subsequent speed
                $_SESSION['user_id'] = $row['id'];
                $_SESSION['username'] = $row['username'];
                $_SESSION['full_name'] = $row['full_name'];
                $_SESSION['email'] = $row['email'] ?? '';
                $_SESSION['role'] = $row['role'];
                $_SESSION['profile_image'] = $row['profile_image'];
                $_SESSION['logged_in'] = true;
            }
        } catch (Exception $e) {
            // Graceful fallback to Tier 3
        }
    }
}

// ------------------------------------------------------------------------------
// Tier 3: Remote HTTP call to syichat.com/api/sso_user.php with incoming Cookie
// ------------------------------------------------------------------------------
if (!$currentUser && !empty($_SERVER['HTTP_COOKIE']) && function_exists('curl_init')) {
    $remoteEndpoint = $syichatUrl . '/api/sso_user.php';
    $ch = curl_init($remoteEndpoint);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 3);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Cookie: ' . $_SERVER['HTTP_COOKIE'],
        'User-Agent: SyiMeet-SSO-Client'
    ]);
    $remoteRes = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($httpCode === 200 && $remoteRes) {
        $json = json_decode($remoteRes, true);
        if (!empty($json['authenticated']) && !empty($json['user'])) {
            $currentUser = $json['user'];
        }
    }
}

// ------------------------------------------------------------------------------
// Output JSON Result
// ------------------------------------------------------------------------------
if ($currentUser) {
    echo json_encode([
        'authenticated' => true,
        'user'          => $currentUser,
        'login_url'     => $syichatUrl . '/auth/login',
        'logout_url'    => $syichatUrl . '/auth/logout'
    ], JSON_UNESCAPED_SLASHES);
} else {
    echo json_encode([
        'authenticated' => false,
        'user'          => null,
        'login_url'     => $syichatUrl . '/auth/login',
        'logout_url'    => $syichatUrl . '/auth/logout'
    ], JSON_UNESCAPED_SLASHES);
}
exit;
