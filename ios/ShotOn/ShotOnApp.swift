import Photos
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WebKit

@main
struct ShotOnApp: App {
    var body: some Scene {
        WindowGroup {
            FrameEditor().ignoresSafeArea()
        }
    }
}

/// Shows the editor in the bundled `web` folder. Everything runs on the phone.
struct FrameEditor: UIViewRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }

    func makeUIView(context: Context) -> WKWebView {
        let bridge = context.coordinator
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundledFiles(), forURLScheme: "shoton")
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "photos")

        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = bridge
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.isOpaque = false
        view.backgroundColor = UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(red: 0.059, green: 0.110, blue: 0.102, alpha: 1)
                : UIColor(red: 0.788, green: 0.812, blue: 0.792, alpha: 1)
        }
        bridge.webView = view
        view.load(URLRequest(url: URL(string: "shoton://app/index.html")!))
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// Answers `webkit.messageHandlers.photos.postMessage(...)` from the page.
/// An error text returned here rejects the promise on the page.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    weak var webView: WKWebView?
    private var staged: [URL] = []

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else {
            return (nil, "bad message")
        }
        let name = body["name"] as? String ?? "photo.jpg"
        let data = body["data"] as? String ?? ""
        do {
            switch op {
            case "save":
                let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
                guard status == .authorized || status == .limited else { return (nil, "denied") }
                let file = try await writeTemporaryFile(base64: data, name: name)
                defer { removeTemporaryFile(file) }
                try await addToPhotos(file)
            case "stage":
                if body["first"] as? Bool == true { clearStaged() }
                staged.append(try await writeTemporaryFile(base64: data, name: name))
            case "share":
                try presentShareSheet()
            default:
                return (nil, "unknown operation")
            }
            return (true, nil)
        } catch {
            return (nil, isOutOfSpace(error) ? "full" : error.localizedDescription)
        }
    }

    /// iOS can stop the page's process when memory runs low, which would leave a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func presentShareSheet() throws {
        guard !staged.isEmpty, var top = webView?.window?.rootViewController else {
            throw CocoaError(.fileNoSuchFile)
        }
        while let next = top.presentedViewController { top = next }
        top.present(UIActivityViewController(activityItems: staged, applicationActivities: nil), animated: true)
    }

    // Shared files stay until the next share, because another app may still be reading them.
    private func clearStaged() {
        staged.forEach(removeTemporaryFile)
        staged = []
    }
}

private func writeTemporaryFile(base64: String, name: String) async throws -> URL {
    guard let data = Data(base64Encoded: base64), !data.isEmpty else { throw CocoaError(.fileReadCorruptFile) }
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let file = folder.appendingPathComponent((name as NSString).lastPathComponent)
    try data.write(to: file)
    return file
}

private func removeTemporaryFile(_ file: URL) {
    try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
}

/// Adds the file as it is, so Photos does not compress it again.
private func addToPhotos(_ file: URL) async throws {
    try await PHPhotoLibrary.shared().performChanges {
        PHAssetCreationRequest.forAsset().addResource(with: .photo, fileURL: file, options: nil)
    }
}

private func isOutOfSpace(_ error: Error) -> Bool {
    let e = error as NSError
    return (e.domain == NSCocoaErrorDomain && e.code == NSFileWriteOutOfSpaceError)
        || (e.domain == PHPhotosErrorDomain && e.code == PHPhotosError.Code.notEnoughSpace.rawValue)
}

/// Serves the `web` folder under shoton://app/, which gives the page a stable origin for its saved settings.
final class BundledFiles: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url,
              let root = Bundle.main.resourceURL?.appendingPathComponent("web", isDirectory: true),
              !url.path.contains("..")
        else { return task.didFailWithError(URLError(.badURL)) }

        let file = root.appendingPathComponent(url.path)
        guard let data = try? Data(contentsOf: file) else {
            return task.didFailWithError(URLError(.fileDoesNotExist))
        }
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type, "Content-Length": String(data.count)]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
