import LiveKit
import SwiftUI

struct VideoParticipantView: View {
    @ObservedObject var participant: Participant
    let isLocal: Bool
    let isSpeaking: Bool
    let isPinned: Bool
    var onPinClicked: (() -> Void)? = nil

    private var screenSharePublication: TrackPublication? {
        participant.trackPublications.values.first { $0.source == .screenShareVideo }
    }

    private var cameraPublication: TrackPublication? {
        participant.trackPublications.values.first { $0.source == .camera }
    }

    private var micPublication: TrackPublication? {
        participant.trackPublications.values.first { $0.source == .microphone }
    }

    private var activeVideoTrack: VideoTrack? {
        if let screenTrack = screenSharePublication?.track as? VideoTrack,
           !(screenSharePublication?.isMuted ?? true) {
            return screenTrack
        }
        if let camTrack = cameraPublication?.track as? VideoTrack,
           !(cameraPublication?.isMuted ?? true) {
            return camTrack
        }
        return nil
    }

    private var isSharingScreen: Bool {
        (screenSharePublication?.track as? VideoTrack) != nil && !(screenSharePublication?.isMuted ?? true)
    }

    private var isMicMuted: Bool {
        micPublication?.isMuted ?? !isLocal
    }

    private var displayName: String {
        if let name = participant.name?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            return name
        }
        return isLocal ? "You" : "Participant"
    }

    private var resolvedAvatarURL: String? {
        guard let meta = participant.metadata,
              let data = meta.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let av = json["avatar"] as? String else {
            return isLocal ? AuthRepository.shared.currentUser?.resolvedAvatarURL() : nil
        }

        let trimmed = av.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            return isLocal ? AuthRepository.shared.currentUser?.resolvedAvatarURL() : nil
        }
        if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
            return trimmed
        } else if trimmed.hasPrefix("/") {
            return "https://syichat.com\(trimmed)"
        } else {
            return "https://syichat.com/\(trimmed)"
        }
    }

    private var borderWidth: CGFloat {
        isSpeaking ? 3 : (isPinned ? 2 : 1)
    }

    private var borderColor: Color {
        if isSpeaking { return SyiTheme.emerald }
        if isPinned { return SyiTheme.purple }
        return SyiTheme.border
    }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 16)
                .fill(SyiTheme.surface)

            if let track = activeVideoTrack {
                SwiftUIVideoView(
                    track,
                    layoutMode: isSharingScreen ? .fit : .fill,
                    mirrorMode: (isLocal && !isSharingScreen) ? .auto : .off
                )
                .clipShape(RoundedRectangle(cornerRadius: 16))
            } else {
                ProfileAvatarView(
                    avatarUrl: resolvedAvatarURL,
                    displayName: displayName,
                    size: 76,
                    fontSize: 32,
                    backgroundColor: isSpeaking ? SyiTheme.emeraldDark : SyiTheme.purple
                )
            }

            // Overlays
            VStack {
                // Top-Right Pin / Expand Toggle
                HStack {
                    Spacer()
                    if let onPinClicked {
                        Button(action: onPinClicked) {
                            Image(systemName: isPinned
                                  ? "arrow.down.right.and.arrow.up.left"
                                  : "arrow.up.left.and.arrow.down.right")
                                .font(.system(size: 14, weight: .bold))
                                .foregroundColor(.white)
                                .frame(width: 34, height: 34)
                                .background(
                                    (isPinned ? SyiTheme.purple : SyiTheme.background.opacity(0.65))
                                )
                                .clipShape(Circle())
                        }
                        .padding(8)
                    }
                }

                Spacer()

                // Bottom Name Pill & Mic Status Badge
                HStack {
                    HStack(spacing: 5) {
                        if isSharingScreen {
                            Image(systemName: "rectangle.inset.filled.and.person.filled")
                                .font(.system(size: 11))
                                .foregroundColor(SyiTheme.blueLight)
                        }
                        Text(isLocal ? "\(displayName) (You)" : displayName)
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundColor(.white)
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(SyiTheme.background.opacity(0.75))
                    .clipShape(RoundedRectangle(cornerRadius: 10))

                    Spacer()

                    Image(systemName: isMicMuted ? "mic.slash.fill" : "mic.fill")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(isMicMuted ? SyiTheme.red : SyiTheme.emerald)
                        .frame(width: 28, height: 28)
                        .background(SyiTheme.background.opacity(0.75))
                        .clipShape(Circle())
                }
                .padding(8)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(borderColor, lineWidth: borderWidth)
        )
        .animation(.easeInOut(duration: 0.2), value: isSpeaking)
        .animation(.easeInOut(duration: 0.2), value: isPinned)
    }
}
