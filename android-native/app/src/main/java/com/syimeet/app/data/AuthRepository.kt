package com.syimeet.app.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

object AuthRepository {
    private const val PREFS_NAME = "syimeet_auth_prefs"
    private const val KEY_SSO_TOKEN = "sso_token"
    private const val KEY_USER_JSON = "user_json"

    private lateinit var prefs: SharedPreferences

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    // In-memory cookie store so cookies are preserved across requests within the app session
    private val cookieStore = mutableMapOf<String, MutableList<Cookie>>()

    val client: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val request = chain.request().newBuilder()
                .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 SyiMeetMobileApp/1.0")
                .build()
            chain.proceed(request)
        }
        .cookieJar(object : CookieJar {
            override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
                val host = url.host
                val list = cookieStore.getOrPut(host) { mutableListOf() }
                for (c in cookies) {
                    list.removeAll { it.name == c.name }
                    list.add(c)
                }
            }

            override fun loadForRequest(url: HttpUrl): List<Cookie> {
                val list = cookieStore[url.host] ?: return emptyList()
                val now = System.currentTimeMillis()
                return list.filter { it.expiresAt > now }
            }
        })
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private val _currentUser = MutableStateFlow<UserModel?>(null)
    val currentUser: StateFlow<UserModel?> = _currentUser.asStateFlow()

    private val _ssoToken = MutableStateFlow<String?>(null)
    val ssoToken: StateFlow<String?> = _ssoToken.asStateFlow()

    private val _isLoading = MutableStateFlow(false)
    val isLoading: StateFlow<Boolean> = _isLoading.asStateFlow()

    fun init(context: Context) {
        prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedToken = prefs.getString(KEY_SSO_TOKEN, null)
        val savedUserJson = prefs.getString(KEY_USER_JSON, null)

        if (!savedToken.isNullOrBlank()) {
            _ssoToken.value = savedToken
        }

        if (!savedUserJson.isNullOrBlank()) {
            try {
                _currentUser.value = json.decodeFromString(UserModel.serializer(), savedUserJson)
            } catch (e: Exception) {
                // Ignore parse error
            }
        }
    }

    /**
     * Checks SSO status against syimeet.com/auth_status.php
     * If an existing token is stored, passes it in query parameter or header.
     * Note: We do NOT wipe _currentUser if background check fails or is offline,
     * so user stays logged in across app restarts until they explicitly logout.
     */
    suspend fun checkAuthStatus(tokenOverride: String? = null): UserModel? = withContext(Dispatchers.IO) {
        val currentLoggedIn = _currentUser.value
        val tokenToUse = tokenOverride ?: _ssoToken.value
        
        // If we already have a logged-in user and no new token override, keep session intact!
        if (tokenOverride == null && currentLoggedIn != null) {
            return@withContext currentLoggedIn
        }

        _isLoading.value = true
        try {
            val url = if (!tokenToUse.isNullOrBlank()) {
                "https://syimeet.com/auth_status.php?token=${tokenToUse.trim()}"
            } else {
                "https://syimeet.com/auth_status.php"
            }

            val requestBuilder = Request.Builder()
                .url(url)
                .get()
                .header("Accept", "application/json")

            if (!tokenToUse.isNullOrBlank()) {
                requestBuilder.header("Authorization", "Bearer $tokenToUse")
            }

            val response = client.newCall(requestBuilder.build()).execute()
            val body = response.body?.string() ?: ""

            if (response.isSuccessful && body.isNotBlank()) {
                val res = json.decodeFromString(AuthStatusResponse.serializer(), body)
                if (res.authenticated && res.user != null) {
                    val user = res.user
                    setSession(tokenToUse ?: res.token ?: "", user)
                    _isLoading.value = false
                    return@withContext user
                }
            }

            // If not authenticated and had a token, check direct SyiChat API
            if (!tokenToUse.isNullOrBlank()) {
                val syichatUrl = "https://syichat.com/api/sso_verify.php?token=${tokenToUse.trim()}"
                val syiReq = Request.Builder().url(syichatUrl).get().build()
                val syiResp = client.newCall(syiReq).execute()
                val syiBody = syiResp.body?.string() ?: ""
                if (syiResp.isSuccessful && syiBody.isNotBlank()) {
                    val syiRes = json.decodeFromString(AuthStatusResponse.serializer(), syiBody)
                    if (syiRes.authenticated && syiRes.user != null) {
                        setSession(tokenToUse, syiRes.user)
                        _isLoading.value = false
                        return@withContext syiRes.user
                    }
                }
            }

            _isLoading.value = false
            return@withContext _currentUser.value
        } catch (e: Exception) {
            _isLoading.value = false
            return@withContext _currentUser.value
        }
    }

    fun setSession(token: String, user: UserModel) {
        _ssoToken.value = token
        _currentUser.value = user
        if (::prefs.isInitialized) {
            prefs.edit()
                .putString(KEY_SSO_TOKEN, token)
                .putString(KEY_USER_JSON, json.encodeToString(UserModel.serializer(), user))
                .apply()
        }
    }

    fun logout() {
        _ssoToken.value = null
        _currentUser.value = null
        if (::prefs.isInitialized) {
            prefs.edit().clear().apply()
        }
    }
}
