import SwiftUI
import WebKit

struct SyiChatLoginSheet: View {
    let onDismiss: () -> Void
    let onLoginSuccess: (UserModel) -> Void

    @State private var isLoading: Bool = true
    @State private var reloadTrigger: Int = 0

    var body: some View {
        VStack(spacing: 0) {
            // Header Bar
            HStack {
                HStack(spacing: 0) {
                    Text("Sign in with ")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundColor(.white)
                    Text("SyiChat")
                        .font(.system(size: 18, weight: .heavy))
                        .foregroundColor(SyiTheme.purple)
                }

                Spacer()

                HStack(spacing: 12) {
                    Button {
                        reloadTrigger += 1
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundColor(SyiTheme.textSecondary)
                            .frame(width: 34, height: 34)
                    }

                    Button {
                        onDismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.white)
                            .frame(width: 34, height: 34)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(SyiTheme.surface)

            if isLoading {
                ProgressView()
                    .progressViewStyle(.linear)
                    .tint(SyiTheme.purple)
                    .background(SyiTheme.card)
            }

            SyiChatWebView(
                reloadTrigger: reloadTrigger,
                onLoadingChange: { loading in
                    isLoading = loading
                },
                onLoginSuccess: onLoginSuccess
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(SyiTheme.background.ignoresSafeArea())
    }
}

private struct SyiChatWebView: UIViewRepresentable {
    let reloadTrigger: Int
    let onLoadingChange: (Bool) -> Void
    let onLoginSuccess: (UserModel) -> Void

    private static let loginURLString =
        "https://syichat.com/auth/login?redirect=https%3A%2F%2Fsyimeet.com%2F%3Fsso_success%3D1"

    func makeCoordinator() -> Coordinator {
        Coordinator(onLoadingChange: onLoadingChange, onLoginSuccess: onLoginSuccess)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.applicationNameForUserAgent = "SyiMeetMobileApp/1.0"

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(SyiTheme.background)

        if let url = URL(string: Self.loginURLString) {
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        if context.coordinator.lastReloadTrigger != reloadTrigger {
            context.coordinator.lastReloadTrigger = reloadTrigger
            webView.reload()
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        let onLoadingChange: (Bool) -> Void
        let onLoginSuccess: (UserModel) -> Void
        var lastReloadTrigger: Int = 0
        private var detectedSuccess = false

        init(
            onLoadingChange: @escaping (Bool) -> Void,
            onLoginSuccess: @escaping (UserModel) -> Void
        ) {
            self.onLoadingChange = onLoadingChange
            self.onLoginSuccess = onLoginSuccess
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            onLoadingChange(true)
            checkURLForAuth(webView.url, webView: webView)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            onLoadingChange(false)
            checkURLForAuth(webView.url, webView: webView)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            onLoadingChange(false)
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            if checkURLForAuth(navigationAction.request.url, webView: webView) {
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        @discardableResult
        private func checkURLForAuth(_ url: URL?, webView: WKWebView) -> Bool {
            guard let url, !detectedSuccess else { return false }
            let urlString = url.absoluteString

            let isAuthPage = urlString.contains("/auth/login")
                || urlString.contains("/auth/signup")
                || urlString.contains("/auth/guest")
                || urlString.contains("/auth/forgot_password")

            let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
            let queryItems = components?.queryItems ?? []
            let ssoToken = queryItems.first(where: { $0.name == "sso_token" || $0.name == "token" })?.value

            // Case A: Explicit SSO token returned in redirect URL
            if let ssoToken, !ssoToken.isEmpty {
                detectedSuccess = true
                Task { @MainActor in
                    await syncWebViewCookies(from: webView)
                    if let verifiedUser = await AuthRepository.shared.checkAuthStatus(tokenOverride: ssoToken) {
                        onLoginSuccess(verifiedUser)
                    } else {
                        let fallbackName = queryItems.first(where: { $0.name == "username" || $0.name == "name" })?.value
                            ?? "SyiChat Host"
                        let fallbackUser = UserModel(
                            id: "syichat_user",
                            username: fallbackName,
                            name: fallbackName
                        )
                        AuthRepository.shared.setSession(token: ssoToken, user: fallbackUser)
                        onLoginSuccess(fallbackUser)
                    }
                }
                return true
            }

            if isAuthPage {
                return false
            }

            // Case B: Arrived on dashboard, chats, sso_success=1, or syimeet.com root
            let isSuccessLanding = urlString.contains("/pages/dashboard")
                || urlString.contains("/pages/chats")
                || urlString.contains("sso_success=1")
                || urlString.contains("/auth/success")
                || (urlString.hasPrefix("https://syimeet.com") && !urlString.contains("/auth/"))

            if isSuccessLanding {
                detectedSuccess = true
                Task { @MainActor in
                    let cookies = await syncWebViewCookies(from: webView)
                    if let user = await AuthRepository.shared.checkAuthStatus() {
                        onLoginSuccess(user)
                    } else {
                        let remembered = cookies.first(where: { $0.name == "remember_user" })?.value ?? "Host"
                        let defaultUser = UserModel(
                            id: "syichat_member",
                            username: remembered,
                            name: remembered != "Host" ? "Host (\(remembered))" : "SyiChat Host"
                        )
                        AuthRepository.shared.setSession(token: "session_cookie_auth", user: defaultUser)
                        onLoginSuccess(defaultUser)
                    }
                }
                return true
            }

            return false
        }

        private func syncWebViewCookies(from webView: WKWebView) async -> [HTTPCookie] {
            await withCheckedContinuation { continuation in
                webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
                    for cookie in cookies {
                        HTTPCookieStorage.shared.setCookie(cookie)
                    }
                    continuation.resume(returning: cookies)
                }
            }
        }
    }
}
