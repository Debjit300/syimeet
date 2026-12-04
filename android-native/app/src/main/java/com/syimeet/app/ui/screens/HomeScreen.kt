package com.syimeet.app.ui.screens

import androidx.compose.foundation.Image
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.syimeet.app.R
import com.syimeet.app.data.AuthRepository
import com.syimeet.app.data.UserModel
import com.syimeet.app.ui.components.SyiChatLoginDialog

@Composable
fun HomeScreen(
    onJoinClicked: (roomName: String, userName: String) -> Unit,
    modifier: Modifier = Modifier
) {
    val currentUser by AuthRepository.currentUser.collectAsState()
    val isAuthLoading by AuthRepository.isLoading.collectAsState()

    var roomInput by remember { mutableStateOf("") }
    var nameInput by remember { mutableStateOf("") }
    var showLoginDialog by remember { mutableStateOf(false) }
    var showAuthRequiredWarning by remember { mutableStateOf(false) }

    // Pre-fill name input if user is logged into SyiChat
    LaunchedEffect(currentUser) {
        if (currentUser != null && nameInput.isBlank()) {
            nameInput = currentUser!!.name.ifBlank { currentUser!!.username }
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF0B0F17))
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 16.dp)
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.fillMaxSize()
        ) {
            // Top Bar: SyiMeet branding & SyiChat Account Status
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 24.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Logo & Title
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Color(0xFF131927),
                        modifier = Modifier.size(36.dp)
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.app_logo),
                            contentDescription = "SyiMeet Logo",
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(4.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = "SyiMeet",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                }

                // SyiChat Account / Login Status Pill
                if (currentUser != null) {
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = Color(0xFF1E293B),
                        modifier = Modifier.clickable {
                            // Quick logout
                            AuthRepository.logout()
                        }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            com.syimeet.app.ui.components.ProfileAvatar(
                                avatarUrl = currentUser!!.getResolvedAvatarUrl(),
                                displayName = currentUser!!.name.ifBlank { currentUser!!.username },
                                size = 22.dp,
                                fontSize = 11.dp,
                                backgroundColor = Color(0xFF8B5CF6)
                            )
                            Text(
                                text = currentUser!!.name.ifBlank { currentUser!!.username },
                                color = Color(0xFFE2E8F0),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Icon(
                                imageVector = Icons.Default.Logout,
                                contentDescription = "Log out",
                                tint = Color(0xFF94A3B8),
                                modifier = Modifier.size(14.dp)
                            )
                        }
                    }
                } else {
                    OutlinedButton(
                        onClick = { showLoginDialog = true },
                        shape = RoundedCornerShape(20.dp),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = Color(0xFF1E293B).copy(alpha = 0.6f),
                            contentColor = Color(0xFFC4B5FD)
                        ),
                        border = ButtonDefaults.outlinedButtonBorder.copy(
                            brush = Brush.linearGradient(listOf(Color(0xFF8B5CF6), Color(0xFF6366F1)))
                        ),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        modifier = Modifier.height(34.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.AccountCircle,
                            contentDescription = null,
                            tint = Color(0xFFA78BFA),
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Sign In",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }

            // Center Content
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {
                // Security / Trust Badge
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = Color(0xFF1E293B),
                    modifier = Modifier.padding(bottom = 16.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = Color(0xFF60A5FA),
                            modifier = Modifier.size(14.dp)
                        )
                        Text(
                            text = "End-to-End Encrypted HD",
                            color = Color(0xFF93C5FD),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }

                // Hero Headline with Gradient
                Text(
                    text = "Premium Video Meetings",
                    style = MaterialTheme.typography.headlineMedium.copy(
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 30.sp,
                        brush = Brush.linearGradient(
                            colors = listOf(Color.White, Color(0xFFC4B5FD))
                        )
                    )
                )

                Text(
                    text = "Connect with crystal clear audio, HD video, and real-time collaboration.",
                    color = Color(0xFF94A3B8),
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                    modifier = Modifier.padding(top = 10.dp, bottom = 28.dp)
                )

                // Warning Banner if user clicked "New Meeting" without logging in
                if (showAuthRequiredWarning) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color(0xFFFEF3C7).copy(alpha = 0.12f),
                        border = ButtonDefaults.outlinedButtonBorder.copy(
                            brush = Brush.linearGradient(listOf(Color(0xFFF59E0B), Color(0xFFD97706)))
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 20.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Default.Lock,
                                contentDescription = null,
                                tint = Color(0xFFFBBF24),
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Host Login Required",
                                    color = Color(0xFFFDE68A),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = "Please sign in with SyiChat to host meetings. Guests can join directly below.",
                                    color = Color(0xFFCBD5E1),
                                    fontSize = 12.sp
                                )
                            }
                            TextButton(
                                onClick = {
                                    showAuthRequiredWarning = false
                                    showLoginDialog = true
                                }
                            ) {
                                Text("Sign In", color = Color(0xFFFBBF24), fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                // Display Name Input Field
                OutlinedTextField(
                    value = nameInput,
                    onValueChange = { nameInput = it },
                    label = { Text(if (currentUser != null) "Host Name (SyiChat)" else "Your Display Name (Guest)") },
                    placeholder = { Text("e.g. Alex Johnson") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Color(0xFF8B5CF6),
                        unfocusedBorderColor = Color(0xFF1F293D),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedLabelColor = Color(0xFFA78BFA),
                        unfocusedLabelColor = Color(0xFF64748B),
                        focusedContainerColor = Color(0xFF131927),
                        unfocusedContainerColor = Color(0xFF131927)
                    ),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(14.dp))

                // Room Code or Link Input Field (For Joining)
                OutlinedTextField(
                    value = roomInput,
                    onValueChange = {
                        roomInput = it.lowercase().trim()
                        if (showAuthRequiredWarning) showAuthRequiredWarning = false
                    },
                    label = { Text("Meeting Code or Link (Optional to Host)") },
                    placeholder = { Text("e.g. abc-defg-hij") },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Default.Keyboard,
                            contentDescription = null,
                            tint = Color(0xFF64748B)
                        )
                    },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = Color(0xFF8B5CF6),
                        unfocusedBorderColor = Color(0xFF1F293D),
                        focusedTextColor = Color.White,
                        unfocusedTextColor = Color.White,
                        focusedLabelColor = Color(0xFFA78BFA),
                        unfocusedLabelColor = Color(0xFF64748B),
                        focusedContainerColor = Color(0xFF131927),
                        unfocusedContainerColor = Color(0xFF131927)
                    ),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(24.dp))

                // Primary Action Button (New Meeting vs Join Meeting)
                val isJoining = roomInput.isNotBlank()
                Button(
                    onClick = {
                        if (isJoining) {
                            // Joining a meeting: NO LOGIN REQUIRED
                            val finalName = nameInput.ifBlank { "Guest ${(100..999).random()}" }
                            val rawCode = roomInput.trim().substringAfterLast("room=").substringAfterLast("/")
                            val cleanedCode = rawCode.replace(" ", "").lowercase()
                            onJoinClicked(cleanedCode, finalName)
                        } else {
                            // Starting a new meeting (Host): REQUIRES LOGIN
                            if (currentUser == null) {
                                showAuthRequiredWarning = true
                                showLoginDialog = true
                            } else {
                                val finalName = nameInput.ifBlank { currentUser!!.name.ifBlank { currentUser!!.username } }
                                val chars = "abcdefghijklmnopqrstuvwxyz"
                                val seg = { len: Int -> (1..len).map { chars.random() }.joinToString("") }
                                val newRoomCode = "${seg(3)}-${seg(4)}-${seg(3)}"
                                onJoinClicked(newRoomCode, finalName)
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isJoining) Color(0xFF2563EB) else Color(0xFF8B5CF6)
                    ),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(56.dp)
                ) {
                    Icon(
                        imageVector = if (isJoining) Icons.Default.ArrowForward else Icons.Default.VideoCall,
                        contentDescription = null,
                        modifier = Modifier.padding(end = 8.dp)
                    )
                    Text(
                        text = if (isJoining) "Join Meeting (As Guest)" else "Start New Meeting (Host)",
                        color = Color.White,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                if (!isJoining && currentUser == null) {
                    Text(
                        text = "🔒 Requires SyiChat login to host",
                        color = Color(0xFF64748B),
                        fontSize = 12.sp,
                        modifier = Modifier.padding(top = 10.dp)
                    )
                }
            }
        }

        // SyiChat In-App Login Modal Sheet
        if (showLoginDialog) {
            SyiChatLoginDialog(
                onDismiss = { showLoginDialog = false },
                onLoginSuccess = { user ->
                    showLoginDialog = false
                    showAuthRequiredWarning = false
                    nameInput = user.name.ifBlank { user.username }
                }
            )
        }
    }
}
