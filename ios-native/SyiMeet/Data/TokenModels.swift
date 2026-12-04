import Foundation

struct TokenRequest: Codable {
    let roomName: String
    let userName: String
    let userId: String
    let avatarUrl: String
}

struct TokenResponse: Codable {
    let token: String?
    let serverUrl: String?
    let url: String?
    let wsUrl: String?
    let room: String?
    let status: String?
    let error: String?
    let message: String?

    init(
        token: String? = nil,
        serverUrl: String? = nil,
        url: String? = nil,
        wsUrl: String? = nil,
        room: String? = nil,
        status: String? = nil,
        error: String? = nil,
        message: String? = nil
    ) {
        self.token = token
        self.serverUrl = serverUrl
        self.url = url
        self.wsUrl = wsUrl
        self.room = room
        self.status = status
        self.error = error
        self.message = message
    }

    func resolvedWsURL() -> String {
        var raw = [wsUrl, serverUrl, url]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { !$0.isEmpty && !$0.contains("sfu.syichat.com") }
            ?? "wss://kynitik.com"

        if raw.hasPrefix("http://") {
            raw = "ws://" + raw.dropFirst("http://".count)
        } else if raw.hasPrefix("https://") {
            raw = "wss://" + raw.dropFirst("https://".count)
        }
        return raw
    }
}
