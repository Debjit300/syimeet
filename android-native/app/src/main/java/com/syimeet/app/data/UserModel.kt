package com.syimeet.app.data

import kotlinx.serialization.Serializable

@Serializable
data class UserModel(
    val id: String = "",
    val username: String = "",
    val name: String = "",
    val email: String = "",
    val role: String = "user",
    val is_guest: Boolean = false,
    val avatar: String = "",
    val profile_image: String = "",
    val profile_image_url: String = ""
) {
    fun getResolvedAvatarUrl(): String {
        val raw = avatar.ifBlank { profile_image_url.ifBlank { profile_image } }.trim()
        if (raw.isBlank()) return ""
        return if (raw.startsWith("http://") || raw.startsWith("https://")) {
            raw
        } else if (raw.startsWith("/")) {
            "https://syichat.com$raw"
        } else {
            "https://syichat.com/$raw"
        }
    }
}

@Serializable
data class AuthStatusResponse(
    val authenticated: Boolean = false,
    val user: UserModel? = null,
    val login_url: String? = null,
    val logout_url: String? = null,
    val token: String? = null,
    val message: String? = null,
    val error: String? = null
)

