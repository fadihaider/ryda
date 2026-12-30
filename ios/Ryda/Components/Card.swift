import SwiftUI
import RydaKit

/// The panel everything on a screen sits in.
struct Card<Content: View>: View {
    let title: String
    /// A few quiet words beside the title.
    var hint: String?
    /// What the figures mean, or how far to trust them.
    var note: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { heading }
                VStack(alignment: .leading, spacing: 2) { heading }
            }
            content
            if let note {
                Text(note).font(.caption).foregroundStyle(Palette.textTertiary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .cardBackground()
    }

    @ViewBuilder private var heading: some View {
        CardTitle(title)
        if let hint {
            Text(hint).font(.caption).foregroundStyle(Palette.textTertiary)
        }
    }
}

struct CardTitle: View {
    private let title: String
    init(_ title: String) { self.title = title }

    var body: some View {
        Text(title)
            .font(.caption.weight(.semibold))
            .textCase(.uppercase)
            .tracking(0.9)
            .foregroundStyle(Palette.textSecondary)
            .accessibilityAddTraits(.isHeader)
    }
}

extension View {
    func cardBackground() -> some View {
        background(Palette.surface1)
            .clipShape(.rect(cornerRadius: 10))
            .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(Palette.border) }
    }
}

/// A label and its figure, one per line.
struct FigureRow: View {
    let label: String
    let value: String

    init(_ label: String, _ value: String) {
        self.label = label
        self.value = value
    }

    var body: some View {
        LabeledContent {
            Text(value).monospaced().foregroundStyle(Palette.textPrimary)
        } label: {
            Text(label).foregroundStyle(Palette.textSecondary)
        }
        .font(.footnote)
    }
}

/// The one thing to press on a screen.
struct PrimaryButtonStyle: ButtonStyle {
    /// Drawn as an empty box: a faded accent is hard to read in light mode.
    var isOff = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .fontWeight(.semibold)
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(minHeight: 44)
            .foregroundStyle(isOff ? Palette.textTertiary : Palette.accentInk)
            .background(isOff ? Palette.surface2 : Palette.accent, in: .rect(cornerRadius: 8))
            .overlay { if isOff { RoundedRectangle(cornerRadius: 8).strokeBorder(Palette.border) } }
            .opacity(configuration.isPressed ? 0.75 : 1)
            .contentShape(.rect)
    }
}
