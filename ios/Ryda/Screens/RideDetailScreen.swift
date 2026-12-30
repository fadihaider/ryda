import SwiftUI
import RydaKit

struct RideDetailScreen: View {
    let rideId: String
    /// Known when the ride was picked from the list, so the title need not wait.
    var name: String?
    @Environment(SessionStore.self) private var session

    @State private var loaded: (streams: RideStreams, response: StreamsResponse)?
    @State private var error: (any Error)?

    var body: some View {
        Group {
            if let loaded {
                ScrollView {
                    RideContent(streams: loaded.streams, response: loaded.response)
                        .padding(16)
                }
            } else if let error {
                FailedScreen(error: error, retry: load)
            } else {
                ProgressView()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.page)
        .navigationTitle(name ?? loaded?.response.ride?.name ?? "Ride")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func load() async {
        guard loaded == nil else { return }
        do {
            let response = try await session.api.streams(rideId: rideId)
            loaded = (try RideStreams(response: response), response)
            error = nil
        } catch is CancellationError {
        } catch APIError.unauthorized {
            await session.signOut()
        } catch {
            self.error = error
        }
    }
}

private struct RideContent: View {
    let streams: RideStreams
    let response: StreamsResponse

    @State private var cursor = CursorModel()
    @State private var mapColour = "Route"

    /// Zero throughout when the bike never moved and there was no meter: the
    /// server estimates from speed, and there was none.
    private var hasPower: Bool { (response.analysis?.weightedPower ?? 0) > 0 }
    private var measured: Bool { streams.estimateSource == .measured }
    private var settings: RiderSettings? { response.estimate?.settings }

    var body: some View {
        let channels = channels
        VStack(alignment: .leading, spacing: 12) {
            if let ride = response.ride {
                Text("\(Format.weekday(ride.localDate)) · \(ride.startedAt.formatted(date: .omitted, time: .shortened)) · \(Format.rideKind(ride.sport))")
                    .font(.footnote)
                    .foregroundStyle(Palette.textSecondary)
            }
            if let metrics = response.analysis { FigureGrid(figures: figures(metrics)) }
            if streams.coordinates.count > 1 { map(channels) }
            heartZones
            if let peaks = response.heartRate?.peaks, !peaks.isEmpty {
                Card(title: "Peak heart rate", hint: "bpm") { PeakHeartRates(peaks: peaks) }
            }
            Card(title: "Streams", note: "Hold a chart, then drag to read it.") {
                StreamStack(streams: channels, distance: streams.distance, time: streams.time, cursor: cursor)
            }
            if hasPower { power }
        }
    }

    // MARK: Figures

    /// Three rows: how far, how hard by heart rate, then speed and what power says.
    private func figures(_ m: RideMetrics) -> [Figure] {
        let moved = m.movingSeconds > 0
        return [
            Figure(label: "Distance", value: moved ? Format.distance(m.distanceMeters) : nil, unit: "km"),
            moved
                ? Figure(label: "Moving time", value: Format.duration(Int(m.movingSeconds)), sub: "elapsed \(Format.duration(Int(m.durationSeconds)))")
                : Figure(label: "Time", value: Format.duration(Int(m.durationSeconds)), sub: "stationary"),
            Figure(label: "Elevation", value: moved ? Format.whole(m.elevationGainMeters) : nil, unit: "m"),

            Figure(
                label: "Load",
                value: m.load > 0 ? Format.whole(m.load) : nil,
                sub: m.load > 0 ? Format.loadSource(m.loadSource, measuredPower: measured) : moved ? "not enough data" : "needs movement"
            ),
            Figure(
                label: "Avg HR",
                value: m.meanHeartRate.map(Format.whole), unit: "bpm",
                sub: streams.heartRate == nil ? "no heart rate" : response.heartRate.map { "max \($0.max)" }
            ),
            Figure(
                label: "Decoupling",
                value: m.decoupling.map { Format.signed($0.percent, places: 1) }, unit: "%",
                sub: m.decoupling.map { $0.percent < 5 ? "well coupled" : "aerobic drift" }
                    ?? (streams.heartRate == nil ? "needs heart rate" : "needs power")
            ),

            Figure(
                label: "Avg speed",
                value: Format.speed(metres: m.distanceMeters, seconds: m.movingSeconds), unit: "km/h",
                sub: moved ? "while moving" : nil
            ),
            Figure(
                label: "Weighted",
                value: hasPower ? Format.whole(m.weightedPower) : nil, unit: "W",
                sub: hasPower ? (measured ? "measured" : "estimated") : "no power"
            ),
            Figure(
                label: "Energy",
                value: m.calories.flatMap { $0 > 0 ? Format.whole($0) : nil }, unit: "kcal",
                sub: (m.calories ?? 0) > 0 ? (m.source == .device ? "from device" : "from work") : nil
            ),
        ]
    }

    // MARK: Map

    private func map(_ channels: [Stream]) -> some View {
        VStack(spacing: 8) {
            RouteMap(
                coordinates: streams.coordinates,
                distance: streams.distance,
                channel: channels.first { $0.label == mapColour },
                cursor: cursor
            )
            .frame(height: 280)
            .clipShape(.rect(cornerRadius: 8))
            Picker("Colour the route by", selection: $mapColour) {
                Text("Route").tag("Route")
                ForEach(channels.filter { $0.short != nil }) { Text($0.short ?? "").tag($0.label) }
            }
            .pickerStyle(.segmented)
        }
        .padding(8)
        .cardBackground()
    }

    // MARK: Heart rate

    @ViewBuilder private var heartZones: some View {
        let lthr = settings?.lthr ?? 0
        let max = settings?.maxHr ?? 0
        Card(
            title: "HR zones",
            hint: lthr > 0 ? "LTHR \(lthr)" + (max > 0 ? " · max \(max)" : "") : nil
        ) {
            if let zones = response.zones?.heartRate, zones.contains(where: { $0.seconds > 0 }) {
                ZoneBars(slices: zones)
            } else {
                Text(
                    streams.heartRate == nil ? "No heart-rate data"
                        : lthr > 0 && response.analysis?.movingSeconds == 0 ? "Zones count time on the move, and this bike never moved."
                        : lthr > 0 ? "No heart rate while the bike was moving"
                        : "Set your threshold heart rate on the website to see these."
                )
                .font(.footnote)
                .foregroundStyle(Palette.textTertiary)
            }
        }
    }

    // MARK: Channels

    private var channels: [Stream] {
        var out = [
            Stream(label: "Elevation", short: "Elev", unit: "m", colour: Palette.elevation, values: streams.altitude, height: 80, fill: true),
        ]
        if let speed = streams.speed {
            out.append(Stream(label: "Speed", short: "Speed", unit: "km/h", colour: Palette.speed, values: speed.map { Double($0) * 3.6 }, decimals: 1))
        }
        if let beats = streams.heartRate {
            let lthr = settings?.lthr ?? 0
            out.append(Stream(
                label: "Heart rate", short: "HR", unit: "bpm", colour: Palette.heartRate,
                // A strap that lost contact writes zero.
                values: beats.map { $0 > 0 ? Double($0) : .nan }, height: 110,
                reference: lthr > 0 ? (Double(lthr), "LTHR \(lthr)") : nil
            ))
        }
        if hasPower, let watts = streams.power {
            out.append(Stream(label: measured ? "Power" : "Est. power", short: "Power", unit: "W", colour: Palette.power, values: watts.map(Double.init), fromZero: true))
        }
        if let cadence = streams.cadence {
            out.append(Stream(label: "Cadence", unit: "rpm", colour: Palette.cadence, values: cadence.map(Double.init), height: 70))
        }
        // A bike that never moved has nothing to say about height.
        return streams.distance.last == 0 ? out.filter { $0.label != "Elevation" } : out
    }

    // MARK: Power

    @ViewBuilder private var power: some View {
        if let zones = response.zones?.power {
            Card(
                title: "Power zones",
                hint: (measured ? "" : "estimated · ") + "FTP \(settings?.ftp ?? 0) W",
                note: measured ? nil : "The top three depend on efforts too short for the estimate to resolve. Read the shape, and take heart rate as the measurement."
            ) {
                ZoneBars(slices: zones)
            }
        }
        if let estimate = response.estimate, let metrics = response.analysis {
            Card(title: measured ? "Power" : "Power estimate") {
                if measured {
                    Text("Measured by a power meter.").font(.footnote).foregroundStyle(Palette.textSecondary)
                } else {
                    ConfidenceNote(estimate: estimate)
                }
                VStack(spacing: 7) {
                    if metrics.loadSource == .heartRate, let load = metrics.powerLoad {
                        FigureRow("Load by power", Format.whole(load))
                    }
                    FigureRow("Intensity", String(format: "%.2f", metrics.intensity))
                    FigureRow("Mean power, moving", "\(Format.whole(metrics.meanPower)) W")
                    FigureRow("Work", "\(Format.whole(metrics.kilojoules)) kJ")
                    if let efficiency = metrics.efficiency {
                        FigureRow("Efficiency", String(format: "%.2f W/bpm", efficiency))
                    }
                }
            }
        }
    }
}

private struct PeakHeartRates: View {
    let peaks: [StreamsResponse.HeartRate.Peak]
    @ScaledMetric(relativeTo: .subheadline) private var column = 42

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: column), spacing: 4, alignment: .leading)], alignment: .leading, spacing: 10) {
            ForEach(peaks) { peak in
                VStack(alignment: .leading, spacing: 1) {
                    Text(Format.window(peak.seconds)).font(.caption2).foregroundStyle(Palette.textTertiary)
                    Text("\(peak.bpm)").font(.subheadline.monospaced()).foregroundStyle(Palette.textPrimary)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// Honesty about the power estimate. The colour never says it alone.
private struct ConfidenceNote: View {
    let estimate: StreamsResponse.Estimate

    private var presentation: (glyph: String, title: String) {
        switch estimate.confidence.level {
        case "high": ("●", "High confidence")
        case "moderate": ("◐", "Moderate confidence")
        case "low": ("◑", "Low confidence")
        default: ("○", "Not trustworthy")
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 6) {
                Text(presentation.glyph)
                    .foregroundStyle(Palette.confidence(estimate.confidence.level))
                    .accessibilityHidden(true)
                Text(presentation.title).fontWeight(.medium).foregroundStyle(Palette.textPrimary)
            }
            .font(.footnote)
            Text("\(estimate.confidence.summary) Expect roughly ±30–40 W even in good conditions; wind and drafting cannot be recovered from a GPS trace.")
                .font(.caption)
                .foregroundStyle(Palette.textSecondary)
            if estimate.settingsSource == .default || !estimate.settings.configured {
                // The single most important caveat in the app. Without the
                // rider's own mass this is a confident number about a stranger.
                Text("Modelled for a default \(Int(estimate.settings.riderKg)) kg rider. Set your weight and threshold on the website to make these watts yours.")
                    .font(.caption)
                    .foregroundStyle(Palette.warning)
            }
        }
    }
}
