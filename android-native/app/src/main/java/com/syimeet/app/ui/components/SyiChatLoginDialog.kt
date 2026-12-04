package com.syimeet.app.ui.components

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.syimeet.app.data.AuthRepository
import com.syimeet.app.data.UserModel
import kotlinx.coroutines.launch

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun SyiChatLoginDialog(
    onDismiss: () -> Unit,
    onLoginSuccess: (UserModel) -> Unit
) {
    val coroutineScope = rememberCoroutineScope()
    var isLoading by remember { mutableStateOf(true) }
    var webViewInstance by remember { mutableStateOf<WebView?>(null) }
    var detectedSuccess by remember { mutableStateOf(false) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = true,
            dismissOnClickOutside = false
        )
    ) {
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
            color = Color(0xFF0B0F17)
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Top Header Bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF131927))
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "Sign in with ",
                            color = Color.White,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "SyiChat",
                            color = Color(0xFF8B5CF6),
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold
                        )
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        IconButton(onClick = { webViewInstance?.reload() }) {
                            Icon(
                                imageVector = Icons.Default.Refresh,
                                contentDescription = "Reload",
                                tint = Color(0xFF94A3B8)
                            )
                        }
                        IconButton(onClick = onDismiss) {
                            Icon(
                                imageVector = Icons.Default.Close,
                                contentDescription = "Close",
                                tint = Color.White
                            )
                        }
                    }
                }

                if (isLoading) {
                    LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth(),
                        color = Color(0xFF8B5CF6),
                        trackColor = Color(0xFF1E293B)
                    )
                }

                // In-App WebView for SyiChat Login & SSO Callback Interception
                AndroidView(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    factory = { ctx ->
                        WebView(ctx).apply {
                            webViewInstance = this
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.userAgentString = settings.userAgentString + " SyiMeetMobileApp/1.0"

                            // Enable cookies for seamless session management
                            val cookieManager = CookieManager.getInstance()
                            cookieManager.setAcceptCookie(true)
                            cookieManager.setAcceptThirdPartyCookies(this, true)

                            webViewClient = object : WebViewClient() {
                                override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                                    super.onPageStarted(view, url, favicon)
                                    isLoading = true
                                    checkUrlForAuth(url)
                                }

                                override fun onPageFinished(view: WebView?, url: String?) {
                                    super.onPageFinished(view, url)
                                    isLoading = false
                                    checkUrlForAuth(url)
                                }

                                override fun onReceivedError(
                                    view: WebView?,
                                    errorCode: Int,
                                    description: String?,
                                    failingUrl: String?
                                ) {
                                    super.onReceivedError(view, errorCode, description, failingUrl)
                                    isLoading = false
                                }

                                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                    val url = request?.url?.toString()
                                    if (checkUrlForAuth(url)) {
                                        return true
                                    }
                                    return super.shouldOverrideUrlLoading(view, request)
                                }

                                private fun checkUrlForAuth(url: String?): Boolean {
                                    if (url.isNullOrBlank() || detectedSuccess) return false

                                    // Extract cookies from CookieManager (for syichat.com and syimeet.com)
                                    val syichatCookies = CookieManager.getInstance().getCookie("https://syichat.com") ?: ""
                                    val syimeetCookies = CookieManager.getInstance().getCookie("https://syimeet.com") ?: ""
                                    val allCookies = "$syichatCookies; $syimeetCookies"

                                    // DO NOT prematurely close if user is still on the login, signup, guest_login, or forgot_password page!
                                    val isAuthPage = url.contains("/auth/login") ||
                                            url.contains("/auth/signup") ||
                                            url.contains("/auth/guest") ||
                                            url.contains("/auth/forgot_password")

                                    try {
                                        val uri = Uri.parse(url)
                                        val ssoToken = uri.getQueryParameter("sso_token") ?: uri.getQueryParameter("token")

                                        // Case A: Redirected with explicit SSO token in query parameter
                                        if (!ssoToken.isNullOrBlank()) {
                                            detectedSuccess = true
                                            coroutineScope.launch {
                                                val verifiedUser = AuthRepository.checkAuthStatus(ssoToken)
                                                if (verifiedUser != null) {
                                                    onLoginSuccess(verifiedUser)
                                                } else {
                                                    val fallbackName = uri.getQueryParameter("username")
                                                        ?: uri.getQueryParameter("name")
                                                        ?: "SyiChat Host"
                                                    val user = UserModel(
                                                        id = "syichat_user",
                                                        username = fallbackName,
                                                        name = fallbackName
                                                    )
                                                    AuthRepository.setSession(ssoToken, user)
                                                    onLoginSuccess(user)
                                                }
                                            }
                                            return true
                                        }

                                        // If still on auth page and no token in URL, stay on page to show errors or inputs
                                        if (isAuthPage) {
                                            return false
                                        }

                                        // Case B: User arrived on dashboard, chats, sso_success=1, or home
                                        val isSuccessLanding = url.contains("/pages/dashboard") ||
                                                url.contains("/pages/chats") ||
                                                url.contains("sso_success=1") ||
                                                url.contains("/auth/success") ||
                                                (url.startsWith("https://syimeet.com") && !url.contains("/auth/"))

                                        if (isSuccessLanding) {
                                            detectedSuccess = true
                                            coroutineScope.launch {
                                                // Sync cookies to AuthRepository
                                                val user = AuthRepository.checkAuthStatus()
                                                if (user != null) {
                                                    onLoginSuccess(user)
                                                } else {
                                                    // Parse username or user info from cookies or fallback
                                                    val rememberedUser = if (allCookies.contains("remember_user=")) {
                                                        allCookies.substringAfter("remember_user=").substringBefore(";")
                                                    } else "Host"
                                                    val defaultUser = UserModel(
                                                        id = "syichat_member",
                                                        username = rememberedUser,
                                                        name = if (rememberedUser != "Host") "Host ($rememberedUser)" else "SyiChat Host"
                                                    )
                                                    AuthRepository.setSession("session_cookie_auth", defaultUser)
                                                    onLoginSuccess(defaultUser)
                                                }
                                            }
                                            return true
                                        }
                                    } catch (e: Exception) {
                                        // Ignore URI parsing issues
                                    }
                                    return false
                                }
                            }

                            // Load SyiChat login page
                            loadUrl("https://syichat.com/auth/login?redirect=https%3A%2F%2Fsyimeet.com%2F%3Fsso_success%3D1")
                        }
                    },
                    update = {
                        webViewInstance = it
                    }
                )
            }
        }
    }
}
