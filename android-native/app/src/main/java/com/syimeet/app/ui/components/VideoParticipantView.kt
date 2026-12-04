package com.syimeet.app.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.FullscreenExit
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.livekit.android.compose.ui.RendererType
import io.livekit.android.compose.ui.ScaleType
import io.livekit.android.compose.ui.VideoTrackView
import io.livekit.android.events.ParticipantEvent
import io.livekit.android.room.Room
import io.livekit.android.room.participant.Participant
import io.livekit.android.room.track.RemoteTrackPublication
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.VideoTrack
import kotlinx.coroutines.flow.collectLatest

@Composable
fun VideoParticipantView(
    room: Room?,
    participant: Participant,
    isLocal: Boolean = false,
    isSpeaking: Boolean = false,
    isPinned: Boolean = false,
    onPinClicked: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    val screenSharePublication = participant.getTrackPublication(Track.Source.SCREEN_SHARE)
    val videoPublication = participant.getTrackPublication(Track.Source.CAMERA)

    // Explicitly ensure remote tracks are subscribed
    LaunchedEffect(videoPublication, screenSharePublication) {
        if (!isLocal) {
            if (videoPublication is RemoteTrackPublication && !videoPublication.subscribed) {
                videoPublication.setSubscribed(true)
            }
            if (screenSharePublication is RemoteTrackPublication && !screenSharePublication.subscribed) {
                screenSharePublication.setSubscribed(true)
            }
        }
    }

    // Reactively track VideoTrack instances (screen share takes priority if active)
    var currentVideoTrack by remember(participant, videoPublication, screenSharePublication) {
        mutableStateOf((screenSharePublication?.track ?: videoPublication?.track) as? VideoTrack)
    }
    var isSharingScreen by remember(participant, screenSharePublication) {
        mutableStateOf(screenSharePublication?.track != null)
    }

    LaunchedEffect(participant) {
        val updateTracks = {
            val screenTrack = participant.getTrackPublication(Track.Source.SCREEN_SHARE)?.track as? VideoTrack
            val camTrack = participant.getTrackPublication(Track.Source.CAMERA)?.track as? VideoTrack
            if (screenTrack != null) {
                currentVideoTrack = screenTrack
                isSharingScreen = true
            } else {
                currentVideoTrack = camTrack
                isSharingScreen = false
            }
        }
        updateTracks()
        participant.events.events.collectLatest { event ->
            when (event) {
                is ParticipantEvent.TrackSubscribed,
                is ParticipantEvent.TrackPublished,
                is ParticipantEvent.TrackMuted,
                is ParticipantEvent.TrackUnmuted,
                is ParticipantEvent.TrackStreamStateChanged,
                is ParticipantEvent.TrackUnsubscribed,
                is ParticipantEvent.TrackUnpublished -> {
                    updateTracks()
                }
                else -> {}
            }
        }
    }

    val isCameraMuted = if (isSharingScreen) false else (videoPublication?.muted ?: true)
    val isCameraActive = currentVideoTrack != null && !isCameraMuted

    val audioPublication = participant.getTrackPublication(Track.Source.MICROPHONE)
    val isMicMuted = audioPublication?.muted ?: (if (isLocal) false else true)

    val name = participant.name?.takeIf { it.isNotBlank() } ?: (if (isLocal) "You" else "Participant")

    // Active speaker border animation
    val borderWidth by animateDpAsState(
        targetValue = if (isSpeaking) 3.dp else if (isPinned) 2.dp else 1.dp,
        animationSpec = tween(durationMillis = 200),
        label = "border_width"
    )
    val borderColor by animateColorAsState(
        targetValue = if (isSpeaking) Color(0xFF10B981) else if (isPinned) Color(0xFF8B5CF6) else Color(0xFF1F293D),
        animationSpec = tween(durationMillis = 200),
        label = "border_color"
    )

    Box(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(Color(0xFF131927))
            .border(borderWidth, borderColor, RoundedCornerShape(16.dp))
    ) {
        if (isCameraActive && currentVideoTrack != null && room != null) {
            // LiveKit Official Compose VideoTrackView (auto manages attach/detach & continuous frame pipeline)
            VideoTrackView(
                videoTrack = currentVideoTrack,
                passedRoom = room,
                mirror = if (isSharingScreen) false else isLocal,
                scaleType = if (isSharingScreen) ScaleType.FitInside else ScaleType.Fill,
                rendererType = RendererType.Texture,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            // Default screen when camera is turned off: Participant Profile Avatar or Initials Fallback
            var avatarUrl by remember(participant.metadata) {
                mutableStateOf<String?>(null)
            }
            LaunchedEffect(participant.metadata) {
                val meta = participant.metadata
                if (!meta.isNullOrBlank()) {
                    try {
                        val json = org.json.JSONObject(meta)
                        val av = json.optString("avatar", "")
                        if (av.isNotBlank()) {
                            avatarUrl = if (av.startsWith("http://") || av.startsWith("https://")) {
                                av
                            } else if (av.startsWith("/")) {
                                "https://syichat.com$av"
                            } else {
                                "https://syichat.com/$av"
                            }
                        }
                    } catch (e: Exception) {}
                }
            }

            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                ProfileAvatar(
                    avatarUrl = avatarUrl,
                    displayName = name,
                    size = 76.dp,
                    fontSize = 32.dp,
                    backgroundColor = if (isSpeaking) Color(0xFF059669) else Color(0xFF8B5CF6)
                )
            }
        }

        // Top-Right Expand / Contract (Pin / Spotlight) Button
        if (onPinClicked != null) {
            IconButton(
                onClick = onPinClicked,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(8.dp)
                    .size(36.dp)
                    .background(if (isPinned) Color(0xFF8B5CF6) else Color(0x990B0F17), CircleShape)
            ) {
                Icon(
                    imageVector = if (isPinned) Icons.Default.FullscreenExit else Icons.Default.Fullscreen,
                    contentDescription = if (isPinned) "Contract view" else "Expand view",
                    tint = Color.White,
                    modifier = Modifier.size(20.dp)
                )
            }
        }

        // Bottom Bar Overlay: Name Tag + Mic State Indicator
        Row(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(10.dp)
                .background(Color(0xCC0B0F17), RoundedCornerShape(8.dp))
                .padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = if (isMicMuted) Icons.Default.MicOff else Icons.Default.Mic,
                contentDescription = null,
                tint = if (isMicMuted) Color(0xFFEF4444) else Color(0xFF10B981),
                modifier = Modifier
                    .padding(end = 6.dp)
                    .size(14.dp)
            )

            Text(
                text = (if (isSharingScreen) "🖥️ " else "") + (if (isLocal) "$name (You)" else name),
                color = Color.White,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium
            )
        }
    }
}
