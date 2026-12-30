import SwiftUI
import RydaKit

struct Figure {
    let label: String
    /// Nil when there is nothing to show, which is drawn as a dash.
    let value: String?
    var unit = ""
    /// Where the figure came from, or what to read it against.
    var sub: String?
}

/// The strip of headline figures at the top of a screen.
struct FigureGrid: View {
    let figures: [Figure]
    @Environment(\.dynamicTypeSize) private var typeSize

    /// Fewer columns as the type grows, rather than smaller type.
    private var columns: Int {
        if typeSize >= .accessibility2 { return 1 }
        return typeSize >= .xxLarge ? 2 : 3
    }

    var body: some View {
        Grid(horizontalSpacing: 1, verticalSpacing: 1) {
            ForEach(Array(stride(from: 0, to: figures.count, by: columns)), id: \.self) { start in
                GridRow {
                    ForEach(start..<start + columns, id: \.self) { i in
                        if i < figures.count {
                            FigureTile(figure: figures[i])
                        } else {
                            Palette.surface1
                        }
                    }
                }
            }
        }
        // Each row as tall as its tallest tile, and every tile filling it.
        .fixedSize(horizontal: false, vertical: true)
        // Shows through the gaps between tiles as hairlines.
        .background(Palette.border)
        .cardBackground()
    }
}

private struct FigureTile: View {
    let figure: Figure

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(figure.label)
                .font(.caption2)
                .textCase(.uppercase)
                .tracking(0.8)
                .foregroundStyle(Palette.textSecondary)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(figure.value ?? "–")
                    .font(.title3.monospaced().weight(.medium))
                    .tracking(-0.6)
                    .foregroundStyle(figure.value == nil ? Palette.textTertiary : Palette.textPrimary)
                if figure.value != nil, !figure.unit.isEmpty {
                    Text(figure.unit).font(.caption.monospaced()).foregroundStyle(Palette.textSecondary)
                }
            }
            if let sub = figure.sub {
                Text(sub).font(.caption2).foregroundStyle(Palette.textTertiary)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.75)
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Palette.surface1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(figure.label)
        .accessibilityValue(
            [figure.value.map { "\($0) \(figure.unit)" } ?? "none", figure.sub]
                .compactMap(\.self).joined(separator: ", ")
        )
    }
}
