import SwiftUI

struct ShareView: View {
    @State var note: SharedNote
    let context: ShareContext
    /// Without a subscription the app cannot be used, so the note would never be seen
    let isLocked: Bool
    let close: () -> Void

    @Environment(\.colorScheme) private var systemScheme
    @State private var kind = "page"
    @State private var color = "none"
    @State private var folder = ""
    @State private var tags: [String] = []
    @State private var newTag = ""
    @State private var panel: Panel?
    @State private var hasFailed = false
    @State private var isSaved = false

    private enum Panel { case color, folder, tags }

    private var isDark: Bool { (context.theme.map { $0 == "dark" }) ?? (systemScheme == .dark) }
    private var palette: Palette { Palette(dark: isDark) }
    private var isItalian: Bool { (context.language ?? Locale.preferredLanguages.first ?? "en").hasPrefix("it") }
    private func t(_ italian: String, _ english: String) -> String { isItalian ? italian : english }

    private var address: String { note.url.replacingOccurrences(of: #"^https?://(www\.)?|/$"#, with: "", options: .regularExpression) }
    private var site: String { URL(string: note.url).map { "\($0.scheme ?? "https")://\($0.host() ?? "")" } ?? "" }
    private var existing: Int {
        switch kind {
        case "domain": context.counts[site] ?? 0
        case "page": context.counts[note.url.components(separatedBy: "#")[0]] ?? 0
        default: 0
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            header
            if isLocked {
                Text(t("Apri Notefox per riprendere a scrivere note.", "Open Notefox to write notes again.")).font(.ui(17)).foregroundStyle(palette.muted)
                Spacer()
                button(t("Chiudi", "Close"), filled: true, action: close)
            } else {
                form
            }
        }
        .padding(20)
        .frame(maxWidth: 560, maxHeight: .infinity, alignment: .top)
        .frame(maxWidth: .infinity)
        .background(palette.background.ignoresSafeArea())
        .foregroundStyle(palette.text)
        .tint(palette.accent)
        .environment(\.colorScheme, isDark ? .dark : .light)
        .onAppear { if note.url.isEmpty { kind = "global" } }
    }

    private var header: some View {
        HStack(spacing: 12) {
            Image("Icon").resizable().frame(width: 32, height: 32).accessibilityHidden(true)
            Text(t("Nuova nota", "New note")).font(.ui(22, .bold)).foregroundStyle(palette.accent).accessibilityAddTraits(.isHeader)
            Spacer()
            Button(action: close) { Image(systemName: "xmark").font(.system(size: 17, weight: .semibold)).frame(width: 44, height: 44) }
                .foregroundStyle(palette.text)
                .accessibilityLabel(t("Chiudi", "Close"))
        }
    }

    @ViewBuilder private var form: some View {
        if !address.isEmpty { Text(address).font(.ui(15)).foregroundStyle(palette.muted).lineLimit(1).truncationMode(.middle) }
        scopes
        VStack(alignment: .leading, spacing: 6) {
            TextField(t("Titolo", "Title"), text: $note.title, axis: .vertical).font(.note(19, .bold)).foregroundStyle(palette.title).lineLimit(1...3)
            TextField(t("Scrivi qui la nota…", "Write the note here…"), text: $note.text, axis: .vertical).font(.note(17)).lineLimit(3...8)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(palette.section, in: .rect(cornerRadius: 15))
        labels
        if let panel { ScrollView { content(of: panel) }.frame(maxHeight: 190) }
        if existing > 0 {
            Text(kind == "domain"
                ? t("Su questo sito hai già \(existing) \(existing == 1 ? "nota" : "note")", "You already have \(existing) \(existing == 1 ? "note" : "notes") on this website")
                : t("Su questa pagina hai già \(existing) \(existing == 1 ? "nota" : "note")", "You already have \(existing) \(existing == 1 ? "note" : "notes") on this page"))
                .font(.ui(15))
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(palette.tint, in: .rect(cornerRadius: 15))
        }
        if hasFailed {
            Text(t("La nota non è stata salvata. Riprova.", "The note was not saved. Try again.")).font(.ui(15, .bold)).foregroundStyle(palette.danger)
        }
        Spacer(minLength: 0)
        VStack(spacing: 10) {
            button(t("Salva", "Save"), filled: true, action: save).disabled(isEmpty || isSaved).opacity(isEmpty ? 0.5 : 1)
            button(t("Annulla", "Cancel"), filled: false, action: close)
        }
    }

    private var scopes: some View {
        HStack(spacing: 2) {
            ForEach([("global", t("Globale", "Global")), ("domain", t("Dominio", "Domain")), ("page", t("Pagina", "Page"))], id: \.0) { id, name in
                let isAvailable = id == "global" || !note.url.isEmpty
                Button { kind = id } label: {
                    Text(name).font(.ui(17, kind == id ? .bold : .semibold)).frame(maxWidth: .infinity, minHeight: 44)
                        .background(kind == id ? palette.primary : .clear, in: .rect(cornerRadius: 12))
                        .foregroundStyle(kind == id ? palette.onPrimary : palette.text)
                }
                .buttonStyle(.plain)
                .disabled(!isAvailable)
                .opacity(isAvailable ? 1 : 0.5)
                .accessibilityAddTraits(kind == id ? .isSelected : [])
            }
        }
        .padding(3)
        .background(palette.tint, in: .rect(cornerRadius: 15))
    }

    private var labels: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                let chosen = NoteColor.all.first { $0.id == color }
                tag(.color, chosen.map { isItalian ? $0.italian : $0.english } ?? t("Nessun colore", "No colour")) {
                    Group {
                        if let chosen { Circle().fill(Color(hex: chosen.hex)).stroke(.black.opacity(0.22)) } else { noColor }
                    }
                    .frame(width: 14, height: 14)
                }
                tag(.folder, folder.isEmpty ? t("Nessuna cartella", "No folder") : folder) { Image(systemName: "folder").foregroundStyle(palette.title) }
                tag(.tags, tags.isEmpty ? t("Etichette", "Labels") : tags.joined(separator: ", ")) { Image(systemName: "tag").foregroundStyle(palette.title) }
            }
        }
    }

    private func tag(_ id: Panel, _ name: String, @ViewBuilder icon: () -> some View) -> some View {
        Button { panel = panel == id ? nil : id } label: {
            HStack(spacing: 6) { icon(); Text(name).font(.ui(15, .semibold)).lineLimit(1) }
                .padding(.horizontal, 12).frame(minHeight: 36)
                .background(palette.tint, in: .capsule)
                .overlay { if panel == id { Capsule().stroke(palette.primary, lineWidth: 2) } }
        }
        .buttonStyle(.plain)
        .padding(.vertical, 2)
    }

    @ViewBuilder private func content(of panel: Panel) -> some View {
        switch panel {
        case .color:
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 44), spacing: 4)], spacing: 4) {
                dot("none", t("Nessun colore", "No colour")) { noColor }
                ForEach(NoteColor.all) { item in
                    dot(item.id, isItalian ? item.italian : item.english) { Circle().fill(Color(hex: item.hex)).stroke(.gray.opacity(0.5)) }
                }
            }
        case .folder:
            choices([""] + context.folders, isOn: { folder == $0 }, name: { $0.isEmpty ? t("Nessuna cartella", "No folder") : $0 }) { folder = $0; self.panel = nil }
        case .tags:
            VStack(alignment: .leading, spacing: 10) {
                TextField(t("Aggiungi un’etichetta", "Add a tag"), text: $newTag)
                    .font(.ui(17)).textInputAutocapitalization(.never).submitLabel(.done).onSubmit(addTag)
                    .padding(.horizontal, 14).frame(minHeight: 44).background(palette.section, in: .rect(cornerRadius: 12))
                choices(tags.filter { !context.tags.contains($0) } + context.tags, isOn: { tags.contains($0) }, name: { $0 }) { name in
                    if let index = tags.firstIndex(of: name) { tags.remove(at: index) } else { tags.append(name) }
                }
            }
        }
    }

    /// The same circle with a red line as .nf-swatch--none in packages/ui
    private var noColor: some View {
        let line: [Gradient.Stop] = [
            .init(color: .clear, location: 0.46), .init(color: palette.danger, location: 0.46),
            .init(color: palette.danger, location: 0.54), .init(color: .clear, location: 0.54),
        ]
        return Circle().fill(LinearGradient(stops: line, startPoint: .topLeading, endPoint: .bottomTrailing)).stroke(.gray.opacity(0.5))
    }

    private func dot(_ id: String, _ name: String, @ViewBuilder content: () -> some View) -> some View {
        Button { color = id; panel = nil } label: {
            ZStack { content() }.frame(width: 30, height: 30).padding(6).overlay { if color == id { Circle().stroke(palette.primary, lineWidth: 3) } }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(name)
        .accessibilityAddTraits(color == id ? .isSelected : [])
    }

    private func choices(_ names: [String], isOn: @escaping (String) -> Bool, name: @escaping (String) -> String, choose: @escaping (String) -> Void) -> some View {
        VStack(spacing: 0) {
            ForEach(names, id: \.self) { item in
                Button { choose(item) } label: {
                    HStack { Text(name(item)).font(.ui(17)); Spacer(); if isOn(item) { Image(systemName: "checkmark").foregroundStyle(palette.accent) } }
                        .padding(.horizontal, 14).frame(minHeight: 44).contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isOn(item) ? .isSelected : [])
            }
        }
        .background(palette.section, in: .rect(cornerRadius: 15))
    }

    private func button(_ title: String, filled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.ui(17, .bold)).frame(maxWidth: .infinity, minHeight: 52)
                .background(filled ? palette.primary : palette.tint, in: .rect(cornerRadius: 15))
                .foregroundStyle(filled ? palette.onPrimary : palette.accent)
        }
        .buttonStyle(.plain)
    }

    private var isEmpty: Bool { (note.title + note.text).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private func addTag() {
        let name = newTag.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !name.isEmpty, !tags.contains(name) { tags.append(name) }
        newTag = ""
    }

    private func save() {
        addTag()
        note.saved = .init(kind: kind, color: color, folder: folder, tags: tags)
        do {
            try ShareInbox.add(note)
            isSaved = true
            close()
        } catch {
            hasFailed = true
        }
    }
}
