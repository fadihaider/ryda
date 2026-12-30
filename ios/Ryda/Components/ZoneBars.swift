import SwiftUI
import RydaKit

/// Where the time actually went.
///
/// Bars are scaled against the busiest zone, not against the total. Most rides
/// put 70% of their time in one or two zones, and scaling to the total flattens
/// every other zone into an invisible sliver — the web panel makes the same
/// choice. Every bar keeps its name and its time, so colour never carries
/// meaning on its own.
struct ZoneBars: View {
    let slices: [ZoneSlice]
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(alignment: .leading, spacing: typeSize.isAccessibilitySize ? 14 : 7) {
            ForEach(slices) { slice in
                row(slice)
                    .font(.caption)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Zone \(slice.index), \(slice.name), \(slice.range)")
                    .accessibilityValue("\(Format.compactDuration(slice.seconds)), \(percent(slice))")
            }
        }
    }

    @ViewBuilder private func row(_ slice: ZoneSlice) -> some View {
        if typeSize >= .xxLarge {
            VStack(alignment: .leading, spacing: 4) {
                name(slice)
                HStack { time(slice); share(slice) }
                bar(slice)
            }
        } else {
            HStack(spacing: 8) {
                name(slice).frame(maxWidth: .infinity, alignment: .leading)
                bar(slice).frame(width: 84)
                time(slice).frame(width: 58, alignment: .trailing)
                share(slice).frame(width: 36, alignment: .trailing)
            }
            .lineLimit(1)
        }
    }

    private func name(_ slice: ZoneSlice) -> some View {
        // The unit is in the card's title.
        let range = slice.range.split(separator: " ").first.map(String.init) ?? ""
        return Text("Z\(slice.index) \(slice.name) \(Text(range).foregroundStyle(Palette.textTertiary))")
            .foregroundStyle(Palette.textSecondary)
            .minimumScaleFactor(0.85)
    }

    private func bar(_ slice: ZoneSlice) -> some View {
        GeometryReader { geo in
            UnevenRoundedRectangle(bottomTrailingRadius: 4, topTrailingRadius: 4)
                .fill(Palette.zone(token: slice.token))
                .frame(width: max(1, geo.size.width * slice.fraction / peak))
        }
        .frame(height: 8)
    }

    private func time(_ slice: ZoneSlice) -> some View {
        Text(Format.compactDuration(slice.seconds)).monospaced().foregroundStyle(Palette.textPrimary)
    }

    private func share(_ slice: ZoneSlice) -> some View {
        Text(percent(slice)).monospaced().foregroundStyle(Palette.textTertiary)
    }

    private func percent(_ slice: ZoneSlice) -> String {
        "\(Int((slice.fraction * 100).rounded()))%"
    }

    private var peak: Double {
        max(slices.map(\.fraction).max() ?? 0, 0.0001)
    }
}
