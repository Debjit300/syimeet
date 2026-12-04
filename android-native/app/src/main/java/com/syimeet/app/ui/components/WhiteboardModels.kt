package com.syimeet.app.ui.components

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import kotlinx.serialization.Serializable

@Serializable
data class DrawPointData(
    val x: Float, // Normalized 0.0 to 1.0
    val y: Float  // Normalized 0.0 to 1.0
)

data class WhiteboardPath(
    val points: List<Offset>,
    val color: Color,
    val strokeWidth: Float,
    val isEraser: Boolean = false,
    val senderName: String = ""
)

@Serializable
data class WhiteboardNetworkPacket(
    val type: String, // "wb_stroke" | "wb_clear"
    val points: List<DrawPointData> = emptyList(),
    val colorHex: String = "#FFFFFF",
    val strokeWidth: Float = 6f,
    val isEraser: Boolean = false,
    val sender: String = ""
)
