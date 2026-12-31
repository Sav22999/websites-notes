import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// "Notefox" in the Share panel: it saves a new note without opening the app, which puts it with the others when it is opened.
@objc(ShareViewController)
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        Task {
            let page = await SharedPage.read(from: extensionContext)
            show(ShareView(note: page.note, context: .load(), isLocked: SharedSubscription.load()?.state.isUnlocked != true, close: { [weak self] in self?.close() }))
        }
    }

    private func show(_ content: ShareView) {
        let host = UIHostingController(rootView: content)
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
    }

    private func close() {
        extensionContext?.completeRequest(returningItems: nil)
    }
}

/// What the other app has sent: an address, its title, the selected text
struct SharedPage {
    var url = ""
    var title = ""
    var text = ""

    var note: SharedNote { SharedNote(title: title, text: text, url: url) }

    @MainActor
    static func read(from context: NSExtensionContext?) async -> SharedPage {
        var page = SharedPage()
        for item in (context?.inputItems ?? []).compactMap({ $0 as? NSExtensionItem }) {
            if page.title.isEmpty { page.title = item.attributedTitle?.string ?? "" }
            for provider in item.attachments ?? [] {
                if provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) {
                    // Safari: the answer of SharedPage.js
                    let result = try? await provider.loadItem(forTypeIdentifier: UTType.propertyList.identifier) as? [String: Any]
                    let values = result?[NSExtensionJavaScriptPreprocessingResultsKey] as? [String: String] ?? [:]
                    page.url = values["url"] ?? page.url
                    page.title = values["title"] ?? page.title
                    page.text = values["text"] ?? page.text
                } else if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier), !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                    if let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL { page.url = url.absoluteString }
                } else if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                    if let text = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String { page.text = text }
                }
            }
        }
        page.findAddressInText()
        return page
    }

    /// Some apps send the address inside the text
    private mutating func findAddressInText() {
        guard url.isEmpty, let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return }
        guard let match = detector.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)), let found = match.url, ["http", "https"].contains(found.scheme) else { return }
        url = found.absoluteString
        if let range = Range(match.range, in: text) { text.removeSubrange(range) }
        text = text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
