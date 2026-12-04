import AVFoundation
import Foundation

@MainActor
final class AudioRouteManager: ObservableObject {
    @Published private(set) var currentRoute: AudioRoute = .speakerphone
    @Published private(set) var availableRoutes: [AudioRoute] = [.speakerphone, .earpiece]

    private var routeObserver: NSObjectProtocol?

    init() {
        refreshRoutes()
        routeObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.refreshRoutes()
            }
        }
    }

    deinit {
        if let observer = routeObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    func configureForCall(preferSpeaker: Bool = true) {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playAndRecord,
                mode: .videoChat,
                options: [.allowBluetooth, .allowBluetoothA2DP, .defaultToSpeaker]
            )
            try session.setActive(true)
            if preferSpeaker {
                try session.overrideOutputAudioPort(.speaker)
            }
            refreshRoutes()
        } catch {
            print("AudioSession configuration warning: \(error)")
        }
    }

    func refreshRoutes() {
        let session = AVAudioSession.sharedInstance()
        var routes: [AudioRoute] = [.speakerphone, .earpiece]

        let outputs = session.currentRoute.outputs
        for output in outputs {
            switch output.portType {
            case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE:
                if !routes.contains(.bluetooth) { routes.append(.bluetooth) }
            case .headphones:
                if !routes.contains(.wiredHeadset) { routes.append(.wiredHeadset) }
            default:
                break
            }
        }

        if let availableInputs = session.availableInputs {
            for input in availableInputs {
                if input.portType == .bluetoothHFP || input.portType == .bluetoothLE {
                    if !routes.contains(.bluetooth) { routes.append(.bluetooth) }
                } else if input.portType == .headsetMic {
                    if !routes.contains(.wiredHeadset) { routes.append(.wiredHeadset) }
                }
            }
        }

        availableRoutes = routes

        if let primary = outputs.first {
            switch primary.portType {
            case .builtInSpeaker:
                currentRoute = .speakerphone
            case .builtInReceiver:
                currentRoute = .earpiece
            case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE:
                currentRoute = .bluetooth
            case .headphones:
                currentRoute = .wiredHeadset
            default:
                currentRoute = .speakerphone
            }
        }
    }

    func selectRoute(_ route: AudioRoute) {
        let session = AVAudioSession.sharedInstance()
        do {
            switch route {
            case .speakerphone:
                try session.overrideOutputAudioPort(.speaker)
            case .earpiece:
                try session.overrideOutputAudioPort(.none)
            case .bluetooth, .wiredHeadset:
                try session.overrideOutputAudioPort(.none)
                if let inputs = session.availableInputs {
                    if route == .bluetooth,
                       let btInput = inputs.first(where: { $0.portType == .bluetoothHFP || $0.portType == .bluetoothLE }) {
                        try session.setPreferredInput(btInput)
                    } else if route == .wiredHeadset,
                              let wiredInput = inputs.first(where: { $0.portType == .headsetMic }) {
                        try session.setPreferredInput(wiredInput)
                    }
                }
            }
            currentRoute = route
            refreshRoutes()
        } catch {
            print("Failed to switch audio route: \(error)")
        }
    }
}
