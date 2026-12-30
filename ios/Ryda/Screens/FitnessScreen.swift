import SwiftUI
import Charts
import RydaKit

struct FitnessScreen: View {
    @Environment(SessionStore.self) private var session

    @State private var trend: TrendResponse?
    @State private var error: (any Error)?

    var body: some View {
        NavigationStack {
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Palette.page)
                .navigationTitle("Fitness")
                .task { await load() }
        }
    }

    @ViewBuilder private var content: some View {
        if let trend, trend.hasRides {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if error != nil { Notice(text: "Couldn't refresh. This is from last time.") }
                    FigureGrid(figures: figures(trend))
                    if trend.series.count > 1 { TrainingLoadCard(series: trend.series) }
                }
                .padding(16)
            }
            .refreshable { await load() }
        } else if let error {
            FailedScreen(error: error, retry: load)
        } else if trend != nil {
            ContentUnavailableView(
                "No rides yet",
                systemImage: "chart.xyaxis.line",
                description: Text("Fitness, fatigue and form are worked out from your rides.")
            )
        } else {
            ProgressView()
        }
    }

    private func figures(_ trend: TrendResponse) -> [Figure] {
        let lthr = session.settings?.lthr ?? 0
        let max = session.settings?.maxHr ?? 0
        return [
            Figure(label: "Fitness", value: trend.fitness.map(Format.whole), sub: "42-day load"),
            Figure(label: "Fatigue", value: trend.fatigue.map(Format.whole), sub: "7-day load"),
            Figure(label: "Form", value: trend.form.map { Format.signed($0) }, sub: trend.form.map { Format.form($0).text }),
            Figure(label: "Ramp", value: trend.rampRate.map { Format.signed($0) }, sub: "fitness a week"),
            Figure(label: "Ride days", value: trend.consistency.map { Format.whole($0 * 100) }, unit: "%", sub: "last 28 days"),
            Figure(
                label: "Threshold HR", value: lthr > 0 ? String(lthr) : nil, unit: "bpm",
                sub: session.settings == nil ? nil : lthr == 0 ? "not set" : max > 0 ? "max \(max)" : "no max set"
            ),
        ]
    }

    private func load() async {
        do {
            // Everything there is; the chart shows part of it without asking again.
            trend = try await session.api.trend(days: 1825, today: Format.localToday())
            error = nil
            // For the threshold tile, which a launch without signal left empty.
            try? await session.loadSettings()
        } catch is CancellationError {
        } catch APIError.unauthorized {
            await session.signOut()
        } catch {
            self.error = error
        }
    }
}

/// Fitness, fatigue and form, with each day's load under them.
///
/// All of it is in load points, so one scale is right for the three lines.
private struct TrainingLoadCard: View {
    let series: [TrendPoint]

    @State private var days = 180
    @State private var selected: Date?
    @State private var width: CGFloat = 0
    /// One for both charts, so a bar stands under its own day.
    @ScaledMetric(relativeTo: .caption2) private var axisWidth: CGFloat = 28

    private struct Day {
        let date: Date
        let point: TrendPoint
        var fitness: Double { point.fitness }
        var fatigue: Double { point.fatigue }
        var form: Double { point.form }
        var load: Double { point.load }
        var zero: Double { 0 }
        // Without a series each, the lines are joined into one.
        var fitnessLine: String { "Fitness" }
        var fatigueLine: String { "Fatigue" }
        var formLine: String { "Form" }
    }

    var body: some View {
        let shown = series.suffix(days).compactMap { point in
            Format.date(point.date).map { Day(date: $0, point: point) }
        }
        if let first = shown.first, let last = shown.last {
            let half: TimeInterval = 43_200
            let domain = first.date.addingTimeInterval(-half)...last.date.addingTimeInterval(half)
            let day = selected.flatMap { at in shown.min { abs($0.date.distance(to: at)) < abs($1.date.distance(to: at)) } }
            Card(
                title: "Fitness · fatigue · form",
                note: "Fitness is a 42-day average of load, fatigue a 7-day one. Form is fitness minus fatigue, before the day's own ride is counted."
            ) {
                Picker("Period", selection: $days) {
                    Text("3m").tag(90).accessibilityLabel("3 months")
                    Text("6m").tag(180).accessibilityLabel("6 months")
                    Text("1y").tag(365).accessibilityLabel("1 year")
                    Text("All").tag(Int.max)
                }
                .pickerStyle(.segmented)
                legend(day ?? last, isSelected: day != nil)
                lines(shown, domain: domain, day: day)
                VStack(alignment: .leading, spacing: 10) {
                    Text("Daily load").font(.caption).foregroundStyle(Palette.textSecondary)
                    loads(shown, domain: domain, day: day)
                }
            }
        }
    }

    private func legend(_ day: Day, isSelected: Bool) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 14) { keys(day) }
                VStack(alignment: .leading, spacing: 4) { keys(day) }
            }
            HStack(spacing: 6) {
                if isSelected {
                    Text(Format.day(day.point.date))
                    if day.load > 0 { Text("· load \(Format.whole(day.load))") }
                } else {
                    Text("\(Format.form(day.form).text): \(Format.form(day.form).hint)")
                }
            }
            .foregroundStyle(Palette.textTertiary)
        }
        .font(.caption)
    }

    @ViewBuilder private func keys(_ day: Day) -> some View {
        key("Fitness", Format.whole(day.fitness), Palette.fitness)
        key("Fatigue", Format.whole(day.fatigue), Palette.fatigue)
        key("Form", Format.signed(day.form), Palette.form)
    }

    private func key(_ label: String, _ value: String, _ colour: Color) -> some View {
        HStack(spacing: 6) {
            colour.frame(width: 12, height: 2)
            Text(label).foregroundStyle(Palette.textSecondary)
            Text(value).monospaced().fontWeight(.medium).foregroundStyle(Palette.textPrimary)
        }
        .fixedSize()
        .accessibilityElement(children: .combine)
    }

    private func lines(_ shown: [Day], domain: ClosedRange<Date>, day: Day?) -> some View {
        Chart {
            // Filled around zero because its sign is the whole message.
            AreaPlot(shown, x: .value("Day", \.date), yStart: .value("Zero", \.zero), yEnd: .value("Form", \.form))
                .foregroundStyle(Palette.form.opacity(0.2))
            LinePlot(shown, x: .value("Day", \.date), y: .value("Form", \.form), series: .value("Line", \.formLine))
                .foregroundStyle(Palette.form)
                .lineStyle(.init(lineWidth: 1.3))
            LinePlot(shown, x: .value("Day", \.date), y: .value("Fatigue", \.fatigue), series: .value("Line", \.fatigueLine))
                .foregroundStyle(Palette.fatigue)
                .lineStyle(.init(lineWidth: 1.3))
            LinePlot(shown, x: .value("Day", \.date), y: .value("Fitness", \.fitness), series: .value("Line", \.fitnessLine))
                .foregroundStyle(Palette.fitness)
                .lineStyle(.init(lineWidth: 2))
            if let day { rule(day) }
        }
        .chartXScale(domain: domain)
        .chartXAxis { months(shown.count, labelled: true) }
        .chartYAxis { loadAxis(count: 5) }
        .chartXSelection(value: $selected)
        .frame(height: 230)
        .accessibilityLabel("Fitness, fatigue and form by day")
    }

    private func loads(_ shown: [Day], domain: ClosedRange<Date>, day: Day?) -> some View {
        Chart {
            // Not `unit: .day`, which would size the bars but stops the app:
            // "Range requires comparable data" (iOS 26.5).
            BarPlot(shown.filter { $0.load > 0 }, x: .value("Day", \.date), y: .value("Load", \.load), width: .fixed(max(1, width / CGFloat(max(shown.count, 1)) * 0.7)))
                .foregroundStyle(Palette.load)
            if let day { rule(day) }
        }
        .chartXScale(domain: domain)
        .chartXAxis { months(shown.count, labelled: false) }
        .chartYAxis { loadAxis(count: 2) }
        .chartXSelection(value: $selected)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .frame(height: 64)
        .accessibilityLabel("Load by day")
    }

    private func rule(_ day: Day) -> some ChartContent {
        RuleMark(x: .value("Day", day.date))
            .foregroundStyle(Palette.textSecondary)
            .lineStyle(.init(lineWidth: 1))
    }

    /// On the first of a month, so that no name comes twice.
    private func months(_ shown: Int, labelled: Bool) -> some AxisContent {
        let step = [1, 2, 3, 6].first { Double(shown) / 30.4 / Double($0) <= 6 } ?? 12
        return AxisMarks(values: .stride(by: .month, count: step)) { _ in
            AxisGridLine().foregroundStyle(Palette.grid)
            if labelled {
                AxisValueLabel(format: step < 6 ? .dateTime.month(.abbreviated) : .dateTime.month(.abbreviated).year(.twoDigits))
                    .font(.caption2)
                    .foregroundStyle(Palette.textSecondary)
            }
        }
    }

    private func loadAxis(count: Int) -> some AxisContent {
        AxisMarks(position: .leading, values: .automatic(desiredCount: count)) { mark in
            AxisGridLine().foregroundStyle(Palette.grid)
            if let value = mark.as(Double.self) {
                AxisValueLabel {
                    Text(value < 0 ? Format.signed(value) : Format.whole(value)).chartLabel().frame(width: min(axisWidth, 52), alignment: .trailing)
                }
            }
        }
    }
}
