import AVFoundation
import SwiftUI

struct LobbyCameraPreview: View {
    let isCameraEnabled: Bool
    let isFrontCamera: Bool
    let displayName: String
    var avatarUrl: String? = nil

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 20)
                .fill(SyiTheme.surface)

            if isCameraEnabled {
                CameraPreviewRepresentable(isFrontCamera: isFrontCamera)
                    .clipShape(RoundedRectangle(cornerRadius: 20))
            } else {
                ProfileAvatarView(
                    avatarUrl: avatarUrl,
                    displayName: displayName,
                    size: 84,
                    fontSize: 32,
                    backgroundColor: SyiTheme.purple
                )
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 20))
        .overlay(
            RoundedRectangle(cornerRadius: 20)
                .stroke(SyiTheme.border, lineWidth: 1)
        )
    }
}

private struct CameraPreviewRepresentable: UIViewRepresentable {
    let isFrontCamera: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> CameraPreviewUIView {
        let view = CameraPreviewUIView()
        context.coordinator.startSession(in: view, isFront: isFrontCamera)
        return view
    }

    func updateUIView(_ uiView: CameraPreviewUIView, context: Context) {
        if context.coordinator.currentIsFront != isFrontCamera {
            context.coordinator.switchCamera(toFront: isFrontCamera)
        }
    }

    static func dismantleUIView(_ uiView: CameraPreviewUIView, coordinator: Coordinator) {
        coordinator.stopSession()
    }

    final class Coordinator {
        private let session = AVCaptureSession()
        private let sessionQueue = DispatchQueue(label: "com.syimeet.lobby.camera")
        var currentIsFront: Bool = true

        func startSession(in view: CameraPreviewUIView, isFront: Bool) {
            currentIsFront = isFront
            view.previewLayer.session = session
            view.previewLayer.videoGravity = .resizeAspectFill

            let status = AVCaptureDevice.authorizationStatus(for: .video)
            if status == .authorized {
                configureAndRun(isFront: isFront)
            } else if status == .notDetermined {
                AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                    if granted {
                        self?.configureAndRun(isFront: isFront)
                    }
                }
            }
        }

        func switchCamera(toFront: Bool) {
            currentIsFront = toFront
            sessionQueue.async { [weak self] in
                self?.configureInput(isFront: toFront)
            }
        }

        func stopSession() {
            sessionQueue.async { [weak self] in
                guard let self else { return }
                if self.session.isRunning {
                    self.session.stopRunning()
                }
            }
        }

        private func configureAndRun(isFront: Bool) {
            sessionQueue.async { [weak self] in
                guard let self else { return }
                self.session.beginConfiguration()
                self.session.sessionPreset = .high
                self.configureInputLocked(isFront: isFront)
                self.session.commitConfiguration()
                if !self.session.isRunning {
                    self.session.startRunning()
                }
            }
        }

        private func configureInput(isFront: Bool) {
            session.beginConfiguration()
            configureInputLocked(isFront: isFront)
            session.commitConfiguration()
        }

        private func configureInputLocked(isFront: Bool) {
            for input in session.inputs {
                session.removeInput(input)
            }
            let position: AVCaptureDevice.Position = isFront ? .front : .back
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
                  let input = try? AVCaptureDeviceInput(device: device),
                  session.canAddInput(input) else {
                return
            }
            session.addInput(input)
        }
    }
}

private final class CameraPreviewUIView: UIView {
    override class var layerClass: AnyClass {
        AVCaptureVideoPreviewLayer.self
    }

    var previewLayer: AVCaptureVideoPreviewLayer {
        layer as! AVCaptureVideoPreviewLayer
    }
}
