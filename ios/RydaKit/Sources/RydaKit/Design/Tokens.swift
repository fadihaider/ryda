/// The website's colours, one for one with `src/app/globals.css`.
///
/// Plain numbers rather than `Color`s, so they build on macOS, where a test
/// reads the stylesheet and fails when a value here is not the value there.
/// Each has the name it has in the stylesheet.
public struct Token: Sendable {
    public struct Value: Sendable, Equatable {
        public let hex: UInt32
        public let alpha: Double
    }

    public let name: String
    public let light: Value
    public let dark: Value

    init(_ name: String, light: UInt32, dark: UInt32, alpha: Double = 1) {
        self.name = name
        self.light = Value(hex: light, alpha: alpha)
        self.dark = Value(hex: dark, alpha: alpha)
    }
}

public enum Tokens {
    // MARK: Chrome

    public static let page = Token("--page", light: 0xF4F4F2, dark: 0x0B0B0B)
    public static let surface1 = Token("--surface-1", light: 0xFFFFFF, dark: 0x141414)
    public static let surface2 = Token("--surface-2", light: 0xF7F7F5, dark: 0x1B1B1B)
    public static let surface3 = Token("--surface-3", light: 0xECECEA, dark: 0x242424)
    public static let border = Token("--border", light: 0x0B0B0B, dark: 0xFFFFFF, alpha: 0.08)
    public static let borderStrong = Token("--border-strong", light: 0x0B0B0B, dark: 0xFFFFFF, alpha: 0.16)
    public static let textPrimary = Token("--text-primary", light: 0x191919, dark: 0xEFEFEF)
    public static let textSecondary = Token("--text-secondary", light: 0x595959, dark: 0x9C9C9C)
    public static let textTertiary = Token("--text-tertiary", light: 0x6F6F6F, dark: 0x848484)
    public static let grid = Token("--grid", light: 0xECECEC, dark: 0x2A2A2A)
    public static let axis = Token("--axis", light: 0xC2C2C2, dark: 0x474747)

    /// Marks what is active or selected, and the rider's own track on a map.
    /// Never a chart series.
    public static let accent = Token("--accent", light: 0x3F6212, dark: 0xD7FF4F)
    public static let accentInk = Token("--accent-ink", light: 0xFFFFFF, dark: 0x0B0B0B)

    // MARK: Status

    public static let good = Token("--good", light: 0x006C10, dark: 0x53C556)
    public static let warning = Token("--warning", light: 0x9A6700, dark: 0xFBB315)
    public static let critical = Token("--critical", light: 0xC92A2B, dark: 0xEC5A5B)

    // MARK: Data

    /// Where a ride starts and ends on the map.
    public static let green = Token("--s-green", light: 0x008A17, dark: 0x0AAC23)
    public static let red = Token("--s-red", light: 0xEC4647, dark: 0xEB6263)
    public static let orange = Token("--s-orange", light: 0xF47230, dark: 0xE76624)

    public static let elevation = Token("--ch-elevation", light: 0x7A7A7A, dark: 0x8A8A8A)
    public static let speed = Token("--ch-speed", light: 0x257DE0, dark: 0x338CED)
    public static let heartRate = Token("--ch-hr", light: 0xEC4647, dark: 0xEB6263)
    public static let power = Token("--ch-power", light: 0xF2A600, dark: 0xD28E05)
    public static let cadence = Token("--ch-cadence", light: 0x6A4CE2, dark: 0x9887EF)
    public static let fitness = Token("--ch-fitness", light: 0x257DE0, dark: 0x338CED)
    public static let fatigue = Token("--ch-fatigue", light: 0xF47230, dark: 0xE76624)
    public static let form = Token("--ch-form", light: 0x00B894, dark: 0x00A888)
    public static let load = Token("--ch-load", light: 0x7A7A7A, dark: 0x8A8A8A)

    /// One axis of increasing intensity. The API names the one each zone takes.
    public static let zones = [
        Token("--zone-1", light: 0xB6D5F8, dark: 0x1757AC),
        Token("--zone-2", light: 0x84B9F3, dark: 0x2370CD),
        Token("--zone-3", light: 0x519CED, dark: 0x338CED),
        Token("--zone-4", light: 0x2370CD, dark: 0x6AABF1),
        Token("--zone-5", light: 0x195DB2, dark: 0x90C0F5),
        Token("--zone-6", light: 0x0F4A96, dark: 0xB6D5F8),
        Token("--zone-7", light: 0x08305F, dark: 0xE4F0FD),
    ]

    static let all = [
        page, surface1, surface2, surface3, border, borderStrong,
        textPrimary, textSecondary, textTertiary, grid, axis, accent, accentInk,
        good, warning, critical, green, red, orange,
        elevation, speed, heartRate, power, cadence, fitness, fatigue, form, load,
    ] + zones
}
