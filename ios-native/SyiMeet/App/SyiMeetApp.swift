import SwiftUI

enum AppScreen {
    case splash
    case home
    case lobby
    case meeting
    case postCall
}

@main
struct SyiMeetApp: App {
    @StateObject private var meetingViewModel = MeetingViewModel()

    @State private var currentScreen: AppScreen = .splash
    @State private var targetRoom: String = ""
    @State private var userDisplayName: String = ""
    @State private var lastCallDuration: String = ""

    var body: some Scene {
        WindowGroup {
            Group {
                switch currentScreen {
                case .splash:
                    SplashView {
                        withAnimation(.easeInOut(duration: 0.25)) {
                            currentScreen = .home
                        }
                    }

                case .home:
                    HomeView { roomName, userName in
                        targetRoom = roomName
                        userDisplayName = userName
                        currentScreen = .lobby
                    }

                case .lobby:
                    LobbyView(
                        roomName: targetRoom,
                        initialUserName: userDisplayName,
                        onJoinCall: { roomName, userName, cameraOn, micOn in
                            targetRoom = roomName
                            userDisplayName = userName
                            meetingViewModel.startMeeting(
                                roomName: roomName,
                                userName: userName,
                                initialCamera: cameraOn,
                                initialMic: micOn
                            )
                            currentScreen = .meeting
                        },
                        onBack: {
                            currentScreen = .home
                        }
                    )

                case .meeting:
                    MeetingRoomView(viewModel: meetingViewModel) {
                        lastCallDuration = meetingViewModel.uiState.callDurationFormatted
                        currentScreen = .postCall
                    }

                case .postCall:
                    PostCallView(
                        roomName: targetRoom,
                        callDuration: lastCallDuration,
                        onRejoin: {
                            currentScreen = .lobby
                        },
                        onHome: {
                            currentScreen = .home
                        }
                    )
                }
            }
            .preferredColorScheme(.dark)
            .task {
                await AuthRepository.shared.checkAuthStatus()
            }
            .onOpenURL { url in
                handleDeepLink(url)
            }
        }
    }

    private func handleDeepLink(_ url: URL) {
        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        if let ssoToken = components?.queryItems?.first(where: { $0.name == "sso_token" || $0.name == "token" })?.value,
           !ssoToken.isEmpty {
            Task {
                await AuthRepository.shared.checkAuthStatus(tokenOverride: ssoToken)
            }
        }

        if let roomParam = components?.queryItems?.first(where: { $0.name == "room" })?.value,
           !roomParam.isEmpty {
            let cleaned = MeetingApiService.cleanRoomCode(roomParam)
            guard !cleaned.isEmpty else { return }
            targetRoom = cleaned
            if userDisplayName.isEmpty {
                userDisplayName = AuthRepository.shared.currentUser?.displayName ?? ""
            }
            currentScreen = .lobby
        }
    }
}
