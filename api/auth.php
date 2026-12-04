<?php
/**
 * SyiMeet - Authentication & SSO REST API for Native Mobile Apps
 * Route: GET /api/auth.php or POST /api/auth.php
 */

require_once __DIR__ . '/cors.php';

if (session_status() === PHP_SESSION_NONE) {
    session_name('syichat_session');
    @session_start();
}

$payload = getApiPayload();
$action  = trim($payload['action'] ?? $_GET['action'] ?? 'status');

$syichatUrl = $_ENV['SYICHAT_URL'] ?? getenv('SYICHAT_URL') ?: 'https://syichat.com';
$syichatUrl = rtrim($syichatUrl, '/');

function formatProfileImageUrl($filename, $baseUrl) {
    if (empty($filename)) return '';
    if (strpos($filename, 'http://') === 0 || strpos($filename, 'https://') === 0) {
        return $filename;
    }
    $clean = ltrim($filename, '/');
    if (strpos($clean, 'uploads/avatars/') === 0) {
        return $baseUrl . '/' . $clean;
    }
    return $baseUrl . '/uploads/avatars/' . $clean;
}

// ------------------------------------------------------------------------------
// Action: Provision Guest Identity for Anonymous App Users
// ------------------------------------------------------------------------------
if ($action === 'guest') {
    $nick = getReqParam($payload, ['name', 'nickname', 'user_name', 'userName'], 'Guest');
    $cleanNick = substr(trim(preg_replace('/\s+/', ' ', $nick)), 0, 25);
    if (empty($cleanNick)) $cleanNick = 'Guest';

    $uniqueSuffix = substr(md5(uniqid(mt_rand(), true)), 0, 6);
    $guestId = 'guest_' . time() . '_' . $uniqueSuffix;
    $guestName = $cleanNick . ' (Guest)';

    $userData = [
        'id'            => $guestId,
        'user_id'       => $guestId,
        'name'          => $guestName,
        'user_name'     => $guestName,
        'username'      => 'guest_' . $uniqueSuffix,
        'email'         => '',
        'avatar'        => '',
        'role'          => 'guest',
        'is_guest'      => true
    ];

    sendSuccess([
        'authenticated' => false,
        'user_id'       => $guestId,
        'user_name'     => $guestName,
        'user'          => $userData,
        'data'          => $userData
    ], 'Guest identity provisioned');
}

// ------------------------------------------------------------------------------
// Action: Verify SSO Token / Session Status
// ------------------------------------------------------------------------------
$currentUser = null;

// Check 1: Existing PHP Session
if (!empty($_SESSION['user_id']) && !empty($_SESSION['logged_in'])) {
    $currentUser = [
        'id'            => (string)$_SESSION['user_id'],
        'username'      => $_SESSION['username'] ?? '',
        'name'          => $_SESSION['full_name'] ?? $_SESSION['username'] ?? 'User',
        'email'         => $_SESSION['email'] ?? '',
        'role'          => $_SESSION['role'] ?? 'member',
        'is_guest'      => (bool)($_SESSION['is_guest'] ?? 0),
        'avatar'        => formatProfileImageUrl($_SESSION['profile_image'] ?? '', $syichatUrl)
    ];
}

// Check 2: Incoming sso_token parameter or Authorization Bearer header
$ssoToken = $payload['sso_token'] ?? $payload['token'] ?? '';
if (empty($ssoToken) && !empty($_SERVER['HTTP_AUTHORIZATION'])) {
    if (preg_match('/Bearer\s+(\S+)/i', $_SERVER['HTTP_AUTHORIZATION'], $m)) {
        $ssoToken = $m[1];
    }
}

if (!$currentUser && !empty($ssoToken)) {
    $parts = explode('.', $ssoToken);
    if (count($parts) === 3) {
        $b64Header  = $parts[0];
        $b64Payload = $parts[1];
        $signature  = $parts[2];

        $apiSecret = $_ENV['KYNITIK_API_SECRET'] ?? getenv('KYNITIK_API_SECRET') ?: "kt_sec_54bb1b30fa5fa5c8acc28dc0cb6cd24466cc7b978c6da486";
        $expectedSig = hash_hmac('sha256', "$b64Header.$b64Payload", $apiSecret);

        if (hash_equals($expectedSig, $signature)) {
            $data = json_decode(base64_decode(str_replace(['-', '_'], ['+', '/'], $b64Payload)), true);
            if (is_array($data) && !empty($data['user_id'])) {
                $pdo = getApiDb();
                if ($pdo) {
                    try {
                        $stmt = $pdo->prepare("SELECT id, username, full_name, email, role, profile_image, is_guest FROM users WHERE id = ? LIMIT 1");
                        $stmt->execute([$data['user_id']]);
                        $row = $stmt->fetch();
                        if ($row) {
                            $currentUser = [
                                'id'       => (string)$row['id'],
                                'username' => $row['username'],
                                'name'     => !empty($row['full_name']) ? $row['full_name'] : $row['username'],
                                'email'    => $row['email'] ?? '',
                                'role'     => $row['role'],
                                'is_guest' => (bool)$row['is_guest'],
                                'avatar'   => formatProfileImageUrl($row['profile_image'], $syichatUrl)
                            ];
                        }
                    } catch (Exception $e) {}
                }
            }
        }
    }
}

// Check 3: Check Remember-Me Cookie via MariaDB
if (!$currentUser && !empty($_COOKIE['remember_token']) && !empty($_COOKIE['remember_user'])) {
    $pdo = getApiDb();
    if ($pdo) {
        try {
            $tokenHash = hash('sha256', $_COOKIE['remember_token']);
            $userId = (int)$_COOKIE['remember_user'];

            $stmt = $pdo->prepare("
                SELECT u.id, u.username, u.full_name, u.email, u.role, u.profile_image, u.is_guest 
                FROM sessions s
                JOIN users u ON s.user_id = u.id
                WHERE s.user_id = ? AND s.token = ? AND s.expires_at > NOW()
                LIMIT 1
            ");
            $stmt->execute([$userId, $tokenHash]);
            $row = $stmt->fetch();
            if ($row) {
                $currentUser = [
                    'id'       => (string)$row['id'],
                    'username' => $row['username'],
                    'name'     => !empty($row['full_name']) ? $row['full_name'] : $row['username'],
                    'email'    => $row['email'] ?? '',
                    'role'     => $row['role'],
                    'is_guest' => (bool)$row['is_guest'],
                    'avatar'   => formatProfileImageUrl($row['profile_image'], $syichatUrl)
                ];
            }
        } catch (Exception $e) {}
    }
}

if ($currentUser) {
    sendSuccess([
        'authenticated' => true,
        'user'          => $currentUser,
        'login_url'     => $syichatUrl . '/auth/login',
        'logout_url'    => $syichatUrl . '/auth/logout'
    ], 'User is authenticated');
} else {
    sendSuccess([
        'authenticated' => false,
        'user'          => null,
        'login_url'     => $syichatUrl . '/auth/login',
        'logout_url'    => $syichatUrl . '/auth/logout'
    ], 'User is not authenticated');
}
