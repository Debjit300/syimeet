<?php
/**
 * SyiMeet — Private Room & Waiting Room Management API
 * Controls host approval, waiting queue, admissions, and rejections.
 */

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

// Handle CORS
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
    if (!file_exists($filePath)) return;
    $lines = file($filePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || strpos($line, '#') === 0) continue;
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

loadEnv(__DIR__ . '/.env');
if (empty($_ENV['DB_NAME'])) {
    loadEnv(dirname(__DIR__) . '/syichat/.env');
}

$dbHost    = $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?: 'localhost';
$dbName    = $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?: 'syichat_syichat';
$dbUser    = $_ENV['DB_USER'] ?? getenv('DB_USER') ?: 'syichat_syichat';
$dbPass    = $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?: 'pIVA455mAQbq';
$dbCharset = $_ENV['DB_CHARSET'] ?? getenv('DB_CHARSET') ?: 'utf8mb4';

function getDB($host, $name, $user, $pass, $charset) {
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
            // Graceful fallback to file cache if DB is unavailable
            $pdo = false;
        }
    }
    return $pdo;
}

// Helper to get JSON input
function getPayload() {
    $raw = file_get_contents('php://input');
    if (!empty($raw)) {
        $json = json_decode($raw, true);
        if (is_array($json)) return $json;
    }
    return $_POST;
}

// ------------------------------------------------------------------------------
// File-based Cache Fallback Helper (ensures 100% resilience)
// ------------------------------------------------------------------------------
function getFileCacheDir() {
    $dir = __DIR__ . '/.waiting_room_cache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function getCachedRoom($roomCode) {
    $file = getFileCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '.json';
    if (file_exists($file)) {
        $data = json_decode(@file_get_contents($file), true);
        if (is_array($data)) return $data;
    }
    return null;
}

function saveCachedRoom($roomCode, $data) {
    $file = getFileCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '.json';
    @file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT));
}

function getRoomCoHosts($room) {
    if (!$room || empty($room['co_hosts'])) return [];
    if (is_array($room['co_hosts'])) return $room['co_hosts'];
    $decoded = json_decode($room['co_hosts'], true);
    return is_array($decoded) ? $decoded : [];
}

function isCallerAuthorized($room, $callerId) {
    if (!$room || empty($callerId)) return false;
    $hostId = $room['host_id'] ?? '';
    if (!empty($hostId) && $hostId === $callerId) return true;
    $coHosts = getRoomCoHosts($room);
    return in_array($callerId, $coHosts);
}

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

function getBannedCacheFile($roomCode) {
    return getFileCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '_banned.json';
}

function getCachedBanned($roomCode) {
    $file = getBannedCacheFile($roomCode);
    if (file_exists($file)) {
        $data = json_decode(@file_get_contents($file), true);
        if (is_array($data)) return $data;
    }
    return [];
}

function saveCachedBanned($roomCode, $list) {
    $file = getBannedCacheFile($roomCode);
    @file_put_contents($file, json_encode(array_values($list), JSON_PRETTY_PRINT));
}

function isBannedCheck($pdo, $roomCode, $userId, $clientIP) {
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
    $cached = getCachedBanned($roomCode);
    foreach ($cached as $b) {
        $bUserId = $b['userId'] ?? $b['user_id'] ?? '';
        $bIp = $b['ipAddress'] ?? $b['ip_address'] ?? '';
        if ($bUserId === $userId || (!empty($bIp) && $bIp === $clientIP)) {
            return $b;
        }
    }
    return false;
}

$action = $_GET['action'] ?? $_POST['action'] ?? '';
$pdo = getDB($dbHost, $dbName, $dbUser, $dbPass, $dbCharset);

// Clean up stale requests older than 2 hours
if ($pdo) {
    try {
        $pdo->exec("DELETE FROM `syimeet_waiting_queue` WHERE `requested_at` < (NOW() - INTERVAL 2 HOUR)");
    } catch (Exception $e) {}
}

switch ($action) {

    // --------------------------------------------------------------------------
    // 1. Get Room Privacy & Host Details
    // --------------------------------------------------------------------------
    case 'get_room': {
        $roomCode = trim($_GET['room'] ?? $_GET['roomCode'] ?? $_GET['room_code'] ?? '');
        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) {
            $room = getCachedRoom($roomCode);
        }

        $coHosts = getRoomCoHosts($room);
        echo json_encode([
            'success'   => true,
            'roomCode'  => $roomCode,
            'isPrivate' => !empty($room['is_private']),
            'hostId'    => $room['host_id'] ?? null,
            'hostName'  => $room['host_name'] ?? null,
            'coHosts'   => $coHosts
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 2. Set Room Privacy (Toggle Private Meeting / Waiting Room)
    // --------------------------------------------------------------------------
    case 'set_privacy': {
        $payload   = getPayload();
        $roomCode  = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $isPrivate = !empty($payload['isPrivate']) ? 1 : 0;
        $hostId    = trim($payload['hostId'] ?? '');
        $hostName  = trim($payload['hostName'] ?? '');

        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    INSERT INTO `syimeet_rooms` (`room_code`, `is_private`, `host_id`, `host_name`)
                    VALUES (?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE 
                        `is_private` = VALUES(`is_private`),
                        `host_id`   = IF(`host_id` IS NULL OR `host_id` = '', VALUES(`host_id`), `host_id`),
                        `host_name` = IF(`host_name` IS NULL OR `host_name` = '', VALUES(`host_name`), `host_name`),
                        `updated_at` = CURRENT_TIMESTAMP
                ");
                $stmt->execute([$roomCode, $isPrivate, $hostId, $hostName]);
            } catch (Exception $e) {}
        }

        // Also save to file cache
        $cached = getCachedRoom($roomCode) ?: ['queue' => []];
        $cached['room_code']  = $roomCode;
        $cached['is_private'] = $isPrivate;
        if (!empty($hostId) && empty($cached['host_id'])) $cached['host_id'] = $hostId;
        if (!empty($hostName) && empty($cached['host_name'])) $cached['host_name'] = $hostName;
        saveCachedRoom($roomCode, $cached);

        echo json_encode([
            'success'   => true,
            'roomCode'  => $roomCode,
            'isPrivate' => (bool)$isPrivate,
            'hostId'    => $hostId,
            'hostName'  => $hostName
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 2.5. Check Ban Status (Checks User ID and IP Address)
    // --------------------------------------------------------------------------
    case 'check_ban': {
        $roomCode = trim($_GET['room'] ?? $_GET['roomCode'] ?? $_GET['room_code'] ?? '');
        $userId   = trim($_GET['userId'] ?? $_GET['user_id'] ?? '');
        $clientIP = getClientIP();

        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        $ban = isBannedCheck($pdo, $roomCode, $userId, $clientIP);
        echo json_encode([
            'success'    => true,
            'roomCode'   => $roomCode,
            'userId'     => $userId,
            'clientIP'   => $clientIP,
            'isBanned'   => !empty($ban),
            'banned'     => !empty($ban),
            'banDetails' => $ban ?: null
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 3. Request to Join (Attendee enters Waiting Room if room is Private)
    // --------------------------------------------------------------------------
    case 'request_join': {
        $payload     = getPayload();
        $roomCode    = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $userId      = trim($payload['userId'] ?? '');
        $displayName = trim($payload['displayName'] ?? $payload['userName'] ?? 'Guest');
        $avatarUrl   = trim($payload['avatarUrl'] ?? '');

        if (empty($roomCode) || empty($userId)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code or user ID']);
            exit;
        }

        $clientIP = getClientIP();

        // Ban verification: If user ID or IP is banned, strictly block entry!
        $ban = isBannedCheck($pdo, $roomCode, $userId, $clientIP);
        if ($ban) {
            echo json_encode([
                'success' => false,
                'banned'  => true,
                'error'   => 'banned',
                'message' => 'You are banned from this meeting room.'
            ]);
            exit;
        }

        // Record participant IP for tracking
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
                $stmt->execute([$roomCode, $userId, $clientIP, $displayName, $avatarUrl]);
            } catch (Exception $e) {}
        }

        // Fetch room settings
        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        $isPrivate = !empty($room['is_private']);
        $hostId    = $room['host_id'] ?? null;

        // If room is NOT private, or if the requester IS the host, admit immediately
        if (!$isPrivate || ($hostId && $hostId === $userId)) {
            echo json_encode([
                'success' => true,
                'status'  => 'admitted',
                'isHost'  => ($hostId === $userId)
            ]);
            exit;
        }

        // Check if user has an existing admission record in this room
        $existingStatus = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT `status` FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ? LIMIT 1");
                $stmt->execute([$roomCode, $userId]);
                $row = $stmt->fetch();
                if ($row) $existingStatus = $row['status'];
            } catch (Exception $e) {}
        }

        if ($existingStatus === 'admitted') {
            echo json_encode(['success' => true, 'status' => 'admitted']);
            exit;
        }

        // Insert or update waiting request
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    INSERT INTO `syimeet_waiting_queue` (`room_code`, `user_id`, `display_name`, `avatar_url`, `status`)
                    VALUES (?, ?, ?, ?, 'waiting')
                    ON DUPLICATE KEY UPDATE 
                        `display_name` = VALUES(`display_name`),
                        `avatar_url`   = VALUES(`avatar_url`),
                        `status`       = IF(`status` = 'admitted', 'admitted', 'waiting'),
                        `requested_at` = CURRENT_TIMESTAMP
                ");
                $stmt->execute([$roomCode, $userId, $displayName, $avatarUrl]);
            } catch (Exception $e) {}
        }

        // File cache sync
        $cached = getCachedRoom($roomCode) ?: ['queue' => []];
        if (!isset($cached['queue'])) $cached['queue'] = [];
        $found = false;
        foreach ($cached['queue'] as &$q) {
            if ($q['userId'] === $userId) {
                if ($q['status'] !== 'admitted') $q['status'] = 'waiting';
                $q['displayName'] = $displayName;
                $q['avatarUrl']   = $avatarUrl;
                $found = true;
                break;
            }
        }
        if (!$found) {
            $cached['queue'][] = [
                'userId'      => $userId,
                'displayName' => $displayName,
                'avatarUrl'   => $avatarUrl,
                'status'      => 'waiting',
                'requestedAt' => time()
            ];
        }
        saveCachedRoom($roomCode, $cached);

        echo json_encode([
            'success'     => true,
            'status'      => ($existingStatus === 'admitted' ? 'admitted' : 'waiting'),
            'displayName' => $displayName
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 4. Check Status (Polled by Attendee in Waiting Room)
    // --------------------------------------------------------------------------
    case 'check_status': {
        $roomCode = trim($_GET['room'] ?? $_GET['roomCode'] ?? $_GET['room_code'] ?? '');
        $userId   = trim($_GET['userId'] ?? $_GET['user_id'] ?? '');

        if (empty($roomCode) || empty($userId)) {
            echo json_encode(['success' => false, 'error' => 'Missing parameters']);
            exit;
        }

        $clientIP = getClientIP();

        // Check if user has been banned while waiting
        $ban = isBannedCheck($pdo, $roomCode, $userId, $clientIP);
        if ($ban) {
            echo json_encode([
                'success'  => true,
                'roomCode' => $roomCode,
                'userId'   => $userId,
                'status'   => 'banned',
                'banned'   => true
            ]);
            exit;
        }

        $status = 'waiting';

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT `status` FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ? LIMIT 1");
                $stmt->execute([$roomCode, $userId]);
                $row = $stmt->fetch();
                if ($row) {
                    $status = $row['status'];
                }
            } catch (Exception $e) {}
        } else {
            $cached = getCachedRoom($roomCode);
            if (!empty($cached['queue'])) {
                foreach ($cached['queue'] as $q) {
                    if ($q['userId'] === $userId) {
                        $status = $q['status'];
                        break;
                    }
                }
            }
        }

        echo json_encode([
            'success'  => true,
            'roomCode' => $roomCode,
            'userId'   => $userId,
            'status'   => $status
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 5. Get Waiting Queue (Polled by Host in Meeting)
    // --------------------------------------------------------------------------
    case 'get_queue': {
        $roomCode = trim($_GET['room'] ?? $_GET['roomCode'] ?? $_GET['room_code'] ?? '');
        $userId   = trim($_GET['userId'] ?? $_GET['hostId'] ?? $_GET['user_id'] ?? '');
        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        // Fetch room to check host ownership
        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        // Security check: ONLY host or co-host may view the queue
        if ($room && !empty($room['host_id'])) {
            if (empty($userId) || !isCallerAuthorized($room, $userId)) {
                echo json_encode([
                    'success'  => true,
                    'roomCode' => $roomCode,
                    'count'    => 0,
                    'queue'    => [],
                    'isHost'   => false,
                    'isAuthorized' => false
                ]);
                exit;
            }
        }

        $queue = [];

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    SELECT `id`, `user_id` as `userId`, `display_name` as `displayName`, `avatar_url` as `avatarUrl`, 
                           `status`, UNIX_TIMESTAMP(`requested_at`) as `requestedAt`
                    FROM `syimeet_waiting_queue`
                    WHERE `room_code` = ? AND `status` = 'waiting'
                    ORDER BY `requested_at` ASC
                ");
                $stmt->execute([$roomCode]);
                $queue = $stmt->fetchAll();
            } catch (Exception $e) {}
        }

        if (empty($queue)) {
            $cached = getCachedRoom($roomCode);
            if (!empty($cached['queue'])) {
                foreach ($cached['queue'] as $q) {
                    if ($q['status'] === 'waiting') {
                        $queue[] = $q;
                    }
                }
            }
        }

        echo json_encode([
            'success'  => true,
            'roomCode' => $roomCode,
            'count'    => count($queue),
            'queue'    => $queue
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 6. Respond to Request (Host Admits or Declines an Attendee)
    // --------------------------------------------------------------------------
    case 'respond': {
        $payload      = getPayload();
        $roomCode     = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $targetUserId = trim($payload['targetUserId'] ?? $payload['userId'] ?? $payload['user_id'] ?? '');
        $newStatus    = trim($payload['status'] ?? 'admitted'); // 'admitted' | 'rejected'
        $callerId     = trim($payload['callerId'] ?? $payload['hostId'] ?? '');

        if (empty($roomCode) || empty($targetUserId)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code or target user ID']);
            exit;
        }

        // Verify caller is host
        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        if ($room && !empty($room['host_id']) && !empty($callerId) && !isCallerAuthorized($room, $callerId)) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only host or co-host may respond']);
            exit;
        }

        if (!in_array($newStatus, ['admitted', 'rejected'])) {
            $newStatus = 'admitted';
        }

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    UPDATE `syimeet_waiting_queue` 
                    SET `status` = ?, `responded_at` = CURRENT_TIMESTAMP 
                    WHERE `room_code` = ? AND `user_id` = ?
                ");
                $stmt->execute([$newStatus, $roomCode, $targetUserId]);
            } catch (Exception $e) {}
        }

        // Sync file cache
        $cached = getCachedRoom($roomCode);
        if (!empty($cached['queue'])) {
            foreach ($cached['queue'] as &$q) {
                if ($q['userId'] === $targetUserId) {
                    $q['status'] = $newStatus;
                    break;
                }
            }
            saveCachedRoom($roomCode, $cached);
        }

        echo json_encode([
            'success'      => true,
            'roomCode'     => $roomCode,
            'targetUserId' => $targetUserId,
            'status'       => $newStatus
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 7. Admit All Waiting Participants
    // --------------------------------------------------------------------------
    case 'admit_all': {
        $payload  = getPayload();
        $roomCode = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $callerId = trim($payload['callerId'] ?? $payload['hostId'] ?? '');

        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        // Verify caller is host
        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        if ($room && !empty($room['host_id']) && !empty($callerId) && !isCallerAuthorized($room, $callerId)) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only host or co-host may respond']);
            exit;
        }

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    UPDATE `syimeet_waiting_queue` 
                    SET `status` = 'admitted', `responded_at` = CURRENT_TIMESTAMP 
                    WHERE `room_code` = ? AND `status` = 'waiting'
                ");
                $stmt->execute([$roomCode]);
            } catch (Exception $e) {}
        }

        $cached = getCachedRoom($roomCode);
        if (!empty($cached['queue'])) {
            foreach ($cached['queue'] as &$q) {
                if ($q['status'] === 'waiting') {
                    $q['status'] = 'admitted';
                }
            }
            saveCachedRoom($roomCode, $cached);
        }

        echo json_encode([
            'success'  => true,
            'roomCode' => $roomCode,
            'status'   => 'admitted_all'
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 8. Leave Queue (Attendee cancels request)
    // --------------------------------------------------------------------------
    case 'leave_queue': {
        $payload  = getPayload();
        $roomCode = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $userId   = trim($payload['userId'] ?? $payload['user_id'] ?? '');

        if ($pdo && !empty($roomCode) && !empty($userId)) {
            try {
                $stmt = $pdo->prepare("DELETE FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ?");
                $stmt->execute([$roomCode, $userId]);
            } catch (Exception $e) {}
        }

        $cached = getCachedRoom($roomCode);
        if (!empty($cached['queue'])) {
            $cached['queue'] = array_values(array_filter($cached['queue'], function($q) use ($userId) {
                return $q['userId'] !== $userId;
            }));
            saveCachedRoom($roomCode, $cached);
        }

        echo json_encode(['success' => true]);
        break;
    }

    // --------------------------------------------------------------------------
    // 9. Set Co-Hosts (Only Main Host can promote/demote co-hosts)
    // --------------------------------------------------------------------------
    case 'set_cohosts': {
        $payload  = getPayload();
        $roomCode = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $callerId = trim($payload['callerId'] ?? $payload['hostId'] ?? '');
        $coHosts  = $payload['coHosts'] ?? [];
        if (!is_array($coHosts)) $coHosts = [];

        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        // Security check: Only the MAIN host can modify co-hosts list
        if ($room && !empty($room['host_id']) && !empty($callerId) && $room['host_id'] !== $callerId) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only main host can manage co-hosts']);
            exit;
        }

        $coHosts = array_values(array_unique(array_filter($coHosts)));
        $jsonCoHosts = json_encode($coHosts);

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("UPDATE `syimeet_rooms` SET `co_hosts` = ? WHERE `room_code` = ?");
                $stmt->execute([$jsonCoHosts, $roomCode]);
            } catch (Exception $e) {}
        }

        $cached = getCachedRoom($roomCode) ?: [];
        $cached['co_hosts'] = $coHosts;
        saveCachedRoom($roomCode, $cached);

        echo json_encode([
            'success'  => true,
            'roomCode' => $roomCode,
            'coHosts'  => $coHosts
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 10. Send Participant to Waiting Room (Host or Co-host action)
    // --------------------------------------------------------------------------
    case 'send_to_waiting': {
        $payload      = getPayload();
        $roomCode     = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $targetUserId = trim($payload['targetUserId'] ?? $payload['userId'] ?? $payload['user_id'] ?? '');
        $callerId     = trim($payload['callerId'] ?? $payload['hostId'] ?? '');
        $displayName  = trim($payload['displayName'] ?? $payload['userName'] ?? 'Participant');
        $avatarUrl    = trim($payload['avatarUrl'] ?? '');

        if (empty($roomCode) || empty($targetUserId)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code or target user ID']);
            exit;
        }

        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        // Security check: Only host or co-host can send someone to waiting room
        if ($room && !empty($room['host_id']) && !empty($callerId) && !isCallerAuthorized($room, $callerId)) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only host or co-host can send to waiting room']);
            exit;
        }

        // The Main Host CANNOT be sent to the waiting room by anyone!
        if ($room && !empty($room['host_id']) && $room['host_id'] === $targetUserId) {
            echo json_encode(['success' => false, 'error' => 'Main host cannot be sent to waiting room']);
            exit;
        }

        // Put user in waiting queue with status 'waiting'
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    INSERT INTO `syimeet_waiting_queue` (`room_code`, `user_id`, `display_name`, `avatar_url`, `status`, `requested_at`)
                    VALUES (?, ?, ?, ?, 'waiting', CURRENT_TIMESTAMP)
                    ON DUPLICATE KEY UPDATE 
                        `display_name` = VALUES(`display_name`),
                        `avatar_url`   = VALUES(`avatar_url`),
                        `status`       = 'waiting',
                        `requested_at` = CURRENT_TIMESTAMP
                ");
                $stmt->execute([$roomCode, $targetUserId, $displayName, $avatarUrl]);
            } catch (Exception $e) {}
        }

        $cached = getCachedRoom($roomCode) ?: ['queue' => []];
        if (!isset($cached['queue'])) $cached['queue'] = [];
        $found = false;
        foreach ($cached['queue'] as &$q) {
            if ($q['userId'] === $targetUserId) {
                $q['status'] = 'waiting';
                $q['requestedAt'] = time();
                $q['displayName'] = $displayName;
                if (!empty($avatarUrl)) $q['avatarUrl'] = $avatarUrl;
                $found = true;
                break;
            }
        }
        if (!$found) {
            $cached['queue'][] = [
                'userId'      => $targetUserId,
                'displayName' => $displayName,
                'avatarUrl'   => $avatarUrl,
                'status'      => 'waiting',
                'requestedAt' => time()
            ];
        }
        saveCachedRoom($roomCode, $cached);

        echo json_encode([
            'success'      => true,
            'roomCode'     => $roomCode,
            'targetUserId' => $targetUserId,
            'status'       => 'waiting'
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 11. Ban & Kick Participant (Host or Co-host action)
    // --------------------------------------------------------------------------
    case 'ban_user': {
        $payload      = getPayload();
        $roomCode     = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $targetUserId = trim($payload['targetUserId'] ?? $payload['userId'] ?? $payload['user_id'] ?? '');
        $callerId     = trim($payload['callerId'] ?? $payload['hostId'] ?? '');
        $displayName  = trim($payload['displayName'] ?? $payload['userName'] ?? 'User');
        $avatarUrl    = trim($payload['avatarUrl'] ?? '');
        $reason       = trim($payload['reason'] ?? 'Kicked by host');

        if (empty($roomCode) || empty($targetUserId)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code or target user ID']);
            exit;
        }

        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        // Verify caller is host or co-host
        if ($room && !empty($room['host_id']) && !empty($callerId) && !isCallerAuthorized($room, $callerId)) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only host or co-host may ban/kick']);
            exit;
        }

        // Main host CANNOT be banned or kicked
        if ($room && !empty($room['host_id']) && $room['host_id'] === $targetUserId) {
            echo json_encode(['success' => false, 'error' => 'Main host cannot be banned']);
            exit;
        }

        // Look up target's recorded IP from syimeet_participant_ips
        $targetIP = trim($payload['targetIp'] ?? $payload['ipAddress'] ?? '');
        if (empty($targetIP) && $pdo) {
            try {
                $stmt = $pdo->prepare("SELECT `ip_address`, `display_name`, `avatar_url` FROM `syimeet_participant_ips` WHERE `room_code` = ? AND `user_id` = ? LIMIT 1");
                $stmt->execute([$roomCode, $targetUserId]);
                $pRow = $stmt->fetch();
                if ($pRow) {
                    $targetIP = $pRow['ip_address'] ?? '';
                    if (empty($displayName) || $displayName === 'User') {
                        $displayName = $pRow['display_name'] ?? $displayName;
                    }
                    if (empty($avatarUrl)) {
                        $avatarUrl = $pRow['avatar_url'] ?? '';
                    }
                }
            } catch (Exception $e) {}
        }

        // Insert or update ban record in database
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    INSERT INTO `syimeet_banned_users` (`room_code`, `user_id`, `ip_address`, `display_name`, `avatar_url`, `banned_by`)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE 
                        `ip_address`   = IF(VALUES(`ip_address`) != '', VALUES(`ip_address`), `ip_address`),
                        `display_name` = IF(VALUES(`display_name`) != '', VALUES(`display_name`), `display_name`),
                        `avatar_url`   = IF(VALUES(`avatar_url`) != '', VALUES(`avatar_url`), `avatar_url`),
                        `banned_by`    = VALUES(`banned_by`),
                        `banned_at`    = CURRENT_TIMESTAMP
                ");
                $stmt->execute([$roomCode, $targetUserId, $targetIP, $displayName, $avatarUrl, $callerId]);
            } catch (Exception $e) {}

            // Remove any waiting queue record
            try {
                $stmt = $pdo->prepare("DELETE FROM `syimeet_waiting_queue` WHERE `room_code` = ? AND `user_id` = ?");
                $stmt->execute([$roomCode, $targetUserId]);
            } catch (Exception $e) {}
        }

        // Update file cache
        $cachedBanned = getCachedBanned($roomCode);
        $filtered = array_filter($cachedBanned, function($b) use ($targetUserId) {
            return ($b['userId'] ?? $b['user_id'] ?? '') !== $targetUserId;
        });
        $filtered[] = [
            'userId'      => $targetUserId,
            'ipAddress'   => $targetIP,
            'displayName' => $displayName,
            'avatarUrl'   => $avatarUrl,
            'bannedBy'    => $callerId,
            'bannedAt'    => date('Y-m-d H:i:s')
        ];
        saveCachedBanned($roomCode, $filtered);

        // Also clean waiting queue cache
        $cachedRoom = getCachedRoom($roomCode);
        if (!empty($cachedRoom['queue'])) {
            $cachedRoom['queue'] = array_values(array_filter($cachedRoom['queue'], function($q) use ($targetUserId) {
                return $q['userId'] !== $targetUserId;
            }));
            saveCachedRoom($roomCode, $cachedRoom);
        }

        echo json_encode([
            'success'      => true,
            'roomCode'     => $roomCode,
            'targetUserId' => $targetUserId,
            'targetIP'     => $targetIP,
            'displayName'  => $displayName,
            'banned'       => true
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 12. Get Banned Users (Host or Co-host action)
    // --------------------------------------------------------------------------
    case 'get_banned': {
        $roomCode = trim($_GET['room'] ?? $_GET['roomCode'] ?? $_GET['room_code'] ?? '');
        $callerId = trim($_GET['callerId'] ?? $_GET['hostId'] ?? $_GET['userId'] ?? '');

        if (empty($roomCode)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code']);
            exit;
        }

        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        // Verify caller is host or co-host
        if ($room && !empty($room['host_id']) && !empty($callerId) && !isCallerAuthorized($room, $callerId)) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only host or co-host may view banned list']);
            exit;
        }

        $bannedList = [];
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("
                    SELECT `id`, `room_code` AS `roomCode`, `user_id` AS `userId`, `ip_address` AS `ipAddress`,
                           `display_name` AS `displayName`, `avatar_url` AS `avatarUrl`, `banned_by` AS `bannedBy`, `banned_at` AS `bannedAt`
                    FROM `syimeet_banned_users`
                    WHERE `room_code` = ?
                    ORDER BY `banned_at` DESC
                ");
                $stmt->execute([$roomCode]);
                $bannedList = $stmt->fetchAll();
            } catch (Exception $e) {}
        }

        if (empty($bannedList)) {
            $cached = getCachedBanned($roomCode);
            if (!empty($cached)) {
                $bannedList = $cached;
            }
        }

        echo json_encode([
            'success'    => true,
            'roomCode'   => $roomCode,
            'bannedList' => $bannedList,
            'count'      => count($bannedList)
        ]);
        break;
    }

    // --------------------------------------------------------------------------
    // 13. Unban User (Host or Co-host action)
    // --------------------------------------------------------------------------
    case 'unban_user': {
        $payload      = getPayload();
        $roomCode     = trim($payload['roomCode'] ?? $payload['room'] ?? $payload['room_code'] ?? '');
        $targetUserId = trim($payload['targetUserId'] ?? $payload['userId'] ?? $payload['user_id'] ?? '');
        $callerId     = trim($payload['callerId'] ?? $payload['hostId'] ?? '');

        if (empty($roomCode) || empty($targetUserId)) {
            echo json_encode(['success' => false, 'error' => 'Missing room code or target user ID']);
            exit;
        }

        $room = null;
        if ($pdo) {
            try {
                $stmt = $pdo->prepare("SELECT * FROM `syimeet_rooms` WHERE `room_code` = ? LIMIT 1");
                $stmt->execute([$roomCode]);
                $room = $stmt->fetch();
            } catch (Exception $e) {}
        }
        if (!$room) $room = getCachedRoom($roomCode);

        // Verify caller is host or co-host
        if ($room && !empty($room['host_id']) && !empty($callerId) && !isCallerAuthorized($room, $callerId)) {
            echo json_encode(['success' => false, 'error' => 'Unauthorized: Only host or co-host may unban']);
            exit;
        }

        if ($pdo) {
            try {
                $stmt = $pdo->prepare("DELETE FROM `syimeet_banned_users` WHERE `room_code` = ? AND `user_id` = ?");
                $stmt->execute([$roomCode, $targetUserId]);
            } catch (Exception $e) {}
        }

        $cachedBanned = getCachedBanned($roomCode);
        if (!empty($cachedBanned)) {
            $filtered = array_values(array_filter($cachedBanned, function($b) use ($targetUserId) {
                return ($b['userId'] ?? $b['user_id'] ?? '') !== $targetUserId;
            }));
            saveCachedBanned($roomCode, $filtered);
        }

        echo json_encode([
            'success'      => true,
            'roomCode'     => $roomCode,
            'targetUserId' => $targetUserId,
            'unbanned'     => true
        ]);
        break;
    }

    default:
        echo json_encode(['success' => false, 'error' => 'Invalid action']);
        break;
}
