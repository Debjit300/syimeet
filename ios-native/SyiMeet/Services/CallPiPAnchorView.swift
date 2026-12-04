import AVKit
import LiveKit
import SwiftUI

struct CallPiPAnchorView: UIViewRepresentable {
    let viewModel: MeetingViewModel
    let isCallActive: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> UIView {
        let sourceView = UIView(frame: .zero)
        sourceView.backgroundColor = .clear
        sourceView.isUserInteractionEnabled = false
        context.coordinator.setupPiP(sourceView: sourceView, viewModel: viewModel)
        return sourceView
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        context.coordinator.update(isCallActive: isCallActive)
    }

    static func dismantleUIView(_ uiView: UIView, coordinator: Coordinator) {
        coordinator.teardown()
    }

    final class Coordinator: NSObject, AVPictureInPictureControllerDelegate {
        private var pipController: AVPictureInPictureController?
        private var hostingController: UIHostingController<PiPContentView>?

        @MainActor
        func setupPiP(sourceView: UIView, viewModel: MeetingViewModel) {
            guard AVPictureInPictureController.isPictureInPictureSupported() else { return }

            let pipCallVC = AVPictureInPictureVideoCallViewController()
            pipCallVC.preferredContentSize = CGSize(width: 900, height: 1600)

            let hosting = UIHostingController(rootView: PiPContentView(viewModel: viewModel))
            hosting.view.backgroundColor = UIColor(SyiTheme.background)
            hosting.view.translatesAutoresizingMaskIntoConstraints = false

            pipCallVC.addChild(hosting)
            pipCallVC.view.addSubview(hosting.view)
            NSLayoutConstraint.activate([
                hosting.view.topAnchor.constraint(equalTo: pipCallVC.view.topAnchor),
                hosting.view.bottomAnchor.constraint(equalTo: pipCallVC.view.bottomAnchor),
                hosting.view.leadingAnchor.constraint(equalTo: pipCallVC.view.leadingAnchor),
                hosting.view.trailingAnchor.constraint(equalTo: pipCallVC.view.trailingAnchor)
            ])
            hosting.didMove(toParent: pipCallVC)
            self.hostingController = hosting

            let source = AVPictureInPictureController.ContentSource(
                activeVideoCallSourceView: sourceView,
                contentViewController: pipCallVC
            )
            let controller = AVPictureInPictureController(contentSource: source)
            controller.delegate = self
            controller.canStartPictureInPictureAutomaticallyFromInline = true
            self.pipController = controller
        }

        func update(isCallActive: Bool) {
            pipController?.canStartPictureInPictureAutomaticallyFromInline = isCallActive
        }

        func teardown() {
            pipController?.canStartPictureInPictureAutomaticallyFromInline = false
            if pipController?.isPictureInPictureActive == true {
                pipController?.stopPictureInPicture()
            }
            pipController = nil
            hostingController = nil
        }
    }
}

private struct PiPContentView: View {
    @ObservedObject var viewModel: MeetingViewModel

    private var spotlightParticipant: Participant? {
        if let screenSharer = viewModel.uiState.activeScreenShareParticipant {
            return screenSharer
        }
        if let firstRemote = viewModel.uiState.remoteParticipants.first {
            return firstRemote
        }
        return viewModel.activeRoom?.localParticipant
    }

    var body: some View {
        ZStack {
            SyiTheme.background
            if let participant = spotlightParticipant {
                VideoParticipantView(
                    participant: participant,
                    isLocal: participant is LocalParticipant,
                    isSpeaking: viewModel.uiState.activeSpeakers.contains(participant.identity?.stringValue ?? ""),
                    isPinned: false,
                    onPinClicked: nil
                )
            } else {
                VStack(spacing: 8) {
                    Image("AppLogo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 48, height: 48)
                    Text(viewModel.uiState.callDurationFormatted)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(SyiTheme.purpleLight)
                }
            }
        }
    }
}
