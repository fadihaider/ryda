#if canImport(UIKit)
import SwiftUI

/// `Tokens` as colours that follow light and dark.
///
/// Channel colours are semantic and global: heart rate is this red in every
/// chart, on the map and in every legend, on the phone and on the web.
public enum Palette {
    public static let page = color(Tokens.page)
    public static let surface1 = color(Tokens.surface1)
    public static let surface2 = color(Tokens.surface2)
    public static let surface3 = color(Tokens.surface3)
    public static let border = color(Tokens.border)
    public static let borderStrong = color(Tokens.borderStrong)
    public static let textPrimary = color(Tokens.textPrimary)
    public static let textSecondary = color(Tokens.textSecondary)
    public static let textTertiary = color(Tokens.textTertiary)
    public static let grid = color(Tokens.grid)
    public static let axis = color(Tokens.axis)
    public static let accent = color(Tokens.accent)
    public static let accentInk = color(Tokens.accentInk)

    public static let good = color(Tokens.good)
    public static let warning = color(Tokens.warning)
    public static let critical = color(Tokens.critical)

    public static let routeStart = color(Tokens.green)
    public static let routeEnd = color(Tokens.red)

    public static let elevation = color(Tokens.elevation)
    public static let speed = color(Tokens.speed)
    public static let heartRate = color(Tokens.heartRate)
    public static let power = color(Tokens.power)
    public static let cadence = color(Tokens.cadence)
    public static let fitness = color(Tokens.fitness)
    public static let fatigue = color(Tokens.fatigue)
    public static let form = color(Tokens.form)
    public static let load = color(Tokens.load)

    /// The colour for the token name the server sends with each zone.
    public static func zone(token: String) -> Color {
        Tokens.zones.first { $0.name == token }.map(color) ?? textTertiary
    }

    public static func confidence(_ level: String) -> Color {
        switch level {
        case "high": good
        case "moderate": warning
        case "low": color(Tokens.orange)
        default: critical
        }
    }

    private static func color(_ token: Token) -> Color {
        Color(uiColor: UIColor { traits in
            let value = traits.userInterfaceStyle == .dark ? token.dark : token.light
            return UIColor(
                red: CGFloat((value.hex >> 16) & 0xFF) / 255,
                green: CGFloat((value.hex >> 8) & 0xFF) / 255,
                blue: CGFloat(value.hex & 0xFF) / 255,
                alpha: value.alpha
            )
        })
    }
}
#endif
