import SwiftUI

/// Same values as packages/ui/src/styles/tokens.css
struct Palette {
    let background, section, tint, text, muted, title, accent, primary, onPrimary, danger: Color

    init(dark: Bool) {
        let pick = { (light: UInt32, night: UInt32) in Color(hex: dark ? night : light) }
        background = pick(0xFFFFFF, 0x222222)
        section = pick(0xEEEEEE, 0x000000)
        tint = pick(0xFFEFE5, 0x3A2A20)
        text = pick(0x2B1F18, 0xFFF6F0)
        muted = pick(0x66503F, 0xC9B8AC)
        title = pick(0xFF6200, 0xF5A66F)
        accent = pick(0xA84000, 0xF5A66F)
        primary = pick(0xFF6200, 0xF5A66F)
        onPrimary = pick(0xFFFFFF, 0x222222)
        danger = pick(0xB3261E, 0xFF9A94)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

extension Font {
    static func ui(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font { .custom("Open Sans", size: size, relativeTo: .body).weight(weight) }
    static func note(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font { .custom("Merienda", size: size, relativeTo: .body).weight(weight) }
}

/// The 27 colours of the notes, with the names saved by the extension: packages/ui/src/note-colors.ts
struct NoteColor: Identifiable {
    let id: String
    let italian: String
    let english: String
    let hex: UInt32

    static let all: [NoteColor] = [
        .init("red", "Rosso", "Red", 0xFF0000), .init("yellow", "Giallo", "Yellow", 0xFFFF00), .init("orange", "Arancione", "Orange", 0xFFA500),
        .init("green", "Verde", "Green", 0x008000), .init("blue", "Blu", "Blue", 0x0000FF), .init("purple", "Viola", "Purple", 0x800080),
        .init("pink", "Rosa", "Pink", 0xFFC0CB), .init("brown", "Marrone", "Brown", 0xA52A2A), .init("gray", "Grigio", "Grey", 0x808080),
        .init("black", "Nero", "Black", 0x000000), .init("white", "Bianco", "White", 0xFFFFFF), .init("aquamarine", "Acquamarina", "Aquamarine", 0x7FFFD4),
        .init("turquoise", "Turchese", "Turquoise", 0x40E0D0), .init("coral", "Corallo", "Coral", 0xFF7F50), .init("cyan", "Ciano", "Cyan", 0x00FFFF),
        .init("darkgreen", "Verde scuro", "Dark green", 0x006400), .init("violet", "Violetto", "Violet", 0xEE82EE), .init("lime", "Lime", "Lime", 0x00FF00),
        .init("fuchsia", "Fucsia", "Fuchsia", 0xFF00FF), .init("indigo", "Indaco", "Indigo", 0x4B0082), .init("lavender", "Lavanda", "Lavender", 0xE6E6FA),
        .init("teal", "Verde acqua", "Teal", 0x008080), .init("navy", "Blu marino", "Navy", 0x000080), .init("olive", "Verde oliva", "Olive", 0x808000),
        .init("plum", "Prugna", "Plum", 0xDDA0DD), .init("salmon", "Salmone", "Salmon", 0xFA8072), .init("snow", "Bianco neve", "Snow white", 0xFFFAFA),
    ]

    private init(_ id: String, _ italian: String, _ english: String, _ hex: UInt32) {
        (self.id, self.italian, self.english, self.hex) = (id, italian, english, hex)
    }
}
