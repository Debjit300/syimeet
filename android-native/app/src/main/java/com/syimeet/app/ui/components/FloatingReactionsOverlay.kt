package com.syimeet.app.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.roundToInt
import kotlin.random.Random

data class FloatingEmojiItem(
    val id: Long = Random.nextLong(),
    val emoji: String,
    val initialXPercent: Float = Random.nextFloat() * 0.7f + 0.15f // 15% to 85% width
)

@Composable
fun FloatingReactionsOverlay(
    reactions: List<FloatingEmojiItem>,
    onEmojiExpired: (Long) -> Unit,
    modifier: Modifier = Modifier
) {
    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val screenHeightPx = constraints.maxHeight.toFloat()
        val screenWidthPx = constraints.maxWidth.toFloat()

        reactions.forEach { item ->
            key(item.id) {
                FloatingEmojiParticle(
                    item = item,
                    screenHeightPx = screenHeightPx,
                    screenWidthPx = screenWidthPx,
                    onFinish = { onEmojiExpired(item.id) }
                )
            }
        }
    }
}

@Composable
private fun FloatingEmojiParticle(
    item: FloatingEmojiItem,
    screenHeightPx: Float,
    screenWidthPx: Float,
    onFinish: () -> Unit
) {
    val progress = remember { Animatable(0f) }
    val wobble = remember { Animatable(0f) }

    LaunchedEffect(Unit) {
        launch {
            // Horizontal gentle wobble
            wobble.animateTo(
                targetValue = 1f,
                animationSpec = tween(durationMillis = 2400, easing = LinearEasing)
            )
        }
        // Vertical upward travel from bottom to top
        progress.animateTo(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 2400, easing = LinearEasing)
        )
        onFinish()
    }

    val currentY = screenHeightPx * 0.85f - (screenHeightPx * 0.75f * progress.value)
    val wobbleOffsetX = kotlin.math.sin(wobble.value * Math.PI.toFloat() * 4f) * 35f
    val currentX = (screenWidthPx * item.initialXPercent) + wobbleOffsetX

    val alphaVal = when {
        progress.value < 0.15f -> progress.value / 0.15f
        progress.value > 0.75f -> (1f - progress.value) / 0.25f
        else -> 1f
    }

    val scaleVal = when {
        progress.value < 0.2f -> 0.6f + (progress.value / 0.2f) * 0.6f
        else -> 1.2f
    }

    Box(
        modifier = Modifier
            .offset { IntOffset(currentX.roundToInt(), currentY.roundToInt()) }
            .scale(scaleVal)
            .alpha(alphaVal)
    ) {
        Text(
            text = item.emoji,
            fontSize = 32.sp
        )
    }
}
