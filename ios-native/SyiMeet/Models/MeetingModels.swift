import Foundation
import LiveKit

enum AudioRoute: String, CaseIterable, Identifiable {
    case speakerphone = "Speakerphone"
    case earpiece = "Phone Earpiece"
    case bluetooth = "Bluetooth Headset"
    case wiredHeadset = "Wired Headphones"

    var id: String { rawValue }
    var displayName: String { rawValue }

    var sfSymbolName: String {
        switch self {
        case .speakerphone: return "speaker.wave.3.fill"
        case .earpiece: return "phone.fill"
        case .bluetooth: return "airpodspro"
        case .wiredHeadset: return "headphones"
        }
    }
}

struct ChatMessage: Identifiable, Equatable {
    let id: UUID
    let senderName: String
    let text: String
    let time: String
    let isSelf: Bool

    init(
        id: UUID = UUID(),
        senderName: String,
        text: String,
        time: String,
        isSelf: Bool = false
    ) {
        self.id = id
        self.senderName = senderName
        self.text = text
        self.time = time
        self.isSelf = isSelf
    }
}

struct FloatingEmojiItem: Identifiable, Equatable {
    let id: UUID
    let emoji: String
    let initialXPercent: CGFloat

    init(
        id: UUID = UUID(),
        emoji: String,
        initialXPercent: CGFloat = CGFloat.random(in: 0.15...0.85)
    ) {
        self.id = id
        self.emoji = emoji
        self.initialXPercent = initialXPercent
    }
}

struct MeetingUiState {
    var isConnecting: Bool = false
    var isConnected: Bool = false
    var error: String? = nil
    var roomName: String = ""
    var userName: String = ""
    var callDurationSeconds: Int = 0
    var callDurationFormatted: String = "00:00"
    var isMicEnabled: Bool = true
    var isCameraEnabled: Bool = true
    var isHandRaised: Bool = false
    var raisedHands: Set<String> = []
    var remoteParticipants: [RemoteParticipant] = []
    var activeSpeakers: Set<String> = []
    var chatMessages: [ChatMessage] = []
    var unreadChatCount: Int = 0
    var latestReaction: String? = nil
    var toastNotification: String? = nil
    var currentAudioRoute: AudioRoute = .speakerphone
    var availableAudioRoutes: [AudioRoute] = [.speakerphone, .earpiece]
    var isSharingScreen: Bool = false
    var isWhiteboardActive: Bool = false
    var activeScreenShareParticipant: Participant? = nil
}
