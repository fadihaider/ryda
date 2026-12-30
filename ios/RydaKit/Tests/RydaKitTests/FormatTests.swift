import Foundation
import Testing
@testable import RydaKit

@Suite("Format")
struct FormatTests {
    @Test("numbers read as they do on the website")
    func numbers() {
        #expect(Format.whole(999.6) == "1,000")
        #expect(Format.whole(12_045) == "12,045")
        #expect(Format.whole(-1_204) == "-1,204")
        #expect(Format.signed(12.4) == "+12")
        #expect(Format.signed(-7) == "−7")
        #expect(Format.signed(-0.2) == "0")
        #expect(Format.compactDuration(0) == "0m")
        #expect(Format.compactDuration(47) == "47s")
        #expect(Format.compactDuration(4_080) == "1h 08m")
        #expect(Format.speed(metres: 36_000, seconds: 3_600) == "36.0")
        #expect(Format.speed(metres: 0, seconds: 0) == nil)
    }

    @Test("a recent day is relative, an older one is a date")
    func days() {
        let today = "2026-03-10"
        #expect(Format.relativeDay("2026-03-10", today: today) == "Today")
        #expect(Format.relativeDay("2026-03-09", today: today) == "Yesterday")
        // Across the clocks going forward on 8 March.
        #expect(Format.relativeDay("2026-03-04", today: today) == "6 days ago")
        #expect(Format.relativeDay("2026-03-03", today: today) == "3 Mar 2026")
        // A ride dated tomorrow is a clock disagreement; the date is still true.
        #expect(Format.relativeDay("2026-03-11", today: today) == "11 Mar 2026")
        #expect(Format.weekday("2026-12-11") == "Fri, 11 Dec 2026")
    }

    @Test("form changes name where the website's does")
    func form() {
        #expect(Format.form(15.1).text == "Fresh")
        #expect(Format.form(15).text == "Ready")
        #expect(Format.form(5).text == "Neutral")
        #expect(Format.form(-10).text == "Building")
        #expect(Format.form(-30).text == "Overreaching")
    }

    @Test("a load says what it came from")
    func loadSource() {
        #expect(Format.loadSource(.heartRate, measuredPower: true) == "from heart rate")
        #expect(Format.loadSource(.power, measuredPower: true) == "from power")
        #expect(Format.loadSource(.power, measuredPower: false) == "from est. power")
        #expect(Format.loadSource(nil, measuredPower: false) == nil)
    }

    @Test("a day is read in the calendar the server writes")
    func gregorian() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let noon = try #require(calendar.date(from: DateComponents(year: 2026, month: 8, day: 9, hour: 12)))
        #expect(Format.date("2026-08-09") == noon)
        #expect(Format.localToday(noon) == "2026-08-09")
        #expect(Format.weekday("2026-08-09") == "Sun, 9 Aug 2026")
    }

    @Test("the spellings of a sport share a name")
    func sports() {
        #expect(Format.rideKind("cycling") == "Road")
        #expect(Format.rideKind("Gravel Ride") == "Gravel")
        #expect(Format.rideKind("indoor_cycling") == "Indoor Cycling")
    }
}
