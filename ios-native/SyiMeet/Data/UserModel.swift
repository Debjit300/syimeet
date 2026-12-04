import Foundation

struct UserModel: Codable, Equatable {
    let id: String
    let username: String
    let name: String
    let email: String
    let role: String
    let isGuest: Bool
    let avatar: String
    let profileImage: String
    let profileImageUrl: String

    enum CodingKeys: String, CodingKey {
        case id
        case username
        case name
        case email
        case role
        case isGuest = "is_guest"
        case avatar
        case profileImage = "profile_image"
        case profileImageUrl = "profile_image_url"
    }

    init(
        id: String = "",
        username: String = "",
        name: String = "",
        email: String = "",
        role: String = "user",
        isGuest: Bool = false,
        avatar: String = "",
        profileImage: String = "",
        profileImageUrl: String = ""
    ) {
        self.id = id
        self.username = username
        self.name = name
        self.email = email
        self.role = role
        self.isGuest = isGuest
        self.avatar = avatar
        self.profileImage = profileImage
        self.profileImageUrl = profileImageUrl
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)

        if let strId = try? container.decode(String.self, forKey: .id) {
            self.id = strId
        } else if let intId = try? container.decode(Int.self, forKey: .id) {
            self.id = String(intId)
        } else {
            self.id = ""
        }

        self.username = (try? container.decode(String.self, forKey: .username)) ?? ""
        self.name = (try? container.decode(String.self, forKey: .name)) ?? ""
        self.email = (try? container.decode(String.self, forKey: .email)) ?? ""
        self.role = (try? container.decode(String.self, forKey: .role)) ?? "user"

        if let boolGuest = try? container.decode(Bool.self, forKey: .isGuest) {
            self.isGuest = boolGuest
        } else if let intGuest = try? container.decode(Int.self, forKey: .isGuest) {
            self.isGuest = intGuest != 0
        } else {
            self.isGuest = false
        }

        self.avatar = (try? container.decode(String.self, forKey: .avatar)) ?? ""
        self.profileImage = (try? container.decode(String.self, forKey: .profileImage)) ?? ""
        self.profileImageUrl = (try? container.decode(String.self, forKey: .profileImageUrl)) ?? ""
    }

    var displayName: String {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedName.isEmpty { return trimmedName }
        let trimmedUser = username.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmedUser.isEmpty ? "User" : trimmedUser
    }

    func resolvedAvatarURL() -> String {
        let candidates = [avatar, profileImageUrl, profileImage]
        let raw = candidates
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { !$0.isEmpty } ?? ""

        guard !raw.isEmpty else { return "" }
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") {
            return raw
        } else if raw.hasPrefix("/") {
            return "https://syichat.com\(raw)"
        } else {
            return "https://syichat.com/\(raw)"
        }
    }
}

struct AuthStatusResponse: Codable {
    let authenticated: Bool
    let user: UserModel?
    let loginUrl: String?
    let logoutUrl: String?
    let token: String?
    let message: String?
    let error: String?

    enum CodingKeys: String, CodingKey {
        case authenticated
        case user
        case loginUrl = "login_url"
        case logoutUrl = "logout_url"
        case token
        case message
        case error
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.authenticated = (try? container.decode(Bool.self, forKey: .authenticated)) ?? false
        self.user = try? container.decodeIfPresent(UserModel.self, forKey: .user)
        self.loginUrl = try? container.decodeIfPresent(String.self, forKey: .loginUrl)
        self.logoutUrl = try? container.decodeIfPresent(String.self, forKey: .logoutUrl)
        self.token = try? container.decodeIfPresent(String.self, forKey: .token)
        self.message = try? container.decodeIfPresent(String.self, forKey: .message)
        self.error = try? container.decodeIfPresent(String.self, forKey: .error)
    }
}
