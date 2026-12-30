import Foundation

/// Figures as the website writes them: metric, and dates in day-month order.
public enum Format {
    /// `4:25:19` for a long ride, `47:12` for a short one. Never `04:25:19`.
    public static func duration(_ seconds: some BinaryInteger) -> String {
        let total = max(0, Int(seconds))
        let h = total / 3600, m = (total % 3600) / 60, s = total % 60
        return h > 0
            ? String(format: "%d:%02d:%02d", h, m, s)
            : String(format: "%d:%02d", m, s)
    }

    /// `1h 20m` / `47m` / `38s` — for zone rows and totals, where seconds-level
    /// precision is noise.
    public static func compactDuration(_ seconds: Double) -> String {
        if seconds > 0, seconds < 60 { return "\(Int(seconds.rounded()))s" }
        let minutes = Int((seconds / 60).rounded())
        if minutes < 60 { return "\(minutes)m" }
        return "\(minutes / 60)h \(String(format: "%02d", minutes % 60))m"
    }

    public static func distance(_ metres: Double) -> String {
        String(format: "%.1f", metres / 1000)
    }

    /// Mean speed in km/h, or nil when the bike never moved.
    public static func speed(metres: Double, seconds: Double) -> String? {
        guard metres > 0, seconds > 0 else { return nil }
        return String(format: "%.1f", metres / seconds * 3.6)
    }

    /// Rounded, with a comma in the thousands: four digits read badly without.
    public static func whole(_ value: Double) -> String {
        let n = Int(value.rounded())
        guard abs(n) >= 1000 else { return String(n) }
        return "\(n / 1000),\(String(format: "%03d", abs(n) % 1000))"
    }

    /// `+12` or `−7`, with a real minus sign. Zero has no sign.
    public static func signed(_ value: Double, places: Int = 0) -> String {
        let text = String(format: "%.\(places)f", abs(value))
        if Double(text) == 0 { return text }
        return (value > 0 ? "+" : "−") + text
    }

    // MARK: Days

    /// The server's days are Gregorian whatever calendar the phone is set to:
    /// on a Buddhist one, 2026 would be read as 1483.
    private static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        return calendar
    }

    /// "today" / "yesterday" / "3 days ago" — the widget's subtitle.
    public static func daysSince(_ days: Int) -> String {
        switch days {
        case ...0: "today"   // below zero is a clock disagreement, not the future
        case 1: "yesterday"
        default: "\(days) days ago"
        }
    }

    /// "Today", "Yesterday", "4 days ago", then the date.
    public static func relativeDay(_ localDate: String, today: String = localToday()) -> String {
        guard let day = date(localDate), let now = date(today) else { return localDate }
        let days = calendar.dateComponents([.day], from: day, to: now).day ?? 0
        switch days {
        case 0: return "Today"
        case 1: return "Yesterday"
        case 2..<7: return "\(days) days ago"
        default: return self.day(localDate)
        }
    }

    /// `9 Aug 2026`, from the rider's own calendar day.
    public static func day(_ localDate: String) -> String {
        written(localDate, "d MMM yyyy")
    }

    /// `Sun, 9 Aug 2026`.
    public static func weekday(_ localDate: String) -> String {
        written(localDate, "EEE, d MMM yyyy")
    }

    private static func written(_ localDate: String, _ pattern: String) -> String {
        guard let date = date(localDate) else { return localDate }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_GB")
        formatter.dateFormat = pattern
        return formatter.string(from: date)
    }

    /// A calendar day as an instant, for spacing on an axis.
    ///
    /// Days travel as `YYYY-MM-DD` strings so that a timezone can never shift
    /// which one a ride belongs to. This is local noon, far enough from either
    /// midnight to be safe.
    public static func date(_ localDate: String) -> Date? {
        let parts = localDate.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return calendar.date(
            from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)
        )
    }

    /// The rider's local calendar day as `YYYY-MM-DD`.
    ///
    /// Sent with every request that asks a date-shaped question, because the
    /// server runs in UTC and would otherwise decide an evening ride happened
    /// yesterday. Matches `toLocalDate` in the web app, which also uses local
    /// calendar fields rather than a UTC conversion.
    public static func localToday(_ date: Date = Date()) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(
            format: "%04d-%02d-%02d", parts.year ?? 1970, parts.month ?? 1, parts.day ?? 1
        )
    }

    // MARK: Names

    /// Where a load came from. Nil when the server is too old to say.
    public static func loadSource(_ source: LoadSource?, measuredPower: Bool?) -> String? {
        switch source {
        case .heartRate: "from heart rate"
        case .power: measuredPower == true ? "from power" : "from est. power"
        case nil: nil
        }
    }

    /// What a form figure means, in the website's words.
    public static func form(_ form: Double) -> (text: String, hint: String) {
        switch form {
        case 15.0.nextUp...: ("Fresh", "Well rested. Fitness may be slipping if this lasts.")
        case 5.0.nextUp...: ("Ready", "A good day for a hard effort.")
        case (-10.0).nextUp...: ("Neutral", "Load is balanced.")
        case (-30.0).nextUp...: ("Building", "Productive training stress.")
        default: ("Overreaching", "High fatigue. Plan some recovery.")
        }
    }

    /// One or two words for the kind of ride.
    public static func rideKind(_ sport: String) -> String {
        let words = sport.lowercased().split { " -_".contains($0) }
        return switch words.joined() {
        case "ride", "cycling": "Road"
        case "gravelride": "Gravel"
        case "mountainbikeride": "MTB"
        case "virtualride": "Virtual"
        case "ebikeride": "E-bike"
        default: words.map(\.capitalized).joined(separator: " ")
        }
    }

    /// `10 s`, `20 min` — the length a peak heart rate was held for.
    public static func window(_ seconds: Int) -> String {
        seconds < 60 ? "\(seconds) s" : "\(seconds / 60) min"
    }
}
