import SwiftUI
import MapKit
import RydaKit

/// The route, in the accent colour or coloured by a channel.
///
/// `MKPolyline` has no per-vertex colouring and `MapPolyline`'s `ShapeStyle`
/// gradient is applied in the map's screen space rather than along the line, so
/// neither does what the web map does. A coloured trace is therefore split into
/// many short polylines, each a flat colour.
///
/// Segments are bucketed by **distance travelled, not sample index**. Samples
/// are spaced by time and the colour ramp is normalised by distance; the two
/// only coincide at constant speed, so index bucketing paints climbs with
/// descent colours on any ride with a stop in it. The web map documents the
/// same trap.
struct RouteMap: View {
    let coordinates: [CLLocationCoordinate2D]
    let distance: [Double]
    /// Nil for the plain route.
    let channel: Stream?
    let cursor: CursorModel

    private static let segmentCount = 180

    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        MapReader { proxy in
            Map(initialPosition: .region(region), interactionModes: []) {
                if colorScheme == .dark {
                    // Apple's dark map is green and blue; this takes it most of
                    // the way to the page's near-black. Names stay above it.
                    MapPolygon(coordinates: shade).foregroundStyle(Palette.page.opacity(0.6))
                }
                // An edge in the page's colour lifts the line off the roads.
                MapPolyline(coordinates: coordinates).stroke(Palette.page.opacity(0.75), style: line(6.5))
                    .mapOverlayLevel(level: .aboveLabels)
                if let channel {
                    ForEach(Array(segments(channel).enumerated()), id: \.offset) { _, segment in
                        MapPolyline(coordinates: segment.points)
                            .stroke(Palette.surface2.mix(with: channel.colour, by: segment.strength), style: line(4))
                            .mapOverlayLevel(level: .aboveLabels)
                    }
                } else {
                    MapPolyline(coordinates: coordinates).stroke(Palette.accent, style: line(3))
                        .mapOverlayLevel(level: .aboveLabels)
                }
                if let start = coordinates.first, let end = coordinates.last {
                    Annotation("", coordinate: start) { dot(Palette.routeStart) }
                    Annotation("", coordinate: end) { dot(Palette.routeEnd) }
                }
            }
            .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll))
            .mapControlVisibility(.hidden)
            .overlay { CursorDot(coordinates: coordinates, proxy: proxy, cursor: cursor) }
        }
        .accessibilityElement()
        .accessibilityLabel("Map of the ride")
    }

    private func line(_ width: CGFloat) -> StrokeStyle {
        .init(lineWidth: width, lineCap: .round, lineJoin: .round)
    }

    private func dot(_ colour: Color) -> some View {
        Circle().fill(colour).stroke(Palette.page, lineWidth: 2).frame(width: 10, height: 10)
    }

    private struct Segment {
        let points: [CLLocationCoordinate2D]
        /// 0.45…1 rather than 0…1, so a coasting stretch stays a legible route
        /// rather than fading into the basemap.
        let strength: Double
    }

    private func segments(_ channel: Stream) -> [Segment] {
        let values = channel.values
        guard coordinates.count > 1, distance.count == coordinates.count, values.count == distance.count,
              let first = distance.first, let last = distance.last, last > first
        else { return [] }

        // 2nd–98th percentile, so one GPS spike doesn't flatten the whole ramp.
        let sorted = values.filter(\.isFinite).sorted()
        guard !sorted.isEmpty else { return [] }
        let low = sorted[Int(Double(sorted.count - 1) * 0.02)]
        let high = sorted[Int(Double(sorted.count - 1) * 0.98)]

        var result: [Segment] = []
        var start = 0
        for step in 1...Self.segmentCount {
            let target = first + (last - first) * Double(step) / Double(Self.segmentCount)
            var end = start
            while end < distance.count - 1 && distance[end] < target { end += 1 }
            guard end > start else { continue }

            let known = values[start...end].filter(\.isFinite)
            let mean = known.isEmpty ? low : known.reduce(0, +) / Double(known.count)
            let t = high > low ? min(1, max(0, (mean - low) / (high - low))) : 1
            // Overlap by one point, or the joins leave visible gaps.
            result.append(Segment(points: Array(coordinates[start...end]), strength: 0.45 + 0.55 * t))
            start = end
        }
        return result
    }

    /// Well past every edge of the map.
    private var shade: [CLLocationCoordinate2D] {
        let region = region
        let (lat, lon) = (region.span.latitudeDelta * 4, region.span.longitudeDelta * 4)
        return [(-1, -1), (-1, 1), (1, 1), (1, -1)].map { (y: Double, x: Double) in
            .init(latitude: region.center.latitude + y * lat, longitude: region.center.longitude + x * lon)
        }
    }

    private var region: MKCoordinateRegion {
        let lats = coordinates.map(\.latitude)
        let lons = coordinates.map(\.longitude)
        let minLat = lats.min() ?? 0, maxLat = lats.max() ?? 0
        let minLon = lons.min() ?? 0, maxLon = lons.max() ?? 0
        return MKCoordinateRegion(
            center: .init(latitude: (minLat + maxLat) / 2, longitude: (minLon + maxLon) / 2),
            span: .init(
                latitudeDelta: max(0.005, (maxLat - minLat) * 1.25),
                longitudeDelta: max(0.005, (maxLon - minLon) * 1.25)
            )
        )
    }
}

/// Where on the route the scrub cursor is. Laid over the map rather than put in
/// it, so that dragging along a chart does not rebuild the trace.
private struct CursorDot: View {
    let coordinates: [CLLocationCoordinate2D]
    let proxy: MapProxy
    let cursor: CursorModel

    var body: some View {
        GeometryReader { _ in
            if let i = cursor.index, i < coordinates.count,
               let at = proxy.convert(coordinates[i], to: .local) {
                Circle()
                    .fill(Palette.textPrimary)
                    .stroke(Palette.page, lineWidth: 2)
                    .frame(width: 12, height: 12)
                    .position(at)
            }
        }
        .allowsHitTesting(false)
    }
}
