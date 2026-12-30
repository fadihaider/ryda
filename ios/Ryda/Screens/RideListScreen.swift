import SwiftUI
import RydaKit

struct RideListScreen: View {
    @Environment(SessionStore.self) private var session
    @Binding var deepLinkedRide: String?

    @State private var rides: [RideSummary]?
    @State private var error: (any Error)?

    var body: some View {
        NavigationStack {
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Palette.page)
                .navigationTitle("Rides")
                .navigationDestination(for: RideSummary.self) { RideDetailScreen(rideId: $0.id, name: $0.name) }
                // A widget tap arrives as a ride id; push it over the list so
                // Back lands somewhere sensible rather than on an empty stack.
                .navigationDestination(item: $deepLinkedRide) { RideDetailScreen(rideId: $0) }
                .task { await load() }
        }
    }

    @ViewBuilder private var content: some View {
        if let rides, !rides.isEmpty {
            list(rides)
        } else if let error {
            FailedScreen(error: error, retry: load)
        } else if rides != nil {
            ContentUnavailableView(
                "No rides yet",
                systemImage: "bicycle",
                description: Text("Connect Strava or import rides on the website, and they'll appear here.")
            )
        } else {
            ProgressView()
        }
    }

    private func list(_ rides: [RideSummary]) -> some View {
        // Not a `List`: its corners are the system's, and these cards have the
        // web app's.
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if error != nil { Notice(text: "Couldn't refresh. These are the rides from last time.") }
                Text(totals(rides)).font(.footnote).foregroundStyle(Palette.textSecondary)
                LazyVStack(spacing: 0) {
                    ForEach(rides) { ride in
                        NavigationLink(value: ride) { RideRow(ride: ride) }.buttonStyle(RowButtonStyle())
                        if ride.id != rides.last?.id { Palette.border.frame(height: 1) }
                    }
                }
                .cardBackground()
                if rides.contains(where: \.loadIsModelled) {
                    Text("~ load from estimated power, not heart rate")
                        .font(.caption)
                        .foregroundStyle(Palette.textTertiary)
                }
            }
            .padding(16)
        }
        .refreshable { await load() }
    }

    private func totals(_ rides: [RideSummary]) -> String {
        let metres = rides.reduce(0) { $0 + $1.distanceMeters }
        let seconds = rides.reduce(0) { $0 + $1.movingSeconds }
        return "\(rides.count) ride\(rides.count == 1 ? "" : "s") · \(Format.whole(metres / 1000)) km · \(Format.whole(Double(seconds) / 3600)) h"
    }

    private func load() async {
        do {
            rides = try await session.api.rides()
            error = nil
        } catch is CancellationError {
        } catch APIError.unauthorized {
            await session.signOut()
        } catch {
            self.error = error
        }
    }
}

private extension RideSummary {
    /// Going by an estimate, which is worth less than a measurement.
    var loadIsModelled: Bool { loadSource == .power && !hasMeasuredPower && load > 0 }
}

private struct RowButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .padding(.vertical, 10)
            .padding(.horizontal, 14)
            .background(configuration.isPressed ? Palette.surface2 : Palette.surface1)
            .contentShape(.rect)
    }
}

private struct RideRow: View {
    let ride: RideSummary
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .center, spacing: 10))
        layout {
            VStack(alignment: .leading, spacing: 3) {
                Text(ride.name)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Palette.textPrimary)
                    .lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                Text("\(Format.relativeDay(ride.localDate)) · \(Format.rideKind(ride.sport))")
                    .font(.caption)
                    .foregroundStyle(Palette.textSecondary)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) { road; effort }
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 8) { road }
                        HStack(spacing: 8) { effort }
                    }
                    VStack(alignment: .leading, spacing: 3) { road; effort }
                }
                .padding(.top, 2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            load
            if !typeSize.isAccessibilitySize {
                Image(systemName: "chevron.forward")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Palette.textTertiary)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
    }

    private var load: some View {
        VStack(alignment: typeSize.isAccessibilitySize ? .leading : .trailing, spacing: 0) {
            HStack(spacing: 0) {
                // In front, so that the figures still line up down the list.
                if ride.loadIsModelled { Text("~").foregroundStyle(Palette.textTertiary) }
                Text(ride.load > 0 ? Format.whole(ride.load) : "–").foregroundStyle(Palette.textPrimary)
            }
            .font(.title3.monospaced().weight(.medium))
            Text("Load")
                .font(.caption2)
                .textCase(.uppercase)
                .tracking(0.8)
                .foregroundStyle(Palette.textSecondary)
        }
    }

    /// How hard: heart rate, which is measured, before power, which mostly isn't.
    @ViewBuilder private var effort: some View {
        if let bpm = ride.meanHeartRate { metric(Format.whole(bpm), "bpm") }
        if ride.weightedPower > 0 { metric(Format.whole(ride.weightedPower), "W") }
    }

    @ViewBuilder private var road: some View {
        if ride.distanceMeters > 0 { metric(Format.distance(ride.distanceMeters), "km") }
        metric(Format.duration(ride.time), "")
        if ride.elevationGainMeters > 0 { metric(Format.whole(ride.elevationGainMeters), "m") }
    }

    private func metric(_ value: String, _ unit: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 2) {
            Text(value).font(.caption.monospaced()).foregroundStyle(Palette.textPrimary)
            if !unit.isEmpty {
                Text(unit).font(.caption2).foregroundStyle(Palette.textTertiary)
            }
        }
        .fixedSize()
    }

    private var spoken: String {
        [
            ride.name,
            Format.relativeDay(ride.localDate),
            ride.load > 0
                ? ["Load \(Format.whole(ride.load))", Format.loadSource(ride.loadSource, measuredPower: ride.hasMeasuredPower)]
                    .compactMap(\.self).joined(separator: " ")
                : nil,
            ride.distanceMeters > 0 ? "\(Format.distance(ride.distanceMeters)) kilometres" : nil,
            Duration.seconds(ride.time).formatted(.units(allowed: [.hours, .minutes], width: .wide)),
            ride.elevationGainMeters > 0 ? "\(Format.whole(ride.elevationGainMeters)) metres climbed" : nil,
            ride.meanHeartRate.map { "average heart rate \(Format.whole($0))" },
            ride.weightedPower > 0 ? "\(Format.whole(ride.weightedPower)) watts" : nil,
        ].compactMap(\.self).joined(separator: ", ")
    }
}

private extension RideSummary {
    /// Moving time, or the whole of a ride whose bike never moved.
    var time: Int { movingSeconds > 0 ? movingSeconds : durationSeconds }
}
