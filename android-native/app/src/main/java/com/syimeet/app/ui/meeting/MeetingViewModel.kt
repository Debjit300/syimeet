package com.syimeet.app.ui.meeting

import android.app.Application
import android.content.Intent
import android.util.Log
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.IntSize
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.syimeet.app.data.MeetingApiService
import com.syimeet.app.service.ScreenShareService
import com.syimeet.app.ui.components.WhiteboardPath
import com.twilio.audioswitch.AudioDevice
import io.livekit.android.AudioOptions
import io.livekit.android.LiveKit
import io.livekit.android.LiveKitOverrides
import io.livekit.android.audio.AudioSwitchHandler
import io.livekit.android.events.RoomEvent
import io.livekit.android.room.Room
import io.livekit.android.room.participant.Participant
import io.livekit.android.room.participant.RemoteParticipant
import io.livekit.android.room.track.CameraPosition
import io.livekit.android.room.track.LocalAudioTrack
import io.livekit.android.room.track.LocalVideoTrack
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.VideoTrack
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class AudioRoute(val displayName: String) {
    SPEAKERPHONE("Speakerphone"),
    EARPIECE("Phone Earpiece"),
    BLUETOOTH("Bluetooth Headset"),
    WIRED_HEADSET("Wired Headphones")
}

data class ChatMessage(
    val senderName: String,
    val text: String,
    val time: String,
    val isSelf: Boolean = false
)

data class MeetingUiState(
    val isConnecting: Boolean = false,
    val isConnected: Boolean = false,
    val error: String? = null,
    val roomName: String = "",
    val userName: String = "",
    val callDurationSeconds: Long = 0L,
    val callDurationFormatted: String = "00:00",
    val isMicEnabled: Boolean = true,
    val isCameraEnabled: Boolean = true,
    val isHandRaised: Boolean = false,
    val raisedHands: Set<String> = emptySet(),
    val remoteParticipants: List<RemoteParticipant> = emptyList(),
    val activeSpeakers: List<String> = emptyList(),
    val chatMessages: List<ChatMessage> = emptyList(),
    val unreadChatCount: Int = 0,
    val latestReaction: String? = null,
    val toastNotification: String? = null,
    val currentAudioRoute: AudioRoute = AudioRoute.SPEAKERPHONE,
    val availableAudioRoutes: List<AudioRoute> = listOf(AudioRoute.SPEAKERPHONE, AudioRoute.EARPIECE),
    val isSharingScreen: Boolean = false,
    val isWhiteboardActive: Boolean = false,
    val activeScreenShareParticipant: Participant? = null
)

class MeetingViewModel(application: Application) : AndroidViewModel(application) {

    private val _uiState = MutableStateFlow(MeetingUiState())
    val uiState: StateFlow<MeetingUiState> = _uiState.asStateFlow()

    private val _whiteboardPaths = MutableStateFlow<List<WhiteboardPath>>(emptyList())
    val whiteboardPaths: StateFlow<List<WhiteboardPath>> = _whiteboardPaths.asStateFlow()

    private var activeRoom: Room? = null
    val currentRoom: Room? get() = activeRoom

    private var audioHandler: AudioSwitchHandler? = null
    private var rawAudioDevices: List<AudioDevice> = emptyList()

    private var timerJob: Job? = null
    private var callStartTime: Long = 0L

    init {
        initAudioHandler()
    }

    private fun initAudioHandler() {
        try {
            val handler = AudioSwitchHandler(getApplication())
            audioHandler = handler
            handler.registerAudioDeviceChangeListener { devices, selected ->
                rawAudioDevices = devices
                val mappedRoutes = devices.map { mapDeviceToRoute(it) }.distinct()
                val selectedRoute = selected?.let { mapDeviceToRoute(it) } ?: AudioRoute.SPEAKERPHONE

                _uiState.update {
                    it.copy(
                        availableAudioRoutes = if (mappedRoutes.isNotEmpty()) mappedRoutes else listOf(AudioRoute.SPEAKERPHONE, AudioRoute.EARPIECE),
                        currentAudioRoute = selectedRoute
                    )
                }
            }
            handler.start()
        } catch (e: Exception) {
            Log.e("MeetingViewModel", "Failed to init AudioSwitchHandler", e)
        }
    }

    private fun mapDeviceToRoute(device: AudioDevice): AudioRoute {
        return when (device) {
            is AudioDevice.Speakerphone -> AudioRoute.SPEAKERPHONE
            is AudioDevice.Earpiece -> AudioRoute.EARPIECE
            is AudioDevice.BluetoothHeadset -> AudioRoute.BLUETOOTH
            is AudioDevice.WiredHeadset -> AudioRoute.WIRED_HEADSET
        }
    }

    fun selectAudioRoute(route: AudioRoute) {
        val targetDevice = rawAudioDevices.find { mapDeviceToRoute(it) == route }
        if (targetDevice != null) {
            audioHandler?.selectDevice(targetDevice)
            _uiState.update { it.copy(currentAudioRoute = route) }
        }
    }

    fun startMeeting(
        roomName: String,
        userName: String,
        initialCamera: Boolean = true,
        initialMic: Boolean = true
    ) {
        val currentUser = com.syimeet.app.data.AuthRepository.currentUser.value
        val userId = currentUser?.id?.takeIf { it.isNotBlank() } ?: ("user_" + (1000..9999).random())
        val avatarUrl = currentUser?.getResolvedAvatarUrl() ?: ""

        _uiState.update {
            it.copy(
                isConnecting = true,
                error = null,
                roomName = roomName,
                userName = userName,
                isCameraEnabled = initialCamera,
                isMicEnabled = initialMic
            )
        }

        viewModelScope.launch {
            val result = MeetingApiService.fetchRoomToken(
                roomName = roomName,
                userName = userName,
                userId = userId,
                avatarUrl = avatarUrl
            )
            result.onSuccess { tokenResp ->
                var wsUrl = tokenResp.getResolvedWsUrl()
                if (wsUrl.startsWith("http://")) {
                    wsUrl = wsUrl.replaceFirst("http://", "ws://")
                } else if (wsUrl.startsWith("https://")) {
                    wsUrl = wsUrl.replaceFirst("https://", "wss://")
                }

                val token = tokenResp.token
                if (token.isNullOrBlank()) {
                    _uiState.update { it.copy(isConnecting = false, error = "Token is missing from server response") }
                } else {
                    connectToRoom(wsUrl, token, initialCamera, initialMic)
                }
            }.onFailure { e ->
                Log.e("MeetingViewModel", "Failed to fetch room token", e)
                _uiState.update { it.copy(isConnecting = false, error = "Failed to fetch token: ${e.message}") }
            }
        }
    }

    private suspend fun connectToRoom(wsUrl: String, token: String, cameraOn: Boolean, micOn: Boolean) {
        try {
            val audioOpts = AudioOptions(audioHandler = audioHandler)
            val overrides = LiveKitOverrides(audioOptions = audioOpts)
            val room = LiveKit.create(getApplication(), overrides = overrides)
            activeRoom = room

            // Collect room events
            viewModelScope.launch {
                room.events.events.collectLatest { event ->
                    handleRoomEvent(event)
                }
            }

            val connectOptions = io.livekit.android.ConnectOptions(autoSubscribe = true)
            room.connect(wsUrl, token, connectOptions)

            // Setup initial tracks
            room.localParticipant.setMicrophoneEnabled(micOn)
            room.localParticipant.setCameraEnabled(cameraOn)

            // Start call duration timer
            startCallTimer()

            _uiState.update {
                it.copy(
                    isConnecting = false,
                    isConnected = true,
                    remoteParticipants = room.remoteParticipants.values.toList()
                )
            }
        } catch (e: Exception) {
            Log.e("MeetingViewModel", "Failed to connect to room", e)
            _uiState.update { it.copy(isConnecting = false, error = "Connection error: ${e.message}") }
        }
    }

    private fun startCallTimer() {
        timerJob?.cancel()
        callStartTime = System.currentTimeMillis()
        timerJob = viewModelScope.launch {
            while (true) {
                delay(1000)
                val elapsed = (System.currentTimeMillis() - callStartTime) / 1000
                val mins = elapsed / 60
                val secs = elapsed % 60
                val formatted = String.format(Locale.US, "%02d:%02d", mins, secs)
                _uiState.update {
                    it.copy(
                        callDurationSeconds = elapsed,
                        callDurationFormatted = formatted
                    )
                }
            }
        }
    }

    private fun handleRoomEvent(event: RoomEvent) {
        val room = activeRoom ?: return
        when (event) {
            is RoomEvent.ParticipantConnected -> {
                val name = event.participant.name ?: "Participant"
                _uiState.update {
                    it.copy(
                        remoteParticipants = room.remoteParticipants.values.toList(),
                        toastNotification = "$name joined the meeting"
                    )
                }
                updateScreenShareState(room)
            }
            is RoomEvent.ParticipantDisconnected -> {
                val name = event.participant.name ?: "Participant"
                val identity = event.participant.identity?.value ?: ""
                _uiState.update {
                    it.copy(
                        remoteParticipants = room.remoteParticipants.values.toList(),
                        raisedHands = it.raisedHands - identity,
                        toastNotification = "$name left the meeting"
                    )
                }
                updateScreenShareState(room)
            }
            is RoomEvent.TrackSubscribed,
            is RoomEvent.TrackUnsubscribed,
            is RoomEvent.TrackMuted,
            is RoomEvent.TrackUnmuted -> {
                _uiState.update {
                    it.copy(remoteParticipants = room.remoteParticipants.values.toList())
                }
                updateScreenShareState(room)
            }
            is RoomEvent.ActiveSpeakersChanged -> {
                val speakerIds = event.speakers.mapNotNull { it.identity?.value }
                _uiState.update { it.copy(activeSpeakers = speakerIds) }
            }
            is RoomEvent.DataReceived -> {
                try {
                    val rawStr = String(event.data, Charsets.UTF_8)
                    val json = JSONObject(rawStr)
                    val type = json.optString("type")
                    
                    if (type == "chat" || type == "CHAT_MESSAGE") {
                        val sender = json.optString("sender", json.optString("senderName", event.participant?.name ?: "Guest"))
                        val text = json.optString("text", json.optString("message", ""))
                        if (text.isNotBlank()) {
                            val msg = ChatMessage(
                                senderName = sender,
                                text = text,
                                time = getCurrentTimeString(),
                                isSelf = false
                            )
                            _uiState.update { st ->
                                st.copy(
                                    chatMessages = st.chatMessages + msg,
                                    unreadChatCount = st.unreadChatCount + 1,
                                    toastNotification = "$sender: $text"
                                )
                            }
                        }
                    } else if (type == "reaction" || type == "REACTION") {
                        val emoji = json.optString("emoji")
                        if (emoji.isNotBlank()) {
                            _uiState.update { it.copy(latestReaction = emoji) }
                        }
                    } else if (type == "hand_raise" || type == "HAND_RAISE") {
                        val raised = json.optBoolean("raised", true)
                        val sender = json.optString("sender", event.participant?.name ?: "Someone")
                        val id = json.optString("id", event.participant?.identity?.value ?: "")

                        _uiState.update { st ->
                            val updatedSet = if (raised) st.raisedHands + id else st.raisedHands - id
                            st.copy(
                                raisedHands = updatedSet,
                                toastNotification = if (raised) "✋ $sender raised their hand" else null
                            )
                        }
                    } else if (type == "wb_stroke") {
                        val sender = json.optString("sender", "Participant")
                        val colorStr = json.optString("color", "#8B5CF6")
                        val strokeW = json.optDouble("strokeWidth", 8.0).toFloat()
                        val isEraser = json.optBoolean("isEraser", false)
                        val pointsArr = json.optJSONArray("points")
                        val parsedPoints = mutableListOf<Offset>()
                        if (pointsArr != null) {
                            for (i in 0 until pointsArr.length()) {
                                val pObj = pointsArr.getJSONObject(i)
                                val x = pObj.optDouble("x", 0.0).toFloat()
                                val y = pObj.optDouble("y", 0.0).toFloat()
                                parsedPoints.add(Offset(x, y))
                            }
                        }
                        if (parsedPoints.isNotEmpty()) {
                            val parsedColor = try {
                                Color(android.graphics.Color.parseColor(colorStr))
                            } catch (e: Exception) {
                                Color(0xFF8B5CF6)
                            }
                            val path = WhiteboardPath(
                                points = parsedPoints,
                                color = parsedColor,
                                strokeWidth = strokeW,
                                isEraser = isEraser,
                                senderName = sender
                            )
                            _whiteboardPaths.update { it + path }
                        }
                    } else if (type == "wb_clear") {
                        _whiteboardPaths.value = emptyList()
                    }
                } catch (e: Exception) {
                    Log.w("MeetingViewModel", "Failed to parse data message", e)
                }
            }
            is RoomEvent.Disconnected -> {
                _uiState.update { it.copy(isConnected = false) }
            }
            else -> {}
        }
    }

    private fun updateScreenShareState(room: Room) {
        // Check if local is sharing screen
        val localScreenshare = room.localParticipant.getTrackPublication(Track.Source.SCREEN_SHARE)?.track != null
        // Check if any remote is sharing screen
        val remoteScreenSharePart = room.remoteParticipants.values.firstOrNull {
            it.getTrackPublication(Track.Source.SCREEN_SHARE)?.track != null
        }
        val sharingPart = if (localScreenshare) room.localParticipant else remoteScreenSharePart

        _uiState.update {
            it.copy(
                isSharingScreen = localScreenshare,
                activeScreenShareParticipant = sharingPart
            )
        }
    }

    fun toggleMic() {
        val room = activeRoom ?: return
        val current = _uiState.value.isMicEnabled
        viewModelScope.launch {
            room.localParticipant.setMicrophoneEnabled(!current)
            _uiState.update { it.copy(isMicEnabled = !current) }
        }
    }

    fun toggleCamera() {
        val room = activeRoom ?: return
        val current = _uiState.value.isCameraEnabled
        viewModelScope.launch {
            room.localParticipant.setCameraEnabled(!current)
            _uiState.update { it.copy(isCameraEnabled = !current) }
        }
    }

    fun flipCamera() {
        val room = activeRoom ?: return
        val videoTrack = room.localParticipant.getTrackPublication(Track.Source.CAMERA)?.track as? LocalVideoTrack
        videoTrack?.let {
            val currentPos = it.options.position ?: CameraPosition.FRONT
            val nextPos = if (currentPos == CameraPosition.FRONT) CameraPosition.BACK else CameraPosition.FRONT
            it.switchCamera(position = nextPos)
        }
    }

    fun toggleWhiteboard() {
        _uiState.update { it.copy(isWhiteboardActive = !it.isWhiteboardActive) }
    }

    fun addWhiteboardStroke(path: WhiteboardPath, canvasSize: IntSize) {
        _whiteboardPaths.update { it + path }

        val room = activeRoom ?: return
        val userName = _uiState.value.userName
        viewModelScope.launch {
            try {
                val json = JSONObject().apply {
                    put("type", "wb_stroke")
                    put("sender", userName)
                    put("strokeWidth", path.strokeWidth.toDouble())
                    put("isEraser", path.isEraser)
                    put("color", String.format(Locale.US, "#%06X", 0xFFFFFF and path.color.hashCode()))
                    val pointsArr = JSONArray()
                    path.points.forEach { pt ->
                        val pObj = JSONObject().apply {
                            put("x", pt.x.toDouble())
                            put("y", pt.y.toDouble())
                        }
                        pointsArr.put(pObj)
                    }
                    put("points", pointsArr)
                }
                room.localParticipant.publishData(json.toString().toByteArray(Charsets.UTF_8))
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Failed to broadcast whiteboard stroke", e)
            }
        }
    }

    fun clearWhiteboard() {
        _whiteboardPaths.value = emptyList()
        val room = activeRoom ?: return
        viewModelScope.launch {
            try {
                val json = JSONObject().apply {
                    put("type", "wb_clear")
                }
                room.localParticipant.publishData(json.toString().toByteArray(Charsets.UTF_8))
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Failed to broadcast whiteboard clear", e)
            }
        }
    }

    fun startScreenShare(mediaProjectionPermissionResultData: Intent) {
        val room = activeRoom ?: return
        val context = getApplication<Application>()

        viewModelScope.launch {
            try {
                val serviceIntent = Intent(context, ScreenShareService::class.java).apply {
                    action = ScreenShareService.ACTION_START
                }
                ContextCompat.startForegroundService(context, serviceIntent)

                val notification = ScreenShareService.createNotification(context)
                val captureParams = io.livekit.android.room.track.screencapture.ScreenCaptureParams(
                    mediaProjectionPermissionResultData = mediaProjectionPermissionResultData,
                    notificationId = ScreenShareService.NOTIFICATION_ID,
                    notification = notification
                )
                room.localParticipant.setScreenShareEnabled(true, captureParams)
                _uiState.update {
                    it.copy(
                        isSharingScreen = true,
                        activeScreenShareParticipant = room.localParticipant,
                        toastNotification = "Screen sharing started"
                    )
                }
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Failed to start screen share", e)
                _uiState.update { it.copy(toastNotification = "Screen share failed: ${e.message}") }
            }
        }
    }

    fun stopScreenShare() {
        val room = activeRoom ?: return
        val context = getApplication<Application>()

        viewModelScope.launch {
            try {
                room.localParticipant.setScreenShareEnabled(false)
                val serviceIntent = Intent(context, ScreenShareService::class.java).apply {
                    action = ScreenShareService.ACTION_STOP
                }
                context.startService(serviceIntent)
                _uiState.update {
                    it.copy(
                        isSharingScreen = false,
                        activeScreenShareParticipant = if (it.activeScreenShareParticipant == room.localParticipant) null else it.activeScreenShareParticipant,
                        toastNotification = "Screen sharing stopped"
                    )
                }
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Failed to stop screen share", e)
            }
        }
    }

    fun toggleHandRaise() {
        val room = activeRoom ?: return
        val current = _uiState.value.isHandRaised
        val nextState = !current
        val localId = room.localParticipant.identity?.value ?: ""
        val name = _uiState.value.userName

        viewModelScope.launch {
            try {
                val json = JSONObject().apply {
                    put("type", "hand_raise")
                    put("raised", nextState)
                    put("sender", name)
                    put("id", localId)
                }
                room.localParticipant.publishData(json.toString().toByteArray(Charsets.UTF_8))

                _uiState.update { st ->
                    val updated = if (nextState) st.raisedHands + localId else st.raisedHands - localId
                    st.copy(isHandRaised = nextState, raisedHands = updated)
                }
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Hand raise error", e)
            }
        }
    }

    fun sendChatMessage(text: String) {
        val room = activeRoom ?: return
        val name = _uiState.value.userName
        val localId = room.localParticipant.identity?.value ?: ""
        val timestamp = getCurrentTimeString()

        val selfMsg = ChatMessage(
            senderName = name,
            text = text,
            time = timestamp,
            isSelf = true
        )
        _uiState.update { it.copy(chatMessages = it.chatMessages + selfMsg) }

        viewModelScope.launch {
            try {
                val json = JSONObject().apply {
                    put("type", "chat")
                    put("sender", name)
                    put("senderName", name)
                    put("senderId", localId)
                    put("text", text)
                    put("time", timestamp)
                }
                room.localParticipant.publishData(json.toString().toByteArray(Charsets.UTF_8))
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Failed to send chat message", e)
            }
        }
    }

    fun sendReaction(emoji: String) {
        val room = activeRoom ?: return
        val name = _uiState.value.userName
        viewModelScope.launch {
            try {
                val json = JSONObject().apply {
                    put("type", "reaction")
                    put("emoji", emoji)
                    put("sender", name)
                }
                room.localParticipant.publishData(json.toString().toByteArray(Charsets.UTF_8))
                _uiState.update { it.copy(latestReaction = emoji) }
            } catch (e: Exception) {
                Log.e("MeetingViewModel", "Send reaction error", e)
            }
        }
    }

    fun clearUnreadChatCount() {
        _uiState.update { it.copy(unreadChatCount = 0) }
    }

    fun clearToastNotification() {
        _uiState.update { it.copy(toastNotification = null) }
    }

    private fun getCurrentTimeString(): String {
        val sdf = SimpleDateFormat("h:mm a", Locale.getDefault())
        return sdf.format(Date())
    }

    fun leaveMeeting() {
        if (_uiState.value.isSharingScreen) {
            stopScreenShare()
        }
        timerJob?.cancel()
        timerJob = null
        activeRoom?.disconnect()
        activeRoom = null
    }

    override fun onCleared() {
        super.onCleared()
        if (_uiState.value.isSharingScreen) {
            stopScreenShare()
        }
        timerJob?.cancel()
        activeRoom?.disconnect()
    }
}
