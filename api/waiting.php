<?php
/**
 * SyiMeet - Waiting Room & Admission Queue REST API for Native Mobile Apps
 * Route: GET /api/waiting.php or POST /api/waiting.php
 */

require_once __DIR__ . '/cors.php';

$payload = getApiPayload();
$action  = trim($payload['action'] ?? $_GET['action'] ?? 'check_status');

$pdo = getApiDb();

function getRoomRecord($pdo, $roomCode) {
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

function isCallerModerator($room, $callerId) {
    if (!$room || empty($callerId)) return false;
    $hostId = $room['host_id'] ?? '';
    if (!empty($hostId) && $hostId === $callerId) return true;
    $coHosts = $room['co_hosts'] ?? [];
    if (!is_array($coHosts)) {
        $coHosts = json_decode($coHosts, true);
    }
    return is_array($coHosts) && in_array($callerId, $coHosts);
}

// ------------------------------------------------------------------------------
// Action 1: Request Admission into Room
// ------------------------------------------------------------------------------
if ($action === 'request_join' || $action === 'request') {
    $roomCode  = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId    = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);
    $userName  = getReqParam($payload, ['userName', 'user_name', 'participant_name', 'participantName', 'name'], 'Guest');
    $avatarUrl = getReqParam($payload, ['avatarUrl', 'avatar_url', 'avatar'], '');

    if (empty($roomCode) || empty($userId)) {
        sendError('Missing required parameters: roomCode and userId', 400);
    }

    $room = getRoomRecord($pdo, $roomCode);
    $isPrivate = !empty($room['is_private']);
    $isHost = (!empty($room['host_id']) && $room['host_id'] === $userId);

    // If room is public or requester is the host, admit immediately
    if (!$isPrivate || $isHost) {
        sendSuccess([
            'status'     => 'admitted',
            'join_status'=> 'admitted',
            'isPrivate'  => $isPrivate,
            'isHost'     => $isHost
        ], 'Admitted immediately');
    }

    // Add to MariaDB queue
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO `syimeet_waiting_queue` (`room_code`, `user_id`, `display_name`, `avatar_url`, `status`)
                VALUES (?, ?, ?, ?, 'waiting')
                ON DUPLICATE KEY UPDATE 
                    `display_name` = VALUES(`display_name`),
                    `avatar_url`   = VALUES(`avatar_url`),
                    `status`       = IF(`status` = 'rejected', 'waiting', `status`),
                    `updated_at`   = CURRENT_TIMESTAMP
            ");
            $stmt->execute([$roomCode, $userId, $userName, $avatarUrl]);
        } catch (Exception $e) {}
    }

    // Save to File Cache
    $cached = getApiCachedRoom($roomCode) ?: ['room_code' => $roomCode, 'queue' => []];
    $queue = $cached['queue'] ?? [];
    $found = false;
    foreach ($queue as &$item) {
        if ($item['userId'] === $userId) {
            $item['name'] = $userName;
            $item['avatar'] = $avatarUrl;
            if ($item['status'] === 'rejected') $item['status'] = 'waiting';
            $found = true;
            break;
        }
    }
    if (!$found) {
        $queue[] = [
            'userId' => $userId,
            'name'   => $userName,
            'avatar' => $avatarUrl,
            'status' => 'waiting',
            'time'   => time()
        ];
    }
    $cached['queue'] = $queue;
    saveApiCachedRoom($roomCode, $cached);

    sendSuccess([
        'status'      => 'waiting',
        'join_status' => 'waiting',
        'roomCode'    => $roomCode,
        'userId'      => $userId,
        'isPrivate'   => true
    ], 'Admission requested, waiting in lobby');
}

// ------------------------------------------------------------------------------
// Action 2: Check Admission Status (Polled by Attendee)
// ------------------------------------------------------------------------------
if ($action === 'check_status' || $action === 'status') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);

    if (empty($roomCode) || empty($userId)) {
        sendError('Missing required parameters: roomCode and userId', 400);
    }

    $room = getRoomRecord($pdo, $roomCode);
    if (!$room || empty($room['is_private'])) {
        sendSuccess(['status' => 'admitted', 'join_status' => 'admitted'], 'Room is public');
    }

    $status = 'waiting';
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT `status` FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ? LIMIT 1");
            $stmt->execute([$roomCode, $userId]);
            $row = $stmt->fetch();
            if ($row) $status = $row['status'];
        } catch (Exception $e) {}
    }

    if ($status === 'waiting') {
        $cached = getApiCachedRoom($roomCode);
        if ($cached && !empty($cached['queue'])) {
            foreach ($cached['queue'] as $item) {
                if ($item['userId'] === $userId) {
                    $status = $item['status'] ?? 'waiting';
                    break;
                }
            }
        }
    }

    sendSuccess([
        'status'      => $status,
        'join_status' => $status,
        'roomCode'    => $roomCode,
        'userId'      => $userId
    ], 'Status retrieved');
}

// ------------------------------------------------------------------------------
// Action 3: Get Waiting Queue (Polled by Host / Co-Hosts)
// ------------------------------------------------------------------------------
if ($action === 'get_queue' || $action === 'queue') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);

    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $room = getRoomRecord($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can view the admission queue.', 403);
    }

    $queue = [];
    if ($pdo) {
        try {
            $stmt = $pdo->prepare("SELECT `user_id`, `display_name`, `avatar_url`, `status`, UNIX_TIMESTAMP(`created_at`) as `time` FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `status` = 'waiting' ORDER BY `created_at` ASC");
            $stmt->execute([$roomCode]);
            $rows = $stmt->fetchAll();
            foreach ($rows as $r) {
                $queue[] = [
                    'userId' => $r['user_id'],
                    'name'   => $r['display_name'],
                    'avatar' => $r['avatar_url'],
                    'status' => $r['status'],
                    'time'   => (int)$r['time']
                ];
            }
        } catch (Exception $e) {}
    }

    if (empty($queue)) {
        $cached = getApiCachedRoom($roomCode);
        if ($cached && !empty($cached['queue'])) {
            foreach ($cached['queue'] as $item) {
                if (($item['status'] ?? '') === 'waiting') {
                    $queue[] = $item;
                }
            }
        }
    }

    sendSuccess([
        'data'  => $queue,
        'queue' => $queue,
        'count' => count($queue)
    ], 'Queue retrieved');
}

// ------------------------------------------------------------------------------
// Action 4: Respond to Specific Attendee (Admit / Reject)
// ------------------------------------------------------------------------------
if ($action === 'respond') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);
    $response = getReqParam($payload, ['response', 'decision', 'status'], 'admit');
    $status   = ($response === 'admit' || $response === 'admitted') ? 'admitted' : 'rejected';
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);

    if (empty($roomCode) || empty($userId)) {
        sendError('Missing required parameters: roomCode and userId', 400);
    }

    $room = getRoomRecord($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can admit or decline participants.', 403);
    }

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("UPDATE `syimeet_waiting_queue` SET `status` = ?, `updated_at` = CURRENT_TIMESTAMP WHERE `room_code` = ? AND `user_id` = ?");
            $stmt->execute([$status, $roomCode, $userId]);
        } catch (Exception $e) {}
    }

    $cached = getApiCachedRoom($roomCode) ?: ['room_code' => $roomCode, 'queue' => []];
    $queue = $cached['queue'] ?? [];
    foreach ($queue as &$item) {
        if ($item['userId'] === $userId) {
            $item['status'] = $status;
            break;
        }
    }
    $cached['queue'] = $queue;
    saveApiCachedRoom($roomCode, $cached);

    sendSuccess([
        'roomCode' => $roomCode,
        'userId'   => $userId,
        'status'   => $status
    ], "Participant successfully {$status}");
}

// ------------------------------------------------------------------------------
// Action 5: Admit All Waiting Attendees
// ------------------------------------------------------------------------------
if ($action === 'admit_all') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);

    if (empty($roomCode)) {
        sendError('Missing required parameter: roomCode', 400);
    }

    $room = getRoomRecord($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can admit participants.', 403);
    }

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("UPDATE `syimeet_waiting_queue` SET `status` = 'admitted', `updated_at` = CURRENT_TIMESTAMP WHERE `room_code` = ? AND `status` = 'waiting'");
            $stmt->execute([$roomCode]);
        } catch (Exception $e) {}
    }

    $cached = getApiCachedRoom($roomCode) ?: ['room_code' => $roomCode, 'queue' => []];
    $queue = $cached['queue'] ?? [];
    foreach ($queue as &$item) {
        if ($item['status'] === 'waiting') {
            $item['status'] = 'admitted';
        }
    }
    $cached['queue'] = $queue;
    saveApiCachedRoom($roomCode, $cached);

    sendSuccess([
        'roomCode' => $roomCode,
        'status'   => 'admitted'
    ], 'All waiting participants admitted');
}

// ------------------------------------------------------------------------------
// Action 6: Demote Active Participant to Waiting Room
// ------------------------------------------------------------------------------
if ($action === 'send_to_waiting' || $action === 'demote') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);
    $callerId = getReqParam($payload, ['callerId', 'caller_id', 'hostId', 'host_id', 'moderatorId', 'moderator_id']);
    $userName = getReqParam($payload, ['userName', 'user_name', 'participant_name', 'participantName', 'name'], 'Attendee');

    if (empty($roomCode) || empty($userId)) {
        sendError('Missing required parameters: roomCode and userId', 400);
    }

    $room = getRoomRecord($pdo, $roomCode);
    if ($room && !empty($callerId) && !isCallerModerator($room, $callerId)) {
        sendError('Only the Host or Co-Hosts can send participants to waiting room.', 403);
    }

    if ($pdo) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO `syimeet_waiting_queue` (`room_code`, `user_id`, `display_name`, `status`)
                VALUES (?, ?, ?, 'waiting')
                ON DUPLICATE KEY UPDATE `status` = 'waiting', `updated_at` = CURRENT_TIMESTAMP
            ");
            $stmt->execute([$roomCode, $userId, $userName]);
        } catch (Exception $e) {}
    }

    $cached = getApiCachedRoom($roomCode) ?: ['room_code' => $roomCode, 'queue' => []];
    $queue = $cached['queue'] ?? [];
    $found = false;
    foreach ($queue as &$item) {
        if ($item['userId'] === $userId) {
            $item['status'] = 'waiting';
            $found = true;
            break;
        }
    }
    if (!$found) {
        $queue[] = [
            'userId' => $userId,
            'name'   => $userName,
            'status' => 'waiting',
            'time'   => time()
        ];
    }
    $cached['queue'] = $queue;
    saveApiCachedRoom($roomCode, $cached);

    sendSuccess([
        'roomCode' => $roomCode,
        'userId'   => $userId,
        'status'   => 'waiting'
    ], 'Participant demoted to waiting room');
}

// ------------------------------------------------------------------------------
// Action 7: Leave Queue
// ------------------------------------------------------------------------------
if ($action === 'leave_queue' || $action === 'leave') {
    $roomCode = getReqParam($payload, ['roomCode', 'room_id', 'room', 'roomId', 'room_code']);
    $userId   = getReqParam($payload, ['userId', 'user_id', 'participant_id', 'participantId', 'identity']);

    if (!empty($roomCode) && !empty($userId)) {
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("DELETE FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ?");
                $stmt->execute([$roomCode, $userId]);
            } catch (Exception $e) {}
        }

        $cached = getApiCachedRoom($roomCode);
        if ($cached && !empty($cached['queue'])) {
            $cached['queue'] = array_values(array_filter($cached['queue'], function($item) use ($userId) {
                return $item['userId'] !== $userId;
            }));
            saveApiCachedRoom($roomCode, $cached);
        }
    }

    sendSuccess([], 'Left waiting queue');
}

sendError("Invalid action: '$action'. Supported actions: request_join, check_status, get_queue, respond, admit_all, send_to_waiting, leave_queue", 400);
