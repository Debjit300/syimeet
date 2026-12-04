<?php
/**
 * SyiMeet - REST API Root Gateway & Service Health Check
 * Route: GET /api or GET /api/index.php
 */

require_once __DIR__ . '/cors.php';

$protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || $_SERVER['SERVER_PORT'] == 443 ? "https://" : "http://";
$host = $_SERVER['HTTP_HOST'] ?? 'syimeet.com';
$baseUrl = $protocol . $host . '/api';

$sfuGateway = $_ENV['LIVEKIT_URL'] ?? getenv('LIVEKIT_URL') ?: 'wss://sfu.syichat.com';

sendSuccess([
    'service'       => 'SyiMeet Universal Native REST API',
    'version'       => '2.9.0',
    'status'        => 'operational',
    'healthy'       => true,
    'documentation' => $baseUrl . '/README.md',
    'sfu_websocket' => $sfuGateway,
    'endpoints'     => [
        'token' => [
            'route'       => $baseUrl . '/token',
            'methods'     => ['POST', 'GET'],
            'description' => 'Generates LiveKit SFU WebRTC room tokens for host and attendees'
        ],
        'auth' => [
            'route'       => $baseUrl . '/auth',
            'methods'     => ['GET', 'POST'],
            'description' => 'Validates SyiChat SSO session, Bearer tokens, or provisions guest identities'
        ],
        'rooms' => [
            'route'       => $baseUrl . '/rooms',
            'methods'     => ['GET', 'POST'],
            'description' => 'Creates meeting codes, queries room metadata, toggles privacy, manages co-hosts'
        ],
        'waiting' => [
            'route'       => $baseUrl . '/waiting',
            'methods'     => ['GET', 'POST'],
            'description' => 'Lobby queue, admission requests, status polling, host admit/decline operations'
        ],
        'moderation' => [
            'route'       => $baseUrl . '/moderation',
            'methods'     => ['GET', 'POST'],
            'description' => 'Host participant moderation, kick/ban enforcements, IP tracking, unban controls'
        ]
    ]
], 'SyiMeet API Gateway is online');
