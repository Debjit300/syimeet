import AVFoundation
import SwiftUI

struct AudioLevelMeterView: View {
    let isMicEnabled: Bool

    @StateObject private var meter = MicLevelObserver()

    var body: some View {
        HStack(spacing: 8) {
            Text(isMicEnabled ? "Mic Level" : "Mic Muted")
                .font(.system(size: 11, weight: .medium))
                .foregroundColor(isMicEnabled ? SyiTheme.textSecondary : SyiTheme.red)

            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 3)
                        .fill(SyiTheme.card)
                    RoundedRectangle(cornerRadius: 3)
                        .fill(barColor)
                        .frame(width: max(0, geo.size.width * CGFloat(isMicEnabled ? meter.level : 0)))
                        .animation(.linear(duration: 0.08), value: meter.level)
                }
            }
            .frame(height: 6)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .onAppear {
            if isMicEnabled { meter.start() }
        }
        .onDisappear {
            meter.stop()
        }
        .onChange(of: isMicEnabled) { enabled in
            if enabled { meter.start() } else { meter.stop() }
        }
    }

    private var barColor: Color {
        if meter.level > 0.8 { return SyiTheme.red }
        if meter.level > 0.5 { return SyiTheme.amber }
        return SyiTheme.emerald
    }
}

@MainActor
private final class MicLevelObserver: ObservableObject {
    @Published var level: Float = 0

    private var recorder: AVAudioRecorder?
    private var pollTimer: Timer?

    func start() {
        let status = AVAudioSession.sharedInstance().recordPermission
        switch status {
        case .granted:
            beginMetering()
        case .undetermined:
            AVAudioSession.sharedInstance().requestRecordPermission { [weak self] granted in
                if granted {
                    Task { @MainActor in
                        self?.beginMetering()
                    }
                }
            }
        case .denied:
            level = 0
        @unknown default:
            level = 0
        }
    }

    func stop() {
        pollTimer?.invalidate()
        pollTimer = nil
        recorder?.stop()
        recorder = nil
        level = 0
    }

    private func beginMetering() {
        stop()
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
        try? session.setActive(true)

        let url = URL(fileURLWithPath: "/dev/null")
        let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatAppleLossless),
            AVSampleRateKey: 44100.0,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.min.rawValue
        ]

        guard let rec = try? AVAudioRecorder(url: url, settings: settings) else { return }
        rec.isMeteringEnabled = true
        rec.record()
        recorder = rec

        pollTimer = Timer.scheduledTimer(withTimeInterval: 0.06, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, let rec = self.recorder else { return }
                rec.updateMeters()
                let power = rec.averagePower(forChannel: 0) // -160 dB to 0 dB
                let normalized = max(0, min(1, (power + 50) / 50))
                self.level = normalized
            }
        }
    }
}
