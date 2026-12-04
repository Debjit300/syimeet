import Foundation

enum MeetingApiError: LocalizedError {
    case invalidURL
    case httpError(statusCode: Int, message: String)
    case backendError(String)
    case missingToken

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid backend endpoint URL."
        case .httpError(let code, let message):
            return "HTTP \(code): \(message)"
        case .backendError(let msg):
            return msg
        case .missingToken:
            return "No token received from backend."
        }
    }
}

final class MeetingApiService {
    static let shared = MeetingApiService()

    var baseUrl: String = "https://syimeet.com"

    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    private init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 15
        config.httpAdditionalHeaders = [
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SyiMeetMobileApp/1.0"
        ]
        self.session = URLSession(configuration: config)
    }

    static func cleanRoomCode(_ rawInput: String) -> String {
        var cleaned = rawInput.trimmingCharacters(in: .whitespacesAndNewlines)
        if let range = cleaned.range(of: "room=", options: .backwards) {
            cleaned = String(cleaned[range.upperBound...])
            if let amp = cleaned.firstIndex(of: "&") {
                cleaned = String(cleaned[..<amp])
            }
        } else if let slash = cleaned.lastIndex(of: "/") {
            cleaned = String(cleaned[cleaned.index(after: slash)...])
        }
        return cleaned.replacingOccurrences(of: " ", with: "").lowercased()
    }

    @discardableResult
    func createRoom(roomCode: String, hostName: String, hostId: String = "") async -> Bool {
        guard let url = URL(string: "\(baseUrl)/api/rooms.php") else { return false }

        let payload: [String: String] = [
            "action": "create",
            "roomCode": roomCode.trimmingCharacters(in: .whitespacesAndNewlines),
            "hostName": hostName.trimmingCharacters(in: .whitespacesAndNewlines),
            "hostId": hostId.trimmingCharacters(in: .whitespacesAndNewlines)
        ]

        guard let bodyData = try? JSONSerialization.data(withJSONObject: payload) else {
            return false
        }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = bodyData

        do {
            let (_, response) = try await session.data(for: request)
            if let httpResp = response as? HTTPURLResponse {
                return (200...299).contains(httpResp.statusCode)
            }
            return false
        } catch {
            return false
        }
    }

    func fetchRoomToken(
        roomName: String,
        userName: String,
        userId: String = "user_\(Int.random(in: 1000...9999))",
        avatarUrl: String = "",
        autoCreateIfMissing: Bool = true
    ) async throws -> TokenResponse {
        let trimmedRoom = roomName.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedUser = userName.trimmingCharacters(in: .whitespacesAndNewlines)

        if autoCreateIfMissing {
            await createRoom(roomCode: trimmedRoom, hostName: trimmedUser, hostId: userId)
        }

        let reqPayload = TokenRequest(
            roomName: trimmedRoom,
            userName: trimmedUser,
            userId: userId,
            avatarUrl: avatarUrl
        )
        let bodyData = try encoder.encode(reqPayload)

        let endpoints = [
            "\(baseUrl)/get_token.php",
            "\(baseUrl)/api/token.php",
            "\(baseUrl)/api/token"
        ]

        var lastData = Data()
        var lastResponse: HTTPURLResponse?

        for (index, endpoint) in endpoints.enumerated() {
            guard let url = URL(string: endpoint) else { continue }
            var request = URLRequest(url: url)
            request.httpMethod = "POST"
            request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            request.httpBody = bodyData

            let (data, response) = try await session.data(for: request)
            guard let httpResp = response as? HTTPURLResponse else { continue }
            lastData = data
            lastResponse = httpResp

            if (200...299).contains(httpResp.statusCode) {
                break
            }
            let shouldFallback = (index == 0 && (httpResp.statusCode == 404 || httpResp.statusCode == 403))
                || (index == 1 && httpResp.statusCode == 404)
            if !shouldFallback {
                break
            }
        }

        guard let finalResp = lastResponse else {
            throw MeetingApiError.invalidURL
        }

        guard (200...299).contains(finalResp.statusCode) else {
            let msg = HTTPURLResponse.localizedString(forStatusCode: finalResp.statusCode)
            throw MeetingApiError.httpError(statusCode: finalResp.statusCode, message: msg)
        }

        let tokenResponse = try decoder.decode(TokenResponse.self, from: lastData)
        if let err = tokenResponse.error, !err.isEmpty {
            throw MeetingApiError.backendError(err)
        }
        guard let token = tokenResponse.token, !token.isEmpty else {
            throw MeetingApiError.missingToken
        }

        return tokenResponse
    }
}
