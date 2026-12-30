import WidgetKit
import SwiftUI
import RydaKit

struct LastRideView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LastRideEntry

    var body: some View {
        // A widget cannot grow with its text, so past this it would only clip.
        content.dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    @ViewBuilder private var content: some View {
        switch entry.state {
        case .ride(let ride, let days):
            body(for: ride, when: Format.daysSince(days))
        case .stale(let ride, let asOf):
            // The time alone would pass yesterday's figures off as today's.
            let today = Calendar.current.isDate(asOf, inSameDayAs: entry.date)
            body(
                for: ride,
                when: "as of " + (today
                    ? asOf.formatted(date: .omitted, time: .shortened)
                    : asOf.formatted(.dateTime.day().month(.abbreviated))),
                isStale: true
            )
        case .noRides:
            message("No rides yet", "Add one on the website.")
        case .signedOut:
            message("Sign in to Ryda", "Tap to open the app.")
                .widgetURL(URL(string: "ryda://signin"))
        case .offline:
            message("Can't reach Ryda", "It will try again shortly.")
        case .unreachable(let status):
            message("Can't reach your session", "Keychain error \(status).")
                .widgetURL(URL(string: "ryda://signin"))
        }
    }

    private func body(for ride: Summary.LatestRide, when: String, isStale: Bool = false) -> some View {
        // Medium is twice as wide as it is tall, so a row of figures under the
        // headline leaves the right-hand half empty and squeezes everything into
        // a strip. Two columns use the shape the family actually has: identity
        // and the headline number on the left, the read-out down the right.
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(ride.name)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.textPrimary)
                    .lineLimit(family == .systemSmall ? 2 : 1)
                Text(when)
                    .font(.caption2)
                    .foregroundStyle(isStale ? Palette.warning : Palette.textSecondary)

                Spacer(minLength: 4)
                load(ride)

                if family == .systemSmall {
                    Spacer(minLength: 4)
                    HStack(spacing: 10) {
                        figure(String(format: "%.1f", ride.distanceKm), "km")
                        if let bpm = ride.meanHeartRate {
                            figure(Format.whole(bpm), "bpm")
                        } else if ride.weightedPower > 0 {
                            figure("\(ride.weightedPower)", "W")
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)

            if family != .systemSmall {
                Palette.border.frame(width: 1)
                Grid(alignment: .trailing, horizontalSpacing: 6, verticalSpacing: 5) {
                    row("Distance", String(format: "%.1f", ride.distanceKm), "km")
                    row("Time", Format.compactDuration(Double(ride.movingSeconds)), "")
                    row("Climb", Format.whole(Double(ride.elevationGainMeters)), "m")
                    if let bpm = ride.meanHeartRate { row("Avg HR", Format.whole(bpm), "bpm") }
                    if ride.weightedPower > 0 { row(ride.hasMeasuredPower == false ? "Est. power" : "Power", "\(ride.weightedPower)", "W") }
                }
                .frame(maxHeight: .infinity)
            }
        }
        .widgetURL(URL(string: "ryda://ride/\(ride.id)"))
    }

    /// The number the widget is for, and what it was worked out from.
    private func load(_ ride: Summary.LatestRide) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(ride.load > 0 ? Format.whole(ride.load) : "–")
                    .font(.largeTitle.monospaced().weight(.semibold))
                    .tracking(-1.5)
                    .foregroundStyle(Palette.textPrimary)
                    .widgetAccentable()
                Text("Load")
                    .font(.caption2.weight(.semibold))
                    .textCase(.uppercase)
                    .tracking(0.8)
                    .foregroundStyle(Palette.textSecondary)
            }
            if ride.load > 0, let source = Format.loadSource(ride.loadSource, measuredPower: ride.hasMeasuredPower) {
                HStack(spacing: 4) {
                    Circle()
                        .fill(ride.loadSource == .heartRate ? Palette.heartRate : Palette.power)
                        .frame(width: 6, height: 6)
                    Text(source).font(.caption2).foregroundStyle(Palette.textSecondary)
                }
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }

    private func row(_ label: String, _ value: String, _ unit: String) -> some View {
        GridRow {
            Text(label)
                .font(.caption2)
                .foregroundStyle(Palette.textSecondary)
                .gridColumnAlignment(.leading)
            Text(value).font(.caption.monospaced().weight(.medium)).foregroundStyle(Palette.textPrimary)
            Text(unit)
                .font(.caption2)
                .foregroundStyle(Palette.textSecondary)
                .gridColumnAlignment(.leading)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }

    private func figure(_ value: String, _ unit: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 2) {
            Text(value).font(.caption.monospaced().weight(.medium)).foregroundStyle(Palette.textPrimary)
            Text(unit).font(.caption2).foregroundStyle(Palette.textSecondary)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .accessibilityElement(children: .combine)
    }

    private func message(_ title: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.footnote.weight(.semibold)).foregroundStyle(Palette.textPrimary)
            Text(detail).font(.caption).foregroundStyle(Palette.textSecondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

#Preview(as: .systemSmall) {
    LastRideWidget()
} timeline: {
    LastRideEntry(date: .now, state: .ride(LastRideProvider.sample, daysSince: 1))
    LastRideEntry(date: .now, state: .signedOut)
}

#Preview(as: .systemMedium) {
    LastRideWidget()
} timeline: {
    LastRideEntry(date: .now, state: .ride(LastRideProvider.sample, daysSince: 0))
}
