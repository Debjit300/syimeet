package com.syimeet.app

import android.Manifest
import android.app.Activity
import android.app.PictureInPictureParams
import android.media.projection.MediaProjectionManager
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.syimeet.app.theme.SyiMeetTheme
import com.syimeet.app.ui.meeting.MeetingViewModel
import com.syimeet.app.ui.screens.HomeScreen
import com.syimeet.app.ui.screens.LobbyScreen
import com.syimeet.app.ui.screens.MeetingRoomScreen
import com.syimeet.app.ui.screens.PostCallScreen
import com.syimeet.app.ui.screens.SplashScreen
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private val meetingViewModel: MeetingViewModel by viewModels()

    private var activeScreenState = "splash"
    private var lastRoom = ""
    private var lastUser = ""
    private var lastDuration = ""

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        // Handle permissions callback
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            meetingViewModel.startScreenShare(result.data!!)
        }
    }

    fun requestScreenShare() {
        val mediaProjectionManager = getSystemService(MediaProjectionManager::class.java)
        val captureIntent = mediaProjectionManager.createScreenCaptureIntent()
        screenCaptureLauncher.launch(captureIntent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Initialize Authentication Repository (reads cached SyiChat SSO session)
        com.syimeet.app.data.AuthRepository.init(this)
        // Background check for updated SSO status
        lifecycleScope.launch {
            com.syimeet.app.data.AuthRepository.checkAuthStatus()
        }

        requestPermissionsIfNeeded()

        setContent {
            SyiMeetTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background
                ) {
                    var currentScreen by remember { mutableStateOf("splash") } // "splash" | "home" | "lobby" | "meeting" | "post_call"
                    var targetRoom by remember { mutableStateOf("") }
                    var userDisplayName by remember { mutableStateOf("") }
                    var lastCallDuration by remember { mutableStateOf("") }

                    // Track active screen for PiP handling
                    LaunchedEffect(currentScreen) {
                        activeScreenState = currentScreen
                    }

                    when (currentScreen) {
                        "splash" -> {
                            SplashScreen(
                                onAnimationFinished = {
                                    currentScreen = "home"
                                }
                            )
                        }
                        "home" -> {
                            HomeScreen(
                                onJoinClicked = { roomName, userName ->
                                    targetRoom = roomName
                                    userDisplayName = userName
                                    lastRoom = roomName
                                    lastUser = userName
                                    currentScreen = "lobby"
                                }
                            )
                        }
                        "lobby" -> {
                            LobbyScreen(
                                roomName = targetRoom,
                                initialUserName = userDisplayName,
                                onJoinCall = { roomName, userName, cameraOn, micOn ->
                                    meetingViewModel.startMeeting(
                                        roomName = roomName,
                                        userName = userName,
                                        initialCamera = cameraOn,
                                        initialMic = micOn
                                    )
                                    currentScreen = "meeting"
                                },
                                onBack = {
                                    currentScreen = "home"
                                }
                            )
                        }
                        "meeting" -> {
                            MeetingRoomScreen(
                                viewModel = meetingViewModel,
                                onLeaveMeeting = {
                                    lastCallDuration = meetingViewModel.uiState.value.callDurationFormatted
                                    lastDuration = lastCallDuration
                                    currentScreen = "post_call"
                                },
                                onRequestScreenShare = {
                                    requestScreenShare()
                                }
                            )
                        }
                        "post_call" -> {
                            PostCallScreen(
                                roomName = targetRoom,
                                callDuration = lastCallDuration,
                                onRejoin = {
                                    currentScreen = "lobby"
                                },
                                onHome = {
                                    currentScreen = "home"
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // Automatically enter Picture-in-Picture (PiP) mode when user presses Home while in a meeting
        if (activeScreenState == "meeting" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                val aspectRatio = Rational(9, 16)
                val params = PictureInPictureParams.Builder()
                    .setAspectRatio(aspectRatio)
                    .build()
                enterPictureInPictureMode(params)
            } catch (e: Exception) {
                // Ignore PiP errors on unsupported devices
            }
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        // PiP mode state transition handled seamlessly
    }

    private fun requestPermissionsIfNeeded() {
        val permissions = arrayOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        )
        val missing = permissions.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            permissionLauncher.launch(missing.toTypedArray())
        }
    }
}
