package com.syimeet.app.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.livekit.android.room.Room
import io.livekit.android.room.participant.Participant

@Composable
fun MeetingParticipantGrid(
    room: Room?,
    localParticipant: Participant?,
    remoteParticipants: List<Participant>,
    activeSpeakers: List<String>,
    pinnedId: String?,
    onPinParticipant: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    // Consolidated participants list: local first, then remotes
    val allParticipants = mutableListOf<Pair<Participant, Boolean>>()
    localParticipant?.let { allParticipants.add(Pair(it, true)) }
    remoteParticipants.forEach { allParticipants.add(Pair(it, false)) }

    val totalCount = allParticipants.size

    // If a participant is pinned, show spotlight layout
    val pinnedItem = if (!pinnedId.isNullOrEmpty()) {
        allParticipants.find { it.first.identity?.value == pinnedId }
    } else null

    if (pinnedItem != null) {
        // Spotlight Layout: Main Pinned View + Horizontal Strip for others
        Column(
            modifier = modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val (pinnedPart, isLocal) = pinnedItem
            val isSpeaking = activeSpeakers.contains(pinnedPart.identity?.value)

            VideoParticipantView(
                room = room,
                participant = pinnedPart,
                isLocal = isLocal,
                isSpeaking = isSpeaking,
                isPinned = true,
                onPinClicked = { onPinParticipant(pinnedPart.identity?.value ?: "") },
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            )

            val otherParticipants = allParticipants.filter { it.first.identity?.value != pinnedId }
            if (otherParticipants.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(130.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    otherParticipants.forEach { (part, isLoc) ->
                        val speaking = activeSpeakers.contains(part.identity?.value)
                        VideoParticipantView(
                            room = room,
                            participant = part,
                            isLocal = isLoc,
                            isSpeaking = speaking,
                            isPinned = false,
                            onPinClicked = { onPinParticipant(part.identity?.value ?: "") },
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                        )
                    }
                }
            }
        }
        return
    }

    // Dynamic Grid Layouts
    when (totalCount) {
        0 -> {
            Box(modifier = modifier.fillMaxSize())
        }
        1 -> {
            // Solo Participant: Full Stage View
            val (part, isLocal) = allParticipants[0]
            val isSpeaking = activeSpeakers.contains(part.identity?.value)
            VideoParticipantView(
                room = room,
                participant = part,
                isLocal = isLocal,
                isSpeaking = isSpeaking,
                isPinned = false,
                onPinClicked = { onPinParticipant(part.identity?.value ?: "") },
                modifier = modifier.fillMaxSize()
            )
        }
        2 -> {
            // 2 Participants: Vertical Split
            Column(
                modifier = modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                allParticipants.forEach { (part, isLocal) ->
                    val isSpeaking = activeSpeakers.contains(part.identity?.value)
                    VideoParticipantView(
                        room = room,
                        participant = part,
                        isLocal = isLocal,
                        isSpeaking = isSpeaking,
                        isPinned = false,
                        onPinClicked = { onPinParticipant(part.identity?.value ?: "") },
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                    )
                }
            }
        }
        3 -> {
            // 3 Participants: 2 on top row, 1 full width on bottom
            Column(
                modifier = modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    for (i in 0..1) {
                        val (part, isLocal) = allParticipants[i]
                        val isSpeaking = activeSpeakers.contains(part.identity?.value)
                        VideoParticipantView(
                            room = room,
                            participant = part,
                            isLocal = isLocal,
                            isSpeaking = isSpeaking,
                            isPinned = false,
                            onPinClicked = { onPinParticipant(part.identity?.value ?: "") },
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                        )
                    }
                }

                val (bottomPart, isLocal) = allParticipants[2]
                val isSpeaking = activeSpeakers.contains(bottomPart.identity?.value)
                VideoParticipantView(
                    room = room,
                    participant = bottomPart,
                    isLocal = isLocal,
                    isSpeaking = isSpeaking,
                    isPinned = false,
                    onPinClicked = { onPinParticipant(bottomPart.identity?.value ?: "") },
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                )
            }
        }
        4 -> {
            // 4 Participants: 2x2 Balanced Grid
            Column(
                modifier = modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                for (row in 0..1) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        for (col in 0..1) {
                            val index = row * 2 + col
                            val (part, isLocal) = allParticipants[index]
                            val isSpeaking = activeSpeakers.contains(part.identity?.value)
                            VideoParticipantView(
                                room = room,
                                participant = part,
                                isLocal = isLocal,
                                isSpeaking = isSpeaking,
                                isPinned = false,
                                onPinClicked = { onPinParticipant(part.identity?.value ?: "") },
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight()
                            )
                        }
                    }
                }
            }
        }
        else -> {
            // 5+ Multi-participant Grid: 2 columns, scrollable or distributed
            Column(
                modifier = modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                val rows = (totalCount + 1) / 2
                for (r in 0 until rows) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        val firstIdx = r * 2
                        val (p1, isLocal1) = allParticipants[firstIdx]
                        VideoParticipantView(
                            room = room,
                            participant = p1,
                            isLocal = isLocal1,
                            isSpeaking = activeSpeakers.contains(p1.identity?.value),
                            isPinned = false,
                            onPinClicked = { onPinParticipant(p1.identity?.value ?: "") },
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                        )

                        if (firstIdx + 1 < totalCount) {
                            val (p2, isLocal2) = allParticipants[firstIdx + 1]
                            VideoParticipantView(
                                room = room,
                                participant = p2,
                                isLocal = isLocal2,
                                isSpeaking = activeSpeakers.contains(p2.identity?.value),
                                isPinned = false,
                                onPinClicked = { onPinParticipant(p2.identity?.value ?: "") },
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight()
                            )
                        } else {
                            Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
}
