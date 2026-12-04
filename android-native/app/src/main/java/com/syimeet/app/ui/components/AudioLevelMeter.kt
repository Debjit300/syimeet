package com.syimeet.app.ui.components

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import kotlin.math.abs

@Composable
fun AudioLevelMeter(
    isMicEnabled: Boolean,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var audioLevel by remember { mutableFloatStateOf(0f) }

    val animatedLevel by animateFloatAsState(
        targetValue = if (isMicEnabled) audioLevel else 0f,
        label = "audio_level"
    )

    LaunchedEffect(isMicEnabled) {
        if (!isMicEnabled) {
            audioLevel = 0f
            return@LaunchedEffect
        }

        val hasPermission = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasPermission) return@LaunchedEffect

        withContext(Dispatchers.IO) {
            val sampleRate = 44100
            val bufferSize = AudioRecord.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )

            if (bufferSize <= 0) return@withContext

            var record: AudioRecord? = null
            try {
                record = AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufferSize
                )

                val audioData = ShortArray(bufferSize)
                record.startRecording()

                while (isActive && isMicEnabled) {
                    val read = record.read(audioData, 0, bufferSize)
                    if (read > 0) {
                        var maxAmplitude = 0
                        for (i in 0 until read) {
                            val amplitude = abs(audioData[i].toInt())
                            if (amplitude > maxAmplitude) {
                                maxAmplitude = amplitude
                            }
                        }
                        // Normalize 0..32767 to 0f..1f
                        val normalized = (maxAmplitude / 12000f).coerceIn(0f, 1f)
                        audioLevel = normalized
                    }
                    delay(60)
                }
            } catch (e: SecurityException) {
                // permission revoked or unavailable
            } catch (e: Exception) {
                // audio record initialization error
            } finally {
                try {
                    record?.stop()
                    record?.release()
                } catch (e: Exception) {}
            }
        }
    }

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = if (isMicEnabled) "Mic Level" else "Mic Muted",
            fontSize = 11.sp,
            color = if (isMicEnabled) Color(0xFF94A3B8) else Color(0xFFEF4444)
        )

        Box(
            modifier = Modifier
                .weight(1f)
                .height(6.dp)
                .clip(RoundedCornerShape(3.dp))
                .background(Color(0xFF1E293B))
        ) {
            Box(
                modifier = Modifier
                    .fillMaxHeight()
                    .fillMaxWidth(animatedLevel)
                    .clip(RoundedCornerShape(3.dp))
                    .background(
                        if (animatedLevel > 0.8f) Color(0xFFEF4444)
                        else if (animatedLevel > 0.5f) Color(0xFFF59E0B)
                        else Color(0xFF10B981)
                    )
            )
        }
    }
}
