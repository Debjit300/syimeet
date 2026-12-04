import AVKit
import LiveKit
import SwiftUI

// MARK: - In-Call Chat Bottom Sheet

struct InCallChatSheet: View {
    let messages: [ChatMessage]
    let onSendMessage: (String) -> Void
    let onDismiss: () -> Void

    @State private var textInput: String = ""

    var body: some View {
        VStack(spacing: 0) {
            // Header
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("In-Call Messages")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundColor(.white)
                    Text("Messages are shared with everyone in the room")
                        .font(.system(size: 12))
                        .foregroundColor(SyiTheme.textSecondary)
                }

                Spacer()

                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: 34, height: 34)
                        .background(SyiTheme.card)
                        .clipShape(Circle())
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 18)
            .padding(.bottom, 12)

            Divider().overlay(SyiTheme.border)

            if messages.isEmpty {
                VStack(spacing: 6) {
                    Spacer()
                    Text("No messages yet")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundColor(SyiTheme.textMuted)
                    Text("Send a message to start the conversation")
                        .font(.system(size: 12))
                        .foregroundColor(SyiTheme.textMuted.opacity(0.8))
                    Spacer()
                }
                .frame(maxWidth: .infinity)
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 12) {
                            ForEach(messages) { msg in
                                VStack(alignment: msg.isSelf ? .trailing : .leading, spacing: 4) {
                                    Text(msg.isSelf ? "You • \(msg.time)" : "\(msg.senderName) • \(msg.time)")
                                        .font(.system(size: 11, weight: .medium))
                                        .foregroundColor(SyiTheme.textSecondary)
                                        .padding(.horizontal, 4)

                                    Text(msg.text)
                                        .font(.system(size: 14))
                                        .foregroundColor(.white)
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 10)
                                        .background(msg.isSelf ? SyiTheme.purple : SyiTheme.card)
                                        .clipShape(RoundedRectangle(cornerRadius: 16))
                                }
                                .frame(maxWidth: .infinity, alignment: msg.isSelf ? .trailing : .leading)
                                .id(msg.id)
                            }
                        }
                        .padding(16)
                    }
                    .onChange(of: messages.count) { _ in
                        if let last = messages.last {
                            withAnimation {
                                proxy.scrollTo(last.id, anchor: .bottom)
                            }
                        }
                    }
                }
            }

            Divider().overlay(SyiTheme.border)

            // Message Composer
            HStack(spacing: 10) {
                TextField("Send a message...", text: $textInput)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .foregroundColor(.white)
                    .background(SyiTheme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 20))

                Button {
                    let trimmed = textInput.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !trimmed.isEmpty else { return }
                    onSendMessage(trimmed)
                    textInput = ""
                } label: {
                    Image(systemName: "paperplane.fill")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: 42, height: 42)
                        .background(SyiTheme.purple)
                        .clipShape(Circle())
                }
            }
            .padding(14)
        }
        .background(SyiTheme.surface.ignoresSafeArea())
    }
}

// MARK: - People Drawer Bottom Sheet

struct PeopleDrawerSheet: View {
    let localParticipant: LocalParticipant?
    let remoteParticipants: [RemoteParticipant]
    let raisedHands: Set<String>
    let onDismiss: () -> Void

    private var totalCount: Int {
        (localParticipant != nil ? 1 : 0) + remoteParticipants.count
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("People (\(totalCount))")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundColor(.white)
                    Text("Participants in this call")
                        .font(.system(size: 12))
                        .foregroundColor(SyiTheme.textSecondary)
                }

                Spacer()

                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: 34, height: 34)
                        .background(SyiTheme.card)
                        .clipShape(Circle())
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 18)
            .padding(.bottom, 12)

            Divider().overlay(SyiTheme.border)

            ScrollView {
                LazyVStack(spacing: 10) {
                    if let local = localParticipant {
                        ParticipantListRow(
                            participant: local,
                            isLocal: true,
                            hasRaisedHand: raisedHands.contains(local.identity?.stringValue ?? "")
                        )
                    }
                    ForEach(remoteParticipants) { remote in
                        ParticipantListRow(
                            participant: remote,
                            isLocal: false,
                            hasRaisedHand: raisedHands.contains(remote.identity?.stringValue ?? "")
                        )
                    }
                }
                .padding(16)
            }
        }
        .background(SyiTheme.surface.ignoresSafeArea())
    }
}

private struct ParticipantListRow: View {
    @ObservedObject var participant: Participant
    let isLocal: Bool
    let hasRaisedHand: Bool

    private var name: String {
        if let n = participant.name?.trimmingCharacters(in: .whitespacesAndNewlines), !n.isEmpty {
            return n
        }
        return isLocal ? "You" : "Participant"
    }

    private var isCameraOn: Bool {
        if let pub = participant.trackPublications.values.first(where: { $0.source == .camera }) {
            return pub.track != nil && !pub.isMuted
        }
        return false
    }

    private var isMicMuted: Bool {
        if let pub = participant.trackPublications.values.first(where: { $0.source == .microphone }) {
            return pub.isMuted
        }
        return !isLocal
    }

    var body: some View {
        HStack {
            HStack(spacing: 12) {
                ProfileAvatarView(
                    avatarUrl: isLocal ? AuthRepository.shared.currentUser?.resolvedAvatarURL() : nil,
                    displayName: name,
                    size: 40,
                    fontSize: 16,
                    backgroundColor: SyiTheme.purple
                )

                VStack(alignment: .leading, spacing: 2) {
                    Text(isLocal ? "\(name) (You)" : name)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundColor(.white)

                    if hasRaisedHand {
                        HStack(spacing: 4) {
                            Image(systemName: "hand.raised.fill")
                                .font(.system(size: 11))
                                .foregroundColor(SyiTheme.blueLight)
                            Text("Hand Raised")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundColor(SyiTheme.blueLight)
                        }
                    }
                }
            }

            Spacer()

            HStack(spacing: 10) {
                Image(systemName: isMicMuted ? "mic.slash.fill" : "mic.fill")
                    .font(.system(size: 14))
                    .foregroundColor(isMicMuted ? SyiTheme.red : SyiTheme.emerald)

                Image(systemName: isCameraOn ? "video.fill" : "video.slash.fill")
                    .font(.system(size: 14))
                    .foregroundColor(isCameraOn ? SyiTheme.emerald : SyiTheme.textMuted)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(SyiTheme.card)
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

// MARK: - Audio Routing Bottom Sheet

struct AudioRoutingSheet: View {
    let currentRoute: AudioRoute
    let availableRoutes: [AudioRoute]
    let onSelectRoute: (AudioRoute) -> Void
    let onDismiss: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                HStack(spacing: 10) {
                    Image(systemName: "speaker.wave.3.fill")
                        .font(.system(size: 16))
                        .foregroundColor(SyiTheme.purple)
                        .frame(width: 36, height: 36)
                        .background(SyiTheme.card)
                        .clipShape(Circle())

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Audio Output")
                            .font(.system(size: 17, weight: .bold))
                            .foregroundColor(.white)
                        Text("Choose audio playback device")
                            .font(.system(size: 12))
                            .foregroundColor(SyiTheme.textSecondary)
                    }
                }

                Spacer()

                // Native iOS AirPlay / Bluetooth picker
                SystemAudioRoutePicker()
                    .frame(width: 36, height: 36)

                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundColor(SyiTheme.textSecondary)
                        .frame(width: 36, height: 36)
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 20)
            .padding(.bottom, 16)

            VStack(spacing: 10) {
                ForEach(availableRoutes) { route in
                    let isSelected = route == currentRoute
                    Button {
                        onSelectRoute(route)
                        onDismiss()
                    } label: {
                        HStack(spacing: 14) {
                            Image(systemName: route.sfSymbolName)
                                .font(.system(size: 18))
                                .foregroundColor(isSelected ? .white : SyiTheme.textSecondary)
                                .frame(width: 40, height: 40)
                                .background(isSelected ? SyiTheme.purple : SyiTheme.card)
                                .clipShape(Circle())

                            VStack(alignment: .leading, spacing: 2) {
                                Text(route.displayName)
                                    .font(.system(size: 15, weight: isSelected ? .bold : .medium))
                                    .foregroundColor(.white)
                                Text(isSelected ? "Active device" : "Available")
                                    .font(.system(size: 12))
                                    .foregroundColor(isSelected ? SyiTheme.purpleLight : SyiTheme.textMuted)
                            }

                            Spacer()

                            if isSelected {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundColor(SyiTheme.purple)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                        .background(isSelected ? SyiTheme.card : SyiTheme.background)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(isSelected ? SyiTheme.purple : Color.clear, lineWidth: 1.5)
                        )
                    }
                }
            }
            .padding(.horizontal, 20)

            Spacer()
        }
        .background(SyiTheme.surface.ignoresSafeArea())
    }
}

private struct SystemAudioRoutePicker: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let picker = AVRoutePickerView()
        picker.tintColor = UIColor(SyiTheme.purpleLight)
        picker.activeTintColor = UIColor(SyiTheme.purple)
        return picker
    }

    func updateUIView(_ uiView: AVRoutePickerView, context: Context) {}
}

// MARK: - Floating Emoji Reactions Overlay

struct FloatingReactionsOverlay: View {
    let reactions: [FloatingEmojiItem]
    let onEmojiExpired: (UUID) -> Void

    var body: some View {
        GeometryReader { geo in
            ZStack {
                ForEach(reactions) { item in
                    FloatingEmojiParticle(
                        item: item,
                        size: geo.size,
                        onFinish: { onEmojiExpired(item.id) }
                    )
                }
            }
        }
        .allowsHitTesting(false)
    }
}

private struct FloatingEmojiParticle: View {
    let item: FloatingEmojiItem
    let size: CGSize
    let onFinish: () -> Void

    @State private var progress: CGFloat = 0

    var body: some View {
        let yPos = size.height * 0.85 - (size.height * 0.75 * progress)
        let wobbleX = sin(progress * .pi * 4) * 28
        let xPos = (size.width * item.initialXPercent) + wobbleX

        let alpha: Double = {
            if progress < 0.15 { return Double(progress / 0.15) }
            if progress > 0.75 { return Double((1 - progress) / 0.25) }
            return 1.0
        }()

        let scale: CGFloat = progress < 0.2 ? 0.6 + (progress / 0.2) * 0.6 : 1.2

        Text(item.emoji)
            .font(.system(size: 34))
            .scaleEffect(scale)
            .opacity(alpha)
            .position(x: xPos, y: yPos)
            .onAppear {
                withAnimation(.linear(duration: 2.4)) {
                    progress = 1.0
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.45) {
                    onFinish()
                }
            }
    }
}
