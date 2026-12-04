package com.syimeet.app.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class TokenRequest(
    @SerialName("roomName") val roomName: String,
    @SerialName("userName") val userName: String,
    @SerialName("userId") val userId: String = "",
    @SerialName("avatarUrl") val avatarUrl: String = ""
)

@Serializable
data class TokenResponse(
    @SerialName("token") val token: String? = null,
    @SerialName("serverUrl") val serverUrl: String? = null,
    @SerialName("url") val url: String? = null,
    @SerialName("wsUrl") val wsUrl: String? = null,
    @SerialName("room") val room: String? = null,
    @SerialName("status") val status: String? = null,
    @SerialName("error") val error: String? = null,
    @SerialName("message") val message: String? = null
) {
    fun getResolvedWsUrl(): String {
        val raw = wsUrl ?: serverUrl ?: url
        if (!raw.isNullOrBlank() && !raw.contains("sfu.syichat.com")) {
            return raw
        }
        return "wss://kynitik.com"
    }
}
