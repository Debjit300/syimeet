package com.syimeet.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun CollaborativeWhiteboard(
    paths: List<WhiteboardPath>,
    onAddPath: (WhiteboardPath, IntSize) -> Unit,
    onClearBoard: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colors = listOf(
        Color.White,
        Color(0xFF8B5CF6), // SyiMeet Purple
        Color(0xFF38BDF8), // Sky Blue
        Color(0xFF10B981), // Emerald
        Color(0xFFF59E0B), // Amber
        Color(0xFFEF4444)  // Coral Red
    )

    var selectedColor by remember { mutableStateOf(Color(0xFF8B5CF6)) }
    var selectedStrokeWidth by remember { mutableFloatStateOf(8f) }
    var isEraserMode by remember { mutableStateOf(false) }

    var currentDrawingPoints by remember { mutableStateOf<List<Offset>>(emptyList()) }
    var canvasSize by remember { mutableStateOf(IntSize.Zero) }

    Surface(
        modifier = modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding(),
        color = Color(0xFF0B0F17)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Whiteboard Header Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFF131927))
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(32.dp)
                            .background(Color(0xFF8B5CF6), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Default.Draw,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(18.dp)
                        )
                    }

                    Column {
                        Text(
                            text = "Collaborative Whiteboard",
                            color = Color.White,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Live synced with room participants",
                            color = Color(0xFF94A3B8),
                            fontSize = 11.sp
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    // Wipe Canvas Button
                    IconButton(onClick = onClearBoard) {
                        Icon(
                            imageVector = Icons.Default.DeleteSweep,
                            contentDescription = "Clear Canvas",
                            tint = Color(0xFFEF4444)
                        )
                    }

                    // Close / Return to Stage
                    IconButton(onClick = onClose) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = "Close",
                            tint = Color.White
                        )
                    }
                }
            }

            // Main Drawing Canvas Area
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(Color(0xFF0F172A))
                    .onSizeChanged { canvasSize = it }
                    .pointerInput(Unit) {
                        detectDragGestures(
                            onDragStart = { offset ->
                                currentDrawingPoints = listOf(offset)
                            },
                            onDrag = { change, _ ->
                                change.consume()
                                currentDrawingPoints = currentDrawingPoints + change.position
                            },
                            onDragEnd = {
                                if (currentDrawingPoints.isNotEmpty()) {
                                    val newPath = WhiteboardPath(
                                        points = currentDrawingPoints,
                                        color = if (isEraserMode) Color(0xFF0F172A) else selectedColor,
                                        strokeWidth = if (isEraserMode) 32f else selectedStrokeWidth,
                                        isEraser = isEraserMode,
                                        senderName = "You"
                                    )
                                    onAddPath(newPath, canvasSize)
                                    currentDrawingPoints = emptyList()
                                }
                            },
                            onDragCancel = {
                                currentDrawingPoints = emptyList()
                            }
                        )
                    }
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    // Draw committed paths
                    paths.forEach { pathItem ->
                        if (pathItem.points.size > 1) {
                            val path = Path().apply {
                                moveTo(pathItem.points.first().x, pathItem.points.first().y)
                                for (i in 1 until pathItem.points.size) {
                                    lineTo(pathItem.points[i].x, pathItem.points[i].y)
                                }
                            }
                            drawPath(
                                path = path,
                                color = pathItem.color,
                                style = Stroke(
                                    width = pathItem.strokeWidth,
                                    cap = StrokeCap.Round,
                                    join = StrokeJoin.Round
                                )
                            )
                        }
                    }

                    // Draw in-progress stroke currently being drawn by local user
                    if (currentDrawingPoints.size > 1) {
                        val activePath = Path().apply {
                            moveTo(currentDrawingPoints.first().x, currentDrawingPoints.first().y)
                            for (i in 1 until currentDrawingPoints.size) {
                                lineTo(currentDrawingPoints[i].x, currentDrawingPoints[i].y)
                            }
                        }
                        drawPath(
                            path = activePath,
                            color = if (isEraserMode) Color(0xFF0F172A) else selectedColor,
                            style = Stroke(
                                width = if (isEraserMode) 32f else selectedStrokeWidth,
                                cap = StrokeCap.Round,
                                join = StrokeJoin.Round
                            )
                        )
                    }
                }
            }

            // Bottom Palette / Toolbar
            Surface(
                color = Color(0xFF131927),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                shape = RoundedCornerShape(20.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    // Color Circles
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        colors.forEach { color ->
                            val isChosen = !isEraserMode && selectedColor == color
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(CircleShape)
                                    .background(color)
                                    .border(
                                        width = if (isChosen) 2.5.dp else 1.dp,
                                        color = if (isChosen) Color.White else Color(0xFF334155),
                                        shape = CircleShape
                                    )
                                    .clickable {
                                        selectedColor = color
                                        isEraserMode = false
                                    }
                            )
                        }
                    }

                    // Tool Options: Pen, Eraser, Width toggle
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        // Pen Mode
                        IconButton(
                            onClick = { isEraserMode = false },
                            modifier = Modifier
                                .size(36.dp)
                                .background(
                                    if (!isEraserMode) Color(0xFF8B5CF6) else Color(0xFF1E293B),
                                    CircleShape
                                )
                        ) {
                            Icon(
                                imageVector = Icons.Default.Edit,
                                contentDescription = "Pen",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }

                        // Eraser Mode
                        IconButton(
                            onClick = { isEraserMode = true },
                            modifier = Modifier
                                .size(36.dp)
                                .background(
                                    if (isEraserMode) Color(0xFF8B5CF6) else Color(0xFF1E293B),
                                    CircleShape
                                )
                        ) {
                            Icon(
                                imageVector = Icons.Default.CleaningServices,
                                contentDescription = "Eraser",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }

                        // Brush Size Cycle: 4f -> 8f -> 14f -> 4f
                        IconButton(
                            onClick = {
                                selectedStrokeWidth = when (selectedStrokeWidth) {
                                    4f -> 8f
                                    8f -> 14f
                                    else -> 4f
                                }
                            },
                            modifier = Modifier
                                .size(36.dp)
                                .background(Color(0xFF1E293B), CircleShape)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(selectedStrokeWidth.dp.coerceIn(6.dp, 16.dp))
                                    .background(Color.White, CircleShape)
                            )
                        }
                    }
                }
            }
        }
    }
}
