<?php
// CORS headers
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");
header("Content-Type: application/json; charset=UTF-8");

if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// ------------------------------------------------------------------------------
// Helper function to load .env file
// ------------------------------------------------------------------------------
function loadEnv($filePath) {
    if (!file_exists($filePath)) {
        return;
    }
    $lines = file($filePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || strpos($line, '#') === 0) {
            continue; // Skip comments and empty lines
        }
        if (strpos($line, '=') !== false) {
            list($key, $value) = explode('=', $line, 2);
            $key = trim($key);
            $value = trim($value);
            // Strip surrounding quotes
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

// Load .env from current directory or parent directory
loadEnv(__DIR__ . '/.env');
if (empty($_ENV['KYNITIK_API_KEY'])) {
    loadEnv(dirname(__DIR__) . '/.env');
}

// Database Credentials
$dbHost    = $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?: 'localhost';
$dbName    = $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?: 'syichat_syichat';
$dbUser    = $_ENV['DB_USER'] ?? getenv('DB_USER') ?: 'syichat_syichat';
$dbPass    = $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?: 'pIVA455mAQbq';
$dbCharset = $_ENV['DB_CHARSET'] ?? getenv('DB_CHARSET') ?: 'utf8mb4';

function getClientIP() {
    if (!empty($_SERVER['HTTP_CF_CONNECTING_IP'])) {
        return trim($_SERVER['HTTP_CF_CONNECTING_IP']);
    }
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $ips = explode(',', $_SERVER['HTTP_X_FORWARDED_FOR']);
        return trim($ips[0]);
    }
    if (!empty($_SERVER['HTTP_X_REAL_IP'])) {
        return trim($_SERVER['HTTP_X_REAL_IP']);
    }
    return $_SERVER['REMOTE_ADDR'] ?? '';
}

function getTokenDB($host, $name, $user, $pass, $charset) {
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

function isUserBannedFromRoom($pdo, $roomCode, $userId, $clientIP) {
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("
                SELECT * FROM `syimeet_banned_users` 
                WHERE `room_code` = ? AND (`user_id` = ? OR (`ip_address` != '' AND `ip_address` = ?))
                LIMIT 1
            ");
            $stmt->execute([$roomCode, $userId, $clientIP]);
            $banned = $stmt->fetch();
            if ($banned) return $banned;
        } catch (Exception $e) {}
    }
    // File cache fallback
    $bannedFile = __DIR__ . '/.waiting_room_cache/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '_banned.json';
    if (file_exists($bannedFile)) {
        $list = json_decode(@file_get_contents($bannedFile), true);
        if (is_array($list)) {
            foreach ($list as $b) {
                $bUserId = $b['userId'] ?? $b['user_id'] ?? '';
                $bIp = $b['ipAddress'] ?? $b['ip_address'] ?? '';
                if ($bUserId === $userId || (!empty($bIp) && $bIp === $clientIP)) {
                    return $b;
                }
            }
        }
    }
    return false;
}

// Kynitik API Credentials loaded from .env
$apiKey    = $_ENV['KYNITIK_API_KEY'] ?? getenv('KYNITIK_API_KEY') ?: "kt_live_16931dfe72229ff21604d1f12ce7291a";
$apiSecret = $_ENV['KYNITIK_API_SECRET'] ?? getenv('KYNITIK_API_SECRET') ?: "kt_sec_54bb1b30fa5fa5c8acc28dc0cb6cd24466cc7b978c6da486";
$apiUrl    = $_ENV['KYNITIK_API_URL'] ?? getenv('KYNITIK_API_URL') ?: "https://kynitik.com/api/v1/rooms/token";

// Read incoming JSON body
$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true);

if (!$input) {
    $input = $_POST;
}

$roomName = !empty($input['roomName']) ? trim($input['roomName']) : 'default-room';
$userId   = !empty($input['userId'])   ? trim($input['userId'])   : 'user_' . substr(md5(uniqid(mt_rand(), true)), 0, 8);
$rawUserName = !empty($input['userName']) ? trim($input['userName']) : 'Guest User';
$cleanUserName = substr(trim(preg_replace('/\s+/', ' ', $rawUserName)), 0, 25);
$userName = !empty($cleanUserName) ? $cleanUserName : 'Guest User';

$avatarUrl = !empty($input['avatarUrl']) ? trim($input['avatarUrl']) : '';

// ------------------------------------------------------------------------------
// Ban & IP Tracking Verification
// ------------------------------------------------------------------------------
$clientIP = getClientIP();
$pdo = getTokenDB($dbHost, $dbName, $dbUser, $dbPass, $dbCharset);

// Check if user or client IP is banned from this room
$banInfo = isUserBannedFromRoom($pdo, $roomName, $userId, $clientIP);
if ($banInfo) {
    http_response_code(403);
    echo json_encode([
        'success' => false,
        'banned'  => true,
        'error'   => 'banned',
        'message' => 'You are banned from this meeting room.'
    ]);
    exit;
}

// Record participant IP and info for tracking
if ($pdo && !empty($clientIP)) {
    try {
        $stmt = $pdo->prepare("
            INSERT INTO `syimeet_participant_ips` (`room_code`, `user_id`, `ip_address`, `display_name`, `avatar_url`)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE 
                `ip_address`   = VALUES(`ip_address`),
                `display_name` = IF(VALUES(`display_name`) != '', VALUES(`display_name`), `display_name`),
                `avatar_url`   = IF(VALUES(`avatar_url`) != '', VALUES(`avatar_url`), `avatar_url`),
                `updated_at`   = CURRENT_TIMESTAMP
        ");
        $stmt->execute([$roomName, $userId, $clientIP, $userName, $avatarUrl]);
    } catch (Exception $e) {}
}

$metadata = [];
if (!empty($avatarUrl)) {
    $metadata['avatar'] = $avatarUrl;
}

// Prepare payload for Kynitik API Gateway
$postPayload = [
    'roomName'     => $roomName,
    'identity'     => $userId,
    'name'         => $userName,
    'canPublish'   => true,
    'canSubscribe' => true
];
if (!empty($metadata)) {
    $postPayload['metadata'] = json_encode($metadata);
}
$postData = json_encode($postPayload);

// Call Kynitik API via cURL or fallback to stream context
if (function_exists('curl_init')) {
    $ch = curl_init($apiUrl);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $postData);
    curl_setopt($ch, CURLOPT_TIMEOUT, 15);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Content-Type: application/json',
        'X-API-KEY: ' . $apiKey,
        'X-API-SECRET: ' . $apiSecret
    ]);

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);

    if ($response === false || !empty($curlError)) {
        http_response_code(500);
        echo json_encode([
            'error' => 'cURL Error: ' . $curlError
        ]);
        exit;
    }

    http_response_code($httpCode ?: 200);
    echo $response;
} else {
    // Graceful fallback for PHP setups without cURL module
    $options = [
        'http' => [
            'method'  => 'POST',
            'header'  => "Content-Type: application/json\r\n" .
                         "X-API-KEY: " . $apiKey . "\r\n" .
                         "X-API-SECRET: " . $apiSecret . "\r\n",
            'content' => $postData,
            'timeout' => 15,
            'ignore_errors' => true
        ],
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false
        ]
    ];
    $context = stream_context_create($options);
    $response = @file_get_contents($apiUrl, false, $context);
    if ($response === false) {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to reach Kynitik API via stream context']);
        exit;
    }
    http_response_code(200);
    echo $response;
}
?>
