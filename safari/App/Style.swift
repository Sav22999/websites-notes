import SwiftUI

/// The colours shared by all the Notefox products, in the light and in the dark theme.
/// The names are the ones of the common list of components.
extension Color {
    static let nfBackground = Color(light: 0xFFFFFF, dark: 0x000000)
    static let nfSection = Color(light: 0xEEEEEE, dark: 0x222222)
    static let nfTint = Color(light: 0xFFEFE5, dark: 0x3A2A20)
    static let nfText = Color(light: 0x2B1F18, dark: 0xF7EEE8)
    static let nfTextMuted = Color(light: 0x66503F, dark: 0xCBB9AD)
    static let nfTitle = Color(light: 0xFF6200, dark: 0xFFA56F)
    static let nfAccent = Color(light: 0xA84000, dark: 0xFFA56F)
    static let nfIconAccent = Color(light: 0xFF6200, dark: 0xFFA56F)
    static let nfPrimary = Color(light: 0xFF6200, dark: 0xFFA56F)
    static let nfOnPrimary = Color(light: 0xFFFFFF, dark: 0x222222)
    static let nfBorder = Color(light: 0xD3CAC4, dark: 0x4D423B)
    static let nfDanger = Color(light: 0xB3261E, dark: 0xFFB4AB)
    static let nfDangerSoft = Color(light: 0xFDEAEA, dark: 0x3B1614)
    static let nfSuccess = Color(light: 0x1C6B34, dark: 0x8FDCAA)
    static let nfSuccessSoft = Color(light: 0xE3F4E8, dark: 0x143021)
    static let nfWarning = Color(light: 0x7A4A00, dark: 0xFFD98A)
    static let nfWarningSoft = Color(light: 0xFFF1C9, dark: 0x3A2C0A)

    private init(light: UInt32, dark: UInt32) {
        #if os(macOS)
        self.init(nsColor: NSColor(name: nil) { appearance in
            NSColor(hex: appearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light)
        })
        #else
        self.init(uiColor: UIColor { UIColor(hex: $0.userInterfaceStyle == .dark ? dark : light) })
        #endif
    }
}

#if os(macOS)
private typealias PlatformColor = NSColor
#else
private typealias PlatformColor = UIColor
#endif

private extension PlatformColor {
    nonisolated convenience init(hex: UInt32) {
        self.init(
            red: CGFloat(hex >> 16 & 0xFF) / 255,
            green: CGFloat(hex >> 8 & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}

/// The shared sizes: with the mouse on the Mac, with the finger on iPhone and iPad
enum Size {
    static let radius: CGFloat = 15
    static let price: CGFloat = 48
    static let offer: CGFloat = 20
    #if os(macOS)
    static let title: CGFloat = 26
    static let body: CGFloat = 14
    static let small: CGFloat = 13
    static let caption: CGFloat = 12
    static let control: CGFloat = 40
    static let icon: CGFloat = 36
    #else
    static let title: CGFloat = 28
    static let body: CGFloat = 17
    static let small: CGFloat = 15
    static let caption: CGFloat = 13
    static let control: CGFloat = 52
    static let icon: CGFloat = 44
    #endif
}

extension Font {
    /// Open Sans, as everywhere in Notefox. It follows the text size chosen on the device.
    static func notefox(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom("Open Sans", size: size, relativeTo: .body).weight(weight)
    }
}

struct NotefoxButtonStyle: ButtonStyle {
    var isSecondary = false
    var isWide = true
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.notefox(Size.body, .bold))
            .multilineTextAlignment(.center)
            .padding(.horizontal, isWide ? 20 : 14)
            .padding(.vertical, 6)
            .frame(maxWidth: isWide ? .infinity : nil, minHeight: isWide ? Size.control : Size.icon)
            .foregroundStyle(isEnabled ? (isSecondary ? Color.nfAccent : .nfOnPrimary) : .nfTextMuted)
            .background(isEnabled ? (isSecondary ? Color.nfTint : .nfPrimary) : .nfSection, in: .rect(cornerRadius: Size.radius))
            .contentShape(.rect(cornerRadius: Size.radius))
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

/// An icon of the shared list
struct Icon: View {
    var name: String
    var size: CGFloat = 24

    init(_ name: String, size: CGFloat = 24) {
        self.name = name
        self.size = size
    }

    var body: some View {
        Image("Icons/" + name).resizable().scaledToFit().frame(width: size, height: size).accessibilityHidden(true)
    }
}

/// A message inside the page
struct Notice: View {
    enum Kind { case info, success, warning, danger }
    var kind: Kind
    var title: LocalizedStringResource
    var text: LocalizedStringResource?

    var body: some View {
        HStack(spacing: 12) {
            Icon(kind == .info ? "info" : kind == .success ? "check" : "warning", size: 22).foregroundStyle(color)
            VStack(alignment: .leading, spacing: 0) {
                Text(title).font(.notefox(Size.body, .bold)).foregroundStyle(color)
                if let text { Text(text).font(.notefox(Size.small)) }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(background, in: .rect(cornerRadius: Size.radius))
        .accessibilityElement(children: .combine)
    }

    private var color: Color {
        switch kind {
        case .info: .nfAccent
        case .success: .nfSuccess
        case .warning: .nfWarning
        case .danger: .nfDanger
        }
    }

    private var background: Color {
        switch kind {
        case .info: .nfTint
        case .success: .nfSuccessSoft
        case .warning: .nfWarningSoft
        case .danger: .nfDangerSoft
        }
    }
}

struct PageTitle: View {
    var text: LocalizedStringResource

    init(_ text: LocalizedStringResource) { self.text = text }

    var body: some View {
        Text(text)
            .font(.notefox(Size.title, .heavy))
            .foregroundStyle(Color.nfTitle)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }
}

struct LogoView: View {
    var body: some View {
        Image("Logo").resizable().scaledToFit().frame(height: 40).accessibilityLabel("Notefox")
    }
}

/// Two columns on the Mac, one on iPhone and iPad with the actions at the bottom
struct PageLayout<Summary: View, Details: View, Actions: View>: View {
    @ViewBuilder var summary: Summary
    @ViewBuilder var details: Details
    @ViewBuilder var actions: Actions

    var body: some View {
        #if os(macOS)
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 16) {
                LogoView()
                summary
                Spacer(minLength: 0)
            }
            .padding(EdgeInsets(top: 56, leading: 24, bottom: 24, trailing: 24))
            .frame(width: 340, alignment: .leading)
            .background(Color.nfSection)

            VStack(alignment: .leading, spacing: 16) {
                details
                Spacer(minLength: 0)
                actions
            }
            .padding(EdgeInsets(top: 56, leading: 32, bottom: 24, trailing: 32))
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
        #else
        ViewThatFits(in: .vertical) {
            column
            ScrollView { column }
        }
        #endif
    }

    #if !os(macOS)
    private var column: some View {
        VStack(alignment: .leading, spacing: 16) {
            LogoView()
            summary
            details
            Spacer(minLength: 0)
            actions
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 16)
        .frame(maxWidth: 480)
        .frame(maxWidth: .infinity)
    }
    #endif
}
