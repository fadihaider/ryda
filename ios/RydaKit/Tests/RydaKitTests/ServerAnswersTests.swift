import Testing
import Foundation
@testable import RydaKit

/// Decodes what the real routes answered about made-up rides.
///
/// `npm run ios:demo` writes the files, so these fail when a route stops sending
/// something the phone needs.
@Suite("Server answers")
struct ServerAnswersTests {
    private func answer<T: Decodable>(_ name: String, from scenario: String = "full") throws -> T {
        let demo = URL(filePath: #filePath).appending(path: "../../../../Demo").standardized
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { d in
            try #require(ISO8601.parse(d.singleValueContainer().decode(String.self)))
        }
        return try decoder.decode(T.self, from: Data(contentsOf: demo.appending(path: "\(scenario)/\(name).json")))
    }

    @Test("the latest ride carries its heart-rate load")
    func summary() throws {
        let response: SummaryResponse = try answer("summary")
        let ride = try #require(response.summary?.latestRide)
        #expect(ride.loadSource == .heartRate)
        #expect(ride.hasMeasuredPower == false)
        #expect(ride.meanHeartRate != nil)
    }

    @Test("a ride with heart rate has peaks, zones and a load from both")
    func heartRate() throws {
        let response: StreamsResponse = try answer("streams-demo-hills")
        let analysis = try #require(response.analysis)
        #expect(analysis.loadSource == .heartRate)
        #expect(analysis.powerLoad != nil)
        #expect(analysis.decoupling != nil)
        #expect(response.heartRate?.peaks.count == 7)
        #expect(response.zones?.heartRate?.count == 5)
        #expect(response.ride?.name == "Saturday mountain ride")
        #expect(try RideStreams(response: response).heartRate != nil)
    }

    @Test("a ride without heart rate, and one without power, still decode")
    func missingChannels() throws {
        let noHeart: StreamsResponse = try answer("streams-demo-no-heart")
        #expect(noHeart.heartRate == nil)
        #expect(noHeart.zones?.heartRate == nil)
        #expect(noHeart.analysis?.loadSource == .power)

        let noPower: StreamsResponse = try answer("streams-demo-no-power")
        #expect(noPower.analysis?.weightedPower == 0)
        #expect(try RideStreams(response: noPower).coordinates.isEmpty)
    }

    @Test("every zone's colour is one the phone has")
    func zoneColours() throws {
        let response: StreamsResponse = try answer("streams-demo-hills")
        let zones = try #require(response.zones)
        let names = Set(Tokens.zones.map(\.name))
        #expect((zones.power + (zones.heartRate ?? [])).allSatisfy { names.contains($0.token) })
    }

    @Test("rides, fitness and settings decode, with rides and with none")
    func lists() throws {
        let rides: RideListResponse = try answer("rides")
        #expect(rides.rides.contains { $0.loadSource == .heartRate })
        let trend: TrendResponse = try answer("trend")
        #expect(trend.series.count > 100)
        let settings: RiderSettingsResponse = try answer("rider-settings")
        #expect(settings.settings.maxHr == 173)

        let none: RideListResponse = try answer("rides", from: "empty")
        #expect(none.rides.isEmpty)
        let flat: TrendResponse = try answer("trend", from: "empty")
        #expect(!flat.hasRides)
        let unset: RiderSettingsResponse = try answer("rider-settings", from: "unset")
        #expect(unset.source == .default)
    }

    @Test("an answer from before the heart-rate fields still decodes")
    func olderServer() throws {
        // The website and the phone are updated separately, and the widget may
        // be reading a summary it cached last month.
        let json = Data("""
        {"hasRides":true,"asOf":"2026-08-12","fitness":7,"fatigue":16,"form":-11,
         "rampRate":1,"consistency":0.21,"loadLast7Days":101,"daysSinceLastRide":3,
         "latestRide":{"id":"a","name":"Ride","startedAt":"2026-08-09T16:30:41Z","distanceKm":105.8,
           "movingSeconds":15919,"elevationGainMeters":262,"weightedPower":119,"load":101},
         "rideCount":3,"ftp":190,"settingsConfigured":true}
        """.utf8)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let ride = try #require(decoder.decode(SummaryResponse.self, from: json).summary?.latestRide)
        #expect(ride.loadSource == nil)
        #expect(ride.meanHeartRate == nil)
    }
}
