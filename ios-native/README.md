# SyiMeet — Native iOS App (`com.syimeet.app`)

A 100% feature-parity native **Swift + SwiftUI** iOS client matching [android-native/](../android-native), powered by the **LiveKit Swift SDK v2.x**.

## Features Implemented
- **Animated Splash & Deep Links**: `SplashView` with spring scaling + pulsing radial glow, plus `syimeet://join?room=...` handling.
- **SyiChat Single Sign-On (`WKWebView`)**: Persistent Keychain + `UserDefaults` SSO login session with automatic cookie sync and host enforcement (`Start New Meeting (Host)` vs `Join Meeting (As Guest)`).
- **Pre-Join Lobby**: `AVCaptureSession` front/back camera preview, live microphone level meter (`AudioLevelMeterView`), one-tap invite link copy, and profile avatar fallback.
- **LiveKit Video Conferencing**: Responsive 1 / 2 / 3 / 4 / N-participant grid, Spotlight Expand/Contract pin mode, active speaker border animation, and SyiChat avatar rendering via LiveKit metadata.
- **Real-Time Collaboration**: In-call chat drawer with unread counter badge, floating emoji reactions (`💖 👍 🎉 👏 😂 🔥`), hand-raise badges, People participant drawer, and live-synced `CollaborativeWhiteboardView`.
- **Native Audio Routing & PiP**: Instant switching between Speakerphone, Earpiece, Bluetooth, and AirPlay (`AVRoutePickerView`), plus iOS Video-Call Picture-in-Picture (`AVPictureInPictureVideoCallViewController`) and background VoIP audio.
- **System-Wide Screen Sharing**: Embedded ReplayKit Broadcast Upload Extension (`SyiMeetScreenShare` via `LKSampleHandler` and App Group `group.com.syimeet.app`).
- **Post-Call Screen**: Displays call duration with one-tap **Rejoin Meeting** or **Back to Home**.

## Building on macOS with Xcode

1. Install **XcodeGen** (if not installed):
   ```bash
   brew install xcodegen
   ```
2. Generate `SyiMeet.xcodeproj` inside `ios-native/`:
   ```bash
   cd ios-native
   xcodegen generate
   ```
3. Open in Xcode and select your Apple Developer Team for both **SyiMeet** (`com.syimeet.app`) and **SyiMeetScreenShare** (`com.syimeet.app.screenshare`):
   ```bash
   open SyiMeet.xcodeproj
   ```
4. Build & run unit tests from Terminal (or `Cmd + R` / `Cmd + U` in Xcode):
   ```bash
   xcodebuild test -project SyiMeet.xcodeproj -scheme SyiMeet -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 16'
   ```
