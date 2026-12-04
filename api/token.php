<?php
/**
 * SyiMeet - WebRTC SFU Token Generator REST API
 * Route: POST /api/token.php or GET /api/token.php
 */

require_once __DIR__ . '/cors.php';

$payload = getApiPayload();

$roomName = getReqParam($payload, ['roomName', 'room_id', 'room', 'room_code', 'roomId'], 'default-room');
$userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'identity']);
if (empty($userId)) {
    $userId = 'user_' . substr(md5(uniqid(mt_rand(), true)), 0, 8);
}

$rawUserName = getReqParam($payload, ['userName', 'user_name', 'name', 'participant_name'], 'Guest User');
$cleanUserName = substr(trim(preg_replace('/\s+/', ' ', $rawUserName)), 0, 25);
$userName = !empty($cleanUserName) ? $cleanUserName : 'Guest User';

$avatarUrl = getReqParam($payload, ['avatarUrl', 'avatar_url', 'avatar'], '');
$isHost = !empty(getReqParam($payload, ['isHost', 'is_host', 'host']));

$clientIP = getApiClientIP();
$pdo = getApiDb();

// ------------------------------------------------------------------------------
// Ban Verification (Database & File Cache)
// ------------------------------------------------------------------------------
$isBanned = false;
$banReason = '';

if ($pdo) {
    try {
        $stmt = $pdo->prepare("
            SELECT * FROM `syimeet_banned_users` 
            WHERE `room_code` = ? AND (`user_id` = ? OR (`ip_address` != '' AND `ip_address` = ?))
            LIMIT 1
        ");
        $stmt->execute([$roomName, $userId, $clientIP]);
        $row = $stmt->fetch();
        if ($row) {
            $isBanned = true;
            $banReason = $row['reason'] ?? 'Banned by host';
        }
    } catch (Exception $e) {}
}

if (!$isBanned) {
    $bannedFile = getApiCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomName) . '_banned.json';
    if (file_exists($bannedFile)) {
        $list = json_decode(@file_get_contents($bannedFile), true);
        if (is_array($list)) {
            foreach ($list as $b) {
                $bUserId = $b['userId'] ?? $b['user_id'] ?? '';
                $bIp = $b['ipAddress'] ?? $b['ip_address'] ?? '';
                if ($bUserId === $userId || (!empty($bIp) && $bIp === $clientIP)) {
                    $isBanned = true;
                    $banReason = $b['reason'] ?? 'Banned by host';
                    break;
                }
            }
        }
    }
}

if ($isBanned) {
    sendError('You have been banned from this meeting room.', 403, [
        'banned'    => true,
        'room'      => $roomName,
        'user_id'   => $userId,
        'client_ip' => $clientIP,
        'reason'    => $banReason
    ]);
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

// ------------------------------------------------------------------------------
// Token Generation via Kynitik SFU API Gateway
// ------------------------------------------------------------------------------
$apiKey    = $_ENV['KYNITIK_API_KEY'] ?? getenv('KYNITIK_API_KEY') ?: "kt_live_16931dfe72229ff21604d1f12ce7291a";
$apiSecret = $_ENV['KYNITIK_API_SECRET'] ?? getenv('KYNITIK_API_SECRET') ?: "kt_sec_54bb1b30fa5fa5c8acc28dc0cb6cd24466cc7b978c6da486";
$apiUrl    = $_ENV['KYNITIK_API_URL'] ?? getenv('KYNITIK_API_URL') ?: "https://kynitik.com/api/v1/rooms/token";
$sfuUrl    = $_ENV['LIVEKIT_URL'] ?? getenv('LIVEKIT_URL') ?: "wss://sfu.syichat.com";

$metadata = [];
if (!empty($avatarUrl)) $metadata['avatar'] = $avatarUrl;
if ($isHost) $metadata['isHost'] = true;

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

$rawResponse = false;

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
    $rawResponse = curl_exec($ch);
    $curlError = curl_error($ch);
    curl_close($ch);
} else {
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
        'ssl' => ['verify_peer' => false, 'verify_peer_name' => false]
    ];
    $context = stream_context_create($options);
    $rawResponse = @file_get_contents($apiUrl, false, $context);
}

if (!$rawResponse) {
    sendError('Failed to generate SFU token from media gateway.', 500);
}

$decoded = json_decode($rawResponse, true);

if (!empty($decoded['token'])) {
    sendSuccess([
        'token'      => $decoded['token'],
        'url'        => $decoded['url'] ?? $sfuUrl,
        'server_url' => $decoded['url'] ?? $sfuUrl,
        'serverUrl'  => $decoded['url'] ?? $sfuUrl,
        'sfu_url'    => $decoded['url'] ?? $sfuUrl,
        'room'       => $roomName,
        'room_id'    => $roomName,
        'identity'   => $userId,
        'user_id'    => $userId,
        'name'       => $userName,
        'user_name'  => $userName,
        'isHost'     => $isHost,
        'is_host'    => $isHost,
        'avatar'     => $avatarUrl
    ], 'Token generated successfully');
} else if (!empty($decoded['error'])) {
    sendError($decoded['error'], 500, $decoded);
} else {
    // Forward response directly if structured differently
    header('Content-Type: application/json; charset=UTF-8');
    echo $rawResponse;
    exit;
}
