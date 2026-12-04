package com.syimeet.app.ui.screens

import android.app.Activity
import android.view.WindowManager
import android.widget.Toast
import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.syimeet.app.ui.components.*
import com.syimeet.app.ui.meeting.AudioRoute
import com.syimeet.app.ui.meeting.MeetingViewModel

@Composable
fun MeetingRoomScreen(
    viewModel: MeetingViewModel,
    onLeaveMeeting: () -> Unit,
    onRequestScreenShare: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val uiState by viewModel.uiState.collectAsState()
    val whiteboardPaths by viewModel.whiteboardPaths.collectAsState()
    val room = viewModel.currentRoom

    // Keep screen awake while inside meeting room
    DisposableEffect(Unit) {
        val window = (context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    var pinnedId by remember { mutableStateOf<String?>(null) }
    var showChatSheet by remember { mutableStateOf(false) }
    var showPeopleSheet by remember { mutableStateOf(false) }
    var showAudioSheet by remember { mutableStateOf(false) }
    var showReactionsPicker by remember { mutableStateOf(false) }

    // Floating reaction animations queue
    var floatingReactions by remember { mutableStateOf<List<FloatingEmojiItem>>(emptyList()) }

    // Spawn floating reaction whenever latestReaction updates
    LaunchedEffect(uiState.latestReaction) {
        val emoji = uiState.latestReaction
        if (!emoji.isNullOrBlank()) {
            floatingReactions = floatingReactions + FloatingEmojiItem(emoji = emoji)
        }
    }

    // Display temporary toast notifications
    LaunchedEffect(uiState.toastNotification) {
        val toast = uiState.toastNotification
        if (!toast.isNullOrBlank()) {
            Toast.makeText(context, toast, Toast.LENGTH_SHORT).show()
            viewModel.clearToastNotification()
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF0B0F17))
            .statusBarsPadding()
            .navigationBarsPadding()
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Header Bar: Room code, Live Timer, Hand indicator, Audio Routing, Camera Switch
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = uiState.roomName.ifBlank { "Meeting Room" },
                            color = Color.White,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )

                        // Live Call Duration Timer Pill
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = Color(0xFF1E293B)
                        ) {
                            Text(
                                text = uiState.callDurationFormatted,
                                color = Color(0xFFA78BFA),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        }

                        // Hand Raise indicator badge in top header
                        if (uiState.isHandRaised) {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = Color(0xFF3877FF).copy(alpha = 0.3f)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.PanTool,
                                        contentDescription = "Hand Raised",
                                        tint = Color(0xFF60A5FA),
                                        modifier = Modifier.size(12.dp)
                                    )
                                    Text(
                                        text = "Hand Raised",
                                        color = Color(0xFF93C5FD),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                    }

                    Text(
                        text = "${uiState.remoteParticipants.size + 1} participant(s)",
                        color = Color(0xFF94A3B8),
                        fontSize = 12.sp
                    )
                }

                // Top Right Action Buttons: Whiteboard + Screen Share + Audio Routing + Flip Camera
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Collaborative Whiteboard Button
                    IconButton(
                        onClick = { viewModel.toggleWhiteboard() },
                        modifier = Modifier
                            .size(40.dp)
                            .background(
                                if (uiState.isWhiteboardActive) Color(0xFF8B5CF6) else Color(0xFF1E293B),
                                CircleShape
                            )
                    ) {
                        Icon(
                            imageVector = Icons.Default.Draw,
                            contentDescription = "Whiteboard",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // Native Screen Share Button
                    IconButton(
                        onClick = {
                            if (uiState.isSharingScreen) {
                                viewModel.stopScreenShare()
                            } else {
                                onRequestScreenShare()
                            }
                        },
                        modifier = Modifier
                            .size(40.dp)
                            .background(
                                if (uiState.isSharingScreen) Color(0xFF10B981) else Color(0xFF1E293B),
                                CircleShape
                            )
                    ) {
                        Icon(
                            imageVector = if (uiState.isSharingScreen) Icons.Default.StopScreenShare else Icons.Default.ScreenShare,
                            contentDescription = "Screen Share",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // Audio Routing Switcher Button (Speakerphone / Earpiece / Bluetooth)
                    IconButton(
                        onClick = { showAudioSheet = true },
                        modifier = Modifier
                            .size(40.dp)
                            .background(Color(0xFF1E293B), CircleShape)
                    ) {
                        Icon(
                            imageVector = when (uiState.currentAudioRoute) {
                                AudioRoute.SPEAKERPHONE -> Icons.Default.VolumeUp
                                AudioRoute.EARPIECE -> Icons.Default.PhoneInTalk
                                AudioRoute.BLUETOOTH -> Icons.Default.BluetoothAudio
                                AudioRoute.WIRED_HEADSET -> Icons.Default.Headphones
                            },
                            contentDescription = "Audio Route",
                            tint = Color(0xFF8B5CF6),
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // Front/Back Switch Camera
                    IconButton(
                        onClick = { viewModel.flipCamera() },
                        modifier = Modifier
                            .size(40.dp)
                            .background(Color(0xFF1E293B), CircleShape)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Cameraswitch,
                            contentDescription = "Switch Camera",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            // Video Grid Stage Area
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp)
            ) {
                if (uiState.isConnecting) {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        CircularProgressIndicator(color = Color(0xFF8B5CF6))
                        Spacer(modifier = Modifier.height(16.dp))
                        Text("Connecting to encrypted room...", color = Color.White)
                    }
                } else if (uiState.error != null) {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Text(
                            text = uiState.error ?: "Error connecting",
                            color = Color(0xFFEF4444),
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        Button(onClick = onLeaveMeeting) {
                            Text("Back to Home")
                        }
                    }
                } else {
                    // Dynamic Responsive Multi-Participant Grid with Active Speaker Glow
                    MeetingParticipantGrid(
                        room = room,
                        localParticipant = room?.localParticipant,
                        remoteParticipants = uiState.remoteParticipants,
                        activeSpeakers = uiState.activeSpeakers,
                        pinnedId = pinnedId,
                        onPinParticipant = { id ->
                            pinnedId = if (pinnedId == id) null else id
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }

            // Bottom Reactions Quick-Picker Bar (if toggled)
            AnimatedVisibility(
                visible = showReactionsPicker,
                enter = slideInVertically(initialOffsetY = { it }) + fadeIn(),
                exit = slideOutVertically(targetOffsetY = { it }) + fadeOut()
            ) {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = Color(0xFF1E293B),
                    modifier = Modifier
                        .padding(horizontal = 16.dp, vertical = 6.dp)
                        .align(Alignment.CenterHorizontally)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        listOf("💖", "👍", "🎉", "👏", "😂", "🔥").forEach { emoji ->
                            Text(
                                text = emoji,
                                fontSize = 24.sp,
                                modifier = Modifier
                                    .clickable {
                                        viewModel.sendReaction(emoji)
                                        showReactionsPicker = false
                                    }
                            )
                        }
                    }
                }
            }

            // Bottom Floating Controls Dock: 7 Actions
            Surface(
                color = Color(0xFF131927).copy(alpha = 0.95f),
                shape = RoundedCornerShape(28.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // 1. Microphone Button
                    IconButton(
                        onClick = { viewModel.toggleMic() },
                        modifier = Modifier
                            .size(46.dp)
                            .background(
                                if (uiState.isMicEnabled) Color(0xFF1E293B) else Color(0xFFEF4444),
                                CircleShape
                            )
                    ) {
                        Icon(
                            imageVector = if (uiState.isMicEnabled) Icons.Default.Mic else Icons.Default.MicOff,
                            contentDescription = "Mic",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // 2. Camera Button
                    IconButton(
                        onClick = { viewModel.toggleCamera() },
                        modifier = Modifier
                            .size(46.dp)
                            .background(
                                if (uiState.isCameraEnabled) Color(0xFF1E293B) else Color(0xFFEF4444),
                                CircleShape
                            )
                    ) {
                        Icon(
                            imageVector = if (uiState.isCameraEnabled) Icons.Default.Videocam else Icons.Default.VideocamOff,
                            contentDescription = "Camera",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // 3. Hand Raise Button
                    IconButton(
                        onClick = { viewModel.toggleHandRaise() },
                        modifier = Modifier
                            .size(46.dp)
                            .background(
                                if (uiState.isHandRaised) Color(0xFF2563EB) else Color(0xFF1E293B),
                                CircleShape
                            )
                    ) {
                        Icon(
                            imageVector = Icons.Default.PanTool,
                            contentDescription = "Raise Hand",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // 4. Reactions Button
                    IconButton(
                        onClick = { showReactionsPicker = !showReactionsPicker },
                        modifier = Modifier
                            .size(46.dp)
                            .background(
                                if (showReactionsPicker) Color(0xFF8B5CF6) else Color(0xFF1E293B),
                                CircleShape
                            )
                    ) {
                        Icon(
                            imageVector = Icons.Default.Mood,
                            contentDescription = "Reactions",
                            tint = Color(0xFFF59E0B),
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // 5. In-Call Chat Button (with unread badge)
                    Box {
                        IconButton(
                            onClick = {
                                showChatSheet = true
                                viewModel.clearUnreadChatCount()
                            },
                            modifier = Modifier
                                .size(46.dp)
                                .background(Color(0xFF1E293B), CircleShape)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Message,
                                contentDescription = "Chat",
                                tint = Color(0xFFA78BFA),
                                modifier = Modifier.size(20.dp)
                            )
                        }

                        if (uiState.unreadChatCount > 0) {
                            Badge(
                                containerColor = Color(0xFFEF4444),
                                contentColor = Color.White,
                                modifier = Modifier.align(Alignment.TopEnd)
                            ) {
                                Text(uiState.unreadChatCount.toString(), fontSize = 10.sp)
                            }
                        }
                    }

                    // 6. People Drawer Button
                    IconButton(
                        onClick = { showPeopleSheet = true },
                        modifier = Modifier
                            .size(46.dp)
                            .background(Color(0xFF1E293B), CircleShape)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Group,
                            contentDescription = "People",
                            tint = Color(0xFF60A5FA),
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // 7. End Call Button
                    IconButton(
                        onClick = {
                            viewModel.leaveMeeting()
                            onLeaveMeeting()
                        },
                        modifier = Modifier
                            .size(46.dp)
                            .background(Color(0xFFDC2626), CircleShape)
                    ) {
                        Icon(
                            imageVector = Icons.Default.CallEnd,
                            contentDescription = "Leave Call",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }
        }

        // Floating Animated Emojis Canvas Overlay
        FloatingReactionsOverlay(
            reactions = floatingReactions,
            onEmojiExpired = { id ->
                floatingReactions = floatingReactions.filter { it.id != id }
            }
        )

        // Slide-up BottomSheet for In-Call Chat
        if (showChatSheet) {
            InCallChatBottomSheet(
                messages = uiState.chatMessages,
                onSendMessage = { text ->
                    viewModel.sendChatMessage(text)
                },
                onDismiss = { showChatSheet = false }
            )
        }

        // Slide-up BottomSheet for People Drawer
        if (showPeopleSheet) {
            PeopleDrawerBottomSheet(
                localParticipant = room?.localParticipant,
                remoteParticipants = uiState.remoteParticipants,
                raisedHands = uiState.raisedHands,
                onDismiss = { showPeopleSheet = false }
            )
        }

        // Audio Routing BottomSheet
        if (showAudioSheet) {
            AudioRoutingBottomSheet(
                currentRoute = uiState.currentAudioRoute,
                availableRoutes = uiState.availableAudioRoutes,
                onSelectRoute = { route ->
                    viewModel.selectAudioRoute(route)
                },
                onDismiss = { showAudioSheet = false }
            )
        }

        // Collaborative Whiteboard Overlay
        if (uiState.isWhiteboardActive) {
            CollaborativeWhiteboard(
                paths = whiteboardPaths,
                onAddPath = { path, size ->
                    viewModel.addWhiteboardStroke(path, size)
                },
                onClearBoard = {
                    viewModel.clearWhiteboard()
                },
                onClose = {
                    viewModel.toggleWhiteboard()
                }
            )
        }
    }
}
