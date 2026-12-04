import SwiftUI

struct ProfileAvatarView: View {
    let avatarUrl: String?
    let displayName: String
    var size: CGFloat = 76
    var fontSize: CGFloat = 32
    var backgroundColor: Color = SyiTheme.purple

    @State private var loadedImage: UIImage?

    private var initial: String {
        let trimmed = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        return String(trimmed.first ?? "U").uppercased()
    }

    var body: some View {
        ZStack {
            Circle()
                .fill(backgroundColor)

            if let loadedImage {
                Image(uiImage: loadedImage)
                    .resizable()
                    .scaledToFill()
                    .frame(width: size, height: size)
                    .clipShape(Circle())
            } else {
                Text(initial)
                    .font(.system(size: fontSize, weight: .bold))
                    .foregroundColor(.white)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .task(id: avatarUrl) {
            guard let avatarUrl, !avatarUrl.isEmpty else {
                loadedImage = nil
                return
            }
            loadedImage = await ImageCache.shared.loadImage(from: avatarUrl)
        }
    }
}
