# 🚀 SyiMeet — Universal REST API & Native App Developer Guide

> **Official Developer Guide for Building Native Mobile Apps (Flutter, React Native, iOS Swift, Android Kotlin, macOS & Windows Desktop)**  
> **Production Base URL**: `https://syimeet.com/api`  
> **SFU Media Gateway**: `wss://sfu.syichat.com`  
> **Protocol Specification**: REST (JSON) + LiveKit WebRTC (SFU)  
> **Version**: 2.9.0 (Exposed Native Mobile Suite)  

---

## 📌 Table of Contents
1. [Overview & Architecture](#1-overview--architecture)
2. [CORS & Global Request Headers](#2-cors--global-request-headers)
3. [Authentication & Guest Identity API](#3-authentication--guest-identity-api)
4. [SFU WebRTC Room Token API](#4-sfu-webrtc-room-token-api)
5. [Meeting Rooms API](#5-meeting-rooms-api)
6. [Waiting Room & Admission Queue API](#6-waiting-room--admission-queue-api)
7. [Participant Moderation & Ban API](#7-participant-moderation--ban-api)
8. [LiveKit Native SDK Integration Guide (Flutter & React Native)](#8-livekit-native-sdk-integration-guide)
9. [WebRTC Real-Time Data Channel Protocol](#9-webrtc-real-time-data-channel-protocol)
10. [Facebook (Meta) 3D Glossy Emoji Engine](#10-facebook-meta-3d-glossy-emoji-engine)
11. [HTTP Status Codes & Standard Responses](#11-http-status-codes--standard-responses)

---

## 1. Overview & Architecture

SyiMeet is a low-latency, enterprise-grade video conferencing platform built upon a high-performance **Selective Forwarding Unit (SFU)** WebRTC mesh with a flexible RESTful backend. 

### Native App Call Lifecycle
```
[Native App Client]
       │
       ├─► 1. Check Auth or Provision Guest ─────► GET/POST /api/auth.php
       ├─► 2. Validate Room / Privacy ──────────► GET /api/rooms.php?action=info
       │        ├─ If Private: Request Join ────► POST /api/waiting.php (poll status)
       │        └─ If Public / Admitted: Proceed
       ├─► 3. Request LiveKit SFU Token ────────► POST /api/token.php
       │        └─ Returns JWT Token + SFU URL
       └─► 4. Connect WebRTC Media Engine ──────► wss://sfu.syichat.com
                ├─ Publish Camera / Mic Tracks
                ├─ Subscribe to Remote Attendees
                └─ Transmit Real-Time Data Channel Packets (Chat, Emojis, Hands)
```

---

## 2. CORS & Global Request Headers

All `/api/` endpoints are **100% exposed and publicly accessible** from mobile applications, emulators, web views, and external domains.

### Standard Request Headers
```http
Content-Type: application/json; charset=UTF-8
Accept: application/json
Authorization: Bearer <sso_token> (Optional if authenticated with SyiChat)
```

### Preflight OPTIONS Support
All endpoints automatically respond to HTTP `OPTIONS` requests with `200 OK` and the following permissive headers:
- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS, PATCH`
- `Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, Origin, Accept`

> **Note**: Both raw JSON request bodies (`{"roomName": "abc"}`) and standard form-encoded requests (`application/x-www-form-urlencoded`) are automatically supported.

---

## 3. Authentication & Guest Identity API

Endpoint: `https://syimeet.com/api/auth.php`

### 3.1 Provision Guest Identity
Generates a lightweight, persistent guest identity for users who join without a SyiChat account.

- **Method**: `POST`
- **Payload**:
```json
{
  "action": "guest",
  "name": "Alex"
}
```
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "message": "Guest identity provisioned",
  "user": {
    "id": "guest_1729384910_a8f9c2",
    "name": "Alex (Guest)",
    "username": "guest_a8f9c2",
    "email": "",
    "avatar": "",
    "role": "guest",
    "is_guest": true
  },
  "timestamp": 1729384910
}
```

### 3.2 Check Auth / SSO Status
Checks if current session, Bearer token, or remember-me cookie is logged in with SyiChat.

- **Method**: `GET` or `POST`
- **Query / Payload**:
```http
GET /api/auth.php?action=status
Header: Authorization: Bearer <sso_token>
```
- **Response (Authenticated - `200 OK`)**:
```json
{
  "success": true,
  "authenticated": true,
  "user": {
    "id": "42",
    "username": "john_doe",
    "name": "John Doe",
    "email": "john@example.com",
    "role": "member",
    "is_guest": false,
    "avatar": "https://syichat.com/uploads/avatars/42_avatar.jpg"
  },
  "login_url": "https://syichat.com/auth/login",
  "logout_url": "https://syichat.com/auth/logout"
}
```

---

## 4. SFU WebRTC Room Token API

Endpoint: `https://syimeet.com/api/token.php`

Generates an authenticated JWT token required by native LiveKit SDKs to connect to the meeting room. Checks if the attendee or client IP is banned from the meeting.

- **Method**: `POST` (or `GET`)
- **Request Payload**:
```json
{
  "roomName": "abc-defg-hij",
  "userId": "usr_991823",
  "userName": "Sarah Connor",
  "avatarUrl": "https://example.com/avatar.png",
  "isHost": false
}
```

- **Success Response (`200 OK`)**:
```json
{
  "success": true,
  "message": "Token generated successfully",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "url": "wss://sfu.syichat.com",
  "sfu_url": "wss://sfu.syichat.com",
  "room": "abc-defg-hij",
  "identity": "usr_991823",
  "name": "Sarah Connor",
  "isHost": false,
  "avatar": "https://example.com/avatar.png",
  "timestamp": 1729384910
}
```

- **Banned User / IP Response (`403 Forbidden`)**:
```json
{
  "success": false,
  "error": "You have been banned from this meeting room.",
  "banned": true,
  "room": "abc-defg-hij",
  "user_id": "usr_991823",
  "client_ip": "103.205.13.2",
  "reason": "Banned by host"
}
```

---

## 5. Meeting Rooms API

Endpoint: `https://syimeet.com/api/rooms.php`

### 5.1 Create Instant Room
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "create",
  "hostId": "usr_host_101",
  "hostName": "Dr. Sarah",
  "isPrivate": false
}
```
- **Response (`201 Created`)**:
```json
{
  "success": true,
  "message": "Meeting room created successfully",
  "roomCode": "xrt-pqwe-mnb",
  "isPrivate": false,
  "hostId": "usr_host_101",
  "hostName": "Dr. Sarah",
  "joinUrl": "https://syimeet.com/?room=xrt-pqwe-mnb",
  "appJoinUri": "syimeet://join?room=xrt-pqwe-mnb"
}
```

### 5.2 Query Room Information & Privacy
- **Method**: `GET`
- **URL**: `https://syimeet.com/api/rooms.php?action=info&roomCode=xrt-pqwe-mnb`
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "roomCode": "xrt-pqwe-mnb",
  "isPrivate": true,
  "hostId": "usr_host_101",
  "hostName": "Dr. Sarah",
  "coHosts": ["usr_cohost_202"],
  "exists": true,
  "joinUrl": "https://syimeet.com/?room=xrt-pqwe-mnb"
}
```

### 5.3 Toggle Room Privacy (Host Only)
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "set_privacy",
  "roomCode": "xrt-pqwe-mnb",
  "isPrivate": 1,
  "callerId": "usr_host_101"
}
```

### 5.4 Assign Co-Hosts (Main Host Only)
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "set_cohosts",
  "roomCode": "xrt-pqwe-mnb",
  "callerId": "usr_host_101",
  "coHosts": ["usr_cohost_202", "usr_cohost_303"]
}
```

---

## 6. Waiting Room & Admission Queue API

Endpoint: `https://syimeet.com/api/waiting.php`

Used when a meeting has `isPrivate: true`. Non-host attendees wait in the lobby until the host or co-host admits them.

### 6.1 Request Admission into Private Room
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "request_join",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_attendee_77",
  "userName": "David Miller",
  "avatarUrl": "https://example.com/david.jpg"
}
```
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "status": "waiting",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_attendee_77",
  "isPrivate": true
}
```

### 6.2 Poll Admission Status (Attendee Polling Loop)
Attendee app polls this endpoint every **2 seconds** while showing the waiting screen.
- **Method**: `GET`
- **URL**: `https://syimeet.com/api/waiting.php?action=check_status&roomCode=xrt-pqwe-mnb&userId=usr_attendee_77`
- **Response (`status: 'waiting' | 'admitted' | 'rejected'`)**:
```json
{
  "success": true,
  "status": "admitted",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_attendee_77"
}
```
*(Once status becomes `"admitted"`, the attendee calls `/api/token.php` and connects to the WebRTC room!)*

### 6.3 Fetch Waiting Queue (Host / Co-Hosts Loop)
Host and co-hosts poll this endpoint every **2.5 seconds** to display admission badges and toast notifications.
- **Method**: `GET`
- **URL**: `https://syimeet.com/api/waiting.php?action=get_queue&roomCode=xrt-pqwe-mnb&callerId=usr_host_101`
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "count": 2,
  "queue": [
    {
      "userId": "usr_attendee_77",
      "name": "David Miller",
      "avatar": "https://example.com/david.jpg",
      "status": "waiting",
      "time": 1729384910
    }
  ]
}
```

### 6.4 Admit or Decline Attendee (Host / Co-Host)
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "respond",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_attendee_77",
  "decision": "admit",
  "callerId": "usr_host_101"
}
```

### 6.5 Admit All Waiting Attendees
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "admit_all",
  "roomCode": "xrt-pqwe-mnb",
  "callerId": "usr_host_101"
}
```

### 6.6 Send Active Participant back to Waiting Lobby
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "send_to_waiting",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_attendee_77",
  "userName": "David Miller",
  "callerId": "usr_host_101"
}
```

---

## 7. Participant Moderation & Ban API

Endpoint: `https://syimeet.com/api/moderation.php`

Enforces kick, persistent room ban (User ID + Client IP tracking), and unban operations.

### 7.1 Ban Participant (Kick + Persistent Room Lockout)
Kicking a participant records their User ID and real client IP. If they attempt to rejoin on incognito, different browser, or refreshed app, they remain banned.
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "ban_user",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_bad_actor",
  "callerId": "usr_host_101",
  "displayName": "Disruptive User",
  "reason": "Violated meeting code of conduct"
}
```
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_bad_actor",
  "banned": true
}
```

### 7.2 Unban Participant
Removes ban by both User ID and IP, enabling the participant to re-enter.
- **Method**: `POST`
- **Payload**:
```json
{
  "action": "unban_user",
  "roomCode": "xrt-pqwe-mnb",
  "userId": "usr_bad_actor",
  "callerId": "usr_host_101"
}
```

### 7.3 Fetch Banned List for Room
- **Method**: `GET`
- **URL**: `https://syimeet.com/api/moderation.php?action=get_banned&roomCode=xrt-pqwe-mnb&callerId=usr_host_101`
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "count": 1,
  "banned": [
    {
      "userId": "usr_bad_actor",
      "displayName": "Disruptive User",
      "avatarUrl": "",
      "ipAddress": "103.205.13.2",
      "reason": "Violated meeting code of conduct",
      "time": 1729384910
    }
  ]
}
```

---

## 8. LiveKit Native SDK Integration Guide

SyiMeet uses standard **LiveKit SFU** protocol. You can use official SDKs in any language:
- **Flutter**: [`livekit_client`](https://pub.dev/packages/livekit_client)
- **React Native**: [`@livekit/react-native`](https://www.npmjs.com/package/@livekit/react-native)
- **iOS Swift**: [`LiveKit`](https://github.com/livekit/client-sdk-swift)
- **Android Kotlin**: [`livekit-android`](https://github.com/livekit/client-sdk-android)

### 8.1 Flutter Implementation Example
```dart
import 'package:livekit_client/livekit_client.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';

class SyiMeetCallManager {
  Room? _room;

  Future<void> joinMeeting({
    required String roomCode,
    required String userId,
    required String userName,
    bool isHost = false,
  }) async {
    // 1. Fetch SFU Token from SyiMeet REST API
    final response = await http.post(
      Uri.parse('https://syimeet.com/api/token.php'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'roomName': roomCode,
        'userId': userId,
        'userName': userName,
        'isHost': isHost,
      }),
    );

    final data = jsonDecode(response.body);
    if (data['success'] != true) {
      throw Exception(data['error'] ?? 'Failed to get token');
    }

    final String token = data['token'];
    final String sfuUrl = data['sfu_url'] ?? 'wss://sfu.syichat.com';

    // 2. Connect to LiveKit SFU Room
    _room = Room();
    
    // Listen for data channel messages (Chat, Hand Raises, Reactions)
    _room!.events.listen((event) {
      if (event is DataReceivedEvent) {
        final messageString = utf8.decode(event.data);
        final payload = jsonDecode(messageString);
        print('Received Data Channel Event: ${payload['type']}');
      }
    });

    await _room!.connect(sfuUrl, token, roomOptions: const RoomOptions(
      defaultVideoPublishOptions: VideoPublishOptions(
        videoEncoding: VideoEncoding(
          maxBitrate: 1500000,
          maxFramerate: 30,
        ),
      ),
    ));

    // 3. Publish Camera & Microphone Tracks
    await _room!.localParticipant?.setCameraEnabled(true);
    await _room!.localParticipant?.setMicrophoneEnabled(true);
  }

  // 4. Send In-Call Chat Message via Reliable Data Channel
  Future<void> sendChatMessage(String text, String senderName) async {
    final payload = {
      'type': 'chat',
      'id': DateTime.now().millisecondsSinceEpoch.toString(),
      'sender': senderName,
      'text': text,
      'time': DateTime.now().toIso8601String(),
    };

    final bytes = utf8.encode(jsonEncode(payload));
    await _room!.localParticipant?.publishData(
      bytes,
      reliable: true,
    );
  }
}
```

---

## 9. WebRTC Real-Time Data Channel Protocol

Real-time in-call events (messages, emojis, hand raises, moderation commands) are transmitted over LiveKit's **Reliable WebRTC Data Channel** using JSON strings.

### 9.1 Chat Message (`type: 'chat'`)
```json
{
  "type": "chat",
  "id": "1729384910243",
  "sender": "John Doe",
  "senderId": "usr_991823",
  "text": "Hello everyone! 😀 🔥",
  "time": "02:15 AM"
}
```

### 9.2 Floating Emoji Reaction (`type: 'reaction'`)
```json
{
  "type": "reaction",
  "emoji": "🔥",
  "senderId": "usr_991823"
}
```

### 9.3 Hand Raise Indicator (`type: 'hand_raise'`)
```json
{
  "type": "hand_raise",
  "id": "usr_991823",
  "raised": true
}
```

### 9.4 Real-Time Display Name Change (`type: 'display_name_change'`)
Broadcast when an attendee edits their name inside the call. All clients update tiles immediately without refreshing.
```json
{
  "type": "display_name_change",
  "userId": "usr_991823",
  "newName": "Sarah C. (Engineering)"
}
```

### 9.5 Host Remote Mute Command (`type: 'host_mute_command'`)
```json
{
  "type": "host_mute_command",
  "targetId": "usr_attendee_77",
  "action": "mute"
}
```

---

## 10. Facebook (Meta) 3D Glossy Emoji Engine

SyiMeet uses the official **Facebook 3D Glossy Emoji dataset** for messaging and reactions.

### 10.1 CDN Image Endpoint
```
https://cdn.jsdelivr.net/npm/emoji-datasource-facebook@15.1.2/img/facebook/64/{hex}.png
```

### 10.2 Hex Codepoint Mapping Algorithm
Convert unicode characters to lowercase hex codes separated by hyphens (strip variation selector `fe0f` if not found):
```dart
// Example: 😀 -> 1f600.png
// Example: 🔥 -> 1f525.png
// Example: ❤️ -> 2764-fe0f.png
String getFbEmojiUrl(String emojiChar) {
  final runes = emojiChar.runes.map((r) => r.toRadixString(16).toLowerCase()).join('-');
  return 'https://cdn.jsdelivr.net/npm/emoji-datasource-facebook@15.1.2/img/facebook/64/$runes.png';
}
```

### 10.3 Dynamic Jumboji Sizing (WhatsApp / Messenger Style)
When a message contains **ONLY emojis** (no words/numbers), scale the images dynamically:
- **1 Emoji**: `54px` (Jumboji size)
- **2 Emojis**: `38px`
- **3 Emojis**: `30px`
- **4–6 Emojis**: `26px`
- **7+ Emojis**: `22px`
- **Inline with Text**: `1.28em` (aligned with font line-height).

---

## 11. HTTP Status Codes & Standard Responses

| HTTP Code | Name | Meaning |
| :---: | :--- | :--- |
| **`200 OK`** | Success | Request processed successfully. |
| **`201 Created`** | Created | Meeting room created successfully. |
| **`400 Bad Request`** | Client Error | Missing required parameter or invalid action. |
| **`401 Unauthorized`** | Auth Error | Session expired or invalid SSO credentials. |
| **`403 Forbidden`** | Forbidden | Attendee is banned or unauthorized for host action. |
| **`500 Server Error`** | Server Error | Database or SFU Media Gateway timeout. |

### Standard Error JSON Format
```json
{
  "success": false,
  "error": "Descriptive human-readable error explanation",
  "timestamp": 1729384910
}
```

---

## 📞 Support & Community
- **Developer Documentation**: `https://syimeet.com/api/README.md`
- **Production Host**: `https://syimeet.com`
- **Engine**: SyiMeet Enterprise WebRTC Architecture v2.9.0
