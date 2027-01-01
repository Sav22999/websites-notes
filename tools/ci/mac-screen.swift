// What a person would do with the eyes and the hand: WKWebView has no driver, so the test of the Mac app reads the screen.
//   mac-screen words <picture.png>   the words of a picture of the whole screen, with the place of their middle in points, as JSON
//   mac-screen click <x> <y>
//   mac-screen scroll <x> <y> <lines, less than 0 to go down>
import AppKit
import Vision

let arguments = CommandLine.arguments
switch arguments.dropFirst().first {
case "words" where arguments.count == 3:
    guard let image = NSImage(contentsOfFile: arguments[2])?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { exit(1) }
    let size = NSScreen.screens.first?.frame.size ?? CGSize(width: image.width, height: image.height)
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: image).perform([request])
    let words = (request.results ?? []).compactMap { found -> [String: Any]? in
        guard let text = found.topCandidates(1).first?.string else { return nil }
        // Vision counts from the bottom, the pointer from the top
        return ["text": text, "x": Double(found.boundingBox.midX * size.width), "y": Double((1 - found.boundingBox.midY) * size.height)]
    }
    print(String(decoding: try JSONSerialization.data(withJSONObject: words), as: UTF8.self))
case "click" where arguments.count == 4:
    let place = CGPoint(x: Double(arguments[2]) ?? 0, y: Double(arguments[3]) ?? 0)
    for kind in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        CGEvent(mouseEventSource: nil, mouseType: kind, mouseCursorPosition: place, mouseButton: .left)?.post(tap: .cghidEventTap)
        usleep(100_000)
    }
case "scroll" where arguments.count == 5:
    let place = CGPoint(x: Double(arguments[2]) ?? 0, y: Double(arguments[3]) ?? 0)
    CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: place, mouseButton: .left)?.post(tap: .cghidEventTap)
    usleep(100_000)
    let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .line, wheelCount: 1, wheel1: Int32(arguments[4]) ?? 0, wheel2: 0, wheel3: 0)
    wheel?.location = place
    wheel?.post(tap: .cghidEventTap)
    usleep(500_000)
default:
    print("usage: mac-screen words <picture.png> | click <x> <y> | scroll <x> <y> <lines>")
    exit(1)
}
