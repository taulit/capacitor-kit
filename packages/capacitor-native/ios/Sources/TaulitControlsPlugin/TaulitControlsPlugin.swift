import Capacitor
import ImageIO
import UIKit
import UniformTypeIdentifiers

@objc(TaulitControlsPlugin)
public class TaulitControlsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TaulitControlsPlugin"
    public let jsName = "TaulitControls"
    public let pluginMethods: [CAPPluginMethod] = ["feedback", "choose", "preview", "release"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private let worker = DispatchQueue(label: "de.taulit.preview", qos: .userInitiated)

    @objc func feedback(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            switch call.getString("kind") {
            case "hold": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            case "confirm": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            default: UISelectionFeedbackGenerator().selectionChanged()
            }
            call.resolve()
        }
    }

    @objc func choose(_ call: CAPPluginCall) {
        guard let items = call.getArray("items", String.self), let cancel = call.getString("cancel")
        else { return call.reject("Missing options") }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil,
                  host.viewIfLoaded?.window != nil else { return call.reject("Cannot present") }
            let alert = UIAlertController(title: nil, message: nil,
                preferredStyle: host.traitCollection.userInterfaceIdiom == .pad ? .alert : .actionSheet)
            // Wait for dismissal before opening the camera or another picker.
            func finish(_ index: Int) {
                let done = { call.resolve(["index": index]) }
                if let transition = host.transitionCoordinator,
                   transition.animate(alongsideTransition: nil, completion: { _ in done() }) { return }
                done()
            }
            for (index, label) in items.enumerated() {
                alert.addAction(UIAlertAction(title: label, style: .default) { _ in finish(index) })
            }
            alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in finish(-1) })
            host.present(alert, animated: true)
        }
    }

    private func picked(_ call: CAPPluginCall) -> URL? {
        guard let path = call.getString("path") else { return nil }
        let url = URL(fileURLWithPath: path).resolvingSymlinksInPath().standardizedFileURL
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("picked", isDirectory: true)
        return url.deletingLastPathComponent().path == folder.resolvingSymlinksInPath().standardizedFileURL.path ? url : nil
    }

    @objc func preview(_ call: CAPPluginCall) {
        worker.async { autoreleasepool {
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: min(2048, max(1, call.getInt("side") ?? 400))
            ]
            guard let file = self.picked(call),
                  let source = CGImageSourceCreateWithURL(file as CFURL, nil),
                  let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
            else { return call.reject("Preview unavailable") }
            let out = file.deletingLastPathComponent().appendingPathComponent("preview-\(UUID().uuidString).jpg")
            guard let dest = CGImageDestinationCreateWithURL(out as CFURL, UTType.jpeg.identifier as CFString, 1, nil)
            else { return call.reject("Cannot write preview") }
            CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
            guard CGImageDestinationFinalize(dest) else {
                try? FileManager.default.removeItem(at: out)
                return call.reject("Cannot write preview")
            }
            call.resolve(["path": out.path])
        } }
    }

    @objc func release(_ call: CAPPluginCall) {
        worker.async {
            guard let url = self.picked(call), url.lastPathComponent.hasPrefix("preview-")
            else { return call.reject("Invalid preview") }
            try? FileManager.default.removeItem(at: url)
            call.resolve()
        }
    }
}
