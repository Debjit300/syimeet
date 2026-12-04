import SwiftUI
import UIKit

struct LobbyView: View {
    let roomName: String
    let initialUserName: String
    let onJoinCall: (String, String, Bool, Bool) -> Void
    let onBack: () -> Void

    @ObservedObject private var authRepository = AuthRepository.shared

    @State private var userName: String
    @State private var isCameraEnabled: Bool = true
    @State private var isMicEnabled: Bool = true
    @State private var isFrontCamera: Bool = true
    @State private var copiedLink: Bool = false

    init(
        roomName: String,
        initialUserName: String = "",
        onJoinCall: @escaping (String, String, Bool, Bool) -> Void,
        onBack: @escaping () -> Void
    ) {
        self.roomName = roomName
        self.initialUserName = initialUserName
        self.onJoinCall = onJoinCall
        self.onBack = onBack
        let trimmed = initialUserName.trimmingCharacters(in: .whitespacesAndNewlines)
        _userName = State(initialValue: trimmed.isEmpty ? "Participant \(Int.random(in: 100...999))" : trimmed)
    }

    var body: some View {
        ZStack {
            SyiTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                // Top Bar: Back + Copy Room Link Pill
                HStack {
                    Button(action: onBack) {
                        Image(systemName: "arrow.left")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.white)
                            .frame(width: 42, height: 42)
                            .background(SyiTheme.card)
                            .clipShape(Circle())
                    }

                    Spacer()

                    Button {
                        UIPasteboard.general.string = "https://syimeet.com/?room=\(roomName)"
                        copiedLink = true
                        DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                            copiedLink = false
                        }
                    } label: {
                        HStack(spacing: 8) {
                            Image(systemName: copiedLink ? "checkmark" : "doc.on.doc")
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundColor(copiedLink ? SyiTheme.emerald : SyiTheme.purpleLight)
                            Text(copiedLink ? "Link Copied!" : roomName)
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundColor(.white)
                        }
                        .padding(.horizontal, 14)
                        .frame(height: 42)
                        .background(SyiTheme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }
                }
                .padding(.bottom, 16)

                // Camera Preview Stage
                ZStack {
                    LobbyCameraPreview(
                        isCameraEnabled: isCameraEnabled,
                        isFrontCamera: isFrontCamera,
                        displayName: userName,
                        avatarUrl: authRepository.currentUser?.resolvedAvatarURL()
                    )

                    if isCameraEnabled {
                        VStack {
                            HStack {
                                Spacer()
                                Button {
                                    isFrontCamera.toggle()
                                } label: {
                                    Image(systemName: "arrow.triangle.2.circlepath.camera.fill")
                                        .font(.system(size: 17))
                                        .foregroundColor(.white)
                                        .frame(width: 40, height: 40)
                                        .background(Color.black.opacity(0.6))
                                        .clipShape(Circle())
                                }
                                .padding(14)
                            }
                            Spacer()
                        }
                    }

                    VStack {
                        Spacer()
                        HStack(spacing: 16) {
                            Button {
                                isMicEnabled.toggle()
                            } label: {
                                Image(systemName: isMicEnabled ? "mic.fill" : "mic.slash.fill")
                                    .font(.system(size: 20))
                                    .foregroundColor(.white)
                                    .frame(width: 52, height: 52)
                                    .background(isMicEnabled ? SyiTheme.card.opacity(0.85) : SyiTheme.red.opacity(0.85))
                                    .clipShape(Circle())
                            }

                            Button {
                                isCameraEnabled.toggle()
                            } label: {
                                Image(systemName: isCameraEnabled ? "video.fill" : "video.slash.fill")
                                    .font(.system(size: 20))
                                    .foregroundColor(.white)
                                    .frame(width: 52, height: 52)
                                    .background(isCameraEnabled ? SyiTheme.card.opacity(0.85) : SyiTheme.red.opacity(0.85))
                                    .clipShape(Circle())
                            }
                        }
                        .padding(.bottom, 16)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(.bottom, 12)

                AudioLevelMeterView(isMicEnabled: isMicEnabled)
                    .padding(.bottom, 14)

                // Display Name Input
                VStack(alignment: .leading, spacing: 6) {
                    Text("Your Display Name")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(SyiTheme.textSecondary)
                    TextField("Your name", text: $userName)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 14)
                        .foregroundColor(.white)
                        .background(SyiTheme.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(SyiTheme.border, lineWidth: 1)
                        )
                }
                .padding(.bottom, 16)

                // Join Call Button
                Button {
                    let trimmed = userName.trimmingCharacters(in: .whitespacesAndNewlines)
                    let finalName = trimmed.isEmpty ? "Participant \(Int.random(in: 100...999))" : trimmed
                    onJoinCall(roomName, finalName, isCameraEnabled, isMicEnabled)
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "video.fill")
                        Text("Join Meeting Now")
                            .font(.system(size: 16, weight: .bold))
                    }
                    .foregroundColor(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 54)
                    .background(SyiTheme.purple)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
    }
}
