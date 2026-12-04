<?php
/**
 * SyiMeet - Meeting Rooms REST API for Native Mobile Apps
 * Route: GET /api/rooms.php or POST /api/rooms.php
 */

require_once __DIR__ . '/cors.php';

$payload = getApiPayload();
$action  = trim($payload['action'] ?? $_GET['action'] ?? 'info');

$pdo = getApiDb();

function generateRoomCode() {
    $chars = 'abcdefghijklmnopqrstuvwxyz';
    $p1 = substr(str_shuffle($chars), 0, 3);
    $p2 = substr(str_shuffle($chars), 0, 4);
    $p3 = substr(str_shuffle($chars), 0, 3);
    return "{$p1}-{$p2}-{$p3}";
}

function getRoomData($pdo, $roomCode) {
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
            $stmt->execute([$roomCode]);
            $row = $stmt->fetch();
            if ($row) return $row;
        } catch (Exception $e) {}
    }
    return getApiCachedRoom($roomCode);
}

// ------------------------------------------------------------------------------
// Action: Create New Meeting Room
// ------------------------------------------------------------------------------
if ($action === 'create') {
    $customCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $roomCode = !empty($customCode) ? strtolower(preg_replace('/[^a-zA-Z0-9_-]/', '', $customCode)) : generateRoomCode();

    $hostId    = getReqParam($payload, ['hostId', 'host_id', 'user_id', 'userId', 'identity']);
    $hostName  = getReqParam($payload, ['hostName', 'host_name', 'name', 'user_name'], 'Meeting Host');
    $isPrivate = !empty(getReqParam($payload, ['isPrivate', 'is_private', 'private'])) ? 1 : 0;

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO `syimeet_rooms` (`room_code`, `is_private`, `host_id`, `host_name`, `co_hosts`)
                VALUES (?, ?, ?, ?, '[]')
                ON DUPLICATE KEY UPDATE 
                    `is_private` = VALUES(`is_private`),
                    `host_id`   = IF(`host_id` IS NULL OR `host_id` = '', VALUES(`host_id`), `host_id`),
                    `host_name` = IF(`host_name` IS NULL OR `host_name` = '', VALUES(`host_name`), `host_name`),
                    `updated_at` = CURRENT_TIMESTAMP
            ");
            $stmt->execute([$roomCode, $isPrivate, $hostId, $hostName]);
        } catch (Exception $e) {}
    }

    $cached = [
        'room_code'  => $roomCode,
        'is_private' => $isPrivate,
        'host_id'    => $hostId,
        'host_name'  => $hostName,
        'co_hosts'   => [],
        'created_at' => date('Y-m-d H:i:s')
    ];
    saveApiCachedRoom($roomCode, $cached);

    $roomData = [
        'roomCode'   => $roomCode,
        'room_id'    => $roomCode,
        'isPrivate'  => (bool)$isPrivate,
        'is_private' => (bool)$isPrivate,
        'hostId'     => $hostId,
        'host_id'    => $hostId,
        'hostName'   => $hostName,
        'host_name'  => $hostName,
        'joinUrl'    => "https://syimeet.com/?room={$roomCode}",
        'appJoinUri' => "syimeet://join?room={$roomCode}"
    ];

    sendSuccess([
        'data' => $roomData,
        'room' => $roomData
    ] + $roomData, 'Meeting room created successfully', 201);
}

// ------------------------------------------------------------------------------
// Action: Get Room Info & Privacy
// ------------------------------------------------------------------------------
if ($action === 'info' || $action === 'get_room') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $room = getRoomData($pdo, $roomCode);
    if (!$room) {
        $defaultRoom = [
            'roomCode'   => $roomCode,
            'room_id'    => $roomCode,
            'isPrivate'  => false,
            'is_private' => false,
            'hostId'     => null,
            'host_id'    => null,
            'hostName'   => null,
            'host_name'  => null,
            'coHosts'    => [],
            'exists'     => false
        ];
        sendSuccess([
            'data' => $defaultRoom,
            'room' => $defaultRoom
        ] + $defaultRoom, 'Room info retrieved (Default public room)');
    }

    $coHosts = [];
    if (!empty($room['co_hosts'])) {
        $coHosts = is_array($room['co_hosts']) ? $room['co_hosts'] : json_decode($room['co_hosts'], true);
        if (!is_array($coHosts)) $coHosts = [];
    }

    $roomInfo = [
        'roomCode'   => $roomCode,
        'room_id'    => $roomCode,
        'isPrivate'  => !empty($room['is_private']),
        'is_private' => !empty($room['is_private']),
        'hostId'     => $room['host_id'] ?? null,
        'host_id'    => $room['host_id'] ?? null,
        'hostName'   => $room['host_name'] ?? null,
        'host_name'  => $room['host_name'] ?? null,
        'coHosts'    => $coHosts,
        'exists'     => true,
        'joinUrl'    => "https://syimeet.com/?room={$roomCode}",
        'appJoinUri' => "syimeet://join?room={$roomCode}"
    ];

    sendSuccess([
        'data' => $roomInfo,
        'room' => $roomInfo
    ] + $roomInfo, 'Room info retrieved');
}

// ------------------------------------------------------------------------------
// Action: Set Room Privacy (Public vs Private)
// ------------------------------------------------------------------------------
if ($action === 'set_privacy') {
    $roomCode  = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $isPrivate = !empty(getReqParam($payload, ['isPrivate', 'is_private', 'private'])) ? 1 : 0;
    $callerId  = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'userId', 'user_id']);

    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $room = getRoomData($pdo, $roomCode);
    if ($room && !empty($room['host_id']) && !empty($callerId) && $room['host_id'] !== $callerId) {
        sendError('Only the room host can change meeting privacy settings.', 403);
    }

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("UPDATE `syimeet_rooms` SET `is_private` = ?, `updated_at` = CURRENT_TIMESTAMP WHERE `room_code` = ?");
            $stmt->execute([$isPrivate, $roomCode]);
        } catch (Exception $e) {}
    }

    $cached = getApiCachedRoom($roomCode) ?: ['room_code' => $roomCode, 'queue' => []];
    $cached['is_private'] = $isPrivate;
    saveApiCachedRoom($roomCode, $cached);

    sendSuccess([
        'roomCode'   => $roomCode,
        'room_id'    => $roomCode,
        'isPrivate'  => (bool)$isPrivate,
        'is_private' => (bool)$isPrivate
    ], 'Room privacy updated');
}

// ------------------------------------------------------------------------------
// Action: Set Co-Hosts
// ------------------------------------------------------------------------------
if ($action === 'set_cohosts') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'userId', 'user_id']);
    $coHosts  = $payload['coHosts'] ?? $payload['co_hosts'] ?? [];

    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $room = getRoomData($pdo, $roomCode);
    if ($room && !empty($room['host_id']) && $room['host_id'] !== $callerId) {
        sendError('Only the Main Host can promote or demote co-hosts.', 403);
    }

    if (!is_array($coHosts)) {
        $coHosts = json_decode($coHosts, true);
        if (!is_array($coHosts)) $coHosts = [];
    }

    $jsonCoHosts = json_encode(array_values(array_unique($coHosts)));

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("UPDATE `syimeet_rooms` SET `co_hosts` = ?, `updated_at` = CURRENT_TIMESTAMP WHERE `room_code` = ?");
            $stmt->execute([$jsonCoHosts, $roomCode]);
        } catch (Exception $e) {}
    }

    $cached = getApiCachedRoom($roomCode) ?: ['room_code' => $roomCode];
    $cached['co_hosts'] = $coHosts;
    saveApiCachedRoom($roomCode, $cached);

    sendSuccess([
        'roomCode' => $roomCode,
        'room_id'  => $roomCode,
        'coHosts'  => $coHosts
    ], 'Co-hosts updated successfully');
}

sendError("Invalid action: '$action'. Supported actions: create, info, set_privacy, set_cohosts", 400);
