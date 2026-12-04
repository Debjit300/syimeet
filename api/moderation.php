<?php
/**
 * SyiMeet - Participant Moderation, Kick & Ban REST API for Native Mobile Apps
 * Route: GET /api/moderation.php or POST /api/moderation.php
 */

require_once __DIR__ . '/cors.php';

$payload = getApiPayload();
$action  = trim($payload['action'] ?? $_GET['action'] ?? 'check_ban');

$pdo = getApiDb();

function getModerationRoom($pdo, $roomCode) {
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

function isCallerAuthorizedModerator($room, $callerId) {
    if (!$room || empty($callerId)) return false;
    $hostId = $room['host_id'] ?? '';
    if (!empty($hostId) && $hostId === $callerId) return true;
    $coHosts = $room['co_hosts'] ?? [];
    if (!is_array($coHosts)) {
        $coHosts = json_decode($coHosts, true);
    }
    return is_array($coHosts) && in_array($callerId, $coHosts);
}

function getBannedFile($roomCode) {
    return getApiCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '_banned.json';
}

function getCachedBannedList($roomCode) {
    $file = getBannedFile($roomCode);
    if (file_exists($file)) {
        $list = json_decode(@file_get_contents($file), true);
        if (is_array($list)) return $list;
    }
    return [];
}

function saveCachedBannedList($roomCode, $list) {
    $file = getBannedFile($roomCode);
    @file_put_contents($file, json_encode($list, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}

// ------------------------------------------------------------------------------
// Action 1: Check if Current User or Client IP is Banned
// ------------------------------------------------------------------------------
if ($action === 'check_ban') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);
    $clientIP = getApiClientIP();

    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $bannedRow = false;
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("
                SELECT * FROM `syimeet_banned_users`
                WHERE `room_code` = ? AND (`user_id` = ? OR (`ip_address` != '' AND `ip_address` = ?))
                LIMIT 1
            ");
            $stmt->execute([$roomCode, $userId, $clientIP]);
            $bannedRow = $stmt->fetch();
        } catch (Exception $e) {}
    }

    if (!$bannedRow) {
        $list = getCachedBannedList($roomCode);
        foreach ($list as $b) {
            $bUserId = $b['userId'] ?? $b['user_id'] ?? '';
            $bIp     = $b['ipAddress'] ?? $b['ip_address'] ?? '';
            if ($bUserId === $userId || (!empty($bIp) && $bIp === $clientIP)) {
                $bannedRow = $b;
                break;
            }
        }
    }

    if ($bannedRow) {
        sendSuccess([
            'is_banned' => true,
            'banned'    => true,
            'reason'    => $bannedRow['reason'] ?? 'Banned by host',
            'roomCode'  => $roomCode,
            'userId'    => $userId
        ], 'User is banned from this meeting room');
    } else {
        sendSuccess([
            'is_banned' => false,
            'banned'    => false,
            'roomCode'  => $roomCode,
            'userId'    => $userId
        ], 'User is not banned');
    }
}

// ------------------------------------------------------------------------------
// Action 2: Ban Participant (Kick + Persistent Room Ban)
// ------------------------------------------------------------------------------
if ($action === 'ban_user' || $action === 'ban') {
    $roomCode    = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId      = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);
    $callerId    = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);
    $displayName = getReqParam($payload, ['displayName', 'display_name', 'user_name', 'participant_name', 'name'], 'Attendee');
    $avatarUrl   = getReqParam($payload, ['avatarUrl', 'avatar_url', 'avatar'], '');
    $reason      = getReqParam($payload, ['reason', 'message'], 'Banned by host');

    if (empty($roomCode) || empty($userId)) {
        sendError('Missing required parameters: roomCode and userId', 400);
    }

    $room = getModerationRoom($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerAuthorizedModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can ban participants.', 403);
    }

    // Protection: Main Host cannot be banned
    if ($room && !empty($room['host_id']) && $room['host_id'] === $userId) {
        sendError('The Meeting Host cannot be banned or kicked.', 403);
    }

    // Lookup participant IP if stored
    $targetIP = '';
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT `ip_address` FROM `syimeet_participant_ips` WHERE `room_code` = ? AND `user_id` = ? LIMIT 1");
            $stmt->execute([$roomCode, $userId]);
            $row = $stmt->fetch();
            if ($row && !empty($row['ip_address'])) {
                $targetIP = $row['ip_address'];
            }
        } catch (Exception $e) {}
    }

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO `syimeet_banned_users` (`room_code`, `user_id`, `ip_address`, `display_name`, `avatar_url`, `banned_by`, `reason`)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE 
                    `ip_address`   = IF(VALUES(`ip_address`) != '', VALUES(`ip_address`), `ip_address`),
                    `display_name` = VALUES(`display_name`),
                    `avatar_url`   = VALUES(`avatar_url`),
                    `reason`       = VALUES(`reason`),
                    `created_at`   = CURRENT_TIMESTAMP
            ");
            $stmt->execute([$roomCode, $userId, $targetIP, $displayName, $avatarUrl, $callerId, $reason]);

            // Remove from waiting queue if present
            $stmt2 = $pdo->prepare("DELETE FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ?");
            $stmt2->execute([$roomCode, $userId]);
        } catch (Exception $e) {}
    }

    // Update File Cache
    $bannedList = getCachedBannedList($roomCode);
    $found = false;
    foreach ($bannedList as &$b) {
        if ($b['userId'] === $userId) {
            $b['displayName'] = $displayName;
            $b['avatarUrl']   = $avatarUrl;
            $b['reason']      = $reason;
            $b['bannedBy']    = $callerId;
            if (!empty($targetIP)) $b['ipAddress'] = $targetIP;
            $found = true;
            break;
        }
    }
    if (!$found) {
        $bannedList[] = [
            'userId'      => $userId,
            'displayName' => $displayName,
            'avatarUrl'   => $avatarUrl,
            'ipAddress'   => $targetIP,
            'reason'      => $reason,
            'bannedBy'    => $callerId,
            'time'        => time()
        ];
    }
    saveCachedBannedList($roomCode, $bannedList);

    sendSuccess([
        'roomCode' => $roomCode,
        'userId'   => $userId,
        'banned'   => true,
        'is_banned'=> true
    ], 'Participant kicked and permanently banned from this meeting room');
}

// ------------------------------------------------------------------------------
// Action 3: Unban Participant
// ------------------------------------------------------------------------------
if ($action === 'unban_user' || $action === 'unban') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);

    if (empty($roomCode) || empty($userId)) {
        sendError('Missing required parameters: roomCode and userId', 400);
    }

    $room = getModerationRoom($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerAuthorizedModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can unban participants.', 403);
    }

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("DELETE FROM `syimeet_banned_users` WHERE `room_code` = ? AND `user_id` = ?");
            $stmt->execute([$roomCode, $userId]);
        } catch (Exception $e) {}
    }

    $bannedList = getCachedBannedList($roomCode);
    $bannedList = array_values(array_filter($bannedList, function($item) use ($userId) {
        return ($item['userId'] ?? $item['user_id'] ?? '') !== $userId;
    }));
    saveCachedBannedList($roomCode, $bannedList);

    sendSuccess([
        'roomCode' => $roomCode,
        'userId'   => $userId,
        'banned'   => false,
        'is_banned'=> false
    ], 'Participant unbanned successfully');
}

// ------------------------------------------------------------------------------
// Action 4: Get Banned Users List
// ------------------------------------------------------------------------------
if ($action === 'get_banned' || $action === 'banned_list') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);

    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $room = getModerationRoom($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerAuthorizedModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can view the banned participants list.', 403);
    }

    $banned = [];
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT `user_id`, `display_name`, `avatar_url`, `ip_address`, `reason`, UNIX_TIMESTAMP(`created_at`) as `time` FROM `syimeet_banned_users` WHERE `room_code` = ? ORDER BY `created_at` DESC");
            $stmt->execute([$roomCode]);
            $rows = $stmt->fetchAll();
            foreach ($rows as $r) {
                $banned[] = [
                    'userId'      => $r['user_id'],
                    'displayName' => $r['display_name'],
                    'avatarUrl'   => $r['avatar_url'],
                    'ipAddress'   => $r['ip_address'],
                    'reason'      => $r['reason'],
                    'time'        => (int)$r['time']
                ];
            }
        } catch (Exception $e) {}
    }

    if (empty($banned)) {
        $banned = getCachedBannedList($roomCode);
    }

    sendSuccess([
        'banned' => $banned,
        'data'   => $banned,
        'count'  => count($banned)
    ], 'Banned participants retrieved');
}

sendError("Invalid action: '$action'. Supported actions: check_ban, ban_user, unban_user, get_banned", 400);
