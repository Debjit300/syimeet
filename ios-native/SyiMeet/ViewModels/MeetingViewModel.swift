import Combine
import Foundation
import LiveKit
import SwiftUI
import UIKit

@MainActor
final class MeetingViewModel: ObservableObject {
    @Published private(set) var uiState = MeetingUiState()
    @Published private(set) var whiteboardPaths: [WhiteboardPath] = []
    @Published private(set) var activeRoom: Room?

    let audioRouteManager = AudioRouteManager()

    private var timerTask: Task<Void, Never>?
    private var callStartDate: Date?
    private var cancellables = Set<AnyCancellable>()
    private var roomCoordinator: RoomCoordinator?

    init() {
        audioRouteManager.$currentRoute
            .receive(on: RunLoop.main)
            .sink { [weak self] route in
                self?.uiState.currentAudioRoute = route
            }
            .store(in: &cancellables)

        audioRouteManager.$availableRoutes
            .receive(on: RunLoop.main)
            .sink { [weak self] routes in
                self?.uiState.availableAudioRoutes = routes
            }
            .store(in: &cancellables)
    }

    func startMeeting(
        roomName: String,
        userName: String,
        initialCamera: Bool,
        initialMic: Bool
    ) {
        let currentUser = AuthRepository.shared.currentUser
        let userId = (currentUser?.id.isEmpty == false ? currentUser?.id : nil)
            ?? "user_\(Int.random(in: 1000...9999))"
        let avatarUrl = currentUser?.resolvedAvatarURL() ?? ""

        uiState = MeetingUiState(
            isConnecting: true,
            isConnected: false,
            error: nil,
            roomName: roomName,
            userName: userName,
            isMicEnabled: initialMic,
            isCameraEnabled: initialCamera,
            currentAudioRoute: audioRouteManager.currentRoute,
            availableAudioRoutes: audioRouteManager.availableAudioRoutes
        )
        whiteboardPaths = []

        Task {
            do {
                let tokenResponse = try await MeetingApiService.shared.fetchRoomToken(
                    roomName: roomName,
                    userName: userName,
                    userId: userId,
                    avatarUrl: avatarUrl
                )

                guard let token = tokenResponse.token, !token.isEmpty else {
                    uiState.isConnecting = false
                    uiState.error = "Token is missing from server response"
                    return
                }

                let wsURL = tokenResponse.resolvedWsURL()
                await connectToRoom(wsURL: wsURL, token: token, cameraOn: initialCamera, micOn: initialMic)
            } catch {
                uiState.isConnecting = false
                uiState.error = "Failed to fetch token: \(error.localizedDescription)"
            }
        }
    }

    private func connectToRoom(wsURL: String, token: String, cameraOn: Bool, micOn: Bool) async {
        let coordinator = RoomCoordinator(viewModel: self)
        self.roomCoordinator = coordinator

        let roomOptions = RoomOptions(
            defaultCameraCaptureOptions: CameraCaptureOptions(position: .front),
            defaultScreenShareCaptureOptions: ScreenShareCaptureOptions(appAudio: true)
        )
        let room = Room(delegate: coordinator, roomOptions: roomOptions)
        self.activeRoom = room

        audioRouteManager.configureForCall(preferSpeaker: true)
        UIApplication.shared.isIdleTimerDisabled = true

        do {
            try await room.connect(url: wsURL, token: token)
            try await room.localParticipant.setMicrophone(enabled: micOn)
            try await room.localParticipant.setCamera(enabled: cameraOn)

            startCallTimer()
            syncParticipants(from: room)

            uiState.isConnecting = false
            uiState.isConnected = true
        } catch {
            UIApplication.shared.isIdleTimerDisabled = false
            uiState.isConnecting = false
            uiState.error = "Connection error: \(error.localizedDescription)"
        }
    }

    private func startCallTimer() {
        timerTask?.cancel()
        callStartDate = Date()
        timerTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                guard let self, let start = self.callStartDate else { break }
                let elapsed = Int(Date().timeIntervalSince(start))
                let mins = elapsed / 60
                let secs = elapsed % 60
                self.uiState.callDurationSeconds = elapsed
                self.uiState.callDurationFormatted = String(format: "%02d:%02d", mins, secs)
            }
        }
    }

    func syncParticipants(from room: Room) {
        let remotes = Array(room.remoteParticipants.values)
            .sorted { ($0.name ?? "") < ($1.name ?? "") }
        uiState.remoteParticipants = remotes

        let localSharing = room.localParticipant.trackPublications.values
            .contains { $0.source == .screenShareVideo && $0.track != nil }
        let remoteSharer = remotes.first {
            $0.trackPublications.values.contains { $0.source == .screenShareVideo && $0.track != nil }
        }
        uiState.isSharingScreen = localSharing
        uiState.activeScreenShareParticipant = localSharing ? room.localParticipant : remoteSharer
    }

    func handleIncomingData(_ data: Data, from participant: RemoteParticipant?) {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let type = object["type"] as? String else {
            return
        }

        if type == "chat" || type == "CHAT_MESSAGE" {
            let sender = (object["sender"] as? String)
                ?? (object["senderName"] as? String)
                ?? participant?.name
                ?? "Guest"
            let text = (object["text"] as? String)
                ?? (object["message"] as? String)
                ?? ""
            guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }

            let msg = ChatMessage(
                senderName: sender,
                text: text,
                time: currentTimeString(),
                isSelf: false
            )
            uiState.chatMessages.append(msg)
            uiState.unreadChatCount += 1
            uiState.toastNotification = "\(sender): \(text)"
        } else if type == "reaction" || type == "REACTION" {
            if let emoji = object["emoji"] as? String, !emoji.isEmpty {
                uiState.latestReaction = emoji
            }
        } else if type == "hand_raise" || type == "HAND_RAISE" {
            let raised = (object["raised"] as? Bool) ?? true
            let sender = (object["sender"] as? String) ?? participant?.name ?? "Someone"
            let identity = (object["id"] as? String) ?? participant?.identity?.stringValue ?? ""
            if raised {
                uiState.raisedHands.insert(identity)
                uiState.toastNotification = "✋ \(sender) raised their hand"
            } else {
                uiState.raisedHands.remove(identity)
            }
        } else if type == "wb_stroke" {
            let sender = (object["sender"] as? String) ?? "Participant"
            let colorStr = (object["color"] as? String) ?? "#8B5CF6"
            let strokeWidth = CGFloat((object["strokeWidth"] as? Double) ?? 8.0)
            let isEraser = (object["isEraser"] as? Bool) ?? false

            var parsedPoints: [CGPoint] = []
            if let pointsArr = object["points"] as? [[String: Any]] {
                for pObj in pointsArr {
                    if let x = pObj["x"] as? Double, let y = pObj["y"] as? Double {
                        parsedPoints.append(CGPoint(x: x, y: y))
                    }
                }
            }
            guard !parsedPoints.isEmpty else { return }

            let path = WhiteboardPath(
                points: parsedPoints,
                colorHex: colorStr,
                strokeWidth: strokeWidth,
                isEraser: isEraser,
                senderName: sender
            )
            whiteboardPaths.append(path)
        } else if type == "wb_clear" {
            whiteboardPaths.removeAll()
        }
    }

    // MARK: - Controls

    func toggleMic() {
        guard let room = activeRoom else { return }
        let next = !uiState.isMicEnabled
        Task {
            do {
                try await room.localParticipant.setMicrophone(enabled: next)
                uiState.isMicEnabled = next
            } catch {
                uiState.toastNotification = "Mic error: \(error.localizedDescription)"
            }
        }
    }

    func toggleCamera() {
        guard let room = activeRoom else { return }
        let next = !uiState.isCameraEnabled
        Task {
            do {
                try await room.localParticipant.setCamera(enabled: next)
                uiState.isCameraEnabled = next
            } catch {
                uiState.toastNotification = "Camera error: \(error.localizedDescription)"
            }
        }
    }

    func flipCamera() {
        guard let room = activeRoom else { return }
        guard let pub = room.localParticipant.trackPublications.values.first(where: { $0.source == .camera }),
              let localTrack = pub.track as? LocalVideoTrack,
              let capturer = localTrack.capturer as? CameraCapturer else {
            return
        }
        Task {
            _ = try? await capturer.switchCameraPosition()
        }
    }

    func toggleScreenShare() {
        guard let room = activeRoom else { return }
        let next = !uiState.isSharingScreen
        Task {
            do {
                try await room.localParticipant.setScreenShare(enabled: next)
                syncParticipants(from: room)
                uiState.toastNotification = next ? "Screen sharing started" : "Screen sharing stopped"
            } catch {
                uiState.toastNotification = "Screen share failed: \(error.localizedDescription)"
            }
        }
    }

    func toggleWhiteboard() {
        uiState.isWhiteboardActive.toggle()
    }

    func addWhiteboardStroke(_ path: WhiteboardPath) {
        whiteboardPaths.append(path)
        let points = path.points.map { ["x": Double($0.x), "y": Double($0.y)] }
        let payload: [String: Any] = [
            "type": "wb_stroke",
            "sender": uiState.userName,
            "strokeWidth": Double(path.strokeWidth),
            "isEraser": path.isEraser,
            "color": path.colorHex,
            "points": points
        ]
        publishJSON(payload)
    }

    func clearWhiteboard() {
        whiteboardPaths.removeAll()
        publishJSON(["type": "wb_clear"])
    }

    func toggleHandRaise() {
        guard let room = activeRoom else { return }
        let next = !uiState.isHandRaised
        let localId = room.localParticipant.identity?.stringValue ?? ""
        uiState.isHandRaised = next
        if next {
            uiState.raisedHands.insert(localId)
        } else {
            uiState.raisedHands.remove(localId)
        }

        publishJSON([
            "type": "hand_raise",
            "raised": next,
            "sender": uiState.userName,
            "id": localId
        ])
    }

    func sendChatMessage(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let localId = activeRoom?.localParticipant.identity?.stringValue ?? ""
        let timeStr = currentTimeString()

        let selfMsg = ChatMessage(
            senderName: uiState.userName,
            text: trimmed,
            time: timeStr,
            isSelf: true
        )
        uiState.chatMessages.append(selfMsg)

        publishJSON([
            "type": "chat",
            "sender": uiState.userName,
            "senderName": uiState.userName,
            "senderId": localId,
            "text": trimmed,
            "time": timeStr
        ])
    }

    func sendReaction(_ emoji: String) {
        uiState.latestReaction = emoji
        publishJSON([
            "type": "reaction",
            "emoji": emoji,
            "sender": uiState.userName
        ])
    }

    func selectAudioRoute(_ route: AudioRoute) {
        audioRouteManager.selectRoute(route)
    }

    func clearUnreadChatCount() {
        uiState.unreadChatCount = 0
    }

    func clearToastNotification() {
        uiState.toastNotification = nil
    }

    func clearReactionTrigger() {
        uiState.latestReaction = nil
    }

    func leaveMeeting() {
        timerTask?.cancel()
        timerTask = nil
        UIApplication.shared.isIdleTimerDisabled = false

        let roomToLeave = activeRoom
        activeRoom = nil
        roomCoordinator = nil

        Task {
            if let roomToLeave {
                if uiState.isSharingScreen {
                    try? await roomToLeave.localParticipant.setScreenShare(enabled: false)
                }
                await roomToLeave.disconnect()
            }
        }
    }

    private func publishJSON(_ dict: [String: Any]) {
        guard let room = activeRoom,
              let data = try? JSONSerialization.data(withJSONObject: dict) else {
            return
        }
        Task {
            try? await room.localParticipant.publish(
                data: data,
                options: DataPublishOptions(reliable: true)
            )
        }
    }

    private func currentTimeString() -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = "h:mm a"
        return formatter.string(from: Date())
    }

    // MARK: - Delegate Helpers

    fileprivate func onParticipantJoined(_ participant: RemoteParticipant, in room: Room) {
        syncParticipants(from: room)
        let name = participant.name ?? "Participant"
        uiState.toastNotification = "\(name) joined the meeting"
    }

    fileprivate func onParticipantLeft(_ participant: RemoteParticipant, in room: Room) {
        syncParticipants(from: room)
        if let identity = participant.identity?.stringValue {
            uiState.raisedHands.remove(identity)
        }
        let name = participant.name ?? "Participant"
        uiState.toastNotification = "\(name) left the meeting"
    }

    fileprivate func onSpeakingParticipantsChanged(_ speakers: [Participant]) {
        uiState.activeSpeakers = Set(speakers.compactMap { $0.identity?.stringValue })
    }

    fileprivate func onConnectionStateChanged(_ state: ConnectionState) {
        if state == .disconnected {
            uiState.isConnected = false
        }
    }
}

// MARK: - LiveKit RoomDelegate Bridge

private final class RoomCoordinator: RoomDelegate, @unchecked Sendable {
    private weak var viewModel: MeetingViewModel?

    init(viewModel: MeetingViewModel) {
        self.viewModel = viewModel
    }

    func room(_ room: Room, didUpdateConnectionState connectionState: ConnectionState, from oldConnectionState: ConnectionState) {
        Task { @MainActor in
            viewModel?.onConnectionStateChanged(connectionState)
        }
    }

    func room(_ room: Room, participantDidConnect participant: RemoteParticipant) {
        Task { @MainActor in
            viewModel?.onParticipantJoined(participant, in: room)
        }
    }

    func room(_ room: Room, participantDidDisconnect participant: RemoteParticipant) {
        Task { @MainActor in
            viewModel?.onParticipantLeft(participant, in: room)
        }
    }

    func room(_ room: Room, participant: RemoteParticipant, didSubscribeTrack publication: RemoteTrackPublication) {
        Task { @MainActor in
            viewModel?.syncParticipants(from: room)
        }
    }

    func room(_ room: Room, participant: RemoteParticipant, didUnsubscribeTrack publication: RemoteTrackPublication) {
        Task { @MainActor in
            viewModel?.syncParticipants(from: room)
        }
    }

    func room(_ room: Room, participant: Participant, trackPublication: TrackPublication, didUpdateIsMuted isMuted: Bool) {
        Task { @MainActor in
            viewModel?.syncParticipants(from: room)
        }
    }

    func room(_ room: Room, didUpdateSpeakingParticipants speakers: [Participant]) {
        Task { @MainActor in
            viewModel?.onSpeakingParticipantsChanged(speakers)
        }
    }

    func room(_ room: Room, participant: RemoteParticipant?, didReceiveData data: Data, forTopic topic: String, encryptionType: EncryptionType) {
        Task { @MainActor in
            viewModel?.handleIncomingData(data, from: participant)
        }
    }
}
