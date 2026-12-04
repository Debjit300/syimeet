package com.syimeet.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

object MeetingApiService {
    // Default backend URL - easily point to production syimeet.com or local dev machine (10.0.2.2 for Android emulator)
    var baseUrl: String = "https://syimeet.com"

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    private val client = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val request = chain.request().newBuilder()
                .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 SyiMeetMobileApp/1.0")
                .build()
            chain.proceed(request)
        }
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    suspend fun createRoom(
        roomCode: String,
        hostName: String,
        hostId: String = ""
    ): Result<Boolean> = withContext(Dispatchers.IO) {
        try {
            val payload = org.json.JSONObject().apply {
                put("action", "create")
                put("roomCode", roomCode.trim())
                put("hostName", hostName.trim())
                put("hostId", hostId.trim())
            }
            val requestBody = payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
            val request = Request.Builder()
                .url("$baseUrl/api/rooms.php")
                .post(requestBody)
                .header("Accept", "application/json")
                .build()

            val response = client.newCall(request).execute()
            Result.success(response.isSuccessful)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun fetchRoomToken(
        roomName: String,
        userName: String,
        userId: String = "user_" + (1000..9999).random(),
        avatarUrl: String = "",
        autoCreateIfMissing: Boolean = true
    ): Result<TokenResponse> = withContext(Dispatchers.IO) {
        try {
            // First ensure the room exists on SyiMeet backend so token generation never 404s
            if (autoCreateIfMissing) {
                createRoom(roomName, userName, userId)
            }

            val reqPayload = TokenRequest(
                roomName = roomName.trim(),
                userName = userName.trim(),
                userId = userId,
                avatarUrl = avatarUrl
            )
            val jsonBody = json.encodeToString(TokenRequest.serializer(), reqPayload)
            val requestBody = jsonBody.toRequestBody("application/json; charset=utf-8".toMediaType())

            // Try /get_token.php first (matches web frontend and returns active wss://kynitik.com SFU), then /api/token.php, then fallback to /api/token
            var primaryUrl = "$baseUrl/get_token.php"
            var request = Request.Builder()
                .url(primaryUrl)
                .post(requestBody)
                .header("Accept", "application/json")
                .build()

            var response = client.newCall(request).execute()

            if (!response.isSuccessful && (response.code == 404 || response.code == 403)) {
                // Try /api/token.php
                val fallbackRequest1 = Request.Builder()
                    .url("$baseUrl/api/token.php")
                    .post(requestBody)
                    .header("Accept", "application/json")
                    .build()
                response = client.newCall(fallbackRequest1).execute()
            }

            if (!response.isSuccessful && response.code == 404) {
                // Fallback to /api/token
                val fallbackRequest2 = Request.Builder()
                    .url("$baseUrl/api/token")
                    .post(requestBody)
                    .header("Accept", "application/json")
                    .build()
                response = client.newCall(fallbackRequest2).execute()
            }

            if (!response.isSuccessful) {
                return@withContext Result.failure(Exception("HTTP ${response.code}: ${response.message}"))
            }

            val bodyString = response.body?.string() ?: ""
            val tokenResponse = json.decodeFromString(TokenResponse.serializer(), bodyString)

            if (!tokenResponse.error.isNullOrEmpty()) {
                return@withContext Result.failure(Exception(tokenResponse.error))
            }
            if (tokenResponse.token.isNullOrEmpty()) {
                return@withContext Result.failure(Exception("No token received from backend"))
            }

            Result.success(tokenResponse)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
