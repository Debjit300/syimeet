import Foundation
import Security

@MainActor
final class AuthRepository: ObservableObject {
    static let shared = AuthRepository()

    private enum Keys {
        static let ssoToken = "syimeet_sso_token"
        static let userJson = "syimeet_user_json"
        static let keychainAccount = "syimeet_sso_token_account"
        static let keychainService = "com.syimeet.app.auth"
    }

    @Published private(set) var currentUser: UserModel?
    @Published private(set) var ssoToken: String?
    @Published private(set) var isLoading: Bool = false

    private let defaults = UserDefaults.standard
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = HTTPCookieStorage.shared
        config.httpCookieAcceptPolicy = .always
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 15
        config.httpAdditionalHeaders = [
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SyiMeetMobileApp/1.0"
        ]
        return URLSession(configuration: config)
    }()

    private init() {
        restoreSavedSession()
    }

    func restoreSavedSession() {
        let savedToken = loadTokenFromKeychain() ?? defaults.string(forKey: Keys.ssoToken)
        if let token = savedToken, !token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            self.ssoToken = token
        }

        if let userJson = defaults.string(forKey: Keys.userJson),
           let data = userJson.data(using: .utf8),
           let user = try? decoder.decode(UserModel.self, from: data) {
            self.currentUser = user
        }
    }

    @discardableResult
    func checkAuthStatus(tokenOverride: String? = nil) async -> UserModel? {
        let tokenToUse = tokenOverride ?? ssoToken

        // Preserve cached session unless an explicit new token override is provided
        if tokenOverride == nil, let existingUser = currentUser {
            return existingUser
        }

        isLoading = true
        defer { isLoading = false }

        // 1. Verify via syimeet.com/auth_status.php
        if let verified = await fetchAuthStatus(
            baseEndpoint: "https://syimeet.com/auth_status.php",
            token: tokenToUse
        ) {
            return verified
        }

        // 2. Fallback to direct SyiChat SSO verify endpoint
        if let tokenToUse, !tokenToUse.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            if let verified = await fetchAuthStatus(
                baseEndpoint: "https://syichat.com/api/sso_verify.php",
                token: tokenToUse
            ) {
                return verified
            }
        }

        return currentUser
    }

    private func fetchAuthStatus(baseEndpoint: String, token: String?) async -> UserModel? {
        let trimmedToken = token?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        var urlString = baseEndpoint
        if !trimmedToken.isEmpty,
           let encoded = trimmedToken.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            urlString += "?token=\(encoded)"
        }

        guard let url = URL(string: urlString) else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if !trimmedToken.isEmpty {
            request.setValue("Bearer \(trimmedToken)", forHTTPHeaderField: "Authorization")
        }

        do {
            let (data, response) = try await session.data(for: request)
            guard let httpResp = response as? HTTPURLResponse,
                  (200...299).contains(httpResp.statusCode),
                  !data.isEmpty else {
                return nil
            }
            let decoded = try decoder.decode(AuthStatusResponse.self, from: data)
            if decoded.authenticated, let user = decoded.user {
                let effectiveToken = !trimmedToken.isEmpty ? trimmedToken : (decoded.token ?? "")
                setSession(token: effectiveToken, user: user)
                return user
            }
            return nil
        } catch {
            return nil
        }
    }

    func setSession(token: String, user: UserModel) {
        self.ssoToken = token
        self.currentUser = user

        saveTokenToKeychain(token)
        defaults.set(token, forKey: Keys.ssoToken)
        if let data = try? encoder.encode(user),
           let jsonStr = String(data: data, encoding: .utf8) {
            defaults.set(jsonStr, forKey: Keys.userJson)
        }
    }

    func logout() {
        self.ssoToken = nil
        self.currentUser = nil
        deleteTokenFromKeychain()
        defaults.removeObject(forKey: Keys.ssoToken)
        defaults.removeObject(forKey: Keys.userJson)

        if let cookies = HTTPCookieStorage.shared.cookies {
            for cookie in cookies where cookie.domain.contains("syichat") || cookie.domain.contains("syimeet") {
                HTTPCookieStorage.shared.deleteCookie(cookie)
            }
        }
    }

    // MARK: - Keychain Persistence Helpers

    private func saveTokenToKeychain(_ token: String) {
        guard let data = token.data(using: .utf8) else { return }
        deleteTokenFromKeychain()
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Keys.keychainService,
            kSecAttrAccount as String: Keys.keychainAccount,
            kSecValueData as String: data
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    private func loadTokenFromKeychain() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Keys.keychainService,
            kSecAttrAccount as String: Keys.keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess,
              let data = item as? Data,
              let token = String(data: data, encoding: .utf8) else {
            return nil
        }
        return token
    }

    private func deleteTokenFromKeychain() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Keys.keychainService,
            kSecAttrAccount as String: Keys.keychainAccount
        ]
        SecItemDelete(query as CFDictionary)
    }
}
