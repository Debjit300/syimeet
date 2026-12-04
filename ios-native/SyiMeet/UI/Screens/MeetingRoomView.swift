import SwiftUI

struct MeetingRoomView: View {
    @ObservedObject var viewModel: MeetingViewModel
    let onLeaveMeeting: () -> Void

    @State private var pinnedId: String? = nil
    @State private var showChatSheet: Bool = false
    @State private var showPeopleSheet: Bool = false
    @State private var showAudioSheet: Bool = false
    @State private var showReactionsPicker: Bool = false
    @State private var floatingReactions: [FloatingEmojiItem] = []

    private let reactionEmojis = ["💖", "👍", "🎉", "👏", "😂", "🔥"]

    var body: some View {
        let state = viewModel.uiState

        ZStack {
            SyiTheme.background.ignoresSafeArea()

            // Background iOS Video-Call Picture-in-Picture anchor
            CallPiPAnchorView(viewModel: viewModel, isCallActive: state.isConnected)
                .frame(width: 1, height: 1)
                .opacity(0.01)

            VStack(spacing: 0) {
                // Header Bar
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 8) {
                            Text(state.roomName.isEmpty ? "Meeting Room" : state.roomName)
                                .font(.system(size: 16, weight: .bold))
                                .foregroundColor(.white)
                                .lineLimit(1)

                            Text(state.callDurationFormatted)
                                .font(.system(size: 11, weight: .bold))
                                .foregroundColor(SyiTheme.purpleLight)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(SyiTheme.card)
                                .clipShape(RoundedRectangle(cornerRadius: 8))

                            if state.isHandRaised {
                                HStack(spacing: 4) {
                                    Image(systemName: "hand.raised.fill")
                                        .font(.system(size: 11))
                                        .foregroundColor(SyiTheme.blueLight)
                                    Text("Hand Raised")
                                        .font(.system(size: 11, weight: .bold))
                                        .foregroundColor(Color(red: 147/255, green: 197/255, blue: 253/255))
                                }
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(SyiTheme.blue.opacity(0.28))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                            }
                        }

                        Text("\(state.remoteParticipants.count + 1) participant(s)")
                            .font(.system(size: 12))
                            .foregroundColor(SyiTheme.textSecondary)
                    }

                    Spacer()

                    HStack(spacing: 8) {
                        // Whiteboard Toggle
                        Button {
                            viewModel.toggleWhiteboard()
                        } label: {
                            Image(systemName: "pencil.tip")
                                .font(.system(size: 17, weight: .semibold))
                                .foregroundColor(.white)
                                .frame(width: 38, height: 38)
                                .background(state.isWhiteboardActive ? SyiTheme.purple : SyiTheme.card)
                                .clipShape(Circle())
                        }

                        // Native ReplayKit Screen Share Toggle
                        Button {
                            viewModel.toggleScreenShare()
                        } label: {
                            Image(systemName: state.isSharingScreen ? "rectangle.inset.filled.badge.record" : "rectangle.on.rectangle")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundColor(.white)
                                .frame(width: 38, height: 38)
                                .background(state.isSharingScreen ? SyiTheme.emerald : SyiTheme.card)
                                .clipShape(Circle())
                        }

                        // Audio Output Switcher
                        Button {
                            showAudioSheet = true
                        } label: {
                            Image(systemName: state.currentAudioRoute.sfSymbolName)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundColor(SyiTheme.purple)
                                .frame(width: 38, height: 38)
                                .background(SyiTheme.card)
                                .clipShape(Circle())
                        }

                        // Camera Flip
                        Button {
                            viewModel.flipCamera()
                        } label: {
                            Image(systemName: "arrow.triangle.2.circlepath.camera.fill")
                                .font(.system(size: 16))
                                .foregroundColor(.white)
                                .frame(width: 38, height: 38)
                                .background(SyiTheme.card)
                                .clipShape(Circle())
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                // Center Video Grid Stage
                ZStack {
                    if state.isConnecting {
                        VStack(spacing: 14) {
                            ProgressView()
                                .progressViewStyle(.circular)
                                .tint(SyiTheme.purple)
                                .scaleEffect(1.3)
                            Text("Connecting to encrypted room...")
                                .foregroundColor(.white)
                                .font(.system(size: 15, weight: .medium))
                        }
                    } else if let error = state.error {
                        VStack(spacing: 16) {
                            Text(error)
                                .foregroundColor(SyiTheme.red)
                                .font(.system(size: 15, weight: .bold))
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 24)

                            Button {
                                viewModel.leaveMeeting()
                                onLeaveMeeting()
                            } label: {
                                Text("Back to Home")
                                    .font(.system(size: 15, weight: .bold))
                                    .foregroundColor(.white)
                                    .padding(.horizontal, 24)
                                    .padding(.vertical, 12)
                                    .background(SyiTheme.purple)
                                    .clipShape(RoundedRectangle(cornerRadius: 14))
                            }
                        }
                    } else {
                        MeetingParticipantGridView(
                            localParticipant: viewModel.activeRoom?.localParticipant,
                            remoteParticipants: state.remoteParticipants,
                            activeSpeakers: state.activeSpeakers,
                            pinnedId: pinnedId,
                            onPinParticipant: { id in
                                pinnedId = (pinnedId == id) ? nil : id
                            }
                        )
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(.horizontal, 12)

                // Quick Emoji Reactions Bar
                if showReactionsPicker {
                    HStack(spacing: 16) {
                        ForEach(reactionEmojis, id: \.self) { emoji in
                            Button {
                                viewModel.sendReaction(emoji)
                                withAnimation {
                                    showReactionsPicker = false
                                }
                            } label: {
                                Text(emoji)
                                    .font(.system(size: 24))
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(SyiTheme.card)
                    .clipShape(Capsule())
                    .padding(.vertical, 6)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                }

                // Bottom 7-Action Controls Dock
                HStack {
                    dockButton(
                        icon: state.isMicEnabled ? "mic.fill" : "mic.slash.fill",
                        tint: .white,
                        bg: state.isMicEnabled ? SyiTheme.card : SyiTheme.red
                    ) {
                        viewModel.toggleMic()
                    }

                    Spacer()

                    dockButton(
                        icon: state.isCameraEnabled ? "video.fill" : "video.slash.fill",
                        tint: .white,
                        bg: state.isCameraEnabled ? SyiTheme.card : SyiTheme.red
                    ) {
                        viewModel.toggleCamera()
                    }

                    Spacer()

                    dockButton(
                        icon: "hand.raised.fill",
                        tint: .white,
                        bg: state.isHandRaised ? SyiTheme.blue : SyiTheme.card
                    ) {
                        viewModel.toggleHandRaise()
                    }

                    Spacer()

                    dockButton(
                        icon: "face.smiling.fill",
                        tint: SyiTheme.amber,
                        bg: showReactionsPicker ? SyiTheme.purple : SyiTheme.card
                    ) {
                        withAnimation(.spring()) {
                            showReactionsPicker.toggle()
                        }
                    }

                    Spacer()

                    ZStack(alignment: .topTrailing) {
                        dockButton(
                            icon: "message.fill",
                            tint: SyiTheme.purpleLight,
                            bg: SyiTheme.card
                        ) {
                            showChatSheet = true
                            viewModel.clearUnreadChatCount()
                        }

                        if state.unreadChatCount > 0 {
                            Text("\(state.unreadChatCount)")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundColor(.white)
                                .padding(.horizontal, 5)
                                .padding(.vertical, 2)
                                .background(SyiTheme.red)
                                .clipShape(Capsule())
                                .offset(x: 4, y: -4)
                        }
                    }

                    Spacer()

                    dockButton(
                        icon: "person.2.fill",
                        tint: SyiTheme.blueLight,
                        bg: SyiTheme.card
                    ) {
                        showPeopleSheet = true
                    }

                    Spacer()

                    dockButton(
                        icon: "phone.down.fill",
                        tint: .white,
                        bg: SyiTheme.redDark
                    ) {
                        viewModel.leaveMeeting()
                        onLeaveMeeting()
                    }
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(SyiTheme.surface.opacity(0.95))
                .clipShape(RoundedRectangle(cornerRadius: 28))
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
            }

            // Floating Reactions Canvas
            FloatingReactionsOverlay(reactions: floatingReactions) { expiredId in
                floatingReactions.removeAll { $0.id == expiredId }
            }

            // Toast Notification Banner
            if let toast = state.toastNotification {
                VStack {
                    Text(toast)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(SyiTheme.card.opacity(0.95))
                        .clipShape(Capsule())
                        .shadow(radius: 8)
                        .padding(.top, 64)
                    Spacer()
                }
                .transition(.move(edge: .top).combined(with: .opacity))
                .onAppear {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                        viewModel.clearToastNotification()
                    }
                }
            }

            // Collaborative Whiteboard Full-Screen Overlay
            if state.isWhiteboardActive {
                CollaborativeWhiteboardView(
                    paths: viewModel.whiteboardPaths,
                    onAddPath: { path in viewModel.addWhiteboardStroke(path) },
                    onClearBoard: { viewModel.clearWhiteboard() },
                    onClose: { viewModel.toggleWhiteboard() }
                )
            }
        }
        .onChange(of: state.latestReaction) { emoji in
            if let emoji, !emoji.isEmpty {
                floatingReactions.append(FloatingEmojiItem(emoji: emoji))
                viewModel.clearReactionTrigger()
            }
        }
        .sheet(isPresented: $showChatSheet) {
            InCallChatSheet(
                messages: state.chatMessages,
                onSendMessage: { text in viewModel.sendChatMessage(text) },
                onDismiss: { showChatSheet = false }
            )
            .presentationDetents([.large])
        }
        .sheet(isPresented: $showPeopleSheet) {
            PeopleDrawerSheet(
                localParticipant: viewModel.activeRoom?.localParticipant,
                remoteParticipants: state.remoteParticipants,
                raisedHands: state.raisedHands,
                onDismiss: { showPeopleSheet = false }
            )
            .presentationDetents([.medium, .large])
        }
        .sheet(isPresented: $showAudioSheet) {
            AudioRoutingSheet(
                currentRoute: state.currentAudioRoute,
                availableRoutes: state.availableAudioRoutes,
                onSelectRoute: { route in viewModel.selectAudioRoute(route) },
                onDismiss: { showAudioSheet = false }
            )
            .presentationDetents([.medium])
        }
    }

    private func dockButton(
        icon: String,
        tint: Color,
        bg: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .semibold))
                .foregroundColor(tint)
                .frame(width: 44, height: 44)
                .background(bg)
                .clipShape(Circle())
        }
    }
}
