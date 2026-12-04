import SwiftUI

struct HomeView: View {
    @ObservedObject var authRepository = AuthRepository.shared
    let onJoinClicked: (String, String) -> Void

    @State private var roomInput: String = ""
    @State private var nameInput: String = ""
    @State private var showLoginSheet: Bool = false
    @State private var showAuthRequiredWarning: Bool = false

    private var isJoining: Bool {
        !roomInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        ZStack {
            SyiTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                // Top Brand Bar & SyiChat Account Pill
                HStack {
                    HStack(spacing: 10) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 10)
                                .fill(SyiTheme.surface)
                            Image("AppLogo")
                                .resizable()
                                .scaledToFit()
                                .padding(5)
                        }
                        .frame(width: 36, height: 36)

                        Text("SyiMeet")
                            .font(.system(size: 20, weight: .bold))
                            .foregroundColor(.white)
                    }

                    Spacer()

                    if let user = authRepository.currentUser {
                        Button {
                            authRepository.logout()
                        } label: {
                            HStack(spacing: 6) {
                                ProfileAvatarView(
                                    avatarUrl: user.resolvedAvatarURL(),
                                    displayName: user.displayName,
                                    size: 22,
                                    fontSize: 11,
                                    backgroundColor: SyiTheme.purple
                                )
                                Text(user.displayName)
                                    .font(.system(size: 12, weight: .semibold))
                                    .foregroundColor(Color(white: 0.9))
                                Image(systemName: "rectangle.portrait.and.arrow.right")
                                    .font(.system(size: 12))
                                    .foregroundColor(SyiTheme.textSecondary)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(SyiTheme.card)
                            .clipShape(Capsule())
                        }
                    } else {
                        Button {
                            showLoginSheet = true
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "person.crop.circle")
                                    .font(.system(size: 14))
                                    .foregroundColor(SyiTheme.purpleLight)
                                Text("Sign In")
                                    .font(.system(size: 12, weight: .bold))
                                    .foregroundColor(Color(red: 196/255, green: 181/255, blue: 253/255))
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(SyiTheme.card.opacity(0.6))
                            .clipShape(Capsule())
                            .overlay(
                                Capsule()
                                    .stroke(
                                        LinearGradient(
                                            colors: [SyiTheme.purple, SyiTheme.indigo],
                                            startPoint: .leading,
                                            endPoint: .trailing
                                        ),
                                        lineWidth: 1
                                    )
                            )
                        }
                    }
                }
                .padding(.bottom, 24)

                Spacer()

                // Center Hero Content
                VStack(spacing: 0) {
                    // Security Pill
                    HStack(spacing: 8) {
                        Image(systemName: "shield.lefthalf.filled")
                            .font(.system(size: 13))
                            .foregroundColor(SyiTheme.blueLight)
                        Text("End-to-End Encrypted HD")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundColor(Color(red: 147/255, green: 197/255, blue: 253/255))
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 6)
                    .background(SyiTheme.card)
                    .clipShape(Capsule())
                    .padding(.bottom, 16)

                    // Gradient Headline
                    Text("Premium Video Meetings")
                        .font(.system(size: 29, weight: .heavy))
                        .foregroundStyle(
                            LinearGradient(
                                colors: [.white, Color(red: 196/255, green: 181/255, blue: 253/255)],
                                startPoint: .leading,
                                endPoint: .trailing
                            )
                        )
                        .multilineTextAlignment(.center)
                        .padding(.bottom, 8)

                    Text("Connect cleanly across Web, Android, and iOS.")
                        .font(.system(size: 14))
                        .foregroundColor(SyiTheme.textSecondary)
                        .multilineTextAlignment(.center)
                        .padding(.bottom, 24)

                    // Auth Warning Card (Host login required)
                    if showAuthRequiredWarning && authRepository.currentUser == nil {
                        HStack(spacing: 10) {
                            Image(systemName: "lock.fill")
                                .font(.system(size: 18))
                                .foregroundColor(SyiTheme.amber)

                            VStack(alignment: .leading, spacing: 2) {
                                Text("Host Login Required")
                                    .font(.system(size: 13, weight: .bold))
                                    .foregroundColor(Color(red: 253/255, green: 230/255, blue: 138/255))
                                Text("Please sign in with SyiChat to host meetings. Guests can join directly below.")
                                    .font(.system(size: 12))
                                    .foregroundColor(SyiTheme.textSecondary)
                            }

                            Spacer()

                            Button("Sign In") {
                                showAuthRequiredWarning = false
                                showLoginSheet = true
                            }
                            .font(.system(size: 13, weight: .bold))
                            .foregroundColor(SyiTheme.amber)
                        }
                        .padding(14)
                        .background(SyiTheme.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(SyiTheme.amber, lineWidth: 1)
                        )
                        .padding(.bottom, 18)
                    }

                    // Display Name Input
                    VStack(alignment: .leading, spacing: 6) {
                        Text(authRepository.currentUser != nil ? "Host Name (SyiChat)" : "Your Display Name (Guest)")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundColor(SyiTheme.textSecondary)
                        HStack(spacing: 10) {
                            Image(systemName: "person.fill")
                                .foregroundColor(SyiTheme.purpleLight)
                            TextField("Enter your name", text: $nameInput)
                                .foregroundColor(.white)
                                .autocorrectionDisabled()
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 14)
                        .background(SyiTheme.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(SyiTheme.border, lineWidth: 1)
                        )
                    }
                    .padding(.bottom, 14)

                    // Room Code Input
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Meeting Code (Leave blank to Host)")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundColor(SyiTheme.textSecondary)
                        HStack(spacing: 10) {
                            Image(systemName: "keyboard")
                                .foregroundColor(SyiTheme.purpleLight)
                            TextField("e.g. abc-defg-hij", text: $roomInput)
                                .foregroundColor(.white)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 14)
                        .background(SyiTheme.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(SyiTheme.border, lineWidth: 1)
                        )
                    }
                    .padding(.bottom, 20)

                    // Primary CTA
                    Button(action: handlePrimaryAction) {
                        HStack(spacing: 8) {
                            Image(systemName: isJoining ? "arrow.right" : "video.fill")
                            Text(isJoining ? "Join Meeting (As Guest)" : "Start New Meeting (Host)")
                                .font(.system(size: 16, weight: .bold))
                        }
                        .foregroundColor(.white)
                        .frame(maxWidth: .infinity)
                        .frame(height: 56)
                        .background(isJoining ? SyiTheme.blue : SyiTheme.purple)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                    }

                    if !isJoining && authRepository.currentUser == nil {
                        Text("🔒 Requires SyiChat login to host")
                            .font(.system(size: 12))
                            .foregroundColor(SyiTheme.textMuted)
                            .padding(.top, 10)
                    }
                }

                Spacer()
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 16)
        }
        .onAppear {
            prefillNameIfLoggedIn()
        }
        .onChange(of: authRepository.currentUser) { _ in
            prefillNameIfLoggedIn()
        }
        .fullScreenCover(isPresented: $showLoginSheet) {
            SyiChatLoginSheet(
                onDismiss: { showLoginSheet = false },
                onLoginSuccess: { user in
                    showLoginSheet = false
                    showAuthRequiredWarning = false
                    nameInput = user.displayName
                }
            )
        }
    }

    private func prefillNameIfLoggedIn() {
        if let user = authRepository.currentUser,
           nameInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            nameInput = user.displayName
        }
    }

    private func handlePrimaryAction() {
        if isJoining {
            let trimmedName = nameInput.trimmingCharacters(in: .whitespacesAndNewlines)
            let finalName = trimmedName.isEmpty ? "Guest \(Int.random(in: 100...999))" : trimmedName
            let cleanedCode = MeetingApiService.cleanRoomCode(roomInput)
            onJoinClicked(cleanedCode, finalName)
        } else {
            guard let user = authRepository.currentUser else {
                showAuthRequiredWarning = true
                showLoginSheet = true
                return
            }
            let trimmedName = nameInput.trimmingCharacters(in: .whitespacesAndNewlines)
            let finalName = trimmedName.isEmpty ? user.displayName : trimmedName
            let newRoomCode = Self.generateRoomCode()
            onJoinClicked(newRoomCode, finalName)
        }
    }

    static func generateRoomCode() -> String {
        let letters = Array("abcdefghijklmnopqrstuvwxyz")
        func segment(_ count: Int) -> String {
            String((0..<count).compactMap { _ in letters.randomElement() })
        }
        return "\(segment(3))-\(segment(4))-\(segment(3))"
    }
}
