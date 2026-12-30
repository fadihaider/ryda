import SwiftUI
import Charts
import RydaKit

/// Where the scrub cursor is, kept deliberately outside the chart views.
///
/// This is the same decision the web app documents as "scrub position lives
/// outside React". If the index lived in a parent's `@State`, every drag frame
/// would re-render every chart over its full point set, and a long ride would
/// feel broken. Only the readouts, the rules and the dot on the map observe this.
@Observable
@MainActor
final class CursorModel {
    var index: Int?
}

/// One channel, ready to draw.
struct Stream: Identifiable {
    let label: String
    /// What the map's colour picker calls it. Nil leaves it out of the picker.
    var short: String?
    let unit: String
    let colour: Color
    let values: [Double]
    var height: CGFloat = 90
    var decimals = 0
    /// Drawn as a filled area (elevation) rather than a line.
    var fill = false
    /// Start the axis at zero.
    var fromZero = false
    /// A dashed line across the chart, with its name.
    var reference: (value: Double, label: String)?

    var id: String { label }
}

/// Every channel of a ride, one above the other on a shared axis.
struct StreamStack: View {
    let streams: [Stream]
    let distance: [Double]
    let time: [Double]
    let cursor: CursorModel

    @State private var byDistance = true

    var body: some View {
        // A trainer without a speed sensor covers no distance to plot against.
        let hasDistance = (distance.last ?? 0) > 0
        let x = byDistance && hasDistance ? distance.map { $0 / 1000 } : time
        VStack(alignment: .leading, spacing: 14) {
            if hasDistance {
                Picker("Horizontal axis", selection: $byDistance) {
                    Text("Distance").tag(true)
                    Text("Time").tag(false)
                }
                .pickerStyle(.segmented)
            }
            ForEach(streams) { stream in
                StreamChart(
                    stream: stream,
                    x: x,
                    step: byDistance && hasDistance ? nil : Self.clockStep(to: x.last ?? 0),
                    xLabel: { byDistance && hasDistance ? "\($0.formatted(.number.precision(.fractionLength(0...2)))) km" : Self.clock($0) },
                    showsX: stream.id == streams.last?.id,
                    cursor: cursor
                )
            }
        }
    }

    /// Left to itself the axis counts in tens, and labels 0:16 and 0:33.
    private static func clockStep(to end: Double) -> Double {
        let steps: [Double] = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360].map { $0 * 60 }
        return steps.first { end / $0 <= 4 } ?? 720 * 60
    }

    /// `1:30` for an hour and a half.
    private static func clock(_ seconds: Double) -> String {
        let minutes = Int(seconds / 60)
        return String(format: "%d:%02d", minutes / 60, minutes % 60)
    }
}

private struct StreamChart: View {
    let stream: Stream
    let x: [Double]
    /// Between the marks on the axis. Nil lets the chart choose.
    let step: Double?
    let xLabel: (Double) -> String
    let showsX: Bool
    let cursor: CursorModel
    @ScaledMetric(relativeTo: .caption2) private var axisWidth: CGFloat = 32

    private struct Point {
        let x: Double
        let y: Double
        let floor: Double
        /// Goes up at every gap, so that a line is not drawn across one.
        let run: Int
    }

    var body: some View {
        let range = range
        let points = points(floor: range.lowerBound)
        VStack(alignment: .leading, spacing: 4) {
            Readout(stream: stream, cursor: cursor)
            Chart {
                if stream.fill {
                    AreaPlot(
                        points, x: .value("x", \.x),
                        yStart: .value(stream.label, \.floor), yEnd: .value(stream.label, \.y)
                    )
                    .foregroundStyle(stream.colour.opacity(0.2))
                }
                LinePlot(
                    points, x: .value("x", \.x), y: .value(stream.label, \.y),
                    series: .value("Run", \.run)
                )
                .foregroundStyle(stream.colour)
                .lineStyle(.init(lineWidth: 1.3))
                if let reference = stream.reference {
                    RuleMark(y: .value(reference.label, reference.value))
                        .foregroundStyle(Palette.textSecondary)
                        .lineStyle(.init(lineWidth: 1, dash: [5, 4]))
                        .annotation(position: .top, alignment: .leading, spacing: 1) {
                            Text(reference.label).chartLabel()
                        }
                }
            }
            .chartXScale(domain: (x.first ?? 0)...max(x.last ?? 1, (x.first ?? 0) + 1))
            .chartYScale(domain: range)
            .chartXAxis {
                AxisMarks(values: step.map { AxisMarkValues.stride(by: $0) } ?? .automatic(desiredCount: 4)) { mark in
                    AxisGridLine().foregroundStyle(Palette.grid)
                    if showsX, let value = mark.as(Double.self) {
                        // A label sits right of its mark, so one near the end
                        // would be cut off.
                        if value <= (x.last ?? 0) * 0.9 {
                            AxisValueLabel { Text(xLabel(value)).chartLabel() }
                        }
                    }
                }
            }
            .chartYAxis {
                AxisMarks(position: .leading, values: .automatic(desiredCount: stream.height < 80 ? 2 : 3)) { mark in
                    AxisGridLine().foregroundStyle(Palette.grid)
                    if let value = mark.as(Double.self) {
                        // One width, or the charts would not line up.
                        AxisValueLabel {
                            Text(Format.whole(value)).chartLabel().frame(width: min(axisWidth, 60), alignment: .trailing)
                        }
                    }
                }
            }
            // Apple's own gesture for reading a chart: it needs a short hold, so
            // a swipe that starts on a chart still scrolls the page.
            .chartXSelection(value: Binding(get: { nil }, set: { cursor.index = $0.flatMap(index) }))
            .chartOverlay { proxy in
                Rule(x: x, proxy: proxy, cursor: cursor)
            }
            .frame(height: stream.height)
            .accessibilityLabel("\(stream.label) chart")
        }
    }

    private func points(floor: Double) -> [Point] {
        var run = 0
        var points: [Point] = []
        points.reserveCapacity(stream.values.count)
        for (x, y) in zip(x, stream.values) {
            if y.isFinite {
                points.append(Point(x: x, y: y, floor: floor, run: run))
            } else if points.last?.run == run {
                run += 1
            }
        }
        return points
    }

    private var range: ClosedRange<Double> {
        let finite = stream.values.filter(\.isFinite) + [stream.reference?.value].compactMap(\.self)
        guard var low = finite.min(), let high = finite.max() else { return 0...1 }
        if stream.fromZero { low = 0 }
        let room = max((high - low) * 0.08, 1)
        // The reference line's name stands on it and needs somewhere to stand.
        let top = max(high + room, stream.reference.map { $0.value + (high - low) * 0.22 } ?? 0)
        return (stream.fromZero ? 0 : low - room)...top
    }

    private func index(of value: Double) -> Int? {
        guard !x.isEmpty else { return nil }
        // x never decreases (time or cumulative distance), so a binary search is
        // exact and cheap enough to run on every drag frame.
        var lo = 0, hi = x.count - 1
        while lo < hi {
            let mid = (lo + hi) / 2
            if x[mid] < value { lo = mid + 1 } else { hi = mid }
        }
        return lo
    }
}

/// The crosshair. Redrawn on every drag frame, which is why it is on its own.
private struct Rule: View {
    let x: [Double]
    let proxy: ChartProxy
    let cursor: CursorModel

    var body: some View {
        GeometryReader { geo in
            if let i = cursor.index, i < x.count, let plot = proxy.plotFrame,
               let at = proxy.position(forX: x[i]) {
                Palette.textSecondary
                    .frame(width: 1, height: geo[plot].height)
                    .position(x: geo[plot].minX + at, y: geo[plot].midY)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

private struct Readout: View {
    let stream: Stream
    let cursor: CursorModel

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Circle().fill(stream.colour).frame(width: 7, height: 7)
            Text(stream.label).foregroundStyle(Palette.textSecondary)
            if let value { Text(value).monospaced().fontWeight(.medium).foregroundStyle(Palette.textPrimary) }
            Text(stream.unit).foregroundStyle(Palette.textTertiary)
        }
        .font(.caption)
        .accessibilityElement(children: .combine)
    }

    /// Nil until a chart is held.
    private var value: String? {
        guard let i = cursor.index, i < stream.values.count else { return nil }
        guard stream.values[i].isFinite else { return "–" }
        return String(format: "%.\(stream.decimals)f", stream.values[i])
    }
}

extension Text {
    /// The lettering on a chart's axes. It stops growing before it takes the
    /// chart's room; the figures above a chart have no such limit.
    func chartLabel() -> some View {
        font(.caption2).foregroundStyle(Palette.textSecondary).lineLimit(1)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
}
