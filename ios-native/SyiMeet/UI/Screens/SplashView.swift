import SwiftUI

struct SplashView: View {
    let onAnimationFinished: () -> Void

    @State private var logoScale: CGFloat = 0.4
    @State private var contentOpacity: Double = 0
    @State private var glowScale: CGFloat = 0.9

    var body: some View {
        ZStack {
            SyiTheme.background.ignoresSafeArea()

            // Ambient glowing radial orb
            Circle()
                .fill(
                    RadialGradient(
                        colors: [
                            SyiTheme.purple,
                            SyiTheme.indigo.opacity(0.4),
                            Color.clear
                        ],
                        center: .center,
                        startRadius: 10,
                        endRadius: 130
                    )
                )
                .frame(width: 240, height: 240)
                .scaleEffect(glowScale)
                .opacity(0.28)

            VStack(spacing: 0) {
                ZStack {
                    RoundedRectangle(cornerRadius: 28)
                        .fill(SyiTheme.surface)
                        .shadow(color: .black.opacity(0.45), radius: 16, y: 8)

                    Image("AppLogo")
                        .resizable()
                        .scaledToFit()
                        .padding(18)
                }
                .frame(width: 108, height: 108)

                Spacer().frame(height: 28)

                Text("SyiMeet")
                    .font(.system(size: 32, weight: .heavy))
                    .foregroundColor(.white)
                    .tracking(-0.5)

                Spacer().frame(height: 8)

                Text("Powered by SyiChat")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(SyiTheme.purpleLight)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 6)
                    .background(SyiTheme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
            }
            .scaleEffect(logoScale)
            .opacity(contentOpacity)
        }
        .onAppear {
            withAnimation(.spring(response: 0.65, dampingFraction: 0.62)) {
                logoScale = 1.0
            }
            withAnimation(.easeOut(duration: 0.8)) {
                contentOpacity = 1.0
            }
            withAnimation(.easeInOut(duration: 2.0).repeatForever(autoreverses: true)) {
                glowScale = 1.25
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) {
                onAnimationFinished()
            }
        }
    }
}
