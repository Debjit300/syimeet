import SwiftUI

struct PostCallView: View {
    let roomName: String
    let callDuration: String
    let onRejoin: () -> Void
    let onHome: () -> Void

    var body: some View {
        ZStack {
            SyiTheme.background.ignoresSafeArea()

            VStack(spacing: 0) {
                Spacer()

                ZStack {
                    Circle()
                        .fill(SyiTheme.card)
                        .frame(width: 88, height: 88)

                    Circle()
                        .fill(
                            LinearGradient(
                                colors: [SyiTheme.purple, SyiTheme.indigo],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            )
                        )
                        .frame(width: 64, height: 64)

                    Image(systemName: "phone.down.fill")
                        .font(.system(size: 28, weight: .bold))
                        .foregroundColor(.white)
                }

                Spacer().frame(height: 28)

                Text("You left the meeting")
                    .font(.system(size: 26, weight: .heavy))
                    .foregroundColor(.white)
                    .multilineTextAlignment(.center)

                Spacer().frame(height: 8)

                Text("Meeting code: \(roomName)")
                    .font(.system(size: 14))
                    .foregroundColor(SyiTheme.textSecondary)

                if !callDuration.isEmpty {
                    HStack(spacing: 6) {
                        Image(systemName: "timer")
                            .font(.system(size: 13))
                            .foregroundColor(SyiTheme.purpleLight)
                        Text("Call Duration: \(callDuration)")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundColor(Color(white: 0.85))
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 6)
                    .background(SyiTheme.surface)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .padding(.top, 12)
                }

                Spacer().frame(height: 40)

                Button(action: onRejoin) {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.clockwise")
                        Text("Rejoin Meeting")
                            .font(.system(size: 16, weight: .bold))
                    }
                    .foregroundColor(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 54)
                    .background(SyiTheme.purple)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                }

                Spacer().frame(height: 14)

                Button(action: onHome) {
                    HStack(spacing: 8) {
                        Image(systemName: "house.fill")
                        Text("Back to Home")
                            .font(.system(size: 15, weight: .semibold))
                    }
                    .foregroundColor(Color(white: 0.9))
                    .frame(maxWidth: .infinity)
                    .frame(height: 54)
                    .background(SyiTheme.surface)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(
                                LinearGradient(
                                    colors: [SyiTheme.borderSubtle, SyiTheme.card],
                                    startPoint: .leading,
                                    endPoint: .trailing
                                ),
                                lineWidth: 1
                            )
                    )
                }

                Spacer()
            }
            .padding(24)
        }
    }
}
