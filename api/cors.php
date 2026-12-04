<?php
/**
 * SyiMeet - REST API Helper & CORS Expose Module
 * Fully exposes SyiMeet REST APIs for Mobile Apps (Flutter, React Native, iOS, Android, etc.)
 */

// ------------------------------------------------------------------------------
// 1. Expose Full CORS Headers for Any Mobile Client or Web Origin
// ------------------------------------------------------------------------------
$origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
header("Access-Control-Allow-Origin: $origin");
header("Access-Control-Allow-Credentials: true");
header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, PATCH");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-Session-Token, Origin, Accept, X-API-KEY, X-API-SECRET, Cache-Control");
header("Access-Control-Max-Age: 86400");
header("Content-Type: application/json; charset=UTF-8");
header("X-Content-Type-Options: nosniff");
header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
header("Pragma: no-cache");

// Immediately respond to preflight OPTIONS requests
if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// ------------------------------------------------------------------------------
// 2. Load Environment Variables (.env)
// ------------------------------------------------------------------------------
function loadEnvFile($filePath) {
    if (!file_exists($filePath)) {
        return;
    }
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

loadEnvFile(__DIR__ . '/../.env');
if (empty($_ENV['KYNITIK_API_KEY'])) {
    loadEnvFile(dirname(__DIR__, 2) . '/.env');
}

// ------------------------------------------------------------------------------
// 3. Database Connection Helper (MariaDB / MySQL)
// ------------------------------------------------------------------------------
function getApiDb() {
    static $pdo = null;
    if ($pdo === null) {
        $host    = $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?: 'localhost';
        $name    = $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?: 'syichat_syichat';
        $user    = $_ENV['DB_USER'] ?? getenv('DB_USER') ?: 'syichat_syichat';
        $pass    = $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?: 'pIVA455mAQbq';
        $charset = $_ENV['DB_CHARSET'] ?? getenv('DB_CHARSET') ?: 'utf8mb4';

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

// ------------------------------------------------------------------------------
// 4. Client IP Resolution (Cloudflare, Proxy, & Direct)
// ------------------------------------------------------------------------------
function getApiClientIP() {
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

// ------------------------------------------------------------------------------
// 5. Payload Parser (Supports Raw JSON Body, POST, & GET)
// ------------------------------------------------------------------------------
function getApiPayload() {
    $raw = @file_get_contents('php://input');
    $json = json_decode($raw, true);
    if (is_array($json)) {
        return array_merge($_GET, $json);
    }
    return array_merge($_GET, $_POST);
}

function getReqParam($payload, $keys, $default = '') {
    if (!is_array($keys)) $keys = [$keys];
    foreach ($keys as $k) {
        if (isset($payload[$k]) && $payload[$k] !== '') {
            return is_string($payload[$k]) ? trim($payload[$k]) : $payload[$k];
        }
        if (isset($_GET[$k]) && $_GET[$k] !== '') {
            return is_string($_GET[$k]) ? trim($_GET[$k]) : $_GET[$k];
        }
        if (isset($_POST[$k]) && $_POST[$k] !== '') {
            return is_string($_POST[$k]) ? trim($_POST[$k]) : $_POST[$k];
        }
    }
    return $default;
}

// ------------------------------------------------------------------------------
// 6. Standardized JSON Output Helpers
// ------------------------------------------------------------------------------
function sendSuccess($data = [], $message = 'Success', $httpCode = 200) {
    http_response_code($httpCode);
    $response = [
        'status'    => 'success',
        'success'   => true,
        'message'   => $message,
        'timestamp' => time()
    ];
    if (is_array($data)) {
        $response = array_merge($response, $data);
    } else {
        $response['data'] = $data;
    }
    echo json_encode($response, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function sendError($message = 'An error occurred', $httpCode = 400, $extra = []) {
    http_response_code($httpCode);
    $response = array_merge([
        'status'    => 'error',
        'success'   => false,
        'error'     => $message,
        'message'   => $message,
        'timestamp' => time()
    ], $extra);
    echo json_encode($response, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

// ------------------------------------------------------------------------------
// 7. File Cache Fallback for Waiting Room & Moderation
// ------------------------------------------------------------------------------
function getApiCacheDir() {
    $dir = __DIR__ . '/../.waiting_room_cache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function getApiCachedRoom($roomCode) {
    $file = getApiCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '.json';
    if (file_exists($file)) {
        $data = json_decode(@file_get_contents($file), true);
        if (is_array($data)) return $data;
    }
    return null;
}

function saveApiCachedRoom($roomCode, $data) {
    $file = getApiCacheDir() . '/' . preg_replace('/[^a-zA-Z0-9_-]/', '', $roomCode) . '.json';
    @file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}
